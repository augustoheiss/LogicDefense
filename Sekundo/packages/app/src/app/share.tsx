/**
 * Page: share
 *
 * Admin interface to generate secure URL-safe encrypted tokens.
 * Computes Horizon Window payload, encrypts it using out-of-band passphrase,
 * and provides a copy-ready shareable URL.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, TextInput, Pressable, ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLocalEvent } from '../hooks/useLocalEvent';
import { useSkeleton } from '../hooks/useSkeleton';
import {
  generateToken,
  buildShareURL,
  sanitizePrivilegeRosterForTransport,
  generateSignSeed,
  derivePublicKeyFromSeed,
  signCollabPacket,
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  ensureParticipantPrivilegeMatrix,
  hasActivePrivileges,
  encodeEncryptedCollabPacket,
  buildProgramacaoReuniaoRegistry,
  buildTerritoriosS13HistoricalRegistry,
  isSampleTerritorySeedRegistry,
  buildCombinedMultiEngineSkeleton,
  PROGRAMACAO_UNIT_NAME,
  type FlatSkeletonEntry,
  type ParticipantProfile,
  type EventState,
} from '@sekundo/core';
import {
  loadSavedPrivilegeParticipants,
  savePrivilegeParticipants,
  loadSavedScheduleRegistry,
  loadSavedTerritoryRegistry,
  collectFullSiteOmniBundleFromStorage,
} from '../storage/omniStorageBridge';
import {
  loadPersistedActivityLog,
  recordPersistedActivityEvent,
} from '../storage/activityLogStore';
import { PrivilegeMatrixModal } from '../components/PrivilegeMatrixModal';
import { GoogleDrivePrivateSharePanel } from '../components/share/GoogleDrivePrivateSharePanel';
import { API } from '../config/api';
import * as Clipboard from 'expo-clipboard';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useSekundoTheme } from '../theme/ThemeContext';
import {
  SekundoAppShell,
  SekundoButton,
  SekundoCard,
  SekundoSectionHeader,
  SekundoSegmentedTabs,
  SekundoStatStrip,
} from '../components/ui/kit';

export default function ShareEvent() {
  const router = useRouter();
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const { id } = useLocalSearchParams();
  const eventId = typeof id === 'string' ? id : '';

  const { events, loading: eventsLoading } = useLocalEvent();
  const matchedEvent = events.find((e) => e.config.id === eventId) || events[0];
  const effectiveEventId = matchedEvent?.config?.id || eventId || 'sekundo-default-event';
  const { flatRegistry, loading: skeletonLoading, saveSkeleton } = useSkeleton(effectiveEventId);

  const event: EventState = useMemo(() => {
    if (matchedEvent) return matchedEvent;
    const nowIso = new Date().toISOString();
    return {
      config: {
        id: effectiveEventId,
        name: PROGRAMACAO_UNIT_NAME,
        frequency: 'weekly',
        startDate: nowIso.slice(0, 10),
        skeletonRoots: ['01', '02', '03'],
        autoRollover: true,
        lastRolloverDate: nowIso.slice(0, 10),
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      lifecycle: 'active',
      archive: [],
    };
  }, [matchedEvent, effectiveEventId]);

  const [savedScheduleRegistry, setSavedScheduleRegistry] = useState<FlatSkeletonEntry[] | null>(
    null
  );
  const [savedTerritoryRegistry, setSavedTerritoryRegistry] = useState<FlatSkeletonEntry[] | null>(
    null
  );

  const effectiveRegistry = useMemo(() => {
    if (flatRegistry && flatRegistry.length > 0 && !isSampleTerritorySeedRegistry(flatRegistry)) {
      return flatRegistry;
    }
    return buildCombinedMultiEngineSkeleton({
      scheduleRegistry:
        savedScheduleRegistry && savedScheduleRegistry.length > 0
          ? savedScheduleRegistry
          : buildProgramacaoReuniaoRegistry(undefined, DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS),
      territoryRegistry:
        savedTerritoryRegistry && savedTerritoryRegistry.length > 0
          ? savedTerritoryRegistry
          : flatRegistry && flatRegistry.length > 0
          ? flatRegistry
          : buildTerritoriosS13HistoricalRegistry(),
    });
  }, [flatRegistry, savedScheduleRegistry, savedTerritoryRegistry]);

  const [shareChannel, setShareChannel] = useState<'google_drive' | 'e2ee_room'>('google_drive');
  const [passphrase, setPassphrase] = useState('');
  const [generating, setGenerating] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const governanceStats = useMemo(() => {
    const total = privilegeRoster.length;
    const authorizedViewers = privilegeRoster.filter((p) => hasActivePrivileges(p)).length;
    const adminSealHolders = privilegeRoster.filter(
      (p) => hasActivePrivileges(p) && Boolean(p.hasAdminSeal)
    );
    const hasDefaultAdminPins = adminSealHolders.some((p) => {
      const pin = (p.accessPin || '').trim();
      return !pin || /^10\d{2}$/.test(pin);
    });
    const blockedCount = total - authorizedViewers;
    return {
      total,
      authorizedViewers,
      adminCount: adminSealHolders.length,
      adminNames: adminSealHolders.map((p) => p.name),
      hasDefaultAdminPins,
      blockedCount,
    };
  }, [privilegeRoster]);

  if (eventsLoading || skeletonLoading) {
    return (
      <SekundoAppShell activeRoute="share" title="Compartilhamento Seguro E2EE">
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

  const handleGenerateLink = async () => {
    if (!passphrase.trim()) return;
    if (governanceStats.hasDefaultAdminPins) {
      alert(
        'Por segurança, altere os PINs padrão (1001..1099) dos portadores do 👑 Selo Admin antes de gerar o link compartilhado.'
      );
      setShowPrivilegeModal(true);
      return;
    }
    setGenerating(true);
    setCopied(false);
    try {
      // 1. Create or allocate a room ID for simultaneous Zero-Knowledge sync
      let activeRoomId = `rm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      try {
        const res = await fetch(API.signal.createRoom, { method: 'POST' });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const data = await res.json();
          if (data?.room_id) activeRoomId = data.room_id;
        }
      } catch {
        // Offline / local fallback room ID remains active
      }

      // 2. Record link creation in the immutable Activity Log
      const { updatedLog } = await recordPersistedActivityEvent({
        eventId: effectiveEventId,
        actorId: 'admin-host',
        actorName: 'Coordenador Host',
        actorGroup: 'Administração',
        actorRole: 'ADMIN_SEAL',
        actionType: 'SHARE_LINK_CREATED',
        targetSheet: 'GERAL',
        summary: `Link simultâneo E2EE gerado (Sala ${activeRoomId}) com ${governanceStats.authorizedViewers} credenciados (${governanceStats.adminCount} c/ Selo Admin).`,
      });

      // 3. Generate per-room Ed25519 keypair + sanitized privilege roster (C-03: never leak plaintext accessPin!)
      const roomSignSeed = generateSignSeed();
      const roomVerifyPub = derivePublicKeyFromSeed(roomSignSeed);
      const sanitizedRoster = sanitizePrivilegeRosterForTransport(privilegeRoster) || [];

      const token = await generateToken(event, effectiveRegistry, passphrase, {
        privilegeRoster: sanitizedRoster,
        roomId: activeRoomId,
        verifyPub: roomVerifyPub,
        activityLog: updatedLog,
      });

      // 4. Push initial Ed25519-signed & PIN-redacted SNAPSHOT_SYNC packet to the room (best-effort)
      try {
        const currentLog = await loadPersistedActivityLog(effectiveEventId);
        const signedInitialPacket = signCollabPacket(
          {
            protocol: 'SEKUNDO_COLLAB_v2',
            packetId: `pkt_init_${Date.now().toString(36)}`,
            roomId: activeRoomId,
            eventId: effectiveEventId,
            sentAt: new Date().toISOString(),
            kind: 'SNAPSHOT_SYNC',
            author: {
              peerId: 'admin_host',
              participantId: sanitizedRoster.find((p) => p.hasAdminSeal)?.id || 'p-01',
              fullName: sanitizedRoster.find((p) => p.hasAdminSeal)?.name || 'Coordenador Host',
              groupTag: sanitizedRoster.find((p) => p.hasAdminSeal)?.groupTag || 'Grupo 1',
              role: 'ADMIN_SEAL',
              hasAdminSeal: true,
            },
            skeleton: Object.values(effectiveRegistry),
            privilegeRoster: sanitizedRoster,
            activityEntries: currentLog.slice(-40),
          },
          roomSignSeed
        );
        const cipherPacket = await encodeEncryptedCollabPacket(signedInitialPacket, passphrase);
        await fetch(API.signal.syncPush(activeRoomId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            peer_id: 'admin_host',
            packet_kind: 'SNAPSHOT_SYNC',
            cipher_packet: cipherPacket,
          }),
        });
      } catch {
        // Best-effort initial room push
      }

      // 5. Build the full URL
      const appBaseUrl = PlatformShareUrlBase();
      const fullUrl = buildShareURL(appBaseUrl, token, activeRoomId);

      setRoomId(activeRoomId);
      setShareUrl(fullUrl);
    } catch (err: any) {
      alert('Failed to generate token: ' + err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    await Clipboard.setStringAsync(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <SekundoAppShell
      activeRoute="share"
      title="Compartilhar Espaços Privados"
      subtitle="Google Drive / Planilhas privado por e-mail ou link criptografado E2EE"
      eventId={effectiveEventId}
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
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <View style={{ width: '100%', maxWidth: 880, alignSelf: 'center', gap: 16 }}>
          <SekundoSegmentedTabs
            value={shareChannel}
            onChange={(v) => setShareChannel(v as 'google_drive' | 'e2ee_room')}
            options={[
              { id: 'google_drive', label: 'Google Drive (Privado)' },
              { id: 'e2ee_room', label: 'Link E2EE (Sala)' },
            ]}
          />

          {shareChannel === 'google_drive' ? (
            <GoogleDrivePrivateSharePanel
              scheduleRegistry={
                savedScheduleRegistry && savedScheduleRegistry.length > 0
                  ? savedScheduleRegistry
                  : buildProgramacaoReuniaoRegistry(undefined, privilegeRoster)
              }
              territoryRegistry={
                savedTerritoryRegistry && savedTerritoryRegistry.length > 0
                  ? savedTerritoryRegistry
                  : buildTerritoriosS13HistoricalRegistry()
              }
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
          ) : (
            <>
              <SekundoStatStrip
                items={[
                  { label: 'Selo Admin (Editar/Exportar)', value: governanceStats.adminCount, icon: 'shield', tone: 'amber' },
                  {
                    label: 'Somente Consulta',
                    value: Math.max(0, governanceStats.authorizedViewers - governanceStats.adminCount),
                    icon: 'eye',
                    tone: 'accent',
                  },
                  { label: 'Sem Privilégio (Bloqueados)', value: governanceStats.blockedCount, icon: 'lock', tone: 'danger' },
                ]}
              />

              <SekundoCard style={{ gap: 10 }}>
                <SekundoSectionHeader
                  title="Política Zero-Knowledge + Lista de Privilégios"
                  meta="A senha nunca trafega na URL; pessoas não cadastradas são bloqueadas localmente"
                />
                <Text style={{ color: c.inkSecondary, fontSize: 13, lineHeight: 19 }}>
                  Ao abrir o link, cada pessoa confirma no primeiro acesso seu Nome Completo, Grupo e PIN. Somente quem possuir o Selo Admin pode editar e exportar planilhas.
                </Text>
                {governanceStats.adminNames.length > 0 ? (
                  <Text style={{ color: c.accent, fontSize: 12, fontWeight: '600' }}>
                    Admins ativos: {governanceStats.adminNames.join(' · ')}
                  </Text>
                ) : null}
              </SekundoCard>

              <SekundoCard style={{ gap: 14 }}>
                {!shareUrl ? (
                  <View style={{ gap: 12 }}>
                    <SekundoSectionHeader
                      title="Senha de criptografia E2EE da sala"
                      meta="Deriva a chave AES-256-GCM local para o link e sincronização simultânea"
                    />
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                      ]}
                      secureTextEntry
                      value={passphrase}
                      onChangeText={setPassphrase}
                      placeholder="ex: sekundo-sala-segura-2026"
                      placeholderTextColor={c.inkMuted}
                    />
                    <SekundoButton
                      size="md"
                      variant="primary"
                      icon="lock"
                      label={generating ? 'Criptografando...' : 'Gerar Link'}
                      disabled={!passphrase.trim() || generating}
                      onPress={handleGenerateLink}
                    />
                  </View>
                ) : (
                  <View style={{ gap: 12 }}>
                    <SekundoSectionHeader
                      title="Link compartilhável pronto"
                      meta={roomId ? `Sala simultânea: ${roomId}` : 'Link E2EE gerado'}
                    />
                    <View style={styles.urlDisplay}>
                      <Text style={styles.urlText} numberOfLines={3}>
                        {shareUrl}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                      <SekundoButton
                        size="md"
                        variant="primary"
                        icon={copied ? 'check' : 'copy'}
                        label={copied ? 'Copiado' : 'Copiar'}
                        onPress={handleCopy}
                      />
                      <SekundoButton
                        size="md"
                        variant="secondary"
                        icon="key"
                        label="Nova Senha"
                        onPress={() => setShareUrl(null)}
                      />
                    </View>
                  </View>
                )}
              </SekundoCard>
            </>
          )}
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

function PlatformShareUrlBase(): string {
  if (typeof window !== 'undefined' && window.location) {
    const basePath = window.location.pathname.startsWith('/laboratorio/sekundo')
      ? '/laboratorio/sekundo'
      : '';
    return `${window.location.protocol}//${window.location.host}${basePath}`;
  }
  return 'https://heisslab.com.br/laboratorio/sekundo';
}

const rawStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#12151C',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#12151C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  header: {
    marginBottom: 24,
  },
  backBtn: {
    marginBottom: 12,
    alignSelf: 'flex-start',
  },
  backBtnText: {
    color: '#8A94A6',
    fontSize: 14,
    fontWeight: '500',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    color: '#6F7E94',
    fontSize: 13,
    marginTop: 4,
  },
  alertBox: {
    backgroundColor: 'rgba(255, 184, 0, 0.03)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 0, 0.15)',
    padding: 16,
    marginBottom: 24,
  },
  alertTitle: {
    color: '#FFB800',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  alertText: {
    color: '#A9B4C5',
    fontSize: 12,
    lineHeight: 18,
  },
  governanceBox: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 14,
    marginBottom: 20,
    gap: 10,
  },
  governanceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  governanceTitle: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  managePrivBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#60A5FA',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  managePrivBtnText: {
    color: '#BAE6FD',
    fontSize: 11,
    fontWeight: '700',
  },
  governanceStatsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statBadge: {
    flex: 1,
    backgroundColor: '#090D16',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 8,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 14,
    fontWeight: '800',
  },
  statLabel: {
    color: '#94A3B8',
    fontSize: 9.5,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
  },
  adminListHint: {
    color: '#FDE68A',
    fontSize: 11,
    fontWeight: '600',
  },
  form: {
    width: '100%',
  },
  label: {
    color: '#8A94A6',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 8,
  },
  input: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    color: '#FFFFFF',
    padding: 14,
    fontSize: 16,
  },
  inputSub: {
    color: '#4F5E74',
    fontSize: 12,
    marginTop: 8,
    lineHeight: 16,
    marginBottom: 20,
  },
  primaryBtn: {
    backgroundColor: '#FFB800',
    borderRadius: 8,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  primaryBtnText: {
    color: '#12151C',
    fontWeight: '700',
    fontSize: 16,
  },
  resultContainer: {
    width: '100%',
  },
  urlDisplay: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 16,
    marginBottom: 20,
  },
  urlText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: 'monospace',
    lineHeight: 20,
  },
  resultActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  copyBtn: {
    flex: 1.5,
    backgroundColor: '#FFB800',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginRight: 10,
  },
  copyBtnText: {
    color: '#12151C',
    fontWeight: '700',
    fontSize: 14,
  },
  resetBtn: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  resetBtnText: {
    color: '#A9B4C5',
    fontWeight: '600',
    fontSize: 14,
  },
});
