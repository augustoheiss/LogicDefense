/**
 * GoogleDrivePrivateSharePanel — Sekundo Private Google Drive & Sheets Sharing UI (Phase D3)
 *
 * Familiar Google-Drive-style sharing with strict security invariants:
 * - Compartmentalized Spaces (Personal Finances physically locked & unshareable;
 *   Unit Operations never leaks Admin Privilege Matrix or finances).
 * - Strictly PRIVATE by email (`type: 'user'`, `reader` / `writer`):
 *   ZERO public (`anyone`) link option — prevents Google indexing or unauthorized access.
 * - Full bidirectional sync Sekundo <-> Google Sheets (Admins can edit in either app!).
 * - Every button has a clear label and adapts to all 3 global themes (Claro / Escuro / Campo).
 */

import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TextInput, Pressable, Linking, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  SHAREABLE_WORKSPACE_SPACES,
  SEKUNDO_WORKSPACE_SPACES,
  encodeWorkspaceSpaceToSheets,
  selectEnginePartitionNodes,
  type SekundoSpaceId,
  type SekundoSpaceModule,
  type PrivateDriveRole,
  type FlatSkeletonEntry,
  type ParticipantProfile,
} from '@sekundo/core';
import {
  getConfiguredGoogleClientId,
  saveLocalGoogleClientId,
  getConfiguredGooglePickerApiKey,
  saveLocalGooglePickerApiKey,
  extractGoogleCloudProjectNumberFromClientId,
  getActiveGoogleDriveSession,
  getRememberedGoogleAccount,
  restorePersistedGoogleDriveSession,
  signInWithGoogleDrive,
  signOutGoogleDriveSession,
  type GoogleDriveSession,
  type RememberedGoogleAccount,
} from '../../sync/googleDriveAuth';
import {
  assertSafeGoogleDriveUrl,
  loadAllDriveFileBindings,
  loadDriveFileBindingById,
  saveDriveSpaceBinding,
  clearDriveSpaceBinding,
  createPrivateSpaceSpreadsheet,
  getDriveFileRemoteMeta,
  listPrivateDrivePermissions,
  grantPrivateUserPermission,
  updatePrivateUserPermission,
  revokeDrivePermission,
  pullSpaceFromDrive,
  pushSpaceToDriveWithMerge,
  openGoogleDriveSpreadsheetPicker,
  extractDriveFileIdFromInput,
  buildSekundoPrivateDriveAppUrl,
  type DriveSpaceBinding,
  type DrivePermissionEntry,
} from '../../sync/googleDriveSheetsAdapter';
import * as localStore from '../../storage/localStorage';
import {
  buildDriveEventId,
  inferModulesFromDecodedSpreadsheet,
  upsertDriveLinkedEventFromDecoded,
  hydrateMissingDriveEventsFromStoredSnapshots,
  loadEventScopedParticipants,
  loadApprovedHostDigests,
} from '../../sync/driveWorkspaceStore';
import { useSekundoTheme } from '../../theme/ThemeContext';
import {
  SekundoButton,
  SekundoCard,
  SekundoSectionHeader,
  SekundoBadge,
  SekundoSegmentedTabs,
} from '../ui/kit';

export interface GoogleDrivePrivateSharePanelProps {
  scheduleRegistry: FlatSkeletonEntry[];
  territoryRegistry: FlatSkeletonEntry[];
  participants: ParticipantProfile[];
  onDriveEventsChanged?: () => void | Promise<void>;
  onOpenPrivilegesForDrive?: (eventId: string, participants: ParticipantProfile[]) => void;
  onWorkspaceHydratedFromDrive?: (payload: {
    eventId?: string;
    spaceId?: SekundoSpaceId;
    scheduleRegistry?: FlatSkeletonEntry[];
    territoryRegistry?: FlatSkeletonEntry[];
    participants?: ParticipantProfile[];
  }) => void;
}

const MODULE_LABELS: Record<SekundoSpaceModule, string> = {
  schedules: 'Programação & Escalas',
  territories: 'Territórios & Mapa (LGPD)',
  territory_cycles: 'Histórico de Ciclos',
  privilege_matrix: 'Matriz de Privilégios (Só Admins)',
  unit_finance: 'Financeiro da Unidade (Separado)',
  personal_finance: 'Finanças Pessoais (Bloqueado)',
};

