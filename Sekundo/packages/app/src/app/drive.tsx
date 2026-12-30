/**
 * Page: /drive — Private Google Drive Multi-Spreadsheet Viewer & Sandbox Console
 *
 * Security model ("Blindagem Total da Árvore Sekundo"):
 * - Mandatory Google OAuth login with STRICT `drive.file` scope ONLY (zero `drive.readonly`).
 *   Google's own servers physically prevent access to any other folder in the user's Drive.
 * - Fail-closed Trust-On-First-Host quarantine before downloading cells of third-party sheets.
 * - `00_Privado_Host` files remain strictly in-RAM read-only preview (never saved to shared spaces).
 *
 * Multi-Spreadsheet Mobile & Desktop UX:
 * - Loading a second spreadsheet APPENDS it alongside previously loaded spreadsheets instead
 *   of replacing the first one — both stay visible simultaneously in the Combined View ("Todas")
 *   and remain independently selectable/removable!
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { View, Text, TextInput, ScrollView, Pressable, Linking, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  buildGoogleMapsSearchUrl,
  assertFileBelongsToSekundoTree,
  type SekundoFolderCompartmentId,
  type SekundoSpaceId,
  type SekundoSpaceModule,
  type FlatSkeletonEntry,
  type ParticipantProfile,
  type DecodedFinanceLedgerRow,
  type DecodedExtraEngineTab,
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
  loadAllDriveFileBindings,
  type DrivePullResult,
  type DriveSpaceBinding,
} from '../sync/googleDriveSheetsAdapter';
import {
  approveHostByEmail,
  buildDriveEventId,
  inferModulesFromDecodedSpreadsheet,
  loadApprovedHostDigests,
  loadPinnedSekundoRootFolder,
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

interface LoadedDriveSheetEntry {
  pulled: DrivePullResult;
  eventId?: string;
  compartmentId?: SekundoFolderCompartmentId;
  isPrivateHost?: boolean;
  outsideTreeWarning?: string;
}

export default function PrivateDriveViewerScreen() {
  const router = useRouter();
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const params = useLocalSearchParams<{ fileId?: string; space?: string }>();

  const initialFileId = extractDriveFileIdFromInput(String(params.fileId || ''));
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

  // Multi-Spreadsheet Simultaneous State: keeps ALL loaded spreadsheets active together!
  const [loadedSheets, setLoadedSheets] = useState<LoadedDriveSheetEntry[]>([]);
  const [selectedViewFileId, setSelectedViewFileId] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<'schedules' | 'territories' | 'privileges' | 'finance' | 'extra'>('schedules');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [savedBindings, setSavedBindings] = useState<DriveSpaceBinding[]>(() =>
    loadAllDriveFileBindings()
  );
  const autoLoadedParamIdRef = useRef<string>('');

  const pickBestTabForResults = useCallback((results: LoadedDriveSheetEntry[]) => {
    const valid = results.filter((r) => r.pulled.diagnosis.status !== 'quarantined');
    const hasSched = valid.some((r) => r.pulled.decoded.scheduleRegistry.length > 0);
    const hasTerr = valid.some((r) => r.pulled.decoded.territoryRegistry.length > 0);
    const hasPriv = valid.some(
      (r) => r.pulled.effectiveRole === 'admin' && r.pulled.decoded.participants.length > 0
    );
    const hasFin = valid.some((r) => (r.pulled.decoded.financeRows?.length || 0) > 0);
    const hasExtra = valid.some((r) => (r.pulled.decoded.extraEngineTabs?.length || 0) > 0);
    setActiveTab((prev) => {
      if (prev === 'schedules' && hasSched) return prev;
      if (prev === 'territories' && hasTerr) return prev;
      if (prev === 'privileges' && hasPriv) return prev;
      if (prev === 'finance' && hasFin) return prev;
      if (prev === 'extra' && hasExtra) return prev;
      if (hasSched) return 'schedules';
      if (hasTerr) return 'territories';
      if (hasPriv) return 'privileges';
      if (hasFin) return 'finance';
      if (hasExtra) return 'extra';
      return 'schedules';
    });
  }, []);

  const mergeLoadedSheet = useCallback(
    (entry: LoadedDriveSheetEntry, focusMode: 'auto' | 'single' | 'all' = 'auto') => {
      setLoadedSheets((prev) => {
        const idx = prev.findIndex((item) => item.pulled.meta.fileId === entry.pulled.meta.fileId);
        const next = idx >= 0 ? prev.map((item, i) => (i === idx ? entry : item)) : [...prev, entry];
        if (focusMode === 'all' || (focusMode === 'auto' && next.length >= 2)) {
          setSelectedViewFileId('ALL');
        } else if (focusMode === 'single' || next.length === 1) {
          setSelectedViewFileId(entry.pulled.meta.fileId);
        }
        pickBestTabForResults(next);
        return next;
      });
      setSavedBindings(loadAllDriveFileBindings());
    },
    [pickBestTabForResults]
  );

  const persistPulledIntoWorkspace = useCallback(
    async (
      pulled: DrivePullResult,
      activeSession: GoogleDriveSession,
      compartmentId?: SekundoFolderCompartmentId
    ): Promise<string | undefined> => {
      if (pulled.diagnosis.status === 'quarantined') return undefined;
      const isPrivateHost =
        compartmentId === 'private_host' ||
        compartmentId === 'root_private' ||
        pulled.decoded.spaceId === 'personal_finance';
      if (isPrivateHost) return undefined;

      const spaceId: SekundoSpaceId =
        pulled.decoded.spaceId && pulled.decoded.spaceId !== 'personal_finance'
          ? pulled.decoded.spaceId
          : (params.space as SekundoSpaceId) || 'unit_operations';
      const inferredModules = inferModulesFromDecodedSpreadsheet(spaceId, pulled.decoded);
      const binding: DriveSpaceBinding = {
        spaceId,
        fileId: pulled.meta.fileId,
        title: pulled.meta.name,
        webViewLink: pulled.meta.webViewLink,
        modules: inferredModules,
        compartmentId,
        ownerEmail: pulled.meta.ownerEmail,
        role: pulled.effectiveRole,
        canShare: pulled.meta.canShare,
        lastRevisionId: pulled.meta.headRevisionId,
        lastSyncedAtIso: new Date().toISOString(),
        lastSyncedByEmail: activeSession.email,
      };
      const upserted = await upsertDriveLinkedEventFromDecoded({
        binding,
        role: pulled.effectiveRole,
        scheduleRegistry: pulled.decoded.scheduleRegistry,
        territoryRegistry: pulled.decoded.territoryRegistry,
        participants: pulled.effectiveRole === 'admin' ? pulled.decoded.participants : [],
        detectedEngines: pulled.decoded.detectedEngines,
        extraEngineEntries: (pulled.decoded.extraEngineTabs || []).flatMap((t) => t.entries),
      });
      saveDriveSpaceBinding(binding);
      setSavedBindings(loadAllDriveFileBindings());
      return upserted.eventId || buildDriveEventId(spaceId, pulled.meta.fileId);
    },
    [params.space]
  );

  const loadRemoteFile = useCallback(
    async (
      tok: string,
      targetFileId: string,
      opts?: { autoShiftHeaders?: boolean; autoPersist?: boolean }
    ) => {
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

        const pinnedRoot = loadPinnedSekundoRootFolder(session?.email);
        const treeCheck = assertFileBelongsToSekundoTree({
          fileId: res.meta.fileId,
          parents: res.meta.parents,
          properties: res.meta.properties,
          authorizedFolderIds: pinnedRoot?.folderId ? [pinnedRoot.folderId] : [],
        });
        const isPrivateHost =
          res.diagnosis.compartmentId === 'private_host' ||
          res.diagnosis.compartmentId === 'root_private' ||
          res.decoded.spaceId === 'personal_finance';

        let eventId: string | undefined;
        if (opts?.autoPersist && session && res.diagnosis.status !== 'quarantined' && !isPrivateHost) {
          eventId = await persistPulledIntoWorkspace(res, session, res.diagnosis.compartmentId || undefined);
        }

        mergeLoadedSheet(
          {
            pulled: res,
            eventId,
            compartmentId: res.diagnosis.compartmentId || undefined,
            isPrivateHost,
            outsideTreeWarning:
              !treeCheck.allowed && res.diagnosis.status !== 'quarantined'
                ? treeCheck.messagePtBr
                : undefined,
          },
          'auto'
        );
      } catch (err: any) {
        setErrorMsg(
          err?.message ||
            'Acesso negado. Confirme se seu e-mail Google foi autorizado pelo Administrador ou selecione o arquivo no Picker.'
        );
      } finally {
        setLoading(false);
      }
    },
    [session, mergeLoadedSheet, persistPulledIntoWorkspace]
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

  // Load initial URL ?fileId=... once when session becomes ready (never double-fetches folder selections!)
  useEffect(() => {
    if (session?.accessToken && initialFileId && autoLoadedParamIdRef.current !== initialFileId) {
      autoLoadedParamIdRef.current = initialFileId;
      void loadRemoteFile(session.accessToken, initialFileId);
    }
  }, [session?.accessToken, initialFileId, loadRemoteFile]);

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
        const approvedDigests = loadApprovedHostDigests(session.email).map((h) => h.hostDigest);
        let importedCount = 0;
        let quarantinedCount = 0;
        for (const item of pickedList) {
          try {
            const pulled = await pullSpaceFromDrive(session.accessToken, item.fileId, {
              trustedHostDigests: approvedDigests,
              enforceHostQuarantine: true,
            });
            const isPrivateHost =
              pulled.diagnosis.compartmentId === 'private_host' ||
              pulled.diagnosis.compartmentId === 'root_private' ||
              pulled.decoded.spaceId === 'personal_finance';
            let eventId: string | undefined;
            if (pulled.diagnosis.status === 'quarantined') {
              quarantinedCount++;
            } else if (!isPrivateHost) {
              eventId = await persistPulledIntoWorkspace(
                pulled,
                session,
                pulled.diagnosis.compartmentId || undefined
              );
              importedCount++;
            }
            mergeLoadedSheet(
              {
                pulled,
                eventId,
                compartmentId: pulled.diagnosis.compartmentId || undefined,
                isPrivateHost,
              },
              pickedList.length > 1 ? 'all' : 'auto'
            );
          } catch {
            // continue batch
          }
        }
        setStatusMsg(
          quarantinedCount > 0
            ? `✅ ${importedCount} planilha(s) carregada(s) simultaneamente · 🔒 ${quarantinedCount} em quarentena anti-phishing.`
            : `✅ ${importedCount} planilha(s) selecionada(s) e carregada(s) simultaneamente no Sekundo!`
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível abrir o Google Picker.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadAllIntoWorkspace = async (): Promise<boolean> => {
    if (!session || visibleAuthorizedSheets.length === 0) return false;
    try {
      setLoading(true);
      let savedCount = 0;
      const updatedEntries: LoadedDriveSheetEntry[] = [];
      for (const entry of loadedSheets) {
        if (entry.pulled.diagnosis.status === 'quarantined' || entry.isPrivateHost) {
          updatedEntries.push(entry);
          continue;
        }
        const eventId = await persistPulledIntoWorkspace(
          entry.pulled,
          session,
          entry.compartmentId
        );
        updatedEntries.push({ ...entry, eventId });
        savedCount++;
      }
      setLoadedSheets(updatedEntries);
      if (savedCount === 0) {
        setErrorMsg(
          'Nenhuma planilha operacional disponível para vincular (arquivos em quarentena ou de 00_Privado_Host permanecem isolados).'
        );
        return false;
      }
      setStatusMsg(
        `✅ ${savedCount} planilha(s) ativa(s) salva(s) simultaneamente no workspace (suas planilhas locais do PC continuam intactas)!`
      );
      return true;
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao salvar planilhas no workspace local.');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveLoadedSheet = (targetFileId: string) => {
    setLoadedSheets((prev) => {
      const next = prev.filter((item) => item.pulled.meta.fileId !== targetFileId);
      if (selectedViewFileId === targetFileId) {
        setSelectedViewFileId(next.length >= 2 ? 'ALL' : next[0]?.pulled.meta.fileId || 'ALL');
      } else if (next.length === 1) {
        setSelectedViewFileId(next[0].pulled.meta.fileId);
      }
      return next;
    });
  };

  const quarantinedSheets = useMemo(
    () => loadedSheets.filter((s) => s.pulled.diagnosis.status === 'quarantined'),
    [loadedSheets]
  );

  const authorizedSheets = useMemo(
    () => loadedSheets.filter((s) => s.pulled.diagnosis.status !== 'quarantined'),
    [loadedSheets]
  );

  const visibleAuthorizedSheets = useMemo(() => {
    if (authorizedSheets.length === 0) return [];
    if (selectedViewFileId === 'ALL' || authorizedSheets.length === 1) return authorizedSheets;
    const match = authorizedSheets.find((s) => s.pulled.meta.fileId === selectedViewFileId);
    return match ? [match] : authorizedSheets;
  }, [authorizedSheets, selectedViewFileId]);

  const singleFocusedSheet =
    visibleAuthorizedSheets.length === 1 ? visibleAuthorizedSheets[0] : null;
  const isCombinedMultiView = visibleAuthorizedSheets.length > 1;

  // Aggregated multi-sheet views (BOTH spreadsheets appear together simultaneously!)
  const combinedSchedules = useMemo<Array<{ entry: FlatSkeletonEntry; sheetName: string; fileId: string }>>(() => {
    return visibleAuthorizedSheets.flatMap((s) =>
      s.pulled.decoded.scheduleRegistry.map((entry) => ({
        entry,
        sheetName: s.pulled.meta.name,
        fileId: s.pulled.meta.fileId,
      }))
    );
  }, [visibleAuthorizedSheets]);

  const combinedTerritories = useMemo<Array<{ entry: FlatSkeletonEntry; sheetName: string; fileId: string }>>(() => {
    return visibleAuthorizedSheets.flatMap((s) =>
      s.pulled.decoded.territoryRegistry.map((entry) => ({
        entry,
        sheetName: s.pulled.meta.name,
        fileId: s.pulled.meta.fileId,
      }))
    );
  }, [visibleAuthorizedSheets]);

  const combinedParticipants = useMemo<Array<{ participant: ParticipantProfile; sheetName: string; fileId: string }>>(() => {
    return visibleAuthorizedSheets.flatMap((s) =>
      s.pulled.effectiveRole === 'admin'
        ? s.pulled.decoded.participants.map((participant) => ({
            participant,
            sheetName: s.pulled.meta.name,
            fileId: s.pulled.meta.fileId,
          }))
        : []
    );
  }, [visibleAuthorizedSheets]);

  const combinedFinanceRows = useMemo<Array<{ row: DecodedFinanceLedgerRow; sheetName: string; fileId: string }>>(() => {
    return visibleAuthorizedSheets.flatMap((s) =>
      (s.pulled.decoded.financeRows || []).map((row) => ({
        row,
        sheetName: s.pulled.meta.name,
        fileId: s.pulled.meta.fileId,
      }))
    );
  }, [visibleAuthorizedSheets]);

  const combinedExtraTabs = useMemo<Array<{ tab: DecodedExtraEngineTab; sheetName: string; fileId: string }>>(() => {
    return visibleAuthorizedSheets.flatMap((s) =>
      (s.pulled.decoded.extraEngineTabs || []).map((tab) => ({
        tab,
        sheetName: s.pulled.meta.name,
        fileId: s.pulled.meta.fileId,
      }))
    );
  }, [visibleAuthorizedSheets]);

  const combinedDetectedEngines = useMemo(() => {
    const set = new Set<string>();
    for (const s of visibleAuthorizedSheets) {
      for (const eng of s.pulled.decoded.detectedEngines || []) set.add(eng);
    }
    return Array.from(set);
  }, [visibleAuthorizedSheets]);

  const anyAdminLoaded = visibleAuthorizedSheets.some((s) => s.pulled.effectiveRole === 'admin');
  const allLoadedFileIds = useMemo(
    () => loadedSheets.map((s) => s.pulled.meta.fileId),
    [loadedSheets]
  );

  // Smart per-engine route targets across ALL loaded sheets!
  const scheduleTargetEventId = useMemo(() => {
    const match =
      visibleAuthorizedSheets.find(
        (s) => !s.isPrivateHost && s.pulled.decoded.scheduleRegistry.length > 0
      ) || visibleAuthorizedSheets.find((s) => !s.isPrivateHost);
    if (!match) return '';
    return (
      match.eventId ||
      buildDriveEventId(
        match.pulled.decoded.spaceId || 'unit_operations',
        match.pulled.meta.fileId
      )
    );
  }, [visibleAuthorizedSheets]);

  const territoryTargetEventId = useMemo(() => {
    const match =
      visibleAuthorizedSheets.find(
        (s) => !s.isPrivateHost && s.pulled.decoded.territoryRegistry.length > 0
      ) || visibleAuthorizedSheets.find((s) => !s.isPrivateHost);
    if (!match) return '';
    return (
      match.eventId ||
      buildDriveEventId(
        match.pulled.decoded.spaceId || 'unit_operations',
        match.pulled.meta.fileId
      )
    );
  }, [visibleAuthorizedSheets]);

  const primaryTargetEventId = scheduleTargetEventId || territoryTargetEventId;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSchedules = useMemo(() => {
    if (!normalizedQuery) return combinedSchedules;
    return combinedSchedules.filter(({ entry, sheetName }) => {
      const m = (entry.meta || {}) as Record<string, any>;
      const hay = `${sheetName} ${entry.label} ${m.assignedTo || ''} ${m.assistantTo || ''} ${m.sessionDate || ''}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [combinedSchedules, normalizedQuery]);

  const filteredTerritories = useMemo(() => {
    if (!normalizedQuery) return combinedTerritories;
    return combinedTerritories.filter(({ entry, sheetName }) => {
      const m = (entry.meta || {}) as Record<string, any>;
      const hay = `${sheetName} ${entry.label} ${m.territory_number || ''} ${m.locality || ''} ${m.line || ''} ${m.dispatch_hub || ''}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [combinedTerritories, normalizedQuery]);

  const shellTitle = isCombinedMultiView
    ? `${visibleAuthorizedSheets.length} Planilhas Ativas — Google Drive`
    : singleFocusedSheet?.pulled.meta.name || 'Espaço Privado — Google Drive';

  const shellSubtitle =
    visibleAuthorizedSheets.length > 0
      ? `${visibleAuthorizedSheets.length} planilha(s) carregada(s) simultaneamente · ${session?.email || ''}`
      : 'Acesso restrito por login Google autorizado (drive.file exclusivo)';

  return (
    <SekundoAppShell
      activeRoute="share"
      title={shellTitle}
      subtitle={shellSubtitle}
      toastMessage={statusMsg}
      headerRight={
        visibleAuthorizedSheets.length > 0 ? (
          <>
            <SekundoBadge
              label={
                isCombinedMultiView
                  ? `${visibleAuthorizedSheets.length} Planilhas`
                  : singleFocusedSheet?.pulled.effectiveRole === 'admin'
                    ? 'Admin'
                    : 'Leitor'
              }
              tone={anyAdminLoaded ? 'accent' : 'emerald'}
            />
            <SekundoButton
              size="sm"
              variant="secondary"
              icon="sync"
              label="Atualizar"
              onPress={async () => {
                if (!session) return;
                for (const s of visibleAuthorizedSheets) {
                  await loadRemoteFile(session.accessToken, s.pulled.meta.fileId);
                }
              }}
              disabled={loading}
            />
            {singleFocusedSheet && singleFocusedSheet.pulled.effectiveRole === 'admin' && (
              <SekundoButton
                size="sm"
                variant="secondary"
                icon="externalLink"
                label="Planilhas"
                onPress={() => {
                  try {
                    const safe = assertSafeGoogleDriveUrl(singleFocusedSheet.pulled.meta.webViewLink);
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
                meta="Blindagem drive.file: o Sekundo nunca enxerga outras pastas pessoais do seu Drive."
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
                        setLoadedSheets([]);
                        setSavedBindings([]);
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
                loadedFileIds={allLoadedFileIds}
                onRequestReauthForMode={async (mode) => {
                  await handleGoogleLogin(false, mode);
                }}
                onSelectPulledSpreadsheet={(pulled, eventId, compartmentId) => {
                  const isPrivateHost =
                    compartmentId === 'private_host' ||
                    compartmentId === 'root_private' ||
                    pulled.decoded.spaceId === 'personal_finance';
                  mergeLoadedSheet(
                    { pulled, eventId, compartmentId, isPrivateHost },
                    'auto'
                  );
                }}
                onStatusMessage={(msg) => setStatusMsg(msg)}
              />

              {/* Quick Reopen Bar for Previously Connected Multi-Spreadsheets */}
              {savedBindings.length > 0 && (
                <SekundoCard style={styles.card}>
                  <View style={styles.inlineRow}>
                    <Text style={[styles.rowTitle, { color: c.inkPrimary, flex: 1 }]}>
                      📌 Planilhas Conectadas ({savedBindings.length})
                    </Text>
                    {savedBindings.length >= 2 && (
                      <SekundoButton
                        testID="drive-reopen-all-saved-btn"
                        size="sm"
                        variant="primary"
                        icon="download"
                        label={`Abrir Todas (${savedBindings.length})`}
                        onPress={async () => {
                          for (const b of savedBindings) {
                            await loadRemoteFile(session.accessToken, b.fileId);
                          }
                        }}
                        disabled={loading}
                      />
                    )}
                  </View>
                  <View style={styles.inlineRow}>
                    {savedBindings.map((b) => {
                      const alreadyOpen = allLoadedFileIds.includes(b.fileId);
                      return (
                        <Pressable
                          key={b.fileId}
                          onPress={() => loadRemoteFile(session.accessToken, b.fileId)}
                          style={[
                            styles.sheetPill,
                            {
                              borderColor: alreadyOpen ? c.emerald : c.border,
                              backgroundColor: alreadyOpen ? c.emeraldSoft : c.surfaceMuted,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: c.inkPrimary }}>
                            {alreadyOpen ? '✅ ' : '📄 '}
                            {b.title}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </SekundoCard>
              )}

              {/* Open Additional Spreadsheet by Link, ID, or Multi-Select Google Picker */}
              <SekundoCard style={styles.card}>
                <SekundoSectionHeader
                  title="Adicionar Planilha por Link, ID ou Google Picker"
                  meta={`Conectado como ${session.email} — cada planilha aberta soma às planilhas já carregadas abaixo.`}
                />
                <View style={styles.inlineRow}>
                  <TextInput
                    value={fileIdInput}
                    onChangeText={setFileIdInput}
                    placeholder="Cole o link oficial da planilha Google ou Sekundo..."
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
                    label="Adicionar"
                    onPress={() => {
                      const parsed = extractDriveFileIdFromInput(fileIdInput);
                      if (parsed) {
                        setFileIdInput('');
                        void loadRemoteFile(session.accessToken, parsed);
                      } else {
                        setErrorMsg('Link ou ID inválido. Use apenas links oficiais do Google Drive/Sheets ou Sekundo.');
                      }
                    }}
                    disabled={loading}
                  />
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="folder"
                    label="Picker (Múltiplas)"
                    onPress={handleOpenPickerForShared}
                    disabled={loading}
                  />
                </View>
              </SekundoCard>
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
                      setLoadedSheets([]);
                      setSavedBindings([]);
                    }}
                  />
                </View>
              )}
            </SekundoCard>
          )}

          {/* Quarantined Third-Party File Gates (Fail-Closed: never render or import until host approved) */}
          {quarantinedSheets.map(({ pulled }) => (
            <View
              key={`quarantine-${pulled.meta.fileId}`}
              testID="drive-opened-file-quarantine-gate"
            >
              <SekundoCard
                style={{ gap: 12, borderColor: c.amber, backgroundColor: c.amberSoft }}
              >
                <SekundoSectionHeader
                  title="🔒 Planilha em Quarentena Anti-Phishing"
                  meta={pulled.diagnosis.summaryPtBr}
                />
                <Text style={[styles.bodyText, { color: c.inkPrimary }]}>
                  Arquivo: <Text style={{ fontWeight: '800' }}>{pulled.meta.name}</Text>
                  {'\n'}
                  Proprietário verificado pelo Google:{' '}
                  <Text style={{ fontWeight: '800' }}>
                    {pulled.meta.ownerEmail || 'Proprietário oculto / Drive Compartilhado'}
                  </Text>
                </Text>
                <View style={styles.inlineRow}>
                  {pulled.meta.ownerEmail && session && (
                    <SekundoButton
                      size="sm"
                      variant="primary"
                      icon="check"
                      label={`Confiar em ${pulled.meta.ownerEmail} e Abrir`}
                      onPress={async () => {
                        approveHostByEmail(session.email, pulled.meta.ownerEmail!);
                        await loadRemoteFile(session.accessToken, pulled.meta.fileId);
                      }}
                      disabled={loading}
                    />
                  )}
                  <SekundoButton
                    size="sm"
                    variant="ghost"
                    icon="close"
                    label="Descartar"
                    onPress={() => handleRemoveLoadedSheet(pulled.meta.fileId)}
                  />
                </View>
              </SekundoCard>
            </View>
          ))}

          {/* Multi-Spreadsheet Simultaneous Active Tray */}
          {authorizedSheets.length > 0 && (
            <View testID="drive-loaded-sheets-tray">
              <SekundoCard style={styles.card}>
                <SekundoSectionHeader
                  title={`📚 Planilhas Carregadas Simultaneamente (${authorizedSheets.length})`}
                  meta={
                    authorizedSheets.length >= 2
                      ? 'Todas as planilhas selecionadas ficam ativas ao mesmo tempo! Alterne entre "Todas Juntas" ou inspecione uma por vez.'
                      : 'Toque em outra planilha acima para somar ao painel e visualizar as duas ao mesmo tempo.'
                  }
                />
                <View style={styles.inlineRow}>
                  {authorizedSheets.length >= 2 && (
                    <Pressable
                      testID="drive-view-all-sheets-pill"
                      onPress={() => setSelectedViewFileId('ALL')}
                      style={[
                        styles.sheetPill,
                        {
                          borderColor: selectedViewFileId === 'ALL' ? c.accent : c.border,
                          backgroundColor:
                            selectedViewFileId === 'ALL' ? c.accentSoft : c.surfaceMuted,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '800',
                          color: selectedViewFileId === 'ALL' ? c.accent : c.inkPrimary,
                        }}
                      >
                        📚 Todas Juntas ({authorizedSheets.length})
                      </Text>
                    </Pressable>
                  )}
                  {authorizedSheets.map((item) => {
                    const active =
                      selectedViewFileId === item.pulled.meta.fileId ||
                      (authorizedSheets.length === 1 && selectedViewFileId === 'ALL');
                    return (
                      <View
                        key={item.pulled.meta.fileId}
                        testID={`drive-loaded-pill-${item.pulled.meta.fileId}`}
                        style={[
                          styles.sheetPillRow,
                          {
                            borderColor: active ? c.emerald : c.border,
                            backgroundColor: active ? c.emeraldSoft : c.surfaceMuted,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => setSelectedViewFileId(item.pulled.meta.fileId)}
                          style={{ paddingVertical: 5, paddingLeft: 10, paddingRight: 6 }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: c.inkPrimary }}>
                            {item.isPrivateHost ? '🔒 ' : '✅ '}
                            {item.pulled.meta.name}
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityLabel={`Remover ${item.pulled.meta.name} da visualização`}
                          onPress={() => handleRemoveLoadedSheet(item.pulled.meta.fileId)}
                          style={{ paddingVertical: 5, paddingRight: 10, paddingLeft: 4 }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '800', color: c.inkMuted }}>✕</Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </SekundoCard>
            </View>
          )}

          {/* Loaded Authorized Data (Combined OR Focused Sheet) */}
          {visibleAuthorizedSheets.length > 0 && (
            <>
              {/* Outside-Tree & Private-Host Security Notices */}
              {visibleAuthorizedSheets
                .filter((s) => Boolean(s.outsideTreeWarning) || s.isPrivateHost)
                .map((s) => (
                  <SekundoCard
                    key={`notice-${s.pulled.meta.fileId}`}
                    style={{ gap: 6, borderColor: c.amber, backgroundColor: c.amberSoft }}
                  >
                    <Text style={{ color: c.inkPrimary, fontSize: 12.5, fontWeight: '800' }}>
                      {s.isPrivateHost
                        ? `🔒 Modo Privado Somente Visualização — ${s.pulled.meta.name}`
                        : `⚠️ Aviso de Blindagem da Árvore Sekundo — ${s.pulled.meta.name}`}
                    </Text>
                    <Text style={[styles.rowSub, { color: c.inkPrimary }]}>
                      {s.isPrivateHost
                        ? 'Esta planilha está em 00_Privado_Host e não pode ser vinculada a espaços compartilháveis nem gravada no cache do workspace.'
                        : s.outsideTreeWarning}
                    </Text>
                  </SekundoCard>
                ))}

              <SekundoStatStrip
                items={[
                  {
                    label: isCombinedMultiView ? 'Planilhas Ativas' : 'Papel Autorizado',
                    value: isCombinedMultiView
                      ? `${visibleAuthorizedSheets.length} juntas`
                      : singleFocusedSheet?.pulled.effectiveRole === 'admin'
                        ? 'Admin'
                        : 'Leitor',
                    icon: anyAdminLoaded ? 'shield' : 'eye',
                    tone: anyAdminLoaded ? 'accent' : 'emerald',
                  },
                  {
                    label: 'Itens de Agenda',
                    value: combinedSchedules.length,
                    icon: 'calendar',
                    tone: 'accent',
                  },
                  {
                    label: 'Registros GIS',
                    value: combinedTerritories.length,
                    icon: 'map',
                    tone: 'emerald',
                  },
                ]}
              />

              {/* Live Spreadsheet Diagnostics Banners */}
              {visibleAuthorizedSheets
                .filter((s) => s.pulled.diagnosis && s.pulled.diagnosis.status !== 'ok')
                .map(({ pulled }) => (
                  <View
                    key={`diag-${pulled.meta.fileId}`}
                    testID="drive-opened-file-diagnosis-card"
                  >
                    <SekundoCard
                      style={{
                        gap: 8,
                        borderColor: pulled.diagnosis.status === 'error' ? c.danger : c.amber,
                        backgroundColor:
                          pulled.diagnosis.status === 'error' ? c.dangerSoft : c.amberSoft,
                      }}
                    >
                      <View style={styles.inlineRow}>
                        <Text
                          style={{
                            color: pulled.diagnosis.status === 'error' ? c.danger : c.inkPrimary,
                            fontSize: 13,
                            fontWeight: '800',
                            flex: 1,
                          }}
                        >
                          {pulled.diagnosis.status === 'error'
                            ? `🔴 Diagnóstico: ${pulled.meta.name}`
                            : `🟡 Avisos: ${pulled.meta.name}`}
                        </Text>
                        {pulled.diagnosis.canAutoShiftHeaders && session && (
                          <SekundoButton
                            size="sm"
                            variant="primary"
                            icon="sparkles"
                            label="Auto-ajustar Cabeçalhos"
                            onPress={() =>
                              loadRemoteFile(session.accessToken, pulled.meta.fileId, {
                                autoShiftHeaders: true,
                              })
                            }
                          />
                        )}
                      </View>
                      {pulled.diagnosis.issues.slice(0, 6).map((iss, idx) => (
                        <Text key={`${iss.code}-${idx}`} style={[styles.rowSub, { color: c.inkPrimary }]}>
                          • [{iss.code}] {iss.titlePtBr}: {iss.messagePtBr} — 💡 {iss.howToFixPtBr}
                        </Text>
                      ))}
                    </SekundoCard>
                  </View>
                ))}

              {/* Detected Engines Strip */}
              {combinedDetectedEngines.length > 0 && (
                <View style={styles.inlineRow}>
                  <Text style={[styles.rowSub, { color: c.inkSecondary, fontWeight: '700' }]}>
                    Engines auto-detectadas:
                  </Text>
                  {combinedDetectedEngines.map((eng) => (
                    <SekundoBadge key={eng} label={eng} tone="accent" />
                  ))}
                </View>
              )}

              {/* Action Strip (routes automatically to the right engine spreadsheet across all loaded sheets!) */}
              <View style={styles.inlineRow}>
                {visibleAuthorizedSheets.some((s) => !s.isPrivateHost) && (
                  <SekundoButton
                    size="sm"
                    variant="primary"
                    icon="download"
                    label={
                      visibleAuthorizedSheets.filter((s) => !s.isPrivateHost).length >= 2
                        ? `Salvar Todas (${visibleAuthorizedSheets.filter((s) => !s.isPrivateHost).length})`
                        : 'Carregar'
                    }
                    onPress={handleLoadAllIntoWorkspace}
                    disabled={loading}
                  />
                )}
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="home"
                  label="Hoje"
                  onPress={async () => {
                    const ok = await handleLoadAllIntoWorkspace();
                    if (ok) {
                      router.push(
                        `/hoje${primaryTargetEventId ? `?id=${encodeURIComponent(primaryTargetEventId)}` : ''}` as any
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
                    const ok = await handleLoadAllIntoWorkspace();
                    if (ok) {
                      router.push(
                        `/schedule-hub${scheduleTargetEventId ? `?id=${encodeURIComponent(scheduleTargetEventId)}` : ''}` as any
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
                    const ok = await handleLoadAllIntoWorkspace();
                    if (ok) {
                      router.push(
                        `/territory-map${territoryTargetEventId ? `?id=${encodeURIComponent(territoryTargetEventId)}` : ''}` as any
                      );
                    }
                  }}
                />
                {combinedDetectedEngines.includes('incident_command') && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="shield"
                    label="ICS"
                    onPress={async () => {
                      const ok = await handleLoadAllIntoWorkspace();
                      if (ok && primaryTargetEventId) {
                        router.push(`/ics-command?id=${encodeURIComponent(primaryTargetEventId)}` as any);
                      }
                    }}
                  />
                )}
                {combinedDetectedEngines.includes('live_production_ros') && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="play"
                    label="Régie"
                    onPress={async () => {
                      const ok = await handleLoadAllIntoWorkspace();
                      if (ok && primaryTargetEventId) {
                        router.push(`/run-of-show?id=${encodeURIComponent(primaryTargetEventId)}` as any);
                      }
                    }}
                  />
                )}
                {combinedDetectedEngines.includes('tournament_pairings') && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="layers"
                    label="Torneio"
                    onPress={async () => {
                      const ok = await handleLoadAllIntoWorkspace();
                      if (ok && primaryTargetEventId) {
                        router.push(`/tournament-bracket?id=${encodeURIComponent(primaryTargetEventId)}` as any);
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
                    const ok = await handleLoadAllIntoWorkspace();
                    if (ok) {
                      router.push(
                        `/pdf-forms${primaryTargetEventId ? `?id=${encodeURIComponent(primaryTargetEventId)}` : ''}` as any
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
                    const ok = await handleLoadAllIntoWorkspace();
                    if (ok && primaryTargetEventId) {
                      router.push(`/skeleton-editor?id=${encodeURIComponent(primaryTargetEventId)}` as any);
                    }
                  }}
                />
                {anyAdminLoaded && (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="share"
                    label="Drive"
                    onPress={() =>
                      router.push(
                        `/share${primaryTargetEventId ? `?id=${encodeURIComponent(primaryTargetEventId)}` : ''}` as any
                      )
                    }
                  />
                )}
              </View>

              {/* Tabbed Preview + Search (Unified across ALL simultaneously loaded spreadsheets!) */}
              <View testID="drive-preview-card">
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
                        count: combinedSchedules.length,
                      },
                      {
                        id: 'territories',
                        label: 'Territórios',
                        count: combinedTerritories.length,
                      },
                      ...(combinedParticipants.length > 0
                        ? [
                            {
                              id: 'privileges',
                              label: 'Privilégios',
                              count: combinedParticipants.length,
                            },
                          ]
                        : []),
                      ...(combinedFinanceRows.length > 0
                        ? [
                            {
                              id: 'finance',
                              label: 'Financeiro',
                              count: combinedFinanceRows.length,
                            },
                          ]
                        : []),
                      ...(combinedExtraTabs.length > 0
                        ? [
                            {
                              id: 'extra',
                              label: 'Outras Engines',
                              count: combinedExtraTabs.length,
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
                    {filteredSchedules.slice(0, 120).map(({ entry: item, sheetName, fileId }, idx) => {
                      const m = (item.meta || {}) as Record<string, any>;
                      const isHeader = item.type === 'header';
                      return (
                        <View
                          key={`${fileId}-${item.key}-${idx}`}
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
                                {isCombinedMultiView ? ` · 📄 ${sheetName}` : ''}
                              </Text>
                            )}
                          </View>
                          {isCombinedMultiView && isHeader && (
                            <SekundoBadge label={sheetName} tone="neutral" />
                          )}
                        </View>
                      );
                    })}
                  </View>
                ) : activeTab === 'privileges' ? (
                  <View style={{ gap: 6 }}>
                    {combinedParticipants.slice(0, 100).map(({ participant: p, sheetName, fileId }, idx) => (
                      <View
                        key={`${fileId}-${p.id}-${idx}`}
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
                            {isCombinedMultiView ? ` · 📄 ${sheetName}` : ''}
                          </Text>
                        </View>
                        <SekundoBadge label={p.active === false ? 'Inativo' : 'Ativo'} tone={p.active === false ? 'amber' : 'emerald'} />
                      </View>
                    ))}
                  </View>
                ) : activeTab === 'finance' ? (
                  <View style={{ gap: 6 }}>
                    {combinedFinanceRows.slice(0, 100).map(({ row: f, sheetName, fileId }, idx) => (
                      <View
                        key={`${fileId}-${f.id}-${idx}`}
                        style={[
                          styles.dataRow,
                          { backgroundColor: c.surfaceMuted, borderColor: c.border },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>{f.description}</Text>
                          <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                            {f.date} · {f.category} · {f.entryType}
                            {isCombinedMultiView ? ` · 📄 ${sheetName}` : ''}
                          </Text>
                        </View>
                        <SekundoBadge
                          label={`R$ ${f.amount.toFixed(2)}`}
                          tone={f.entryType === 'income' || f.entryType === 'revenue' ? 'emerald' : 'amber'}
                        />
                      </View>
                    ))}
                  </View>
                ) : activeTab === 'extra' ? (
                  <View style={{ gap: 10 }}>
                    {combinedExtraTabs.map(({ tab, sheetName, fileId }, idx) => (
                      <View
                        key={`${fileId}-${tab.tabTitle}-${idx}`}
                        style={[
                          styles.dataRow,
                          { backgroundColor: c.surfaceMuted, borderColor: c.border, flexDirection: 'column', alignItems: 'stretch', gap: 6 },
                        ]}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>
                            {isCombinedMultiView ? `${sheetName} · ` : ''}Aba "{tab.tabTitle}" ({tab.rowCount} linhas)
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
                    {filteredTerritories.slice(0, 120).map(({ entry: item, sheetName, fileId }, idx) => {
                      const m = (item.meta || {}) as Record<string, any>;
                      const isHeader = item.type === 'header';
                      const hasGps = Number.isFinite(Number(m.lat)) && Number.isFinite(Number(m.lng));
                      return (
                        <View
                          key={`${fileId}-${item.key}-${idx}`}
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
                              {isCombinedMultiView ? ` · 📄 ${sheetName}` : ''}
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
              </View>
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
  sheetPill: {
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  sheetPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 999,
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
