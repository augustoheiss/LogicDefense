/**
 * Page: share
 *
 * Canonical Private Sharing Hub for Sekundo Sovereign v3.
 * Uses strictly private Google Drive & Google Sheets spaces per Google email
 * (Unidade · Admins · Tesouraria), with zero public links and zero personal finance export.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, View, ActivityIndicator, ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useLocalEvent } from '../hooks/useLocalEvent';
import { useSkeleton } from '../hooks/useSkeleton';
import {
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  ensureParticipantPrivilegeMatrix,
  buildProgramacaoReuniaoRegistry,
  buildTerritoriosS13HistoricalRegistry,
  isSampleTerritorySeedRegistry,
  buildCombinedMultiEngineSkeleton,
  type FlatSkeletonEntry,
  type ParticipantProfile,
} from '@sekundo/core';
import {
  loadSavedPrivilegeParticipants,
  savePrivilegeParticipants,
  loadSavedScheduleRegistry,
  loadSavedTerritoryRegistry,
  collectFullSiteOmniBundleFromStorage,
} from '../storage/omniStorageBridge';
import { PrivilegeMatrixModal } from '../components/PrivilegeMatrixModal';
import { GoogleDrivePrivateSharePanel } from '../components/share/GoogleDrivePrivateSharePanel';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useSekundoTheme } from '../theme/ThemeContext';
import { SekundoAppShell, SekundoButton } from '../components/ui/kit';

export default function ShareEvent() {
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const { id } = useLocalSearchParams();
  const eventId = typeof id === 'string' ? id : '';

  const { events, loading: eventsLoading } = useLocalEvent();
  const matchedEvent = events.find((e) => e.config.id === eventId) || events[0];
  const effectiveEventId = matchedEvent?.config?.id || eventId || 'sekundo-default-event';
  const { loading: skeletonLoading, saveSkeleton } = useSkeleton(effectiveEventId);

  const [savedScheduleRegistry, setSavedScheduleRegistry] = useState<FlatSkeletonEntry[] | null>(
    null
  );
  const [savedTerritoryRegistry, setSavedTerritoryRegistry] = useState<FlatSkeletonEntry[] | null>(
    null
  );
  const [privilegeRoster, setPrivilegeRoster] = useState<ParticipantProfile[]>(() =>
    DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS.map((p, idx) => ensureParticipantPrivilegeMatrix(p, idx))
  );
  const [showPrivilegeModal, setShowPrivilegeModal] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedPrivs, savedSched, savedTerr] = await Promise.all([
          loadSavedPrivilegeParticipants(),
          loadSavedScheduleRegistry(),
          loadSavedTerritoryRegistry(),
        ]);
        if (!active) return;
        if (savedPrivs && savedPrivs.length > 0) {
          setPrivilegeRoster(
            savedPrivs.map((p, idx) => ensureParticipantPrivilegeMatrix(p, idx))
          );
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
  }, []);

  const effectiveScheduleRegistry = useMemo(
    () =>
      savedScheduleRegistry && savedScheduleRegistry.length > 0
        ? savedScheduleRegistry
        : buildProgramacaoReuniaoRegistry(undefined, privilegeRoster),
    [savedScheduleRegistry, privilegeRoster]
  );

  const effectiveTerritoryRegistry = useMemo(
    () =>
      savedTerritoryRegistry && savedTerritoryRegistry.length > 0
        ? savedTerritoryRegistry
        : buildTerritoriosS13HistoricalRegistry(),
    [savedTerritoryRegistry]
  );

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
    const normalized = updated.map((p, idx) => ensureParticipantPrivilegeMatrix(p, idx));
    setPrivilegeRoster(normalized);
    await savePrivilegeParticipants(normalized);
  };

  return (
    <SekundoAppShell
      activeRoute="share"
      title="Google Drive (Privado)"
      subtitle="Planilhas privadas por e-mail Google com sincronia bidirecional (Unidade · Admins · Tesouraria)"
      eventId={effectiveEventId}
      onOpenPrivileges={() => setShowPrivilegeModal(true)}
      headerRight={
        <SekundoButton
          size="sm"
          variant="secondary"
          icon="shield"
          label="Privilégios"
          onPress={() => setShowPrivilegeModal(true)}
        />
      }
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.innerColumn}>
          <GoogleDrivePrivateSharePanel
            scheduleRegistry={effectiveScheduleRegistry}
            territoryRegistry={effectiveTerritoryRegistry}
            participants={privilegeRoster}
            onWorkspaceHydratedFromDrive={(payload) => {
              const nextSched = payload.scheduleRegistry ?? savedScheduleRegistry;
              const nextTerr = payload.territoryRegistry ?? savedTerritoryRegistry;
              if (payload.scheduleRegistry) setSavedScheduleRegistry(payload.scheduleRegistry);
              if (payload.territoryRegistry) setSavedTerritoryRegistry(payload.territoryRegistry);
              if (payload.participants) setPrivilegeRoster(payload.participants);
              if (matchedEvent && (payload.scheduleRegistry || payload.territoryRegistry)) {
                const combined = buildCombinedMultiEngineSkeleton({
                  scheduleRegistry:
                    nextSched && nextSched.length > 0
                      ? nextSched
                      : buildProgramacaoReuniaoRegistry(undefined, privilegeRoster),
                  territoryRegistry:
                    nextTerr && nextTerr.length > 0
                      ? nextTerr
                      : buildTerritoriosS13HistoricalRegistry(),
                });
                void saveSkeleton(combined).catch(() => undefined);
              }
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