export function GoogleDrivePrivateSharePanel({
  scheduleRegistry,
  territoryRegistry,
  participants,
  onDriveEventsChanged,
  onOpenPrivilegesForDrive,
  onWorkspaceHydratedFromDrive,
}: GoogleDrivePrivateSharePanelProps) {
  const router = useRouter();
  const { theme } = useSekundoTheme();
  const c = theme.colors;

  const [selectedSpace, setSelectedSpace] = useState<SekundoSpaceId>('unit_operations');
  const [selectedModules, setSelectedModules] = useState<SekundoSpaceModule[]>([
    ...SEKUNDO_WORKSPACE_SPACES.unit_operations.defaultModules,
  ]);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [connectUrlInput, setConnectUrlInput] = useState<string>('');

  // OAuth & Client ID + optional Google Picker API Key setup
  const [clientId, setClientId] = useState<string>(() => getConfiguredGoogleClientId());
  const [clientIdDraft, setClientIdDraft] = useState<string>(() => getConfiguredGoogleClientId());
  const [pickerApiKey, setPickerApiKey] = useState<string>(() => getConfiguredGooglePickerApiKey());
  const [pickerApiKeyDraft, setPickerApiKeyDraft] = useState<string>(() =>
    getConfiguredGooglePickerApiKey()
  );
  const [showSetupGuide, setShowSetupGuide] = useState<boolean>(() => !getConfiguredGoogleClientId());
  const [session, setSession] = useState<GoogleDriveSession | null>(() => getActiveGoogleDriveSession());
  const [rememberedAccount, setRememberedAccount] = useState<RememberedGoogleAccount | null>(() =>
    getRememberedGoogleAccount()
  );

  // Multi-file Drive space bindings & permissions (role & canShare enforced by Google Drive API, never user-chosen)
  const [allFileBindings, setAllFileBindings] = useState<DriveSpaceBinding[]>(() =>
    loadAllDriveFileBindings()
  );
  const [selectedFileIdBySpace, setSelectedFileIdBySpace] = useState<
    Partial<Record<SekundoSpaceId, string>>
  >({});
  const [showAddAnotherSheet, setShowAddAnotherSheet] = useState<boolean>(false);
  const [liveRole, setLiveRole] = useState<'admin' | 'reader' | null>(null);
  const [liveCanShare, setLiveCanShare] = useState<boolean>(false);
  const [permissions, setPermissions] = useState<DrivePermissionEntry[]>([]);
  const [publicLeakIds, setPublicLeakIds] = useState<string[]>([]);
  const [inviteEmail, setInviteEmail] = useState<string>('');
  const [inviteRole, setInviteRole] = useState<PrivateDriveRole>('reader');

  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'emerald' | 'amber' | 'danger'; text: string } | null>(
    null
  );
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const spaceDef = SEKUNDO_WORKSPACE_SPACES[selectedSpace];
  const spaceBindings = allFileBindings.filter((b) => b.spaceId === selectedSpace);
  const activeBinding =
    spaceBindings.find((b) => b.fileId === selectedFileIdBySpace[selectedSpace]) ||
    spaceBindings[0] ||
    null;
  const activeDriveEventId = activeBinding
    ? buildDriveEventId(selectedSpace, activeBinding.fileId)
    : null;
  const effectiveBindingRole: 'admin' | 'reader' =
    liveRole || activeBinding?.role || 'reader';
  const isReaderOnly = Boolean(activeBinding) && effectiveBindingRole === 'reader';
  const canManagePermissions =
    Boolean(activeBinding) &&
    effectiveBindingRole === 'admin' &&
    (liveCanShare || activeBinding?.canShare !== false);

  useEffect(() => {
    let active = true;
    restorePersistedGoogleDriveSession()
      .then(({ session: restored, remembered }) => {
        if (!active) return;
        if (restored) setSession(restored);
        if (remembered) setRememberedAccount(remembered);
      })
      .catch(() => undefined);
    hydrateMissingDriveEventsFromStoredSnapshots()
      .then((count) => {
        if (count > 0) void onDriveEventsChanged?.();
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [onDriveEventsChanged]);

  useEffect(() => {
    const def = SEKUNDO_WORKSPACE_SPACES[selectedSpace];
    setSelectedModules(activeBinding?.modules?.length ? [...activeBinding.modules] : [...def.defaultModules]);
    setCustomTitle(
      activeBinding?.title || `${def.defaultSpreadsheetPrefix}_${new Date().toISOString().slice(0, 10)}`
    );
  }, [selectedSpace, activeBinding?.fileId, activeBinding?.title]);

  const refreshPermissions = useCallback(
    async (tok: string, fileId: string, spaceKey?: SekundoSpaceId) => {
      try {
        const meta = await getDriveFileRemoteMeta(tok, fileId);
        const roleFromGoogle: 'admin' | 'reader' = meta.canEdit ? 'admin' : 'reader';
        setLiveRole(roleFromGoogle);
        setLiveCanShare(meta.canShare);

        if (spaceKey) {
          const current = loadDriveFileBindingById(fileId);
          if (
            current &&
            current.fileId === fileId &&
            (current.role !== roleFromGoogle || current.canShare !== meta.canShare)
          ) {
            saveDriveSpaceBinding({
              ...current,
              role: roleFromGoogle,
              canShare: meta.canShare,
            });
            setAllFileBindings(loadAllDriveFileBindings());
          }
        }

        if (meta.canEdit && meta.canShare) {
          const res = await listPrivateDrivePermissions(tok, fileId);
          setPermissions(res.permissions);
          setPublicLeakIds(res.accidentalPublicPermissionIds);
        } else {
          setPermissions([]);
          setPublicLeakIds([]);
        }
      } catch {
        setPermissions([]);
        setPublicLeakIds([]);
      }
    },
    []
  );

  useEffect(() => {
    setLiveRole(activeBinding?.role || null);
    setLiveCanShare(Boolean(activeBinding?.canShare));
    if (session?.accessToken && activeBinding?.fileId) {
      refreshPermissions(session.accessToken, activeBinding.fileId, selectedSpace);
    } else {
      setPermissions([]);
      setPublicLeakIds([]);
    }
  }, [session?.accessToken, activeBinding?.fileId, selectedSpace, refreshPermissions]);

  const handleSaveClientId = () => {
    const clean = clientIdDraft.trim();
    const cleanPickerKey = pickerApiKeyDraft.trim();
    saveLocalGoogleClientId(clean);
    saveLocalGooglePickerApiKey(cleanPickerKey);
    setClientId(clean);
    setPickerApiKey(cleanPickerKey);
    setShowSetupGuide(false);
    setFeedback({
      tone: clean ? 'emerald' : 'amber',
      text: clean
        ? cleanPickerKey
          ? 'Client ID salvo localmente e Chave do Google Picker mantida em memória RAM nesta sessão. Clique em "Entrar com Google".'
          : 'Google Client ID salvo localmente. Clique em "Entrar com Google" para conectar.'
        : 'Client ID removido do navegador.',
    });
  };

  const handleSignIn = async (forceSelectAccount = false) => {
    try {
      setBusyLabel('Conectando Google...');
      setFeedback(null);
      const nextSession = await signInWithGoogleDrive({
        clientIdOverride: clientId,
        forceSelectAccount,
      });
      setSession(nextSession);
      setRememberedAccount(getRememberedGoogleAccount());
      setFeedback({
        tone: 'emerald',
        text: `Conectado como ${nextSession.email} — sessão persistente salva em cofre cifrado local (mantém login após F5 e reinício).`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Falha ao autenticar no Google.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const handleSignOut = () => {
    signOutGoogleDriveSession();
    setSession(null);
    setRememberedAccount(null);
    setPermissions([]);
    setFeedback({ tone: 'amber', text: 'Sessão Google desconectada (token removido da RAM).' });
  };

  const toggleModule = (mod: SekundoSpaceModule) => {
    setSelectedModules((prev) => {
      if (prev.includes(mod)) {
        if (prev.length === 1) return prev; // keep at least 1 module selected
        return prev.filter((m) => m !== mod);
      }
      return [...prev, mod];
    });
  };

  const handleCreateSpreadsheet = async () => {
    if (!session) {
      setFeedback({ tone: 'amber', text: 'Faça login com sua conta Google primeiro.' });
      return;
    }
    try {
      setBusyLabel('Criando planilha privada...');
      setFeedback(null);
      const encoded = encodeWorkspaceSpaceToSheets({
        spaceId: selectedSpace,
        modules: selectedModules,
        spreadsheetTitle: customTitle.trim() || undefined,
        privacySafeMode: true,
        updatedByEmail: session.email,
        scheduleRegistry,
        territoryRegistry,
        participants,
      });
      const binding = await createPrivateSpaceSpreadsheet(session.accessToken, encoded, {
        scheduleRegistry,
        territoryRegistry,
        participants,
        userEmail: session.email,
      });
      const createdEvent = await upsertDriveLinkedEventFromDecoded({
        binding,
        role: 'admin',
        scheduleRegistry: selectedModules.includes('schedules') ? scheduleRegistry : [],
        territoryRegistry: selectedModules.includes('territories') ? territoryRegistry : [],
        participants: selectedModules.includes('privilege_matrix') ? participants : [],
      });
      setAllFileBindings(loadAllDriveFileBindings());
      setSelectedFileIdBySpace((prev) => ({ ...prev, [selectedSpace]: binding.fileId }));
      setShowAddAnotherSheet(false);
      await onDriveEventsChanged?.();
      await refreshPermissions(session.accessToken, binding.fileId);
      setFeedback({
        tone: 'emerald',
        text: `Planilha privada "${binding.title}" criada no Drive e salva como base dedicada no Sekundo (suas outras planilhas locais no PC continuam 100% isoladas).`,
      });
      onWorkspaceHydratedFromDrive?.({
        eventId: createdEvent.eventId,
        spaceId: selectedSpace,
        scheduleRegistry: selectedModules.includes('schedules') ? scheduleRegistry : undefined,
        territoryRegistry: selectedModules.includes('territories') ? territoryRegistry : undefined,
        participants: selectedModules.includes('privilege_matrix') ? participants : undefined,
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Erro ao criar planilha no Google Drive.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const connectSpreadsheetById = async (parsedId: string) => {
    if (!session) {
      setFeedback({ tone: 'amber', text: 'Faça login com sua conta Google primeiro.' });
      return;
    }
    try {
      setBusyLabel('Conectando e importando planilha...');
      setFeedback(null);
      const approvedDigests = loadApprovedHostDigests(session.email).map((h) => h.hostDigest);
      const pulled = await pullSpaceFromDrive(session.accessToken, parsedId, {
        trustedHostDigests: approvedDigests,
        enforceHostQuarantine: true,
      });
      if (pulled.diagnosis.status === 'quarantined') {
        setFeedback({
          tone: 'amber',
          text: `🔒 Quarentena Anti-Phishing: ${pulled.diagnosis.summaryPtBr} Abra "Pasta Sekundo/" (/drive) para revisar e aprovar este anfitrião antes de importar.`,
        });
        return;
      }
      const effectiveSpaceId: SekundoSpaceId =
        pulled.decoded.spaceId && SEKUNDO_WORKSPACE_SPACES[pulled.decoded.spaceId]
          ? pulled.decoded.spaceId
          : selectedSpace;
      const binding: DriveSpaceBinding = {
        spaceId: effectiveSpaceId,
        fileId: pulled.meta.fileId,
        title: pulled.meta.name,
        webViewLink: pulled.meta.webViewLink,
        modules: inferModulesFromDecodedSpreadsheet(effectiveSpaceId, pulled.decoded),
        role: pulled.effectiveRole,
        canShare: pulled.meta.canShare,
        lastRevisionId: pulled.meta.headRevisionId,
        lastSyncedAtIso: new Date().toISOString(),
        lastSyncedByEmail: session.email,
      };
      saveDriveSpaceBinding(binding);
      const safeParticipants =
        pulled.effectiveRole === 'admin' ? pulled.decoded.participants : [];
      const imported = await upsertDriveLinkedEventFromDecoded({
        binding,
        role: pulled.effectiveRole,
        scheduleRegistry: pulled.decoded.scheduleRegistry,
        territoryRegistry: pulled.decoded.territoryRegistry,
        participants: safeParticipants,
      });
      if (effectiveSpaceId !== selectedSpace) {
        setSelectedSpace(effectiveSpaceId);
      }
      setLiveRole(pulled.effectiveRole);
      setLiveCanShare(pulled.meta.canShare);
      setAllFileBindings(loadAllDriveFileBindings());
      setSelectedFileIdBySpace((prev) => ({ ...prev, [effectiveSpaceId]: binding.fileId }));
      setShowAddAnotherSheet(false);
      setConnectUrlInput('');
      await onDriveEventsChanged?.();
      await refreshPermissions(session.accessToken, binding.fileId, effectiveSpaceId);
      onWorkspaceHydratedFromDrive?.({
        eventId: imported.eventId,
        spaceId: effectiveSpaceId,
        scheduleRegistry:
          pulled.decoded.scheduleRegistry.length > 0 ? pulled.decoded.scheduleRegistry : undefined,
        territoryRegistry:
          pulled.decoded.territoryRegistry.length > 0 ? pulled.decoded.territoryRegistry : undefined,
        participants: pulled.decoded.participants.length > 0 ? pulled.decoded.participants : undefined,
      });
      setFeedback({
        tone: 'emerald',
        text: `Planilha "${binding.title}" importada (${
          pulled.effectiveRole === 'admin'
            ? 'Definido pelo Host: Admin/Editor'
            : 'Definido pelo Host: Leitor · Somente Consulta'
        } · ${imported.scheduleCount} programação · ${imported.territoryCount} territórios · ${
          imported.participantCount
        } privilégios).`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Não foi possível conectar esta planilha.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const handleConnectExistingSheet = async () => {
    const parsedId = extractDriveFileIdFromInput(connectUrlInput);
    if (!parsedId) {
      setFeedback({ tone: 'danger', text: 'Cole uma URL válida do Google Planilhas ou o ID do arquivo.' });
      return;
    }
    await connectSpreadsheetById(parsedId);
  };

  const handleOpenGooglePicker = async () => {
    if (!session) {
      setFeedback({ tone: 'amber', text: 'Faça login com sua conta Google primeiro.' });
      return;
    }
    const appId = extractGoogleCloudProjectNumberFromClientId(clientId);
    try {
      setBusyLabel('Abrindo Google Picker...');
      setFeedback(null);
      const picked = await openGoogleDriveSpreadsheetPicker({
        accessToken: session.accessToken,
        apiKey: pickerApiKey,
        appId,
      });
      setBusyLabel(null);
      if (picked?.fileId) {
        await connectSpreadsheetById(picked.fileId);
      }
    } catch (err: any) {
      setBusyLabel(null);
      setFeedback({ tone: 'danger', text: err?.message || 'Não foi possível abrir o Google Picker.' });
    }
  };

  const handlePushSync = async () => {
    if (!session || !activeBinding) return;
    try {
      setBusyLabel('Sincronizando (merge 3-vias)...');
      setFeedback(null);
      const driveEventId = buildDriveEventId(selectedSpace, activeBinding.fileId);
      const [driveEventState, driveSkeleton, drivePrivs] = await Promise.all([
        localStore.loadEventState(driveEventId).catch(() => null),
        localStore.loadSkeleton(driveEventId).catch(() => null),
        loadEventScopedParticipants(driveEventId).catch(() => null),
      ]);
      const driveScheds = driveSkeleton
        ? selectEnginePartitionNodes(driveSkeleton, 'roster_assignments')
        : [];
      const driveTerrs = driveSkeleton
        ? selectEnginePartitionNodes(driveSkeleton, 'territory_logistics')
        : [];

      // Strict Drive vs Local PC Isolation: once the Drive base exists, NEVER leak local PC data into its push!
      const hasInitializedDriveBase = Boolean(driveEventState?.config?.driveSync);
      const freshSchedules =
        driveScheds.length > 0 || hasInitializedDriveBase ? driveScheds : scheduleRegistry;
      const freshTerritories =
        driveTerrs.length > 0 || hasInitializedDriveBase ? driveTerrs : territoryRegistry;
      const freshParticipants =
        (drivePrivs && drivePrivs.length > 0) || hasInitializedDriveBase
          ? drivePrivs || []
          : participants;

      const res = await pushSpaceToDriveWithMerge(
        session.accessToken,
        { ...activeBinding, modules: selectedModules, title: customTitle.trim() || activeBinding.title },
        {
          scheduleRegistry: freshSchedules,
          territoryRegistry: freshTerritories,
          participants: freshParticipants,
          userEmail: session.email,
          privacySafeMode: true,
        }
      );
      const updatedBinding = loadDriveFileBindingById(activeBinding.fileId) || {
        ...activeBinding,
        lastRevisionId: res.newRevisionId,
        lastSyncedAtIso: new Date().toISOString(),
      };
      await upsertDriveLinkedEventFromDecoded({
        binding: updatedBinding,
        role: 'admin',
        scheduleRegistry: selectedModules.includes('schedules') ? res.finalSchedules : driveScheds,
        territoryRegistry: selectedModules.includes('territories') ? res.finalTerritories : driveTerrs,
        participants: selectedModules.includes('privilege_matrix')
          ? res.finalParticipants
          : freshParticipants,
      });
      setAllFileBindings(loadAllDriveFileBindings());
      await onDriveEventsChanged?.();
      if (res.mergedWithRemoteChanges) {
        onWorkspaceHydratedFromDrive?.({
          eventId: driveEventId,
          spaceId: selectedSpace,
          scheduleRegistry: selectedModules.includes('schedules') ? res.finalSchedules : undefined,
          territoryRegistry: selectedModules.includes('territories') ? res.finalTerritories : undefined,
          participants: selectedModules.includes('privilege_matrix') ? res.finalParticipants : undefined,
        });
      }
      setFeedback({
        tone: 'emerald',
        text: res.mergedWithRemoteChanges
          ? `Sincronizado com merge seguro! Alterações feitas no Google Planilhas foram mescladas (${res.conflicts.length} conflito(s) resolvido(s)).`
          : 'Planilha Google atualizada com sucesso (somente esta base vinculada · 100% privada).',
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Erro ao sincronizar com Google Planilhas.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const handlePullFromSheets = async () => {
    if (!session || !activeBinding) return;
    try {
      setBusyLabel('Puxando do Google Planilhas...');
      setFeedback(null);
      const approvedDigests = loadApprovedHostDigests(session.email).map((h) => h.hostDigest);
      const pulled = await pullSpaceFromDrive(session.accessToken, activeBinding.fileId, {
        trustedHostDigests: approvedDigests,
        enforceHostQuarantine: true,
      });
      if (pulled.diagnosis.status === 'quarantined') {
        setFeedback({
          tone: 'amber',
          text: `🔒 Quarentena Anti-Phishing: ${pulled.diagnosis.summaryPtBr} Aprove este anfitrião em /drive antes de puxar.`,
        });
        return;
      }
      const updatedBinding: DriveSpaceBinding = {
        ...activeBinding,
        title: pulled.meta.name,
        webViewLink: pulled.meta.webViewLink,
        modules: pulled.decoded.modules.length > 0 ? pulled.decoded.modules : activeBinding.modules,
        role: pulled.effectiveRole,
        canShare: pulled.meta.canShare,
        lastRevisionId: pulled.meta.headRevisionId,
        lastSyncedAtIso: new Date().toISOString(),
        lastSyncedByEmail: session.email,
      };
      saveDriveSpaceBinding(updatedBinding);
      setLiveRole(pulled.effectiveRole);
      setLiveCanShare(pulled.meta.canShare);
      const safeParticipants =
        pulled.effectiveRole === 'admin' ? pulled.decoded.participants : [];
      const imported = await upsertDriveLinkedEventFromDecoded({
        binding: updatedBinding,
        role: pulled.effectiveRole,
        scheduleRegistry: pulled.decoded.scheduleRegistry,
        territoryRegistry: pulled.decoded.territoryRegistry,
        participants: safeParticipants,
      });
      setAllFileBindings(loadAllDriveFileBindings());
      await onDriveEventsChanged?.();
      onWorkspaceHydratedFromDrive?.({
        eventId: imported.eventId,
        spaceId: selectedSpace,
        scheduleRegistry:
          pulled.decoded.scheduleRegistry.length > 0 ? pulled.decoded.scheduleRegistry : undefined,
        territoryRegistry:
          pulled.decoded.territoryRegistry.length > 0 ? pulled.decoded.territoryRegistry : undefined,
        participants: pulled.decoded.participants.length > 0 ? pulled.decoded.participants : undefined,
      });
      setFeedback({
        tone: 'emerald',
        text: `Base "${updatedBinding.title}" atualizada a partir do Google Planilhas (${imported.scheduleCount} programação · ${imported.territoryCount} territórios · ${imported.participantCount} privilégios). Suas planilhas locais no PC não foram alteradas.`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Erro ao puxar alterações do Google Planilhas.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const handleAddPerson = async () => {
    if (!session || !activeBinding) return;
    try {
      setBusyLabel('Autorizando e-mail...');
      setFeedback(null);
      await grantPrivateUserPermission(
        session.accessToken,
        activeBinding.fileId,
        inviteEmail,
        inviteRole,
        {
          sendNotificationEmail: true,
          emailMessage: `Acesso privado Sekundo (${inviteRole === 'writer' ? 'Administrador' : 'Leitor'}): abra no App em ${buildSekundoPrivateDriveAppUrl(activeBinding.fileId, selectedSpace)}`,
        }
      );
      setInviteEmail('');
      await refreshPermissions(session.accessToken, activeBinding.fileId);
      setFeedback({
        tone: 'emerald',
        text: `E-mail autorizado com acesso privado (${inviteRole === 'writer' ? 'Admin/Editor' : 'Leitor'}).`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Erro ao adicionar permissão.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const handleTogglePersonRole = async (perm: DrivePermissionEntry) => {
    if (!session || !activeBinding || !perm.emailAddress) return;
    const nextRole: PrivateDriveRole = perm.role === 'writer' ? 'reader' : 'writer';
    try {
      setBusyLabel('Atualizando papel...');
      await updatePrivateUserPermission(
        session.accessToken,
        activeBinding.fileId,
        perm.id,
        perm.emailAddress,
        nextRole
      );
      await refreshPermissions(session.accessToken, activeBinding.fileId);
      setFeedback({
        tone: 'emerald',
        text: `${perm.emailAddress} agora é ${nextRole === 'writer' ? 'Admin (Editor)' : 'Leitor (Somente Consulta)'}.`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Erro ao alterar papel.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const handleRevokePerson = async (permId: string, label?: string) => {
    if (!session || !activeBinding) return;
    try {
      setBusyLabel('Revogando acesso...');
      await revokeDrivePermission(session.accessToken, activeBinding.fileId, permId);
      await refreshPermissions(session.accessToken, activeBinding.fileId);
      setFeedback({
        tone: 'amber',
        text: `Acesso revogado imediatamente${label ? ` para ${label}` : ''}.`,
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Erro ao revogar permissão.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const handleRevokePublicLeaks = async () => {
    if (!session || !activeBinding || publicLeakIds.length === 0) return;
    try {
      setBusyLabel('Fechando acesso público...');
      for (const pid of publicLeakIds) {
        await revokeDrivePermission(session.accessToken, activeBinding.fileId, pid);
      }
      await refreshPermissions(session.accessToken, activeBinding.fileId);
      setFeedback({
        tone: 'emerald',
        text: 'Acesso público removido! A planilha voltou a ser 100% privada por e-mail.',
      });
    } catch (err: any) {
      setFeedback({ tone: 'danger', text: err?.message || 'Erro ao remover permissão pública.' });
    } finally {
      setBusyLabel(null);
    }
  };

  const privateAppUrl = activeBinding
    ? buildSekundoPrivateDriveAppUrl(activeBinding.fileId, selectedSpace)
    : '';

  const handleCopyPrivateLink = async () => {
    if (!privateAppUrl) return;
    await Clipboard.setStringAsync(privateAppUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <View style={styles.root}>
      {/* Shortcut to Confined Folder Sandbox `Sekundo/` & Spreadsheet Diagnostics */}
      <SekundoCard style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
            <Text style={{ fontSize: 13.5, fontWeight: '800', color: c.inkPrimary }}>
              📁 Novo: Pasta Sandbox Sekundo/ (5 Compartimentos Isolados + Auto-Diagnóstico)
            </Text>
            <Text style={[styles.descText, { color: c.inkSecondary }]}>
              Organize suas planilhas na pasta privada Sekundo/ (00 Privado a 04 Consulta Geral). O app lê somente essa pasta, audita vazamento por herança e diagnostica planilhas com erro automaticamente.
            </Text>
          </View>
          <SekundoButton
            testID="share-open-folder-sandbox-btn"
            size="sm"
            variant="primary"
            icon="folder"
            label="Abrir Pasta Sekundo/"
            onPress={() => router.push('/drive' as any)}
          />
        </View>
      </SekundoCard>

      {/* Space Isolation Selector */}
      <SekundoCard style={styles.card}>
        <SekundoSectionHeader
          title="1. Escolha o Espaço Isolado (Compartimento)"
          meta="Cada espaço gera sua própria planilha privada — zero mistura entre contas pessoais e equipe"
        />
        <SekundoSegmentedTabs
          value={selectedSpace}
          onChange={(v) => setSelectedSpace(v as SekundoSpaceId)}
          options={SHAREABLE_WORKSPACE_SPACES.map((s) => ({
            id: s.id,
            label: s.shortLabel,
          }))}
        />
        <Text style={[styles.descText, { color: c.inkSecondary }]}>{spaceDef.description}</Text>

        {/* Allowed Modules Checkboxes */}
        <View style={styles.moduleRow}>
          {spaceDef.allowedModules.map((mod) => {
            const checked = selectedModules.includes(mod);
            return (
              <Pressable
                key={mod}
                onPress={() => toggleModule(mod)}
                style={[
                  styles.moduleChip,
                  {
                    backgroundColor: checked ? c.accentSoft : c.surfaceMuted,
                    borderColor: checked ? c.accent : c.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: checked ? c.accent : c.inkSecondary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {checked ? '✓ ' : '+ '}
                  {MODULE_LABELS[mod]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Physical Lock Banner for Personal Finances & Local PC Isolation */}
        <View style={[styles.lockBanner, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
          <SekundoBadge label="Planilhas Locais do PC: Só PC" tone="emerald" />
          <SekundoBadge label="Finanças Pessoais: Bloqueado" tone="danger" />
          <SekundoBadge label="Link Público: Proibido" tone="emerald" />
          <SekundoBadge label="LGPD Notas: Removidas" tone="accent" />
        </View>
      </SekundoCard>

      {/* Google OAuth Connection & 5-Min Cloud Setup */}
      <SekundoCard style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <SekundoSectionHeader
              title="2. Conta Google (Login Persistente por E-mail)"
              meta="Sessão cifrada no dispositivo (AES-256-GCM · mantém login após F5 e reinício do PC)"
            />
          </View>
          <SekundoButton
            size="sm"
            variant="ghost"
            icon="sliders"
            label="Configurar"
            onPress={() => setShowSetupGuide((prev) => !prev)}
          />
        </View>

        {showSetupGuide && (
          <View style={[styles.setupBox, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
            <Text style={[styles.setupTitle, { color: c.inkPrimary }]}>
              Avançado / Self-Hosting — Credenciais Google Cloud (Opcional)
            </Text>
            <Text style={[styles.setupStep, { color: c.inkSecondary }]}>
              No site oficial (sekundo.heisslab.com.br), o Login Google e o botão Picker já vêm prontos — basta clicar em "Entrar com Google" sem configurar nada aqui.{'\n\n'}
              Só altere os campos abaixo se você estiver hospedando o Sekundo em um domínio próprio ou usando um projeto Google Cloud corporativo (ative Google Drive API + Google Sheets API + Google Picker API com escopo drive.file):
            </Text>
            <View style={styles.inlineInputRow}>
              <TextInput
                value={clientIdDraft}
                onChangeText={setClientIdDraft}
                placeholder="123456789-xxxx.apps.googleusercontent.com"
                placeholderTextColor={c.inkMuted}
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                ]}
              />
              <SekundoButton size="sm" variant="primary" icon="check" label="Salvar" onPress={handleSaveClientId} />
              <SekundoButton
                size="sm"
                variant="secondary"
                icon="externalLink"
                label="Console"
                onPress={() => Linking.openURL('https://console.cloud.google.com/apis/credentials')}
              />
            </View>
            <Text style={[styles.metaText, { color: c.inkMuted, marginTop: 4 }]}>
              Opcional (para convidados abrirem planilhas compartilhadas sob drive.file via Google Picker): Chave de API pública restrita ao domínio:
            </Text>
            <View style={styles.inlineInputRow}>
              <TextInput
                value={pickerApiKeyDraft}
                onChangeText={setPickerApiKeyDraft}
                placeholder="Chave de API do Google Picker (opcional)"
                placeholderTextColor={c.inkMuted}
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                ]}
              />
              <SekundoButton size="sm" variant="secondary" icon="check" label="Salvar" onPress={handleSaveClientId} />
            </View>
          </View>
        )}

        {session ? (
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.accountEmail, { color: c.emerald }]}>● {session.email}</Text>
              <Text style={[styles.metaText, { color: c.inkMuted }]}>
                {session.name} · Sessão persistente ativa (salva em cofre cifrado local)
              </Text>
            </View>
            <View style={styles.actionsWrap}>
              <SekundoButton
                size="sm"
                variant="secondary"
                icon="swap"
                label="Trocar"
                onPress={() => handleSignIn(true)}
                disabled={Boolean(busyLabel)}
              />
              <SekundoButton
                size="sm"
                variant="ghost"
                icon="close"
                label="Sair"
                onPress={() => {
                  handleSignOut();
                  setRememberedAccount(null);
                }}
              />
            </View>
          </View>
        ) : rememberedAccount ? (
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.accountEmail, { color: c.emerald }]}>
                ● {rememberedAccount.email}
              </Text>
              <Text style={[styles.metaText, { color: c.inkMuted }]}>
                {rememberedAccount.name} · Conta lembrada neste dispositivo (clique em Reconectar para renovar o token do Google em 1s)
              </Text>
            </View>
            <View style={styles.actionsWrap}>
              <SekundoButton
                size="sm"
                variant="primary"
                icon="sync"
                label={busyLabel || 'Reconectar 1 Clique'}
                onPress={() => handleSignIn(false)}
                disabled={Boolean(busyLabel) || !clientId}
              />
              <SekundoButton
                size="sm"
                variant="secondary"
                icon="swap"
                label="Trocar"
                onPress={() => handleSignIn(true)}
                disabled={Boolean(busyLabel)}
              />
              <SekundoButton
                size="sm"
                variant="ghost"
                icon="close"
                label="Sair"
                onPress={() => {
                  handleSignOut();
                  setRememberedAccount(null);
                }}
              />
            </View>
          </View>
        ) : (
          <View style={styles.actionsWrap}>
            <SekundoButton
              size="md"
              variant="primary"
              icon="lock"
              label={busyLabel || 'Entrar com Google'}
              onPress={() => handleSignIn(false)}
              disabled={Boolean(busyLabel) || !clientId}
            />
            {!clientId && (
              <Text style={[styles.metaText, { color: c.amber }]}>
                Cole seu Google Client ID acima para habilitar o login.
              </Text>
            )}
          </View>
        )}
      </SekundoCard>

      {/* Create / Sync / Pull Bidirectional Google Sheet */}
      <SekundoCard style={styles.card}>
        <SekundoSectionHeader
          title="3. Planilha Google Privada (Sekundo ⇄ Google Planilhas)"
          meta="Editável no Sekundo ou direto no Google Planilhas com merge seguro"
        />

        {spaceBindings.length > 0 && (
          <View style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.metaText, { color: c.inkSecondary, fontWeight: '700' }]}>
                Planilhas conectadas simultaneamente neste espaço ({spaceBindings.length}):
              </Text>
              <SekundoButton
                size="sm"
                variant="secondary"
                icon={showAddAnotherSheet ? 'close' : 'plus'}
                label={showAddAnotherSheet ? 'Fechar' : 'Adicionar outra planilha'}
                onPress={() => setShowAddAnotherSheet((prev) => !prev)}
                disabled={!session || Boolean(busyLabel)}
              />
            </View>
            <View style={styles.actionsWrap}>
              {spaceBindings.map((b) => {
                const isSelected = activeBinding?.fileId === b.fileId;
                return (
                  <Pressable
                    key={b.fileId}
                    onPress={() =>
                      setSelectedFileIdBySpace((prev) => ({ ...prev, [selectedSpace]: b.fileId }))
                    }
                    style={[
                      styles.moduleChip,
                      {
                        backgroundColor: isSelected ? c.accentSoft : c.surfaceMuted,
                        borderColor: isSelected ? c.accent : c.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: isSelected ? c.accent : c.inkPrimary,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {isSelected ? '● ' : ''}
                      {b.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {(!activeBinding || showAddAnotherSheet) && (
          <View style={{ gap: 10 }}>
            <TextInput
              value={customTitle}
              onChangeText={setCustomTitle}
              placeholder="Nome da planilha no Google Drive..."
              placeholderTextColor={c.inkMuted}
              style={[
                styles.input,
                { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
              ]}
            />
            <View style={styles.actionsWrap}>
              <SekundoButton
                size="md"
                variant="primary"
                icon="plus"
                label={busyLabel || 'Criar Planilha Privada'}
                onPress={handleCreateSpreadsheet}
                disabled={!session || Boolean(busyLabel)}
              />
            </View>

            <View style={[styles.dividerRow, { borderTopColor: c.border }]}>
              <Text style={[styles.metaText, { color: c.inkMuted }]}>
                Ou conecte uma planilha Sekundo já existente (o papel Admin ou Leitor é sempre definido pelo Host no Google Drive):
              </Text>
              <View style={styles.inlineInputRow}>
                <TextInput
                  value={connectUrlInput}
                  onChangeText={setConnectUrlInput}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  placeholderTextColor={c.inkMuted}
                  style={[
                    styles.input,
                    { flex: 1, backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                  ]}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="link"
                  label="Conectar"
                  onPress={handleConnectExistingSheet}
                  disabled={!session || !connectUrlInput.trim() || Boolean(busyLabel)}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="folder"
                  label="Picker"
                  onPress={handleOpenGooglePicker}
                  disabled={!session || Boolean(busyLabel)}
                />
              </View>
            </View>
          </View>
        )}

        {activeBinding && (
          <View style={{ gap: 12 }}>
            <View style={[styles.boundBox, { backgroundColor: c.surfaceMuted, borderColor: c.accent }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.boundTitle, { color: c.inkPrimary, flex: 1 }]}>
                  {activeBinding.title}
                </Text>
                <SekundoBadge
                  label={
                    isReaderOnly
                      ? 'Definido pelo Host: Leitor'
                      : 'Definido pelo Host: Admin'
                  }
                  tone={isReaderOnly ? 'emerald' : 'accent'}
                  icon={isReaderOnly ? 'eye' : 'shield'}
                />
              </View>
              <Text style={[styles.metaText, { color: c.inkMuted }]}>
                ID: {activeBinding.fileId}
                {activeBinding.lastSyncedAtIso
                  ? ` · Sincronizado: ${new Date(activeBinding.lastSyncedAtIso).toLocaleString('pt-BR')}`
                  : ''}
              </Text>
              <View style={styles.actionsWrap}>
                {!isReaderOnly && (
                  <SekundoButton
                    size="sm"
                    variant="primary"
                    icon="sync"
                    label={busyLabel || 'Sincronizar'}
                    onPress={handlePushSync}
                    disabled={!session || Boolean(busyLabel)}
                  />
                )}
                <SekundoButton
                  size="sm"
                  variant={isReaderOnly ? 'primary' : 'secondary'}
                  icon="download"
                  label="Puxar"
                  onPress={handlePullFromSheets}
                  disabled={!session || Boolean(busyLabel)}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="externalLink"
                  label="Planilhas"
                  onPress={() => {
                    try {
                      Linking.openURL(assertSafeGoogleDriveUrl(activeBinding.webViewLink));
                    } catch (err: any) {
                      setFeedback({
                        tone: 'danger',
                        text: err?.message || 'URL do Google Drive bloqueada por política de segurança.',
                      });
                    }
                  }}
                />
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon={copiedLink ? 'check' : 'copy'}
                  label={copiedLink ? 'Copiado' : 'Link'}
                  onPress={handleCopyPrivateLink}
                />
                <SekundoButton
                  size="sm"
                  variant="ghost"
                  icon="close"
                  label="Desvincular"
                  onPress={() => {
                    clearDriveSpaceBinding(selectedSpace, activeBinding.fileId);
                    setAllFileBindings(loadAllDriveFileBindings());
                    void onDriveEventsChanged?.();
                  }}
                />
              </View>

              {/* Direct 1-click Launch into Engines bound to THIS isolated Google Drive Base */}
              {activeDriveEventId && (
                <View style={[styles.dividerRow, { borderTopColor: c.border, marginTop: 4 }]}>
                  <Text style={[styles.metaText, { color: c.inkSecondary, fontWeight: '700' }]}>
                    Abrir esta base do Google Drive no App Sekundo (isolada das planilhas locais do PC):
                  </Text>
                  <View style={styles.actionsWrap}>
                    {(selectedModules.includes('schedules') || selectedSpace === 'unit_operations') && (
                      <SekundoButton
                        size="sm"
                        variant="secondary"
                        icon="calendar"
                        label="Escalas"
                        onPress={() =>
                          router.push(`/schedule-hub?id=${encodeURIComponent(activeDriveEventId)}` as any)
                        }
                      />
                    )}
                    {(selectedModules.includes('territories') || selectedSpace === 'unit_operations') && (
                      <>
                        <SekundoButton
                          size="sm"
                          variant="secondary"
                          icon="checklist"
                          label="Territórios"
                          onPress={() =>
                            router.push(
                              `/territory-checklist?id=${encodeURIComponent(activeDriveEventId)}` as any
                            )
                          }
                        />
                        <SekundoButton
                          size="sm"
                          variant="secondary"
                          icon="map"
                          label="Mapa"
                          onPress={() =>
                            router.push(`/territory-map?id=${encodeURIComponent(activeDriveEventId)}` as any)
                          }
                        />
                      </>
                    )}
                    {(selectedModules.includes('privilege_matrix') || selectedSpace === 'admin_governance') && (
                      <SekundoButton
                        size="sm"
                        variant="secondary"
                        icon="shield"
                        label="Privilégios"
                        onPress={async () => {
                          const loaded = await loadEventScopedParticipants(activeDriveEventId);
                          onOpenPrivilegesForDrive?.(activeDriveEventId, loaded || participants);
                        }}
                      />
                    )}
                    <SekundoButton
                      size="sm"
                      variant="ghost"
                      icon="layers"
                      label="Árvore"
                      onPress={() =>
                        router.push(`/skeleton-editor?id=${encodeURIComponent(activeDriveEventId)}` as any)
                      }
                    />
                  </View>
                </View>
              )}
            </View>

            {/* Private App Link Preview */}
            <View style={[styles.linkBox, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <Text style={[styles.metaText, { color: c.inkMuted }]}>
                Link privado do App Sekundo (exige login Google autorizado — zero exposição pública):
              </Text>
              <Text style={[styles.linkMono, { color: c.accent }]} selectable numberOfLines={2}>
                {privateAppUrl}
              </Text>
            </View>

            {/* Accidental Public Leak Guard */}
            {publicLeakIds.length > 0 && (
              <View style={[styles.setupBox, { backgroundColor: c.dangerSoft, borderColor: c.danger }]}>
                <Text style={[styles.setupTitle, { color: c.danger }]}>
                  Alerta: esta planilha foi aberta como pública fora do Sekundo!
                </Text>
                <SekundoButton
                  size="sm"
                  variant="danger"
                  icon="shield"
                  label="Fechar Público Agora"
                  onPress={handleRevokePublicLeaks}
                  disabled={Boolean(busyLabel)}
                />
              </View>
            )}

            {/* People with Access — Visible ONLY to Host / Admins with canShare from Google Drive */}
            {canManagePermissions ? (
              <View style={{ gap: 8 }}>
                <SekundoSectionHeader
                  title="4. Pessoas com Acesso (Você como Host define Leitor ou Admin)"
                  meta="Somente e-mails Google autorizados · O convidado nunca escolhe o próprio papel"
                />
                <View style={styles.inlineInputRow}>
                  <TextInput
                    value={inviteEmail}
                    onChangeText={setInviteEmail}
                    placeholder="pessoa.autorizada@example.com"
                    placeholderTextColor={c.inkMuted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    style={[
                      styles.input,
                      { flex: 1, backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                    ]}
                  />
                  <SekundoSegmentedTabs
                    value={inviteRole}
                    onChange={(r) => setInviteRole(r as PrivateDriveRole)}
                    options={[
                      { id: 'reader', label: 'Leitor' },
                      { id: 'writer', label: 'Admin' },
                    ]}
                  />
                  <SekundoButton
                    size="sm"
                    variant="primary"
                    icon="plus"
                    label="Adicionar"
                    onPress={handleAddPerson}
                    disabled={!session || !inviteEmail.trim() || Boolean(busyLabel)}
                  />
                </View>

                {permissions.length > 0 && (
                  <View style={{ gap: 6, marginTop: 4 }}>
                    {permissions
                      .filter((p) => p.type === 'user')
                      .map((perm) => {
                        const isOwner = perm.role === 'owner';
                        const isWriter = perm.role === 'writer';
                        return (
                          <View
                            key={perm.id}
                            style={[
                              styles.permRow,
                              { backgroundColor: c.surfaceMuted, borderColor: c.border },
                            ]}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.permEmail, { color: c.inkPrimary }]} numberOfLines={1}>
                                {perm.emailAddress || perm.displayName || 'Usuário Google'}
                              </Text>
                              <Text style={[styles.metaText, { color: c.inkMuted }]}>
                                {isOwner
                                  ? 'Proprietário (Admin Total)'
                                  : isWriter
                                    ? 'Admin (Pode editar)'
                                    : 'Leitor (Somente consulta)'}
                              </Text>
                            </View>
                            {!isOwner && (
                              <View style={styles.actionsWrap}>
                                <SekundoButton
                                  size="sm"
                                  variant="ghost"
                                  icon="swap"
                                  label={isWriter ? 'Leitor' : 'Admin'}
                                  onPress={() => handleTogglePersonRole(perm)}
                                  disabled={Boolean(busyLabel)}
                                />
                                <SekundoButton
                                  size="sm"
                                  variant="danger"
                                  icon="trash"
                                  label="Remover"
                                  onPress={() => handleRevokePerson(perm.id, perm.emailAddress)}
                                  disabled={Boolean(busyLabel)}
                                />
                              </View>
                            )}
                          </View>
                        );
                      })}
                  </View>
                )}
              </View>
            ) : (
              <View style={[styles.setupBox, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
                <Text style={[styles.setupTitle, { color: c.inkPrimary }]}>
                  Modo Somente Consulta (Definido pelo Host)
                </Text>
                <Text style={[styles.metaText, { color: c.inkSecondary }]}>
                  Seu papel nesta planilha é controlado diretamente pelo Proprietário/Host no Google Drive. Use o botão "Puxar" para atualizar a visualização no App Sekundo.
                </Text>
              </View>
            )}
          </View>
        )}
      </SekundoCard>

      {feedback && (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor:
                feedback.tone === 'emerald'
                  ? c.emeraldSoft
                  : feedback.tone === 'amber'
                    ? c.amberSoft
                    : c.dangerSoft,
              borderColor:
                feedback.tone === 'emerald'
                  ? c.emerald
                  : feedback.tone === 'amber'
                    ? c.amber
                    : c.danger,
            },
          ]}
        >
          <Text
            style={{
              color:
                feedback.tone === 'emerald'
                  ? c.emerald
                  : feedback.tone === 'amber'
                    ? c.amber
                    : c.danger,
              fontSize: 12,
              fontWeight: '600',
            }}
          >
            {feedback.text}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  card: {
    gap: 12,
  },
  descText: {
    fontSize: 13,
    lineHeight: 19,
  },
  metaText: {
    fontSize: 11,
    lineHeight: 16,
  },
  moduleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  moduleChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  lockBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  actionsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  setupBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  setupTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  setupStep: {
    fontSize: 12,
    lineHeight: 18,
  },
  inlineInputRow: {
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
  accountEmail: {
    fontSize: 13,
    fontWeight: '700',
  },
  dividerRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  boundBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  boundTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  linkBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 4,
  },
  linkMono: {
    fontSize: 12,
    fontFamily: 'monospace',
  },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    flexWrap: 'wrap',
  },
  permEmail: {
    fontSize: 13,
    fontWeight: '600',
  },
  feedbackBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
});
