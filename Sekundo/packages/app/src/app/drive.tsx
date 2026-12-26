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
  signInWithGoogleDrive,
  signOutGoogleDriveSession,
  type GoogleDriveSession,
} from '../sync/googleDriveAuth';
import {
  pullSpaceFromDrive,
  openGoogleDriveSpreadsheetPicker,
  extractDriveFileIdFromInput,
  saveDriveSpaceBinding,
  type DrivePullResult,
  type DriveSpaceBinding,
} from '../sync/googleDriveSheetsAdapter';
import {
  buildDriveEventId,
  upsertDriveLinkedEventFromDecoded,
} from '../sync/driveWorkspaceStore';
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

  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pullResult, setPullResult] = useState<DrivePullResult | null>(null);
  const [activeTab, setActiveTab] = useState<'schedules' | 'territories'>('schedules');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const loadRemoteFile = useCallback(
    async (tok: string, targetFileId: string) => {
      if (!targetFileId) return;
      try {
        setLoading(true);
        setErrorMsg(null);
        const res = await pullSpaceFromDrive(tok, targetFileId);
        setPullResult(res);
        if (res.decoded.scheduleRegistry.length === 0 && res.decoded.territoryRegistry.length > 0) {
          setActiveTab('territories');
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
    []
  );

  useEffect(() => {
    if (session?.accessToken && fileId) {
      loadRemoteFile(session.accessToken, fileId);
    }
  }, [session?.accessToken, fileId, loadRemoteFile]);

  const handleGoogleLogin = async (forceSwitch = false) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const next = await signInWithGoogleDrive({
        clientIdOverride: clientId,
        forceSelectAccount: forceSwitch,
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
      const picked = await openGoogleDriveSpreadsheetPicker({
        accessToken: session.accessToken,
        apiKey: getConfiguredGooglePickerApiKey(),
        appId: extractGoogleCloudProjectNumberFromClientId(clientId),
      });
      if (picked?.fileId) {
        setFileId(picked.fileId);
        setFileIdInput(picked.fileId);
        await loadRemoteFile(session.accessToken, picked.fileId);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível abrir o Google Picker.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadIntoWorkspace = async () => {
    if (!pullResult || !session) return;
    try {
      setLoading(true);
      const { decoded, meta } = pullResult;
      const spaceId: SekundoSpaceId =
        decoded.spaceId || (params.space as SekundoSpaceId) || 'unit_operations';
      const binding: DriveSpaceBinding = {
        spaceId,
        fileId: meta.fileId,
        title: meta.name,
        webViewLink: meta.webViewLink,
        modules:
          decoded.modules.length > 0
            ? decoded.modules
            : ['schedules', 'territories', 'territory_cycles'],
        role: pullResult.effectiveRole,
        canShare: meta.canShare,
        lastRevisionId: meta.headRevisionId,
        lastSyncedAtIso: new Date().toISOString(),
        lastSyncedByEmail: session.email,
      };
      saveDriveSpaceBinding(binding);
      await upsertDriveLinkedEventFromDecoded({
        binding,
        role: pullResult.effectiveRole,
        scheduleRegistry: decoded.scheduleRegistry,
        territoryRegistry: decoded.territoryRegistry,
        participants: pullResult.effectiveRole === 'admin' ? decoded.participants : [],
      });
      setStatusMsg(
        pullResult.effectiveRole === 'admin'
          ? `Base "${meta.name}" importada separadamente no Sekundo (Modo Admin). Suas planilhas locais do PC continuam intactas!`
          : `Base "${meta.name}" importada para consulta rápida (Modo Leitor).`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao salvar no workspace local.');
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
                onPress={() => Linking.openURL(pullResult.meta.webViewLink)}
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
                <SekundoButton
                  size="md"
                  variant="primary"
                  icon="lock"
                  label={loading ? 'Autenticando...' : 'Entrar com Google'}
                  onPress={() => handleGoogleLogin(false)}
                  disabled={loading || !clientId}
                />
              </View>
            </SekundoCard>
          ) : !fileId ? (
            <SekundoCard style={styles.card}>
              <SekundoSectionHeader
                title="Abrir Planilha Privada do Google Drive"
                meta={`Conectado como ${session.email}`}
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
          ) : null}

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

          {/* Loaded Authorized Data */}
          {pullResult && (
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

              {/* Action Strip */}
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
                  icon="calendar"
                  label="Escalas"
                  onPress={async () => {
                    await handleLoadIntoWorkspace();
                    router.push(
                      `/schedule-hub${importedDriveEventId ? `?id=${encodeURIComponent(importedDriveEventId)}` : ''}` as any
                    );
                  }}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="map"
                  label="Mapa"
                  onPress={async () => {
                    await handleLoadIntoWorkspace();
                    router.push(
                      `/territory-map${importedDriveEventId ? `?id=${encodeURIComponent(importedDriveEventId)}` : ''}` as any
                    );
                  }}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="fileText"
                  label="PDF"
                  onPress={() => router.push('/pdf-forms' as any)}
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
                    onChange={(t) => setActiveTab(t as 'schedules' | 'territories')}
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
