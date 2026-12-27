/**
 * Page: /drive — Private Google Drive Reader & Admin Viewer (Phase D4)
 *
 * Security model:
 * - Mandatory Google OAuth login by authorized email (ZERO public links!).
 * - Queries live Drive permission (`capabilities.canEdit`):
 *     * `reader` -> Clean Read-Only view of Schedules & Territories + PDF/Maps/Search (zero edit controls)
 *     * `admin`  -> Full preview + 1-click Import to Local Workspace, Bidirectional Sync, Open in Sheets & Manage Access
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, TextInput, ScrollView, Linking, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  buildGoogleMapsSearchUrl,
  type SekundoSpaceId,
} from '@sekundo/core';
import {
  getConfiguredGoogleClientId,
  saveLocalGoogleClientId,
  getConfiguredGooglePickerApiKey,
  extractGoogleCloudProjectNumberFromClientId,
  getActiveGoogleDriveSession,
  getRememberedGoogleAccount,
  restorePersistedGoogleDriveSession,
  signInWithGoogleDrive,
  signOutGoogleDriveSession,
  type GoogleDriveDiscoveryMode,
  type GoogleDriveSession,
  type RememberedGoogleAccount,
} from '../sync/googleDriveAuth';
import {
  assertSafeGoogleDriveUrl,
  pullSpaceFromDrive,
  openGoogleDriveMultiSpreadsheetPicker,
  extractDriveFileIdFromInput,
  saveDriveSpaceBinding,
  type DrivePullResult,
  type DriveSpaceBinding,
} from '../sync/googleDriveSheetsAdapter';
import {
  approveHostByEmail,
  buildDriveEventId,
  loadApprovedHostDigests,
  upsertDriveLinkedEventFromDecoded,
} from '../sync/driveWorkspaceStore';
import { DriveFolderHealthPanel } from '../components/share/DriveFolderHealthPanel';
import { useSekundoTheme } from '../theme/ThemeContext';
import {
  SekundoAppShell,
  SekundoBadge,
  SekundoButton,
  SekundoCard,
  SekundoSectionHeader,
  SekundoSegmentedTabs,
  SekundoStatStrip,
} from '../components/ui/kit';

export default function PrivateDriveViewerScreen() {
  const router = useRouter();
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const params = useLocalSearchParams<{ fileId?: string; space?: string }>();

  const initialFileId = extractDriveFileIdFromInput(String(params.fileId || ''));
  const [fileId, setFileId] = useState<string>(initialFileId);
  const [fileIdInput, setFileIdInput] = useState<string>(initialFileId);
  const [clientId, setClientId] = useState<string>(() => getConfiguredGoogleClientId());
  const [clientIdDraft, setClientIdDraft] = useState<string>(() => getConfiguredGoogleClientId());
  const [session, setSession] = useState<GoogleDriveSession | null>(() => getActiveGoogleDriveSession());
  const [rememberedAccount, setRememberedAccount] = useState<RememberedGoogleAccount | null>(() =>
    getRememberedGoogleAccount()
  );
  const [restoringSession, setRestoringSession] = useState<boolean>(true);

  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pullResult, setPullResult] = useState<DrivePullResult | null>(null);
  const [activeTab, setActiveTab] = useState<'schedules' | 'territories' | 'privileges' | 'finance' | 'extra'>('schedules');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const loadRemoteFile = useCallback(
    async (tok: string, targetFileId: string, opts?: { autoShiftHeaders?: boolean }) => {
      if (!targetFileId) return;
      try {
        setLoading(true);
        setErrorMsg(null);
        const approvedDigests = loadApprovedHostDigests(session?.email).map((h) => h.hostDigest);
        const res = await pullSpaceFromDrive(tok, targetFileId, {
          autoShiftHeaders: opts?.autoShiftHeaders,
          trustedHostDigests: approvedDigests,
          enforceHostQuarantine: true,
        });
        setPullResult(res);
        if (res.decoded.scheduleRegistry.length > 0) {
          setActiveTab('schedules');
        } else if (res.decoded.territoryRegistry.length > 0) {
          setActiveTab('territories');
        } else if (res.decoded.participants.length > 0) {
          setActiveTab('privileges');
        } else if ((res.decoded.financeRows?.length || 0) > 0) {
          setActiveTab('finance');
        } else if ((res.decoded.extraEngineTabs?.length || 0) > 0) {
          setActiveTab('extra');
        }
      } catch (err: any) {
        setPullResult(null);
        setErrorMsg(
          err?.message ||
            'Acesso negado. Confirme se seu e-mail Google foi autorizado pelo Administrador.'
        );
      } finally {
        setLoading(false);
      }
    },
    [session?.email]
  );

  // Restore persistent encrypted Google session on mount (survives F5 & PC reboot!)
  useEffect(() => {
    let active = true;
    restorePersistedGoogleDriveSession()
      .then(({ session: restored, remembered }) => {
        if (!active) return;
        if (restored) setSession(restored);
        if (remembered) setRememberedAccount(remembered);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setRestoringSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (session?.accessToken && fileId) {
      loadRemoteFile(session.accessToken, fileId);
    }
  }, [session?.accessToken, fileId, loadRemoteFile]);

  const handleGoogleLogin = async (
    forceSwitch = false,
    discoveryModeOverride?: GoogleDriveDiscoveryMode
  ) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const next = await signInWithGoogleDrive({
        clientIdOverride: clientId,
        forceSelectAccount: forceSwitch,
        discoveryModeOverride,
      });
      setSession(next);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível concluir o login Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenPickerForShared = async () => {
    if (!session) return;
    try {
      setLoading(true);
      setErrorMsg(null);
      const pickedList = await openGoogleDriveMultiSpreadsheetPicker({
        accessToken: session.accessToken,
        apiKey: getConfiguredGooglePickerApiKey(),
        appId: extractGoogleCloudProjectNumberFromClientId(clientId),
        multiSelect: true,
      });
      if (pickedList.length > 0) {
        // Load first selected sheet into viewer and auto-import any additional selected sheets!
        const first = pickedList[0];
        setFileId(first.fileId);
        setFileIdInput(first.fileId);
        await loadRemoteFile(session.accessToken, first.fileId);
        if (pickedList.length > 1) {
          let extraImported = 0;
          for (const item of pickedList.slice(1)) {
            try {
              const pulled = await pullSpaceFromDrive(session.accessToken, item.fileId);
              const spaceId: SekundoSpaceId = pulled.decoded.spaceId || 'unit_operations';
              const inferredMods =
                pulled.decoded.modules.length > 0
                  ? pulled.decoded.modules
                  : spaceId === 'unit_finance'
                    ? (['unit_finance'] as any)
                    : spaceId === 'admin_governance'
                      ? (['privilege_matrix'] as any)
                      : (['schedules', 'territories', 'territory_cycles'] as any);
              const b: DriveSpaceBinding = {
                spaceId,
                fileId: pulled.meta.fileId,
                title: pulled.meta.name,
                webViewLink: pulled.meta.webViewLink,
                modules: inferredMods,
                role: pulled.effectiveRole,
                canShare: pulled.meta.canShare,
                lastRevisionId: pulled.meta.headRevisionId,
                lastSyncedAtIso: new Date().toISOString(),
                lastSyncedByEmail: session.email,
              };
              await upsertDriveLinkedEventFromDecoded({
                binding: b,
                role: pulled.effectiveRole,
                scheduleRegistry: pulled.decoded.scheduleRegistry,
                territoryRegistry: pulled.decoded.territoryRegistry,
                participants: pulled.effectiveRole === 'admin' ? pulled.decoded.participants : [],
                detectedEngines: pulled.decoded.detectedEngines,
                extraEngineEntries: (pulled.decoded.extraEngineTabs || []).flatMap((t) => t.entries),
              });
              extraImported++;
            } catch {
              // continue batch
            }
          }
          if (extraImported > 0) {
            setStatusMsg(`✅ ${extraImported + 1} planilhas selecionadas e classificadas automaticamente no Sekundo!`);
          }
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível abrir o Google Picker.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadIntoWorkspace = async (): Promise<boolean> => {
    if (!pullResult || !session) return false;
    if (pullResult.diagnosis.status === 'quarantined') {
      setErrorMsg('Esta planilha está em quarentena anti-phishing. Aprove o anfitrião antes de carregar.');
      return false;
    }
    try {
      setLoading(true);
      const { decoded, meta } = pullResult;
      const spaceId: SekundoSpaceId =
        decoded.spaceId || (params.space as SekundoSpaceId) || 'unit_operations';
      const defaultModulesBySpace =
        spaceId === 'unit_finance'
          ? (['unit_finance'] as any)
          : spaceId === 'admin_governance'
            ? (['privilege_matrix'] as any)
            : (['schedules', 'territories', 'territory_cycles'] as any);
      const binding: DriveSpaceBinding = {
        spaceId,
        fileId: meta.fileId,
        title: meta.name,
        webViewLink: meta.webViewLink,
        modules: decoded.modules.length > 0 ? decoded.modules : defaultModulesBySpace,
        role: pullResult.effectiveRole,
        canShare: meta.canShare,
        lastRevisionId: meta.headRevisionId,
        lastSyncedAtIso: new Date().toISOString(),
        lastSyncedByEmail: session.email,
      };
      await upsertDriveLinkedEventFromDecoded({
        binding,
        role: pullResult.effectiveRole,
        scheduleRegistry: decoded.scheduleRegistry,
        territoryRegistry: decoded.territoryRegistry,
        participants: pullResult.effectiveRole === 'admin' ? decoded.participants : [],
        detectedEngines: decoded.detectedEngines,
        extraEngineEntries: (decoded.extraEngineTabs || []).flatMap((t) => t.entries),
      });
      saveDriveSpaceBinding(binding);
      const enginesSummary = (decoded.detectedEngines || []).join(', ');
      setStatusMsg(
        pullResult.effectiveRole === 'admin'
          ? `Base "${meta.name}" importada separadamente (Modo Admin${enginesSummary ? ` · Engines: ${enginesSummary}` : ''}). Suas planilhas locais do PC continuam intactas!`
          : `Base "${meta.name}" importada para consulta rápida (Modo Leitor${enginesSummary ? ` · Engines: ${enginesSummary}` : ''}).`
      );
      return true;
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao salvar no workspace local.');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const importedDriveEventId = pullResult
    ? buildDriveEventId(
        pullResult.decoded.spaceId || (params.space as SekundoSpaceId) || 'unit_operations',
        pullResult.meta.fileId
      )
    : '';

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSchedules = useMemo(() => {
    const list = pullResult?.decoded.scheduleRegistry || [];
    if (!normalizedQuery) return list;
    return list.filter((n) => {
      const m = (n.meta || {}) as Record<string, any>;
      const hay = `${n.label} ${m.assignedTo || ''} ${m.assistantTo || ''} ${m.sessionDate || ''}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [pullResult, normalizedQuery]);

  const filteredTerritories = useMemo(() => {
    const list = pullResult?.decoded.territoryRegistry || [];
    if (!normalizedQuery) return list;
    return list.filter((n) => {
      const m = (n.meta || {}) as Record<string, any>;
      const hay = `${n.label} ${m.territory_number || ''} ${m.locality || ''} ${m.line || ''} ${m.dispatch_hub || ''}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [pullResult, normalizedQuery]);

  return (
    <SekundoAppShell
      activeRoute="share"
      title={pullResult?.meta.name || 'Espaço Privado — Google Drive'}
      subtitle={
        pullResult
          ? pullResult.effectiveRole === 'admin'
            ? `Admin (Editor) · ${session?.email || ''}`
            : `Leitor (Somente Consulta) · ${session?.email || ''}`
          : 'Acesso restrito por login Google autorizado'
      }
      toastMessage={statusMsg}
      headerRight={
        pullResult ? (
          <>
            <SekundoBadge
              label={pullResult.effectiveRole === 'admin' ? 'Admin' : 'Leitor'}
              tone={pullResult.effectiveRole === 'admin' ? 'accent' : 'emerald'}
            />
            <SekundoButton
              size="sm"
              variant="secondary"
              icon="sync"
              label="Atualizar"
              onPress={() => session && loadRemoteFile(session.accessToken, pullResult.meta.fileId)}
              disabled={loading}
            />
            {pullResult.effectiveRole === 'admin' && (
              <SekundoButton
                size="sm"
                variant="secondary"
                icon="externalLink"
                label="Planilhas"
                onPress={() => {
                  try {
                    const safe = assertSafeGoogleDriveUrl(pullResult.meta.webViewLink);
                    Linking.openURL(safe);
                  } catch (err: any) {
                    setErrorMsg(err?.message || 'URL externa bloqueada.');
                  }
                }}
              />
            )}
          </>
        ) : undefined
      }
    >
      <ScrollView contentContainerStyle={styles.scrollBody}>
        <View style={styles.container}>
          {/* Step 1: Mandatory Private Google Login */}
          {!session ? (
            <SekundoCard style={styles.card}>
              <SekundoSectionHeader
                title="Acesso Privado — Login Google Obrigatório"
                meta="Esta planilha não é pública. Apenas e-mails autorizados pelo Administrador conseguem visualizar ou editar."
              />
              {!clientId && (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.bodyText, { color: c.inkSecondary }]}>
                    Informe o Google Client ID da sua organização (.apps.googleusercontent.com):
                  </Text>
                  <View style={styles.inlineRow}>
                    <TextInput
                      value={clientIdDraft}
                      onChangeText={setClientIdDraft}
                      placeholder="xxxx.apps.googleusercontent.com"
                      placeholderTextColor={c.inkMuted}
                      style={[
                        styles.input,
                        { flex: 1, backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                      ]}
                    />
                    <SekundoButton
                      size="sm"
                      variant="primary"
                      icon="check"
                      label="Salvar"
                      onPress={() => {
                        saveLocalGoogleClientId(clientIdDraft.trim());
                        setClientId(clientIdDraft.trim());
                      }}
                    />
                  </View>
                </View>
              )}
              <View style={styles.inlineRow}>
                {rememberedAccount && !restoringSession && (
                  <Text style={[styles.bodyText, { color: c.emerald, fontWeight: '700', width: '100%' }]}>
                    ● Conta salva neste dispositivo: {rememberedAccount.email} ({rememberedAccount.name}) — clique para renovar o token Google em 1 segundo.
                  </Text>
                )}
                <SekundoButton
                  size="md"
                  variant="primary"
                  icon="lock"
                  label={
                    restoringSession
                      ? 'Restaurando sessão salva...'
                      : loading
                        ? 'Autenticando...'
                        : rememberedAccount
                          ? `Continuar como ${rememberedAccount.email}`
                          : 'Entrar com Google'
                  }
                  onPress={() => handleGoogleLogin(false)}
                  disabled={loading || restoringSession || !clientId}
                />
                {rememberedAccount && (
                  <>
                    <SekundoButton
                      size="md"
                      variant="secondary"
                      icon="swap"
                      label="Trocar Conta"
                      onPress={() => handleGoogleLogin(true)}
                      disabled={loading}
                    />
                    <SekundoButton
                      size="md"
                      variant="ghost"
                      icon="close"
                      label="Esquecer Login"
                      onPress={() => {
                        signOutGoogleDriveSession();
                        setSession(null);
                        setRememberedAccount(null);
                      }}
                    />
                  </>
                )}
              </View>
            </SekundoCard>
          ) : (
            <>
              <DriveFolderHealthPanel
                session={session}
                onRequestReauthForMode={async (mode) => {
                  await handleGoogleLogin(false, mode);
                }}
                onSelectPulledSpreadsheet={(pulled) => {
                  setPullResult(pulled);
                  setFileId(pulled.meta.fileId);
                  setFileIdInput(pulled.meta.fileId);
                }}
                onStatusMessage={(msg) => setStatusMsg(msg)}
              />

              {!fileId && (
                <SekundoCard style={styles.card}>
                  <SekundoSectionHeader
                    title="Abrir Planilha por Link ou ID (Opcional)"
                    meta={`Conectado como ${session.email} — você também pode abrir diretamente qualquer planilha privada pelo link.`}
                  />
                  <View style={styles.inlineRow}>
                    <TextInput
                      value={fileIdInput}
                      onChangeText={setFileIdInput}
                      placeholder="Cole o link da planilha Google ou o link Sekundo..."
                      placeholderTextColor={c.inkMuted}
                      style={[
                        styles.input,
                        { flex: 1, backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                      ]}
                    />
                    <SekundoButton
                      size="sm"
                      variant="primary"
                      icon="search"
                      label="Abrir"
                      onPress={() => {
                        const parsed = extractDriveFileIdFromInput(fileIdInput);
                        if (parsed) setFileId(parsed);
                        else setErrorMsg('Link ou ID de planilha inválido.');
                      }}
                    />
                    <SekundoButton
                      size="sm"
                      variant="secondary"
                      icon="folder"
                      label="Picker"
                      onPress={handleOpenPickerForShared}
                      disabled={loading}
                    />
                  </View>
                </SekundoCard>
              )}
            </>
          )}

          {errorMsg && (
            <SekundoCard style={{ gap: 12, borderColor: c.danger, backgroundColor: c.dangerSoft }}>
              <Text style={{ color: c.danger, fontSize: 13, fontWeight: '700' }}>{errorMsg}</Text>
              {session && (
                <View style={styles.inlineRow}>
                  <SekundoButton
                    size="sm"
                    variant="primary"
                    icon="folder"
                    label="Escolher no Drive (Picker)"
                    onPress={handleOpenPickerForShared}
                    disabled={loading}
                  />
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="swap"
                    label="Trocar Conta"
                    onPress={() => handleGoogleLogin(true)}
                  />
                  <SekundoButton
                    size="sm"
                    variant="ghost"
                    icon="close"
                    label="Sair"
                    onPress={() => {
                      signOutGoogleDriveSession();
                      setSession(null);
                      setPullResult(null);
                    }}
                  />
                </View>
              )}
            </SekundoCard>
          )}

          {/* Quarantined Third-Party File Gate (HIGH-02: never render or import until host approved) */}
          {pullResult && pullResult.diagnosis.status === 'quarantined' && (
            <View testID="drive-opened-file-quarantine-gate">
              <SekundoCard
                style={{ gap: 12, borderColor: c.amber, backgroundColor: c.amberSoft }}
              >
                <SekundoSectionHeader
                  title="🔒 Planilha em Quarentena Anti-Phishing"
                  meta={pullResult.diagnosis.summaryPtBr}
                />
                <Text style={[styles.bodyText, { color: c.inkPrimary }]}>
                  Arquivo: <Text style={{ fontWeight: '800' }}>{pullResult.meta.name}</Text>
                  {'\n'}
                  Proprietário verificado pelo Google:{' '}
                  <Text style={{ fontWeight: '800' }}>
                    {pullResult.meta.ownerEmail || 'Proprietário oculto / Drive Compartilhado'}
                  </Text>
                </Text>
                {pullResult.meta.ownerEmail && session && (
                  <View style={styles.inlineRow}>
                    <SekundoButton
                      size="sm"
                      variant="primary"
                      icon="check"
                      label={`Confiar em ${pullResult.meta.ownerEmail} e Abrir`}
                      onPress={async () => {
                        approveHostByEmail(session.email, pullResult.meta.ownerEmail!);
                        await loadRemoteFile(session.accessToken, pullResult.meta.fileId);
                      }}
                      disabled={loading}
                    />
                  </View>
                )}
              </SekundoCard>
            </View>
          )}

          {/* Loaded Authorized Data */}
          {pullResult && pullResult.diagnosis.status !== 'quarantined' && (
            <>
              <SekundoStatStrip
                items={[
                  {
                    label: 'Papel Autorizado',
                    value: pullResult.effectiveRole === 'admin' ? 'Admin' : 'Leitor',
                    icon: pullResult.effectiveRole === 'admin' ? 'shield' : 'eye',
                    tone: pullResult.effectiveRole === 'admin' ? 'accent' : 'emerald',
                  },
                  {
                    label: 'Itens de Agenda',
                    value: pullResult.decoded.scheduleRegistry.length,
                    icon: 'calendar',
                    tone: 'accent',
                  },
                  {
                    label: 'Registros GIS',
                    value: pullResult.decoded.territoryRegistry.length,
                    icon: 'map',
                    tone: 'emerald',
                  },
                ]}
              />

              {/* Live Spreadsheet Diagnostics Banner (if warnings/errors detected on opened file) */}
              {pullResult.diagnosis && pullResult.diagnosis.status !== 'ok' && (
                <View testID="drive-opened-file-diagnosis-card">
                  <SekundoCard
                    style={{
                      gap: 8,
                      borderColor: pullResult.diagnosis.status === 'error' ? c.danger : c.amber,
                      backgroundColor:
                        pullResult.diagnosis.status === 'error' ? c.dangerSoft : c.amberSoft,
                    }}
                  >
                    <View style={styles.inlineRow}>
                      <Text
                        style={{
                          color: pullResult.diagnosis.status === 'error' ? c.danger : c.inkPrimary,
                          fontSize: 13,
                          fontWeight: '800',
                          flex: 1,
                        }}
                      >
                        {pullResult.diagnosis.status === 'error'
                          ? '🔴 Diagnóstico de Leitura da Planilha'
                          : '🟡 Avisos Encontrados na Planilha'}
                      </Text>
                      {pullResult.diagnosis.canAutoShiftHeaders && session && (
                        <SekundoButton
                          size="sm"
                          variant="primary"
                          icon="sparkles"
                          label="Auto-ajustar Cabeçalhos"
                          onPress={() =>
                            loadRemoteFile(session.accessToken, pullResult.meta.fileId, {
                              autoShiftHeaders: true,
                            })
                          }
                        />
                      )}
                    </View>
                    {pullResult.diagnosis.issues.slice(0, 6).map((iss, idx) => (
                      <Text key={`${iss.code}-${idx}`} style={[styles.rowSub, { color: c.inkPrimary }]}>
                        • [{iss.code}] {iss.titlePtBr}: {iss.messagePtBr} — 💡 {iss.howToFixPtBr}
                      </Text>
                    ))}
                  </SekundoCard>
                </View>
              )}

              {/* Detected Engines Strip */}
              {(pullResult.decoded.detectedEngines?.length || 0) > 0 && (
                <View style={styles.inlineRow}>
                  <Text style={[styles.rowSub, { color: c.inkSecondary, fontWeight: '700' }]}>
                    Engines auto-detectadas:
                  </Text>
                  {(pullResult.decoded.detectedEngines || []).map((eng) => (
                    <SekundoBadge key={eng} label={eng} tone="accent" />
                  ))}
                </View>
              )}

              {/* Action Strip (dynamic by auto-detected engines!) */}
              <View style={styles.inlineRow}>
                <SekundoButton
                  size="sm"
                  variant="primary"
                  icon="download"
                  label="Carregar"
                  onPress={handleLoadIntoWorkspace}
                  disabled={loading}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="home"
                  label="Hoje"
                  onPress={async () => {
                    const ok = await handleLoadIntoWorkspace();
                    if (ok) {
                      router.push(
                        `/hoje${importedDriveEventId ? `?id=${encodeURIComponent(importedDriveEventId)}` : ''}` as any
                      );
                    }
                  }}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="calendar"
                  label="Escalas"
                  onPress={async () => {
                    const ok = await handleLoadIntoWorkspace();
                    if (ok) {
                      router.push(
                        `/schedule-hub${importedDriveEventId ? `?id=${encodeURIComponent(importedDriveEventId)}` : ''}` as any
                      );
                    }
                  }}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="map"
                  label="Mapa"
                  onPress={async () => {
                    const ok = await handleLoadIntoWorkspace();
                    if (ok) {
                      router.push(
                        `/territory-map${importedDriveEventId ? `?id=${encodeURIComponent(importedDriveEventId)}` : ''}` as any
                      );
                    }
                  }}
                />
                {pullResult.decoded.detectedEngines?.includes('incident_command') && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="shield"
                    label="ICS"
                    onPress={async () => {
                      const ok = await handleLoadIntoWorkspace();
                      if (ok && importedDriveEventId) {
                        router.push(`/ics-command?id=${encodeURIComponent(importedDriveEventId)}` as any);
                      }
                    }}
                  />
                )}
                {pullResult.decoded.detectedEngines?.includes('live_production_ros') && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="play"
                    label="Régie"
                    onPress={async () => {
                      const ok = await handleLoadIntoWorkspace();
                      if (ok && importedDriveEventId) {
                        router.push(`/run-of-show?id=${encodeURIComponent(importedDriveEventId)}` as any);
                      }
                    }}
                  />
                )}
                {pullResult.decoded.detectedEngines?.includes('tournament_pairings') && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="layers"
                    label="Torneio"
                    onPress={async () => {
                      const ok = await handleLoadIntoWorkspace();
                      if (ok && importedDriveEventId) {
                        router.push(`/tournament-bracket?id=${encodeURIComponent(importedDriveEventId)}` as any);
                      }
                    }}
                  />
                )}
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="fileText"
                  label="PDF"
                  onPress={async () => {
                    const ok = await handleLoadIntoWorkspace();
                    if (ok) {
                      router.push(
                        `/pdf-forms${importedDriveEventId ? `?id=${encodeURIComponent(importedDriveEventId)}` : ''}` as any
                      );
                    }
                  }}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="layers"
                  label="Árvore"
                  onPress={async () => {
                    const ok = await handleLoadIntoWorkspace();
                    if (ok && importedDriveEventId) {
                      router.push(`/skeleton-editor?id=${encodeURIComponent(importedDriveEventId)}` as any);
                    }
                  }}
                />
                {pullResult.effectiveRole === 'admin' && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="share"
                    label="Drive"
                    onPress={() =>
                      router.push(
                        `/share${importedDriveEventId ? `?id=${encodeURIComponent(importedDriveEventId)}` : ''}` as any
                      )
                    }
                  />
                )}
              </View>

              {/* Tabbed Preview + Search */}
              <SekundoCard style={styles.card}>
                <View style={styles.inlineRow}>
                  <SekundoSegmentedTabs
                    value={activeTab}
                    onChange={(t) =>
                      setActiveTab(t as 'schedules' | 'territories' | 'privileges' | 'finance' | 'extra')
                    }
                    options={[
                      {
                        id: 'schedules',
                        label: 'Escalas',
                        count: pullResult.decoded.scheduleRegistry.length,
                      },
                      {
                        id: 'territories',
                        label: 'Territórios',
                        count: pullResult.decoded.territoryRegistry.length,
                      },
                      ...(pullResult.decoded.participants.length > 0
                        ? [
                            {
                              id: 'privileges',
                              label: 'Privilégios',
                              count: pullResult.decoded.participants.length,
                            },
                          ]
                        : []),
                      ...((pullResult.decoded.financeRows?.length || 0) > 0
                        ? [
                            {
                              id: 'finance',
                              label: 'Financeiro',
                              count: pullResult.decoded.financeRows?.length || 0,
                            },
                          ]
                        : []),
                      ...((pullResult.decoded.extraEngineTabs?.length || 0) > 0
                        ? [
                            {
                              id: 'extra',
                              label: 'Outras Engines',
                              count: pullResult.decoded.extraEngineTabs?.length || 0,
                            },
                          ]
                        : []),
                    ]}
                  />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Buscar seu nome, setor ou rua..."
                    placeholderTextColor={c.inkMuted}
                    style={[
                      styles.input,
                      { flex: 1, minWidth: 200, backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                    ]}
                  />
                </View>

                {activeTab === 'schedules' ? (
                  <View style={{ gap: 6 }}>
                    {filteredSchedules.slice(0, 80).map((item) => {
                      const m = (item.meta || {}) as Record<string, any>;
                      const isHeader = item.type === 'header';
                      return (
                        <View
                          key={item.key}
                          style={[
                            styles.dataRow,
                            {
                              backgroundColor: isHeader ? c.accentSoft : c.surfaceMuted,
                              borderColor: isHeader ? c.accent : c.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>
                              {item.label}
                            </Text>
                            {!isHeader && (
                              <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                                {m.assignedTo || 'A designar'}
                                {m.assistantTo ? ` · Apoio: ${m.assistantTo}` : ''}
                                {m.sessionDate ? ` · ${m.sessionDate}` : ''}
                              </Text>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : activeTab === 'privileges' ? (
                  <View style={{ gap: 6 }}>
                    {pullResult.decoded.participants.slice(0, 80).map((p) => (
                      <View
                        key={p.id}
                        style={[
                          styles.dataRow,
                          { backgroundColor: c.surfaceMuted, borderColor: c.border },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>{p.name}</Text>
                          <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                            {p.groupTag || 'Grupo 1'} · {p.roleTier || 'operador_base'}
                            {p.phone ? ` · ${p.phone}` : ''}
                          </Text>
                        </View>
                        <SekundoBadge label={p.active === false ? 'Inativo' : 'Ativo'} tone={p.active === false ? 'amber' : 'emerald'} />
                      </View>
                    ))}
                  </View>
                ) : activeTab === 'finance' ? (
                  <View style={{ gap: 6 }}>
                    {(pullResult.decoded.financeRows || []).slice(0, 80).map((f) => (
                      <View
                        key={f.id}
                        style={[
                          styles.dataRow,
                          { backgroundColor: c.surfaceMuted, borderColor: c.border },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>{f.description}</Text>
                          <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                            {f.date} · {f.category} · {f.entryType}
                          </Text>
                        </View>
                        <SekundoBadge label={`R$ ${f.amount.toFixed(2)}`} tone={f.entryType === 'income' || f.entryType === 'revenue' ? 'emerald' : 'amber'} />
                      </View>
                    ))}
                  </View>
                ) : activeTab === 'extra' ? (
                  <View style={{ gap: 10 }}>
                    {(pullResult.decoded.extraEngineTabs || []).map((tab) => (
                      <View
                        key={tab.tabTitle}
                        style={[
                          styles.dataRow,
                          { backgroundColor: c.surfaceMuted, borderColor: c.border, flexDirection: 'column', alignItems: 'stretch', gap: 6 },
                        ]}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>
                            Aba "{tab.tabTitle}" ({tab.rowCount} linhas)
                          </Text>
                          <SekundoBadge label={`${tab.classification.primaryEngine} (${tab.classification.confidence}%)`} tone="accent" />
                        </View>
                        <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                          {tab.classification.reasons.join(' · ')}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={{ gap: 6 }}>
                    {filteredTerritories.slice(0, 80).map((item) => {
                      const m = (item.meta || {}) as Record<string, any>;
                      const isHeader = item.type === 'header';
                      const hasGps = Number.isFinite(Number(m.lat)) && Number.isFinite(Number(m.lng));
                      return (
                        <View
                          key={item.key}
                          style={[
                            styles.dataRow,
                            {
                              backgroundColor: isHeader ? c.accentSoft : c.surfaceMuted,
                              borderColor: isHeader ? c.accent : c.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>
                              {item.label}
                            </Text>
                            <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                              {m.territory_number || ''}
                              {m.dispatch_hub ? ` · Ponto: ${m.dispatch_hub}` : ''}
                              {m.line2 ? ` · ${m.line2}` : ''}
                            </Text>
                          </View>
                          {!isHeader && hasGps && (
                            <SekundoButton
                              size="sm"
                              variant="ghost"
                              icon="compass"
                              label="Mapa"
                              onPress={() =>
                                Linking.openURL(
                                  buildGoogleMapsSearchUrl({
                                    lat: Number(m.lat),
                                    lng: Number(m.lng),
                                    street: m.line,
                                  })
                                )
                              }
                            />
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
              </SekundoCard>
            </>
          )}
        </View>
      </ScrollView>
    </SekundoAppShell>
  );
}

const styles = StyleSheet.create({
  scrollBody: {
    padding: 20,
    paddingBottom: 40,
  },
  container: {
    width: '100%',
    maxWidth: 920,
    alignSelf: 'center',
    gap: 14,
  },
  card: {
    gap: 12,
  },
  bodyText: {
    fontSize: 13,
    lineHeight: 19,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
    minHeight: 38,
  },
  dataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  rowTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
  },
});
