/**
 * DriveFolderHealthPanel — Pasta Sandbox `Sekundo/` + Compartimentos Isolados + Diagnóstico de Planilhas
 *
 * Implements the full Folder Sandbox workflow inside `/drive`:
 * 1. Dual-Mode OAuth selector (`folder_sandbox_casa_free` vs `folder_sandbox_readonly`).
 * 2. 1-click creation of the official 5-compartment hierarchy under private root `Sekundo/`:
 *    `00_Privado_Host`, `01_Admins_Governanca`, `02_Financeiro_Unidade`,
 *    `03_Equipe_Operacoes`, `04_Consulta_Publica`.
 * 3. Active Inheritance-Leak Auditor on `Sekundo/` root and `00_Privado_Host/` with 1-click revocation.
 * 4. Trust-On-First-Host Quarantine Gate for third-party shared compartments (anti-Drive-phishing).
 * 5. Detailed PT-BR Spreadsheet Diagnostics for EVERY file dropped inside the folder,
 *    including Auto-Shift Headers (row 2..5) and Manual Engine Override selector.
 */

import React, { useState, useCallback, useEffect } from 'react';
import { View, Text, TextInput, Pressable, Linking, StyleSheet } from 'react-native';
import {
  SEKUNDO_FOLDER_COMPARTMENTS,
  isForbiddenDriveRootFolderName,
  type EngineId,
  type PrivateDriveRole,
  type SekundoFolderCompartmentId,
  type SekundoSpaceId,
  type SekundoSpaceModule,
} from '@sekundo/core';
import {
  getConfiguredGoogleClientId,
  getConfiguredGooglePickerApiKey,
  extractGoogleCloudProjectNumberFromClientId,
  getConfiguredDriveDiscoveryMode,
  saveLocalDriveDiscoveryMode,
  ensureFreshGoogleDriveSession,
  type GoogleDriveDiscoveryMode,
  type GoogleDriveSession,
} from '../../sync/googleDriveAuth';
import {
  assertSafeGoogleDriveUrl,
  discoverSekundoFolderSandbox,
  provisionSekundoFolderHierarchy,
  grantCompartmentFolderPermission,
  revokeDrivePermission,
  openGoogleDriveFolderPicker,
  openGoogleDriveMultiSpreadsheetPicker,
  pullSpaceFromDrive,
  saveDriveSpaceBinding,
  type DriveFolderSandboxDiscoveryResult,
  type DriveSandboxFileReport,
  type DrivePullResult,
  type DriveSpaceBinding,
} from '../../sync/googleDriveSheetsAdapter';
import {
  hashDriveAccountScope,
  loadPinnedSekundoRootFolder,
  savePinnedSekundoRootFolder,
  loadApprovedHostDigests,
  approveHostByEmail,
  revokeApprovedHostDigest,
  loadManualEngineOverrides,
  saveManualEngineOverride,
  saveCachedFolderDiagnosticsSummary,
  upsertDriveLinkedEventFromDecoded,
  inferModulesFromDecodedSpreadsheet,
  buildDriveEventId,
} from '../../sync/driveWorkspaceStore';
import { useSekundoTheme } from '../../theme/ThemeContext';
import {
  SekundoBadge,
  SekundoButton,
  SekundoCard,
  SekundoSectionHeader,
} from '../ui/kit';

export interface DriveFolderHealthPanelProps {
  session: GoogleDriveSession;
  /** File IDs already loaded simultaneously in the parent `/drive` screen */
  loadedFileIds?: string[];
  onRequestReauthForMode?: (mode: GoogleDriveDiscoveryMode) => Promise<void>;
  onSelectPulledSpreadsheet?: (
    pulled: DrivePullResult,
    eventId?: string,
    compartmentId?: SekundoFolderCompartmentId
  ) => void;
  onStatusMessage?: (msg: string) => void;
}

const MANUAL_ENGINE_CHOICES: Array<{ id: EngineId; label: string }> = [
  { id: 'roster_assignments', label: 'Escalas & Designações' },
  { id: 'territory_logistics', label: 'Territórios & Mapa' },
  { id: 'financial_ledger', label: 'Financeiro (Moeda)' },
  { id: 'tournament_pairings', label: 'Torneios & Chaves' },
  { id: 'incident_command', label: 'Comando ICS' },
  { id: 'live_production_ros', label: 'Régie / Run-of-Show' },
  { id: 'study_synthesis', label: 'Estudos & Pesquisa' },
  { id: 'generic_wbs', label: 'Estrutura WBS Livre' },
];

function compartmentBadgeMeta(compId: SekundoFolderCompartmentId): {
  label: string;
  tone: 'accent' | 'emerald' | 'amber' | 'danger' | 'neutral';
} {
  switch (compId) {
    case 'private_host':
      return { label: '🔒 00 · Privado Host', tone: 'neutral' };
    case 'admin_governance':
      return { label: '👑 01 · Só Admins', tone: 'amber' };
    case 'unit_finance':
      return { label: '💰 02 · Financeiro', tone: 'amber' };
    case 'unit_operations':
      return { label: '👥 03 · Equipe', tone: 'accent' };
    case 'public_readonly':
      return { label: '👁️ 04 · Consulta Geral', tone: 'emerald' };
    default:
      return { label: '📁 Sekundo/', tone: 'neutral' };
  }
}

