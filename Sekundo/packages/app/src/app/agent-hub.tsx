/**
 * Sekundo v3 — Agent-Native Hub (`/agent-hub`)
 *
 * Central cockpit for AI Agents, Sovereign Personal Passport (`did:key` Ed25519),
 * A2A v1.0 JSON-RPC live rituals (HITL `INPUT_REQUIRED` -> Approve), MCP config export,
 * and OpenRide Cross-Network Interoperability (`orfk_*` wallet & `orp_*` mobility tokens).
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createPersonalPassport,
  buildSignedSekundoAgentCard,
  verifyAgentCardSelfSignature,
  exportEncryptedPassportBackup,
  importEncryptedPassportBackup,
  type SovereignPassportSecretBundle,
  type SekundoA2AAgentCard,
} from '@sekundo/core';
import {
  detectConnectorKeyKind,
  validateApiKey,
  getApiStorageItem,
  setVolatileApiKey,
} from '@coin/services/apiKeyService';
import {
  getCoinByokGeminiKey,
  setCoinByokGeminiKey,
  clearCoinByokGeminiKey,
} from '@coin/services/publicApiService';
import { resolveCoinApiBaseUrl } from '@coin/config/api';
import { useSekundoTheme } from '../theme/ThemeContext';
import { SekundoIcon } from '../components/ui/SekundoIcons';
import { SekundoAppShell } from '../components/ui/kit';

const PASSPORT_PUBLIC_STORAGE_KEY = 'sekundo:sovereign_passport_public_v1';

// Volatile RAM-only store for private signing seed and A2A bearer token (never written to localStorage — M-05 & CodeQL clean)
let _ephemeralPassportBundle: SovereignPassportSecretBundle | null = null;
let _ephemeralA2ABearerToken = '';

interface HitlProposalTask {
  id: string;
  ritualId: string;
  summary: string;
  state: 'INPUT_REQUIRED' | 'COMPLETED' | 'CANCELED';
  timestamp: string;
}

export default function AgentHubScreen() {
  const router = useRouter();
  const { theme, mode, cycleMode, openCommandPalette } = useSekundoTheme();
  const { colors } = theme;

  const [bundle, setBundle] = useState<SovereignPassportSecretBundle | null>(null);
  const [agentCard, setAgentCard] = useState<SekundoA2AAgentCard | null>(null);
  const [sigVerified, setSigVerified] = useState<boolean>(false);
  const [displayName, setDisplayName] = useState('Operador Sekundo');
  const [jobTitle, setJobTitle] = useState('Workspace Soberano e Agentes');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [showRestorePanel, setShowRestorePanel] = useState(false);
  const [restoreBackupToken, setRestoreBackupToken] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [minting, setMinting] = useState(false);

  // Multi-connector (Sekundo + OpenRide)
  const [connectorKey, setConnectorKey] = useState('');
  const [connectorStatus, setConnectorStatus] = useState<string | null>(null);
  const [validatingConnector, setValidatingConnector] = useState(false);

  // Volatile RAM-only BYOK Gemini Key (never stored in localStorage/AsyncStorage)
  const [byokInput, setByokInput] = useState(getCoinByokGeminiKey());
  const [byokActive, setByokActive] = useState(Boolean(getCoinByokGeminiKey()));

  // Live A2A v1.0 HITL Proposals Inbox
  const [proposals, setProposals] = useState<HitlProposalTask[]>([]);
  const [testingA2A, setTestingA2A] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3600);
  }, []);

  const hydrateCard = useCallback((nextBundle: SovereignPassportSecretBundle) => {
    const baseUrl =
      Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://sekundo.heisslab.com.br';
    const card = buildSignedSekundoAgentCard(nextBundle, {
      baseUrl,
      jsonRpcUrl: `${resolveCoinApiBaseUrl()}/a2a/jsonrpc`,
    });
    const verification = verifyAgentCardSelfSignature(card);
    setBundle(nextBundle);
    setAgentCard(card);
    setSigVerified(verification.valid);
    setDisplayName(nextBundle.passport.displayName);
    setJobTitle(nextBundle.passport.jobTitle);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (_ephemeralPassportBundle && mounted) {
          hydrateCard(_ephemeralPassportBundle);
        } else {
          let raw: string | null = null;
          if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            raw = window.localStorage.getItem(PASSPORT_PUBLIC_STORAGE_KEY);
          } else {
            raw = await AsyncStorage.getItem(PASSPORT_PUBLIC_STORAGE_KEY);
          }
          if (raw && mounted) {
            const pubOnly = JSON.parse(raw) as { displayName?: string; jobTitle?: string };
            if (pubOnly?.displayName) setDisplayName(pubOnly.displayName);
            if (pubOnly?.jobTitle) setJobTitle(pubOnly.jobTitle);
          }
        }
        const savedKey = await getApiStorageItem('coin_active_api_key');
        if (savedKey && mounted) {
          setConnectorKey(savedKey);
        }
      } catch {
        // ignore corrupted storage
      }
    })();
    return () => {
      mounted = false;
    };
  }, [hydrateCard]);

  const handleMintOrUpdatePassport = async () => {
    setMinting(true);
    try {
      const created = await createPersonalPassport({
        displayName: displayName.trim() || 'Operador Sekundo',
        jobTitle: jobTitle.trim() || 'Workspace Soberano e Agentes',
        existingSignSeed: bundle?.signSeed,
      });
      _ephemeralPassportBundle = created;
      hydrateCard(created);
      // Persist ONLY non-sensitive public profile fields (Zero private key in localStorage!)
      const publicProfile = JSON.stringify({
        agentDid: created.passport.agentDid,
        displayName: created.passport.displayName,
        jobTitle: created.passport.jobTitle,
      });
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(PASSPORT_PUBLIC_STORAGE_KEY, publicProfile);
      } else {
        await AsyncStorage.setItem(PASSPORT_PUBLIC_STORAGE_KEY, publicProfile);
      }
      notify('Passaporte Soberano did:key gerado em RAM e AgentCard A2A v1.0 assinado com Ed25519.');
    } catch (err: any) {
      notify(err?.message || 'Erro ao gerar Passaporte Pessoal (verifique se não há CPF/e-mail/telefone).');
    } finally {
      setMinting(false);
    }
  };

  const handleCopyText = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value);
    notify(`${label} copiado para a área de transferência.`);
  };

  const handleExportEncryptedPassport = async () => {
    if (!bundle) return;
    // CRITICAL-03 Fix: Never encrypt private Ed25519 signSeed using the public keyThumbprint!
    const cleanPass = backupPassphrase.trim();
    if (cleanPass.length < 12) {
      notify('Defina uma senha forte de backup (mínimo 12 caracteres) antes de cifrar sua chave Ed25519.');
      return;
    }
    const backup = await exportEncryptedPassportBackup(bundle, cleanPass);
    await Clipboard.setStringAsync(backup);
    setBackupPassphrase('');
    notify('Backup cifrado SEKUNDO_PASSPORT_v1 copiado com sua senha dedicada (AES-256-GCM + PBKDF2).');
  };

  const handleRestoreEncryptedPassport = async () => {
    const cleanToken = restoreBackupToken.trim();
    const cleanPass = restorePassphrase.trim();
    if (!cleanToken.startsWith('SEKUNDO_PASSPORT_v1:')) {
      notify('Cole um backup válido começando com SEKUNDO_PASSPORT_v1:.');
      return;
    }
    if (!cleanPass) {
      notify('Digite a senha usada ao cifrar este backup do Passaporte.');
      return;
    }
    setRestoring(true);
    try {
      const restored = await importEncryptedPassportBackup(cleanToken, cleanPass);
      _ephemeralPassportBundle = restored;
      hydrateCard(restored);
      const publicProfile = JSON.stringify({
        agentDid: restored.passport.agentDid,
        displayName: restored.passport.displayName,
        jobTitle: restored.passport.jobTitle,
      });
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(PASSPORT_PUBLIC_STORAGE_KEY, publicProfile);
      } else {
        await AsyncStorage.setItem(PASSPORT_PUBLIC_STORAGE_KEY, publicProfile);
      }
      setRestoreBackupToken('');
      setRestorePassphrase('');
      setShowRestorePanel(false);
      notify(`Passaporte ${restored.passport.agentDid.slice(0, 24)}... restaurado e verificado em RAM!`);
    } catch (err: any) {
      notify(err?.message || 'Não foi possível decifrar o backup (verifique a senha ou o token).');
    } finally {
      setRestoring(false);
    }
  };

  const handleValidateConnector = async () => {
    const clean = connectorKey.trim();
    const kind = detectConnectorKeyKind(clean);
    if (!clean) {
      setConnectorStatus('Cole uma chave am_sheet_live_... (Sekundo), orfk_... (OpenRide Finanças) ou orp_... (OpenRide A2A).');
      return;
    }
    if (kind === 'openride_passenger_a2a' || kind === 'sekundo_personal_a2a') {
      _ephemeralA2ABearerToken = clean;
      setConnectorStatus(`Token A2A (${kind === 'openride_passenger_a2a' ? 'OpenRide Passageiro' : 'Sekundo Pessoal'}) ativado em memória RAM nesta sessão.`);
      return;
    }
    setValidatingConnector(true);
    try {
      const res = await validateApiKey(clean);
      if (res.valid) {
        await setVolatileApiKey('coin_active_api_key', clean);
        setConnectorStatus(
          kind === 'openride_finance'
            ? 'Conectado à Carteira OpenRide (/api/v1/finance/* — formato sekundo_omni pronto).'
            : `Conectado ao Gateway Sekundo (Planilha: ${res.tableId || 'ativa'}).`
        );
      } else {
        setConnectorStatus(res.error || 'Chave inválida ou expirada.');
      }
    } finally {
      setValidatingConnector(false);
    }
  };

  const handleTestLiveA2AHitl = async () => {
    // CRITICAL-03 Fix: Require explicit user-provisioned A2A token (never derive Bearer from public keyThumbprint)
    if (!_ephemeralA2ABearerToken) {
      notify('Ative primeiro um Token A2A (skp_* ou orp_*) na seção Conectores de Rede acima.');
      return;
    }
    setTestingA2A(true);
    try {
      const apiBase = resolveCoinApiBaseUrl();
      const res = await fetch(`${apiBase}/a2a/jsonrpc`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${_ephemeralA2ABearerToken}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: `ui_${Date.now()}`,
          method: 'message/send',
          params: {
            message: {
              role: 'user',
              parts: [
                {
                  kind: 'data',
                  data: {
                    kind: 'sekundo.ritual.propose',
                    ritualId: 'sincronizar_semana_openride',
                    summary: 'Consolidar lançamentos da semana e preparar relatório PDF (0 tokens)',
                    operations: [{ op: 'sync_finance_summary' }],
                  },
                },
              ],
            },
          },
        }),
      });
      const json = await res.json();
      const task = json?.result;
      if (task?.id) {
        setProposals((prev) => [
          {
            id: task.id,
            ritualId: 'sincronizar_semana_openride',
            summary: 'Consolidar lançamentos da semana e preparar relatório PDF (0 tokens)',
            state: task.status?.state || 'INPUT_REQUIRED',
            timestamp: task.status?.timestamp || new Date().toISOString(),
          },
          ...prev,
        ]);
        notify(`Proposta A2A ${task.id} recebida em estado INPUT_REQUIRED (aguardando sua aprovação).`);
      } else {
        notify(json?.error?.message || 'Gateway A2A respondeu sem task.');
      }
    } catch {
      notify('Não foi possível contatar /a2a/jsonrpc agora (verifique conexão com o gateway).');
    } finally {
      setTestingA2A(false);
    }
  };

  const handleApproveProposal = async (taskId: string) => {
    if (!_ephemeralA2ABearerToken) {
      notify('Ative um Token A2A autorizado para aprovar a proposta HITL.');
      return;
    }
    try {
      const apiBase = resolveCoinApiBaseUrl();
      const res = await fetch(`${apiBase}/a2a/jsonrpc`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${_ephemeralA2ABearerToken}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: `approve_${Date.now()}`,
          method: 'message/send',
          params: {
            message: {
              role: 'user',
              parts: [{ kind: 'data', data: { kind: 'sekundo.ritual.approve', taskId } }],
            },
          },
        }),
      });
      const json = await res.json();
      if (json?.result?.status?.state === 'COMPLETED') {
        setProposals((prev) =>
          prev.map((p) => (p.id === taskId ? { ...p, state: 'COMPLETED' } : p))
        );
        notify(`Ritual ${taskId} aprovado pelo humano (HITL) e concluído.`);
      }
    } catch {
      notify('Falha ao aprovar proposta no gateway A2A.');
    }
  };

  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        sekundo: {
          command: 'npx',
          args: ['-y', '@heisslab/sekundo-mcp'],
          env: {
            SEKUNDO_API_URL: 'https://api.heisslab.com.br',
            SEKUNDO_SPREADSHEET_KEY: '<sua_chave_am_sheet_live_ou_vazio>',
            OPENRIDE_API_URL: 'https://openride.network',
            OPENRIDE_FINANCE_KEY: '<opcional_chave_orfk_openride>',
          },
        },
      },
    },
    null,
    2
  );

  return (
    <SekundoAppShell
      activeRoute="agent-hub"
      title="Agent Hub & Passaporte Soberano"
      subtitle="A2A v1.0 · Passaporte did:key (OpenRide) · MCP (18 Tools) · OpenAPI 3.1"
    >
      {toast && (
        <View style={[styles.toastBar, { backgroundColor: colors.accent, borderBottomColor: colors.border }]}>
          <SekundoIcon name="check" size={15} color={colors.accentInk} />
          <Text style={[styles.toastText, { color: colors.accentInk }]}>{toast}</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.content}>
        {/* Section 1: Sovereign Personal Passport (did:key Ed25519 — OpenRide Compatible) */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.badgeIcon, { backgroundColor: colors.violetSoft }]}>
              <SekundoIcon name="shield" size={18} color={colors.violet} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.inkPrimary }]}>
                Cartão Pessoal Soberano (did:key Ed25519)
              </Text>
              <Text style={[styles.cardDesc, { color: colors.inkMuted }]}>
                Chave privada gerada e mantida somente neste dispositivo. Compatível com o Passaporte Público do OpenRide (RFC-0002 x.sekundo.* e assinatura JWS openride-card+jws).
              </Text>
            </View>
          </View>

          <View style={styles.formRow}>
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.inkSecondary }]}>Alias Público (Zero-PII)</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Ex.: Augusto Lab"
                placeholderTextColor={colors.inkMuted}
                style={[styles.input, { color: colors.inkPrimary, borderColor: colors.border, backgroundColor: colors.canvas }]}
              />
            </View>
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.inkSecondary }]}>Papel / Descrição Pública</Text>
              <TextInput
                value={jobTitle}
                onChangeText={setJobTitle}
                placeholder="Ex.: Operações Soberanas e Agentes"
                placeholderTextColor={colors.inkMuted}
                style={[styles.input, { color: colors.inkPrimary, borderColor: colors.border, backgroundColor: colors.canvas }]}
              />
            </View>
          </View>

          <View style={styles.btnRow}>
            <Pressable
              onPress={handleMintOrUpdatePassport}
              disabled={minting}
              style={[styles.primaryBtn, { backgroundColor: colors.accent }]}
            >
              {minting ? (
                <ActivityIndicator size="small" color={colors.accentInk} />
              ) : (
                <SekundoIcon name="key" size={15} color={colors.accentInk} />
              )}
              <Text style={[styles.primaryBtnText, { color: colors.accentInk }]}>
                {bundle ? 'Atualizar e Re-Assinar AgentCard' : 'Gerar Passaporte did:key Local'}
              </Text>
            </Pressable>

            {bundle && agentCard && (
              <>
                <Pressable
                  onPress={() => handleCopyText(bundle.passport.agentDid, 'DID pessoal')}
                  style={[styles.secondaryBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: colors.inkPrimary }]}>Copiar did:key</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleCopyText(JSON.stringify(agentCard, null, 2), 'AgentCard A2A v1.0')}
                  style={[styles.secondaryBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: colors.inkPrimary }]}>Copiar AgentCard JSON</Text>
                </Pressable>
                <TextInput
                  value={backupPassphrase}
                  onChangeText={setBackupPassphrase}
                  placeholder="Senha do backup (mín. 12 chars)"
                  placeholderTextColor={colors.inkMuted}
                  secureTextEntry
                  style={[
                    styles.input,
                    { minWidth: 200, color: colors.inkPrimary, borderColor: colors.border, backgroundColor: colors.canvas },
                  ]}
                />
                <Pressable
                  onPress={handleExportEncryptedPassport}
                  style={[styles.secondaryBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: colors.inkPrimary }]}>Backup Cifrado</Text>
                </Pressable>
              </>
            )}

            <Pressable
              testID="agent-hub-toggle-restore-btn"
              onPress={() => setShowRestorePanel((v) => !v)}
              style={[styles.secondaryBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.inkPrimary }]}>
                {showRestorePanel ? 'Fechar Restauração' : 'Restaurar Backup Cifrado'}
              </Text>
            </Pressable>
          </View>

          {showRestorePanel && (
            <View
              testID="agent-hub-restore-panel"
              style={[styles.monoBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, gap: 10 }]}
            >
              <Text style={[styles.label, { color: colors.inkPrimary }]}>
                Restaurar Passaporte Soberano (SEKUNDO_PASSPORT_v1 · AES-256-GCM)
              </Text>
              <TextInput
                testID="agent-hub-restore-token-input"
                value={restoreBackupToken}
                onChangeText={setRestoreBackupToken}
                placeholder="Cole aqui o token SEKUNDO_PASSPORT_v1:..."
                placeholderTextColor={colors.inkMuted}
                autoCapitalize="none"
                multiline
                style={[
                  styles.input,
                  { minHeight: 68, color: colors.inkPrimary, borderColor: colors.border, backgroundColor: colors.canvas },
                ]}
              />
              <View style={styles.formRow}>
                <TextInput
                  testID="agent-hub-restore-passphrase-input"
                  value={restorePassphrase}
                  onChangeText={setRestorePassphrase}
                  placeholder="Senha do backup cifrado"
                  placeholderTextColor={colors.inkMuted}
                  secureTextEntry
                  style={[
                    styles.input,
                    { flex: 1, minWidth: 200, color: colors.inkPrimary, borderColor: colors.border, backgroundColor: colors.canvas },
                  ]}
                />
                <Pressable
                  testID="agent-hub-restore-passport-btn"
                  onPress={handleRestoreEncryptedPassport}
                  disabled={restoring}
                  style={[styles.primaryBtn, { backgroundColor: colors.emerald }]}
                >
                  {restoring ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <SekundoIcon name="unlock" size={15} color="#FFFFFF" />
                  )}
                  <Text style={[styles.primaryBtnText, { color: '#FFFFFF' }]}>
                    Restaurar em RAM
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {bundle && (
            <View style={[styles.monoBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
              <Text style={[styles.monoLine, { color: colors.inkPrimary }]}>
                DID: {bundle.passport.agentDid}
              </Text>
              <Text style={[styles.monoLine, { color: colors.inkMuted }]}>
                Thumbprint (RFC 7638): {bundle.passport.keyThumbprint}
              </Text>
              <Text style={[styles.monoLine, { color: sigVerified ? colors.emerald : colors.danger }]}>
                Assinatura Ed25519 (openride-card+jws): {sigVerified ? 'Válida e verificada localmente' : 'Pendente'}
              </Text>
              <Text style={[styles.monoLine, { color: colors.inkMuted }]}>
                Papéis RFC-0002: {bundle.passport.serviceRoles.join(', ')}
              </Text>
            </View>
          )}
        </View>

        {/* Section 2: Multi-Connector Bridge (Sekundo + OpenRide + BYOK RAM-Only) */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.badgeIcon, { backgroundColor: colors.emeraldSoft }]}>
              <SekundoIcon name="link" size={18} color={colors.emerald} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.inkPrimary }]}>
                Conectores de Rede (Sekundo · OpenRide · BYOK)
              </Text>
              <Text style={[styles.cardDesc, { color: colors.inkMuted }]}>
                Conecte chaves revogáveis de planilha (am_sheet_live_*), Carteira OpenRide (orfk_*) ou Token A2A OpenRide (orp_*).
              </Text>
            </View>
          </View>

          <View style={styles.formRow}>
            <View style={[styles.inputGroup, { flex: 2 }]}>
              <Text style={[styles.label, { color: colors.inkSecondary }]}>
                Chave Sekundo / OpenRide ({detectConnectorKeyKind(connectorKey)})
              </Text>
              <TextInput
                value={connectorKey}
                onChangeText={setConnectorKey}
                placeholder="am_sheet_live_... | orfk_... | orp_..."
                placeholderTextColor={colors.inkMuted}
                secureTextEntry
                autoCapitalize="none"
                style={[styles.input, { color: colors.inkPrimary, borderColor: colors.border, backgroundColor: colors.canvas }]}
              />
            </View>
            <Pressable
              onPress={handleValidateConnector}
              disabled={validatingConnector}
              style={[styles.primaryBtn, { backgroundColor: colors.emerald, alignSelf: 'flex-end' }]}
            >
              {validatingConnector ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <SekundoIcon name="check" size={15} color="#FFFFFF" />
              )}
              <Text style={[styles.primaryBtnText, { color: '#FFFFFF' }]}>Validar e Conectar</Text>
            </Pressable>
          </View>

          {connectorStatus && (
            <Text style={[styles.statusLine, { color: colors.inkSecondary }]}>{connectorStatus}</Text>
          )}

          {/* Volatile RAM-only BYOK Gemini Key */}
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Text style={[styles.label, { color: colors.inkSecondary }]}>
            Chave BYOK Gemini Opcional (somente em memória RAM — nunca gravada em disco/servidor)
          </Text>
          <View style={styles.formRow}>
            <TextInput
              value={byokInput}
              onChangeText={setByokInput}
              placeholder="AIza... (opcional — operações determinísticas usam 0 tokens)"
              placeholderTextColor={colors.inkMuted}
              secureTextEntry
              autoCapitalize="none"
              style={[styles.input, { flex: 1, color: colors.inkPrimary, borderColor: colors.border, backgroundColor: colors.canvas }]}
            />
            <Pressable
              onPress={() => {
                setCoinByokGeminiKey(byokInput);
                setByokActive(Boolean(byokInput.trim()));
                notify(byokInput.trim() ? 'Chave BYOK ativada somente em RAM nesta aba.' : 'Chave BYOK limpa da memória.');
              }}
              style={[styles.secondaryBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.inkPrimary }]}>
                {byokActive ? 'Atualizar RAM' : 'Ativar em RAM'}
              </Text>
            </Pressable>
            {byokActive && (
              <Pressable
                onPress={() => {
                  clearCoinByokGeminiKey();
                  setByokInput('');
                  setByokActive(false);
                  notify('Chave BYOK removida da memória.');
                }}
                style={[styles.secondaryBtn, { borderColor: colors.danger, backgroundColor: colors.dangerSoft }]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>Limpar</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Section 3: Live A2A v1.0 HITL Proposals Inbox */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.badgeIcon, { backgroundColor: colors.amberSoft }]}>
              <SekundoIcon name="bot" size={18} color={colors.amber} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.inkPrimary }]}>
                Caixa de Propostas de Agentes (A2A v1.0 HITL)
              </Text>
              <Text style={[styles.cardDesc, { color: colors.inkMuted }]}>
                Agentes externos propõem rituais em estado INPUT_REQUIRED; nada muta sua base sem aprovação humana explícita.
              </Text>
            </View>
            <Pressable
              onPress={handleTestLiveA2AHitl}
              disabled={testingA2A}
              style={[styles.primaryBtn, { backgroundColor: colors.accent }]}
            >
              {testingA2A ? (
                <ActivityIndicator size="small" color={colors.accentInk} />
              ) : (
                <SekundoIcon name="sparkles" size={15} color={colors.accentInk} />
              )}
              <Text style={[styles.primaryBtnText, { color: colors.accentInk }]}>Simular Proposta A2A</Text>
            </Pressable>
          </View>

          {proposals.length === 0 ? (
            <View style={[styles.emptyBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
              <Text style={[styles.emptyText, { color: colors.inkMuted }]}>
                Nenhuma proposta pendente. Clique em "Simular Proposta A2A" para testar o fluxo real JSON-RPC 2.0 no gateway.
              </Text>
            </View>
          ) : (
            proposals.map((p) => (
              <View
                key={p.id}
                style={[styles.proposalRow, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.proposalTitle, { color: colors.inkPrimary }]}>
                    {p.ritualId} ({p.state})
                  </Text>
                  <Text style={[styles.proposalSub, { color: colors.inkMuted }]}>
                    {p.summary} · Task {p.id}
                  </Text>
                </View>
                {p.state === 'INPUT_REQUIRED' ? (
                  <Pressable
                    onPress={() => handleApproveProposal(p.id)}
                    style={[styles.primaryBtn, { backgroundColor: colors.emerald }]}
                  >
                    <SekundoIcon name="check" size={14} color="#FFFFFF" />
                    <Text style={[styles.primaryBtnText, { color: '#FFFFFF' }]}>Aprovar HITL</Text>
                  </Pressable>
                ) : (
                  <Text style={{ color: colors.emerald, fontWeight: '700', fontSize: 12 }}>Concluído</Text>
                )}
              </View>
            ))
          )}
        </View>

        {/* Section 4: Ready-to-Paste MCP Server & A2A Endpoints */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.badgeIcon, { backgroundColor: colors.accentSoft }]}>
              <SekundoIcon name="terminal" size={18} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.inkPrimary }]}>
                MCP Server Oficial (@heisslab/sekundo-mcp · 18 Tools)
              </Text>
              <Text style={[styles.cardDesc, { color: colors.inkMuted }]}>
                Cole no Claude Desktop, Cursor ou Antigravity para operar Quadro de Designações em 1 folha A4 editável (sekundo_board_create/inspect/patch/render_pdf), Finanças, A2A HITL e OpenRide.
              </Text>
            </View>
            <Pressable
              onPress={() => handleCopyText(mcpConfigJson, 'Configuração MCP')}
              style={[styles.secondaryBtn, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.inkPrimary }]}>Copiar JSON</Text>
            </Pressable>
          </View>

          <View style={[styles.monoBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
            <Text style={[styles.monoLine, { color: colors.inkPrimary }]}>{mcpConfigJson}</Text>
          </View>
          <View style={styles.endpointPills}>
            <Text style={[styles.endpointPill, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.inkSecondary }]}>
              AgentCard: /.well-known/agent-card.json
            </Text>
            <Text style={[styles.endpointPill, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.inkSecondary }]}>
              JSON-RPC: /a2a/jsonrpc
            </Text>
            <Text style={[styles.endpointPill, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.inkSecondary }]}>
              OpenAPI 3.1: /api/v1/openapi.json
            </Text>
          </View>
        </View>
      </ScrollView>
    </SekundoAppShell>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  topLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  topTitle: { fontSize: 16, fontWeight: '700' },
  topSub: { fontSize: 12, marginTop: 1 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kbdBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
  },
  kbdBtnText: { fontSize: 13, fontWeight: '500' },
  kbdCap: {
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
  },
  toastBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  toastText: { fontSize: 13, fontWeight: '600', flex: 1 },
  content: {
    padding: 16,
    gap: 16,
    maxWidth: 980,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 48,
  },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    flexWrap: 'wrap',
  },
  badgeIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardDesc: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  formRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  inputGroup: { flex: 1, minWidth: 220, gap: 6 },
  label: { fontSize: 12, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  primaryBtnText: { fontSize: 13, fontWeight: '700' },
  secondaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '600' },
  monoBox: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  monoLine: {
    fontSize: 12,
    fontFamily: Platform.OS === 'web' ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : 'monospace',
  },
  statusLine: { fontSize: 13, fontWeight: '500' },
  divider: { height: 1, marginVertical: 2 },
  emptyBox: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 14,
  },
  emptyText: { fontSize: 13 },
  proposalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    flexWrap: 'wrap',
  },
  proposalTitle: { fontSize: 14, fontWeight: '700' },
  proposalSub: { fontSize: 12, marginTop: 2 },
  endpointPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  endpointPill: {
    fontSize: 11,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    fontFamily: Platform.OS === 'web' ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : 'monospace',
  },
});
