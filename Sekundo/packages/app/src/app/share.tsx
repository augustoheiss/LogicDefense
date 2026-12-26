/**
 * Page: share
 *
 * Canonical Private Sharing Hub for Sekundo Sovereign v3.
 * Uses strictly private Google Drive & Google Sheets spaces per Google email
 * (Unidade · Admins · Tesouraria), with zero public links and strict isolation
 * from Local-Only PC bases.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, View, ActivityIndicator, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLocalEvent } from '../hooks/useLocalEvent';
import { useSkeleton } from '../hooks/useSkeleton';
import {
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  ensureParticipantPrivilegeMatrix,
  buildProgramacaoReuniaoRegistry,
  buildTerritoriosS13HistoricalRegistry,
  isSampleTerritorySeedRegistry,
  selectEnginePartitionNodes,
  type FlatSkeletonEntry,
  type ParticipantProfile,
} from '@sekundo/core';
import {
  loadSavedPrivilegeParticipants,
  loadSavedScheduleRegistry,
  loadSavedTerritoryRegistry,
  collectFullSiteOmniBundleFromStorage,
} from '../storage/omniStorageBridge';
import {
  hydrateMissingDriveEventsFromStoredSnapshots,
  resolveParticipantsForEvent,
  saveParticipantsForEvent,
  buildDriveEventId,
} from '../sync/driveWorkspaceStore';
import { loadAllDriveSpaceBindings } from '../sync/googleDriveSheetsAdapter';
import { PrivilegeMatrixModal } from '../components/PrivilegeMatrixModal';
import { GoogleDrivePrivateSharePanel } from '../components/share/GoogleDrivePrivateSharePanel';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useSekundoTheme } from '../theme/ThemeContext';
import { SekundoAppShell, SekundoButton } from '../components/ui/kit';

export default function ShareEvent() {
  const router = useRouter();
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const { id } = useLocalSearchParams();
  const eventId = typeof id === 'string' ? id : '';

  const { events, loading: eventsLoading, refreshEvents } = useLocalEvent();
  const matchedEvent = events.find((e) => e.config.id === eventId) || events[0];
  const effectiveEventId = matchedEvent?.config?.id || eventId || '';
  const { flatRegistry, loading: skeletonLoading } = useSkeleton(effectiveEventId);

  const [savedScheduleRegistry, setSavedScheduleRegistry] = useState<FlatSkeletonEntry[] | null>(
    null
  );
  const [savedTerritoryRegistry, setSavedTerritoryRegistry] = useState<FlatSkeletonEntry[] | null>(
    null
  );
  const [privilegeRoster, setPrivilegeRoster] = useState<ParticipantProfile[]>(() =>
    DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS.map((p, idx) => ensureParticipantPrivilegeMatrix(p, idx))
  );
  const [activePrivilegeEventId, setActivePrivilegeEventId] = useState<string | undefined>(undefined);
  const [showPrivilegeModal, setShowPrivilegeModal] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const hydrated = await hydrateMissingDriveEventsFromStoredSnapshots();
        if (hydrated > 0 && active) {
          await refreshEvents();
        }
        const adminBinding = loadAllDriveSpaceBindings().admin_governance;
        const adminDriveEventId = adminBinding?.fileId
          ? buildDriveEventId('admin_governance', adminBinding.fileId)
          : undefined;
        const targetPrivEventId = effectiveEventId || adminDriveEventId;

        const [savedPrivs, savedSched, savedTerr] = await Promise.all([
          targetPrivEventId
            ? resolveParticipantsForEvent(targetPrivEventId, events)
            : loadSavedPrivilegeParticipants(),
          loadSavedScheduleRegistry(),
          loadSavedTerritoryRegistry(),
        ]);
        if (!active) return;
        if (savedPrivs && savedPrivs.length > 0) {
          setPrivilegeRoster(
            savedPrivs.map((p, idx) =>
              ensureParticipantPrivilegeMatrix(p, idx, { preserveExplicitCapabilities: true })
            )
          );
          setActivePrivilegeEventId(targetPrivEventId);
        }
        if (savedSched && savedSched.length > 0) {
          setSavedScheduleRegistry(savedSched);
        }
        if (savedTerr && savedTerr.length > 0 && !isSampleTerritorySeedRegistry(savedTerr)) {
          setSavedTerritoryRegistry(savedTerr);
        } else {
          const fullSite = await collectFullSiteOmniBundleFromStorage();
          if (!active) return;
          if (fullSite.territoryRegistry && fullSite.territoryRegistry.length > 0) {
            setSavedTerritoryRegistry(fullSite.territoryRegistry);
          } else if (savedTerr && savedTerr.length > 0) {
            setSavedTerritoryRegistry(savedTerr);
          }
        }
      } catch {
        // ignore storage errors on initial hydration
      }
    })();
    return () => {
      active = false;
    };
  }, [effectiveEventId, events.length, refreshEvents]);

  const effectiveScheduleRegistry = useMemo(() => {
    const fromEvent = selectEnginePartitionNodes(flatRegistry || [], 'roster_assignments');
    if (fromEvent.length > 0) return fromEvent;
    return savedScheduleRegistry && savedScheduleRegistry.length > 0
      ? savedScheduleRegistry
      : buildProgramacaoReuniaoRegistry(undefined, privilegeRoster);
  }, [flatRegistry, savedScheduleRegistry, privilegeRoster]);

  const effectiveTerritoryRegistry = useMemo(() => {
    const fromEvent = selectEnginePartitionNodes(flatRegistry || [], 'territory_logistics');
    if (fromEvent.length > 0 && !isSampleTerritorySeedRegistry(fromEvent)) return fromEvent;
    return savedTerritoryRegistry && savedTerritoryRegistry.length > 0
      ? savedTerritoryRegistry
      : buildTerritoriosS13HistoricalRegistry();
  }, [flatRegistry, savedTerritoryRegistry]);

  if (eventsLoading || skeletonLoading) {
    return (
      <SekundoAppShell activeRoute="share" title="Google Drive (Privado)">
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={c.accent} />
        </View>
      </SekundoAppShell>
    );
  }

  const handleUpdatePrivilegeRoster = async (updated: ParticipantProfile[]) => {
    const normalized = updated.map((p, idx) =>
      ensureParticipantPrivilegeMatrix(p, idx, { preserveExplicitCapabilities: true })
    );
    setPrivilegeRoster(normalized);
    await saveParticipantsForEvent(activePrivilegeEventId || effectiveEventId, events, normalized);
  };

  return (
    <SekundoAppShell
      activeRoute="share"
      title="Google Drive (Privado)"
      subtitle="Planilhas privadas por e-mail Google · Separadas das suas planilhas locais do PC"
      eventId={effectiveEventId}
      onOpenPrivileges={() => setShowPrivilegeModal(true)}
      headerRight={
        <>
          <SekundoButton
            size="sm"
            variant="secondary"
            icon="info"
            label="Guia"
            onPress={() => router.push('/guia?tab=google_drive' as any)}
          />
          <SekundoButton
            size="sm"
            variant="secondary"
            icon="shield"
            label="Privilégios"
            onPress={() => setShowPrivilegeModal(true)}
          />
        </>
      }
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.innerColumn}>
          <GoogleDrivePrivateSharePanel
            scheduleRegistry={effectiveScheduleRegistry}
            territoryRegistry={effectiveTerritoryRegistry}
            participants={privilegeRoster}
            onDriveEventsChanged={() => refreshEvents()}
            onOpenPrivilegesForDrive={(driveEventId, driveParticipants) => {
              setActivePrivilegeEventId(driveEventId);
              if (driveParticipants.length > 0) {
                setPrivilegeRoster(driveParticipants);
              }
              setShowPrivilegeModal(true);
            }}
            onWorkspaceHydratedFromDrive={(payload) => {
              if (payload.scheduleRegistry) setSavedScheduleRegistry(payload.scheduleRegistry);
              if (payload.territoryRegistry) setSavedTerritoryRegistry(payload.territoryRegistry);
              if (payload.participants) {
                setPrivilegeRoster(payload.participants);
                if (payload.eventId) setActivePrivilegeEventId(payload.eventId);
              }
              void refreshEvents();
            }}
          />
        </View>
      </ScrollView>

      <PrivilegeMatrixModal
        visible={showPrivilegeModal}
        onClose={() => setShowPrivilegeModal(false)}
        participants={privilegeRoster}
        onChangeParticipants={handleUpdatePrivilegeRoster}
      />
    </SekundoAppShell>
  );
}

const rawStyles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  innerColumn: {
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
    gap: 16,
  },
});