function diagnosisBadgeMeta(status: DriveSandboxFileReport['diagnosis']['status']): {
  label: string;
  tone: 'emerald' | 'amber' | 'danger' | 'neutral';
} {
  if (status === 'ok') return { label: '🟢 Pronta', tone: 'emerald' };
  if (status === 'warning') return { label: '🟡 Com Avisos', tone: 'amber' };
  if (status === 'quarantined') return { label: '🔒 Quarentena', tone: 'amber' };
  return { label: '🔴 Erro de Leitura', tone: 'danger' };
}

export function DriveFolderHealthPanel({
  session,
  loadedFileIds = [],
  onRequestReauthForMode,
  onSelectPulledSpreadsheet,
  onStatusMessage,
}: DriveFolderHealthPanelProps) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;

  const [discoveryMode, setDiscoveryMode] = useState<GoogleDriveDiscoveryMode>(() =>
    getConfiguredDriveDiscoveryMode()
  );
  const [pinnedRoot, setPinnedRoot] = useState(() => loadPinnedSekundoRootFolder(session.email));
  const [approvedHosts, setApprovedHosts] = useState(() => loadApprovedHostDigests(session.email));
  const [engineOverrides, setEngineOverrides] = useState(() =>
    loadManualEngineOverrides(session.email)
  );
  const [sandbox, setSandbox] = useState<DriveFolderSandboxDiscoveryResult | null>(null);
  const [scanning, setScanning] = useState<boolean>(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [expandedFileId, setExpandedFileId] = useState<string | null>(null);

  // Compartment share quick invite state
  const [shareTargetFolderId, setShareTargetFolderId] = useState<string | null>(null);
  const [shareEmailDraft, setShareEmailDraft] = useState<string>('');
  const [shareRoleDraft, setShareRoleDraft] = useState<PrivateDriveRole>('reader');

  const persistDiagnosticsSummary = useCallback(
    (result: DriveFolderSandboxDiscoveryResult) => {
      const okCount = result.files.filter((f) => f.diagnosis.status === 'ok').length;
      const warningCount = result.files.filter((f) => f.diagnosis.status === 'warning').length;
      const errorCount = result.files.filter((f) => f.diagnosis.status === 'error').length;
      const quarantinedCount =
        result.quarantinedCompartments.length +
        result.files.filter((f) => f.diagnosis.status === 'quarantined').length;
      const firstLeak = result.inheritanceAudits.find((a) => !a.safe);
      const firstErrFile = result.files.find(
        (f) => f.diagnosis.status === 'error' || f.diagnosis.status === 'warning'
      );

      saveCachedFolderDiagnosticsSummary({
        accountScope: hashDriveAccountScope(session.email),
        rootFolderName: result.rootFolder?.name || pinnedRoot?.name || 'Sekundo',
        totalFiles: result.files.length,
        okCount,
        warningCount,
        errorCount,
        quarantinedCount,
        hasInheritanceLeak: Boolean(firstLeak),
        inheritanceLeakMessage: firstLeak?.messagePtBr,
        topProblemMessage: firstErrFile
          ? `${firstErrFile.name}: ${firstErrFile.diagnosis.summaryPtBr}`
          : undefined,
        scannedAtIso: result.scannedAtIso,
      });
    },
    [session.email, pinnedRoot?.name]
  );

  const runSandboxScan = useCallback(
    async (overridePinnedId?: string, overrideApprovedDigests?: string[], overrideEngines?: Record<string, EngineId>) => {
      try {
        setScanning(true);
        setPanelError(null);
        const currentPinned = overridePinnedId ?? loadPinnedSekundoRootFolder(session.email)?.folderId;
        const currentDigests =
          overrideApprovedDigests ?? loadApprovedHostDigests(session.email).map((h) => h.hostDigest);
        const currentEngines = overrideEngines ?? loadManualEngineOverrides(session.email);

        const freshSession =
          Date.now() < session.expiresAtMs - 30_000
            ? session
            : await ensureFreshGoogleDriveSession({
                discoveryModeOverride: discoveryMode,
              });
        const res = await discoverSekundoFolderSandbox(freshSession.accessToken, {
          pinnedRootFolderId: currentPinned,
          trustedHostDigests: currentDigests,
          manualEngineOverrides: currentEngines,
        });
        setSandbox(res);
        if (res.rootFolder && !currentPinned) {
          const pin = {
            folderId: res.rootFolder.folderId,
            name: res.rootFolder.name,
            webViewLink: res.rootFolder.webViewLink,
            pinnedAtIso: new Date().toISOString(),
          };
          savePinnedSekundoRootFolder(session.email, pin);
          setPinnedRoot(pin);
        }
        persistDiagnosticsSummary(res);
      } catch (err: any) {
        setPanelError(err?.message || 'Não foi possível ler a pasta Sekundo/ no Google Drive.');
      } finally {
        setScanning(false);
      }
    },
    [session.accessToken, session.email, persistDiagnosticsSummary]
  );

  useEffect(() => {
    void runSandboxScan();
  }, [runSandboxScan]);

  const handleProvisionHierarchy = async () => {
    try {
      setScanning(true);
      setPanelError(null);
      const created = await provisionSekundoFolderHierarchy(session.accessToken, {
        existingRootFolderId: pinnedRoot?.folderId,
      });
      const pin = {
        folderId: created.rootFolder.folderId,
        name: created.rootFolder.name,
        webViewLink: created.rootFolder.webViewLink,
        pinnedAtIso: new Date().toISOString(),
      };
      savePinnedSekundoRootFolder(session.email, pin);
      setPinnedRoot(pin);
      onStatusMessage?.(
        `✅ Estrutura "${created.rootFolder.name}/" pronta com 5 compartimentos isolados (00..04)!`
      );
      await runSandboxScan(created.rootFolder.folderId);
    } catch (err: any) {
      setPanelError(err?.message || 'Erro ao criar a estrutura de pastas Sekundo/ no Drive.');
    } finally {
      setScanning(false);
    }
  };

  const handlePickExistingFolder = async () => {
    try {
      setScanning(true);
      setPanelError(null);
      const clientId = getConfiguredGoogleClientId();
      const picked = await openGoogleDriveFolderPicker({
        accessToken: session.accessToken,
        apiKey: getConfiguredGooglePickerApiKey(),
        appId: extractGoogleCloudProjectNumberFromClientId(clientId),
      });
      if (picked) {
        if (isForbiddenDriveRootFolderName(picked.name)) {
          setPanelError(
            '🛡️ Bloqueio de Segurança: nunca selecione "Meu Drive" (raiz inteira) como pasta Sandbox! Crie ou selecione exclusivamente a subpasta isolada "Sekundo/".'
          );
          return;
        }
        const pin = {
          folderId: picked.folderId,
          name: picked.name,
          pinnedAtIso: new Date().toISOString(),
        };
        savePinnedSekundoRootFolder(session.email, pin);
        setPinnedRoot(pin);
        onStatusMessage?.(`📁 Pasta "${picked.name}/" fixada como Sandbox exclusiva do Sekundo.`);
        await runSandboxScan(picked.folderId);
      }
    } catch (err: any) {
      setPanelError(err?.message || 'Não foi possível selecionar a pasta no Google Picker.');
    } finally {
      setScanning(false);
    }
  };

  const handleAuthorizeFilesInPicker = async (parentFolderId?: string) => {
    try {
      setScanning(true);
      setPanelError(null);
      const clientId = getConfiguredGoogleClientId();
      const pickedList = await openGoogleDriveMultiSpreadsheetPicker({
        accessToken: session.accessToken,
        apiKey: getConfiguredGooglePickerApiKey(),
        appId: extractGoogleCloudProjectNumberFromClientId(clientId),
        multiSelect: true,
        parentFolderId,
      });
      if (pickedList.length > 0) {
        const approvedDigests = loadApprovedHostDigests(session.email).map((h) => h.hostDigest);
        let loadedCount = 0;
        let quarantinedCount = 0;
        for (const item of pickedList) {
          try {
            const pulled = await pullSpaceFromDrive(session.accessToken, item.fileId, {
              trustedHostDigests: approvedDigests,
              enforceHostQuarantine: true,
            });
            if (pulled.diagnosis.status === 'quarantined') {
              quarantinedCount++;
              onSelectPulledSpreadsheet?.(pulled, undefined, undefined);
              continue;
            }
            const spaceId: SekundoSpaceId =
              pulled.decoded.spaceId && pulled.decoded.spaceId !== 'personal_finance'
                ? pulled.decoded.spaceId
                : 'unit_operations';
            const inferredModules = inferModulesFromDecodedSpreadsheet(spaceId, pulled.decoded);
            const binding: DriveSpaceBinding = {
              spaceId,
              fileId: pulled.meta.fileId,
              title: pulled.meta.name,
              webViewLink: pulled.meta.webViewLink,
              modules: inferredModules,
              ownerEmail: pulled.meta.ownerEmail,
              role: pulled.effectiveRole,
              canShare: pulled.meta.canShare,
              lastRevisionId: pulled.meta.headRevisionId,
              lastSyncedAtIso: new Date().toISOString(),
              lastSyncedByEmail: session.email,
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
            onSelectPulledSpreadsheet?.(pulled, upserted.eventId, binding.compartmentId);
            loadedCount++;
          } catch {
            // continue batch for remaining picked spreadsheets
          }
        }
        onStatusMessage?.(
          quarantinedCount > 0
            ? `✅ ${loadedCount} planilha(s) carregada(s) simultaneamente · 🔒 ${quarantinedCount} em quarentena anti-phishing.`
            : `✅ ${loadedCount} planilha(s) autorizada(s) e carregada(s) simultaneamente no Sekundo!`
        );
        await runSandboxScan();
      }
    } catch (err: any) {
      setPanelError(err?.message || 'Erro ao abrir o Google Picker.');
    } finally {
      setScanning(false);
    }
  };

  const handleTrustHost = async (ownerEmail: string) => {
    const updated = approveHostByEmail(session.email, ownerEmail);
    setApprovedHosts(updated);
    onStatusMessage?.(`🛡️ Anfitrião "${ownerEmail}" aprovado. Carregando compartimentos autorizados...`);
    await runSandboxScan(undefined, updated.map((h) => h.hostDigest));
  };

  const handleRevokeHost = async (hostDigest: string, shortTag: string) => {
    const updated = revokeApprovedHostDigest(session.email, hostDigest);
    setApprovedHosts(updated);
    onStatusMessage?.(`${shortTag} removido da lista confiável.`);
    await runSandboxScan(undefined, updated.map((h) => h.hostDigest));
  };

  const handleRevokeLeakPermissions = async (folderId: string, permissionIds: string[]) => {
    try {
      setScanning(true);
      setPanelError(null);
      for (const permId of permissionIds) {
        await revokeDrivePermission(session.accessToken, folderId, permId);
      }
      onStatusMessage?.('🛡️ Permissões inseguras revogadas com sucesso! Re-auditando isolamento...');
      await runSandboxScan();
    } catch (err: any) {
      setPanelError(err?.message || 'Não foi possível revogar permissões automaticamente.');
    } finally {
      setScanning(false);
    }
  };

  const handleGrantSubfolderAccess = async (
    folderId: string,
    compartmentId: SekundoFolderCompartmentId
  ) => {
    try {
      setScanning(true);
      setPanelError(null);
      await grantCompartmentFolderPermission(
        session.accessToken,
        folderId,
        compartmentId,
        shareEmailDraft.trim(),
        shareRoleDraft,
        { sendNotificationEmail: true }
      );
      onStatusMessage?.(
        `✅ E-mail "${shareEmailDraft.trim()}" autorizado em ${SEKUNDO_FOLDER_COMPARTMENTS[compartmentId].folderName} (${shareRoleDraft === 'writer' ? 'Editor' : 'Leitor'}).`
      );
      setShareEmailDraft('');
      setShareTargetFolderId(null);
      await runSandboxScan();
    } catch (err: any) {
      setPanelError(err?.message || 'Erro ao compartilhar subpasta.');
    } finally {
      setScanning(false);
    }
  };

  const handleImportSandboxFile = async (
    file: DriveSandboxFileReport,
    opts?: { autoShiftHeaders?: boolean; forcedEngineId?: EngineId }
  ) => {
    try {
      setScanning(true);
      setPanelError(null);
      const effectiveEngine = opts?.forcedEngineId || engineOverrides[file.fileId];
      const isPrivateHostFile = file.compartmentId === 'private_host' || file.compartmentId === 'root_private';
      const pulled =
        file.pullResult && !opts?.autoShiftHeaders && !opts?.forcedEngineId
          ? file.pullResult
          : await pullSpaceFromDrive(session.accessToken, file.fileId, {
              skipSaveBaseSnapshot: isPrivateHostFile,
              forcedEngineId: effectiveEngine,
              autoShiftHeaders: opts?.autoShiftHeaders,
              compartmentId: file.compartmentId,
              trustedHostDigests: approvedHosts.map((h) => h.hostDigest),
              enforceHostQuarantine: true,
            });

      if (pulled.diagnosis.status === 'quarantined') {
        onSelectPulledSpreadsheet?.(pulled, undefined, file.compartmentId);
        onStatusMessage?.(
          `🔒 "${file.name}" bloqueada em Quarentena Anti-Phishing até você aprovar o anfitrião.`
        );
        return;
      }

      const compDef = SEKUNDO_FOLDER_COMPARTMENTS[file.compartmentId];
      const spaceId: SekundoSpaceId =
        pulled.decoded.spaceId ||
        (compDef.defaultSpaceId === 'personal_finance' ? 'unit_operations' : compDef.defaultSpaceId);

      if (isPrivateHostFile || spaceId === 'personal_finance') {
        // Private Host files stay strictly in-RAM preview (never written to localStorage or shared spaces)
        onSelectPulledSpreadsheet?.(pulled, undefined, 'private_host');
        onStatusMessage?.(
          `🔒 "${file.name}" aberta somente em visualização privada (00_Privado_Host — nunca compartilhada nem gravada em cache compartilhável).`
        );
        return;
      }

      const inferredModules = inferModulesFromDecodedSpreadsheet(spaceId, pulled.decoded);

      const binding: DriveSpaceBinding = {
        spaceId,
        fileId: pulled.meta.fileId,
        title: pulled.meta.name,
        webViewLink: pulled.meta.webViewLink,
        modules: inferredModules,
        compartmentId:
          file.compartmentId !== 'root_private' ? file.compartmentId : 'unit_operations',
        folderId: file.folderId,
        ownerEmail: file.ownerEmail,
        forcedEngineId: effectiveEngine,
        role: pulled.effectiveRole,
        canShare: pulled.meta.canShare,
        lastRevisionId: pulled.meta.headRevisionId,
        lastSyncedAtIso: new Date().toISOString(),
        lastSyncedByEmail: session.email,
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
      const eventId = upserted.eventId || buildDriveEventId(spaceId, pulled.meta.fileId);
      onSelectPulledSpreadsheet?.(pulled, eventId, file.compartmentId);
      onStatusMessage?.(
        `✅ "${pulled.meta.name}" adicionada às planilhas ativas (${pulled.effectiveRole === 'admin' ? 'Admin' : 'Leitor'} · Engines: ${(pulled.decoded.detectedEngines || []).join(', ') || 'auto'}).`
      );
    } catch (err: any) {
      setPanelError(err?.message || `Falha ao abrir "${file.name}".`);
    } finally {
      setScanning(false);
    }
  };

  const handleImportAllReadyFiles = async () => {
    const readyFiles = (sandbox?.files || []).filter(
      (f) =>
        f.diagnosis.canRender &&
        f.diagnosis.status !== 'quarantined' &&
        f.compartmentId !== 'private_host' &&
        f.compartmentId !== 'root_private'
    );
    if (readyFiles.length === 0) return;
    let importedCount = 0;
    for (const file of readyFiles) {
      await handleImportSandboxFile(file);
      importedCount++;
    }
    if (importedCount > 0) {
      onStatusMessage?.(
        `✅ ${importedCount} planilha(s) carregada(s) simultaneamente na pasta Sekundo/!`
      );
    }
  };

  const handleForceEngine = async (file: DriveSandboxFileReport, engineId: EngineId) => {
    const nextOverrides = saveManualEngineOverride(session.email, file.fileId, engineId);
    setEngineOverrides(nextOverrides);
    onStatusMessage?.(`🔧 Engine "${engineId}" aplicada manualmente a "${file.name}". Revalidando...`);
    await runSandboxScan(undefined, undefined, nextOverrides);
  };

  const leakAlerts = (sandbox?.inheritanceAudits || []).filter((a) => !a.safe);
  const readyOperationalFilesCount = (sandbox?.files || []).filter(
    (f) =>
      f.diagnosis.canRender &&
      f.diagnosis.status !== 'quarantined' &&
      f.compartmentId !== 'private_host' &&
      f.compartmentId !== 'root_private'
  ).length;
  const loadedFileIdSet = new Set(loadedFileIds);

  return (
    <View style={{ gap: 14 }} testID="drive-folder-sandbox-panel">
      {/* Header & Folder Sandbox Configuration */}
      <SekundoCard style={styles.card}>
        <SekundoSectionHeader
          title="Pasta Sandbox Sekundo/ (Confinada & Zero Varredura)"
          meta={`Conta: ${session.email} · O Sekundo lê EXCLUSIVAMENTE a pasta configurada e compartimentos autorizados — nunca varre seu Google Drive pessoal.`}
        />

        {/* SEC-CRIT-01: Strict Server-Enforced `drive.file` Blindagem Banner (`drive.readonly` permanently disabled) */}
        <View
          testID="drive-mode-casa-free"
          style={[
            styles.modeChip,
            {
              borderColor: c.emerald,
              backgroundColor: c.emeraldSoft,
            },
          ]}
        >
          <Text style={[styles.chipTitle, { color: c.inkPrimary }]}>
            🛡️ Blindagem Total da Árvore Sekundo (Somente drive.file · Zero Acesso a Outras Pastas)
          </Text>
          <Text style={[styles.chipSub, { color: c.inkSecondary }]}>
            O escopo drive.readonly foi bloqueado permanentemente. O próprio servidor do Google impede o Sekundo (ou qualquer invasor) de enxergar ou ler qualquer outra pasta pessoal do seu Drive além dos arquivos criados pelo Sekundo ou selecionados por você no Picker.
          </Text>
        </View>

        {/* Action Buttons */}
        <View style={styles.rowWrap}>
          <SekundoButton
            testID="drive-provision-hierarchy-btn"
            size="sm"
            variant="primary"
            icon="folder"
            label={
              sandbox?.rootFolder
                ? 'Verificar / Completar 5 Pastas'
                : 'Criar Estrutura Sekundo/ (00..04)'
            }
            onPress={handleProvisionHierarchy}
            disabled={scanning}
          />
          <SekundoButton
            testID="drive-pick-root-folder-btn"
            size="sm"
            variant="secondary"
            icon="search"
            label="Escolher Pasta Existente"
            onPress={handlePickExistingFolder}
            disabled={scanning}
          />
          <SekundoButton
            testID="drive-scan-sandbox-btn"
            size="sm"
            variant="secondary"
            icon="sync"
            label={scanning ? 'Escaneando...' : 'Atualizar Pasta Sekundo/'}
            onPress={() => runSandboxScan()}
            disabled={scanning}
          />
          <SekundoButton
            testID="drive-authorize-picker-btn"
            size="sm"
            variant="secondary"
            icon="upload"
            label="Autorizar Planilhas (Picker)"
            onPress={() => handleAuthorizeFilesInPicker(pinnedRoot?.folderId)}
            disabled={scanning}
          />
        </View>

        {pinnedRoot && (
          <View style={[styles.pinnedBar, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
            <Text style={[styles.rowSub, { color: c.inkPrimary, flex: 1 }]}>
              📁 Pasta Sandbox ativa: <Text style={{ fontWeight: '800' }}>{pinnedRoot.name}/</Text>{' '}
              ({pinnedRoot.folderId.slice(0, 12)}…)
            </Text>
            {pinnedRoot.webViewLink && (
              <SekundoButton
                size="sm"
                variant="ghost"
                icon="externalLink"
                label="Abrir no Drive"
                onPress={() => {
                  try {
                    Linking.openURL(assertSafeGoogleDriveUrl(pinnedRoot.webViewLink!));
                  } catch (err: any) {
                    setPanelError(err?.message || 'URL bloqueada.');
                  }
                }}
              />
            )}
          </View>
        )}
      </SekundoCard>

      {panelError && (
        <SekundoCard style={{ borderColor: c.danger, backgroundColor: c.dangerSoft }}>
          <Text style={{ color: c.danger, fontSize: 13, fontWeight: '700' }}>{panelError}</Text>
        </SekundoCard>
      )}

      {/* CRITICAL Inheritance & Per-File Leak Alerts */}
      {leakAlerts.map((audit, idx) => {
        const targetFolder =
          audit.compartmentId === 'root_private'
            ? sandbox?.rootFolder
            : sandbox?.compartments.find((comp) => comp.compartmentId === audit.compartmentId);
        const revokeTargetId = audit.targetResourceId || targetFolder?.folderId;
        return (
          <View
            key={`leak-${audit.compartmentId}-${audit.targetResourceId || idx}`}
            testID={`drive-inheritance-leak-${audit.compartmentId}`}
          >
            <SekundoCard
              style={{ borderColor: c.danger, backgroundColor: c.dangerSoft, gap: 10 }}
            >
              <View style={styles.rowBetween}>
                <Text style={{ color: c.danger, fontSize: 14, fontWeight: '800', flex: 1 }}>
                  🚨 ALERTA DE SEGURANÇA — {audit.folderName}
                  {audit.resourceKind === 'file' ? '' : '/'}
                </Text>
                <SekundoBadge
                  label={
                    audit.resourceKind === 'file'
                      ? 'Vazamento em Planilha'
                      : 'Vazamento de Isolamento'
                  }
                  tone="danger"
                />
              </View>
              <Text style={{ color: c.inkPrimary, fontSize: 13, lineHeight: 19 }}>
                {audit.messagePtBr}
              </Text>
              {revokeTargetId && audit.offendingPermissionIds.length > 0 && (
                <View style={styles.rowWrap}>
                  <SekundoButton
                    size="sm"
                    variant="primary"
                    icon="shield"
                    label={`Revogar ${audit.offendingPermissionIds.length} Acesso(s) Inseguro(s)`}
                    onPress={() =>
                      handleRevokeLeakPermissions(revokeTargetId, audit.offendingPermissionIds)
                    }
                    disabled={scanning}
                  />
                </View>
              )}
            </SekundoCard>
          </View>
        );
      })}

      {/* Trust-On-First-Host Quarantine Gate (Anti-Drive-Phishing) */}
      {(sandbox?.quarantinedCompartments.length || 0) > 0 && (
        <View testID="drive-quarantine-hosts-card">
          <SekundoCard
            style={{ borderColor: c.amber, backgroundColor: c.amberSoft, gap: 10 }}
          >
            <SekundoSectionHeader
              title="🔒 Quarentena Anti-Phishing — Novos Anfitriões Detectados"
              meta="Confirme 1 única vez se você conhece o proprietário antes de o Sekundo carregar as planilhas compartilhadas."
            />
            {sandbox!.quarantinedCompartments.map((qComp) => (
              <View
                key={qComp.folderId}
                style={[styles.itemBox, { backgroundColor: c.surface, borderColor: c.amber }]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>
                    📁 {qComp.name}/ ({compartmentBadgeMeta(qComp.compartmentId).label})
                  </Text>
                  <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                    Proprietário verificado pelo Google:{' '}
                    <Text style={{ fontWeight: '800', color: c.inkPrimary }}>
                      {qComp.ownerEmail || 'Desconhecido'}
                    </Text>{' '}
                    · Seu papel: {qComp.canEdit ? 'Editor (Admin)' : 'Leitor (Somente Consulta)'}
                  </Text>
                </View>
                {qComp.ownerEmail && (
                  <SekundoButton
                    testID={`drive-trust-host-${qComp.ownerEmail}`}
                    size="sm"
                    variant="primary"
                    icon="check"
                    label="Confiar neste Anfitrião"
                    onPress={() => handleTrustHost(qComp.ownerEmail!)}
                    disabled={scanning}
                  />
                )}
              </View>
            ))}
          </SekundoCard>
        </View>
      )}

      {/* Compartments Hierarchy (00..04) */}
      {(sandbox?.compartments.length || 0) > 0 && (
        <SekundoCard style={styles.card}>
          <SekundoSectionHeader
            title="Compartimentos Isolados da Pasta Sekundo/"
            meta="A raiz Sekundo/ nunca é compartilhada. Compartilhe apenas as subpastas 01 a 04 com os e-mails autorizados."
          />
          <View style={{ gap: 8 }}>
            {sandbox!.compartments.map((comp) => {
              const def = SEKUNDO_FOLDER_COMPARTMENTS[comp.compartmentId];
              const badge = compartmentBadgeMeta(comp.compartmentId);
              const fileCount = sandbox!.files.filter((f) => f.folderId === comp.folderId).length;
              const isSharingThis = shareTargetFolderId === comp.folderId;
              return (
                <View
                  key={comp.folderId}
                  testID={`drive-compartment-${comp.compartmentId}`}
                  style={[styles.compBox, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}
                >
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.rowWrap}>
                        <SekundoBadge label={badge.label} tone={badge.tone} />
                        <SekundoBadge
                          label={comp.canEdit ? 'Editor' : 'Leitor'}
                          tone={comp.canEdit ? 'accent' : 'emerald'}
                        />
                        <SekundoBadge label={`${fileCount} arquivo(s)`} tone="neutral" />
                      </View>
                      <Text style={[styles.rowSub, { color: c.inkSecondary }]}>{def.description}</Text>
                      {!comp.ownedByMe && comp.ownerEmail && (
                        <Text style={[styles.rowSub, { color: c.inkMuted }]}>
                          Anfitrião: {comp.ownerEmail}
                        </Text>
                      )}
                    </View>
                    <View style={styles.rowWrap}>
                      {comp.canShare && def.shareable && (
                        <SekundoButton
                          size="sm"
                          variant="secondary"
                          icon="share"
                          label="Convidar E-mail"
                          onPress={() => {
                            setShareTargetFolderId(isSharingThis ? null : comp.folderId);
                            setShareRoleDraft('reader');
                          }}
                        />
                      )}
                      <SekundoButton
                        size="sm"
                        variant="ghost"
                        icon="externalLink"
                        label="Abrir Pasta"
                        onPress={() => {
                          try {
                            Linking.openURL(assertSafeGoogleDriveUrl(comp.webViewLink));
                          } catch (err: any) {
                            setPanelError(err?.message || 'URL bloqueada.');
                          }
                        }}
                      />
                    </View>
                  </View>

                  {isSharingThis && def.shareable && (
                    <View style={[styles.shareDrawer, { borderTopColor: c.border }]}>
                      <TextInput
                        value={shareEmailDraft}
                        onChangeText={setShareEmailDraft}
                        placeholder="email.autorizado@gmail.com"
                        placeholderTextColor={c.inkMuted}
                        autoCapitalize="none"
                        keyboardType="email-address"
                        style={[
                          styles.input,
                          {
                            flex: 1,
                            minWidth: 200,
                            backgroundColor: c.inputBg,
                            borderColor: c.inputBorder,
                            color: c.inkPrimary,
                          },
                        ]}
                      />
                      <SekundoButton
                        size="sm"
                        variant={shareRoleDraft === 'reader' ? 'primary' : 'secondary'}
                        label="👁️ Leitor"
                        onPress={() => setShareRoleDraft('reader')}
                      />
                      {def.allowsEditors && (
                        <SekundoButton
                          size="sm"
                          variant={shareRoleDraft === 'writer' ? 'primary' : 'secondary'}
                          label="✏️ Editor"
                          onPress={() => setShareRoleDraft('writer')}
                        />
                      )}
                      <SekundoButton
                        size="sm"
                        variant="primary"
                        icon="check"
                        label="Autorizar"
                        onPress={() => handleGrantSubfolderAccess(comp.folderId, comp.compartmentId)}
                        disabled={scanning || !shareEmailDraft.trim()}
                      />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </SekundoCard>
      )}

      {/* Discovered Spreadsheets & Full Diagnostics */}
      <SekundoCard style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <SekundoSectionHeader
              title={`Planilhas & Diagnóstico na Pasta Sekundo/ (${sandbox?.files.length || 0})`}
              meta="Você pode carregar várias planilhas ao mesmo tempo! Toque em cada uma ou carregue todas juntas em 1 toque."
            />
          </View>
          {readyOperationalFilesCount >= 2 && (
            <SekundoButton
              testID="drive-load-all-ready-btn"
              size="sm"
              variant="primary"
              icon="download"
              label={`Carregar Todas (${readyOperationalFilesCount})`}
              onPress={handleImportAllReadyFiles}
              disabled={scanning}
            />
          )}
        </View>

        {(!sandbox || sandbox.files.length === 0) ? (
          <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
            {scanning
              ? 'Verificando arquivos na pasta Sekundo/...'
              : 'Nenhuma planilha encontrada ainda dentro dos compartimentos autorizados. Crie a estrutura Sekundo/, adicione planilhas nas subpastas ou clique em "Autorizar Planilhas (Picker)".'}
          </Text>
        ) : (
          <View style={{ gap: 10 }}>
            {sandbox.files.map((file) => {
              const diag = file.diagnosis;
              const dBadge = diagnosisBadgeMeta(diag.status);
              const cBadge = compartmentBadgeMeta(file.compartmentId);
              const isLoadedNow = loadedFileIdSet.has(file.fileId);
              const isExpanded = expandedFileId === file.fileId || diag.status !== 'ok';
              return (
                <View
                  key={file.fileId}
                  testID={`drive-file-card-${file.fileId}`}
                  style={[
                    styles.fileCard,
                    {
                      backgroundColor: c.surfaceMuted,
                      borderColor: isLoadedNow
                        ? c.emerald
                        : diag.status === 'error'
                          ? c.danger
                          : diag.status === 'warning' || diag.status === 'quarantined'
                            ? c.amber
                            : c.border,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <View style={styles.rowWrap}>
                        <Text style={[styles.rowTitle, { color: c.inkPrimary }]}>{file.name}</Text>
                        {isLoadedNow && <SekundoBadge label="✅ Carregada" tone="emerald" />}
                        <SekundoBadge label={dBadge.label} tone={dBadge.tone} />
                        <SekundoBadge label={cBadge.label} tone={cBadge.tone} />
                        <SekundoBadge
                          label={file.canEdit ? 'Admin' : 'Leitor'}
                          tone={file.canEdit ? 'accent' : 'emerald'}
                        />
                      </View>
                      <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                        {diag.summaryPtBr}
                      </Text>
                    </View>

                    <View style={styles.rowWrap}>
                      {diag.canRender && (
                        <SekundoButton
                          testID={`drive-open-file-${file.fileId}`}
                          size="sm"
                          variant={isLoadedNow ? 'secondary' : 'primary'}
                          icon={isLoadedNow ? 'check' : 'download'}
                          label={isLoadedNow ? 'Recarregar' : 'Carregar & Abrir'}
                          onPress={() => handleImportSandboxFile(file)}
                          disabled={scanning}
                        />
                      )}
                      {diag.canAutoShiftHeaders && (
                        <SekundoButton
                          testID={`drive-autoshift-${file.fileId}`}
                          size="sm"
                          variant="primary"
                          icon="sparkles"
                          label="Auto-ajustar Cabeçalhos"
                          onPress={() => handleImportSandboxFile(file, { autoShiftHeaders: true })}
                          disabled={scanning}
                        />
                      )}
                      {diag.needsPickerAuthorization && (
                        <SekundoButton
                          size="sm"
                          variant="primary"
                          icon="folder"
                          label="Autorizar no Picker"
                          onPress={() => handleAuthorizeFilesInPicker(file.folderId)}
                          disabled={scanning}
                        />
                      )}
                      {diag.status === 'quarantined' && file.ownerEmail && (
                        <SekundoButton
                          size="sm"
                          variant="primary"
                          icon="check"
                          label="Confiar no Anfitrião"
                          onPress={() => handleTrustHost(file.ownerEmail!)}
                          disabled={scanning}
                        />
                      )}
                      <SekundoButton
                        size="sm"
                        variant="ghost"
                        label={isExpanded ? 'Ocultar Detalhes' : 'Ver Diagnóstico'}
                        onPress={() =>
                          setExpandedFileId(expandedFileId === file.fileId ? null : file.fileId)
                        }
                      />
                    </View>
                  </View>

                  {isExpanded && (
                    <View style={[styles.diagBox, { borderTopColor: c.border }]}>
                      {diag.issues.map((issue, idx) => (
                        <View
                          key={`${issue.code}-${idx}`}
                          style={[
                            styles.issueRow,
                            {
                              backgroundColor: c.surface,
                              borderColor:
                                issue.severity === 'error' || issue.severity === 'critical'
                                  ? c.danger
                                  : issue.severity === 'warning' || issue.severity === 'quarantined'
                                    ? c.amber
                                    : c.border,
                            },
                          ]}
                        >
                          <Text style={[styles.issueTitle, { color: c.inkPrimary }]}>
                            [{issue.code}] {issue.titlePtBr}
                            {issue.tabName ? ` · Aba "${issue.tabName}"` : ''}
                            {issue.rowNumber ? ` · Linha ${issue.rowNumber}` : ''}
                            {issue.columnName ? ` · Coluna "${issue.columnName}"` : ''}
                          </Text>
                          <Text style={[styles.rowSub, { color: c.inkSecondary }]}>
                            {issue.messagePtBr}
                          </Text>
                          <Text style={[styles.fixText, { color: c.accent }]}>
                            💡 Como corrigir: {issue.howToFixPtBr}
                          </Text>
                        </View>
                      ))}

                      {/* Manual Engine Selector when schema is unknown or shifted */}
                      {diag.needsManualEngineSelection && (
                        <View style={{ gap: 6, marginTop: 4 }}>
                          <Text style={[styles.issueTitle, { color: c.inkPrimary }]}>
                            Escolher Engine Manualmente para "{file.name}":
                          </Text>
                          <View style={styles.rowWrap}>
                            {MANUAL_ENGINE_CHOICES.map((choice) => (
                              <SekundoButton
                                key={choice.id}
                                size="sm"
                                variant={
                                  engineOverrides[file.fileId] === choice.id
                                    ? 'primary'
                                    : 'secondary'
                                }
                                label={choice.label}
                                onPress={() => handleForceEngine(file, choice.id)}
                                disabled={scanning}
                              />
                            ))}
                          </View>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* Approved Hosts Allowlist Footer (Zero-PII digests) */}
        {approvedHosts.length > 0 && (
          <View style={[styles.trustedFooter, { borderTopColor: c.border }]}>
            <Text style={[styles.rowSub, { color: c.inkSecondary, fontWeight: '700' }]}>
              Anfitriões confiáveis desta conta (digests anônimos):
            </Text>
            <View style={styles.rowWrap}>
              {approvedHosts.map((host) => (
                <Pressable
                  key={host.hostDigest}
                  onPress={() => handleRevokeHost(host.hostDigest, host.shortTag)}
                  style={[styles.trustedPill, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}
                >
                  <Text style={{ fontSize: 11.5, color: c.inkPrimary }}>
                    ✅ {host.shortTag} ✕
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </SekundoCard>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
  },
  rowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  modeChip: {
    flex: 1,
    minWidth: 240,
    borderWidth: 1.5,
    borderRadius: 10,
    padding: 10,
    gap: 3,
  },
  chipTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  chipSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  pinnedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  itemBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  compBox: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  shareDrawer: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    minHeight: 36,
  },
  fileCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    gap: 10,
  },
  diagBox: {
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  issueRow: {
    padding: 9,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
  },
  issueTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  fixText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  rowSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  trustedFooter: {
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 6,
  },
  trustedPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
});
