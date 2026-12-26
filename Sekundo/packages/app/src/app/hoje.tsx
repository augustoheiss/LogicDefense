/**
 * Page: hoje
 *
 * Sekundo — AutoCAD-Style Cockpit Hoje & Compositor (`100dvh`, Zero Roll-Down).
 *
 * Features:
 * - Zero Vertical Roll-Down (`100dvh`, `overflow: hidden`) and zero horizontal overflow on Mobile (`390×844`).
 * - Compact AutoCAD Selector Buttons for:
 *   [01 📅 Compromissos do Dia] [02 💬 Mensagens WhatsApp] [03 📄 Documentos & PDF]
 *   [04 🗺️ Territórios Vencendo] [05 🛡️ Rituais Governados] [06 🧩 Compositor sekundo.app.yaml]
 * - Direct Import & Export of the Unified Master CSV (`CSV Geral`).
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  DEFAULT_SEKUNDO_APP_YAML,
  parseAppManifestYaml,
  computeHojeCockpitSummary,
  buildProgramacaoReuniaoRegistry,
  buildTerritoriosS13HistoricalRegistry,
  isSampleTerritorySeedRegistry,
  writeUnifiedOutput,
  exportOmniCsvBundle,
  importOmniCsvBundleAsync,
  yieldToUiFrame,
  type FlatSkeletonEntry,
} from '@sekundo/core';
import { loadAppManifestYaml, saveAppManifestYaml } from '../storage/localStorage';
import { deliverFile } from '../utils/deliverFile';
import { useLocalEvent } from '../hooks/useLocalEvent';
import {
  exportFullSiteOmniCsvFromStorage,
  commitOmniCsvBundleToStorage,
  loadSavedScheduleRegistry,
  loadSavedTerritoryRegistry,
  collectFullSiteOmniBundleFromStorage,
} from '../storage/omniStorageBridge';
import {
  pickBrowserSpreadsheetFile,
  useSekundoImportPipeline,
} from '../hooks/useSekundoImportPipeline';
import { SekundoImportModal } from '../components/csv/SekundoImportModal';
import { useSekundoTheme } from '../theme/ThemeContext';
import {
  SekundoAppShell,
  SekundoButton,
  SekundoBadge,
  SekundoCard,
  SekundoDataRow,
  SekundoEmptyState,
  SekundoOverflowMenu,
  SekundoSectionHeader,
  SekundoSegmentedTabs,
  SekundoStatStrip,
} from '../components/ui/kit';

type HojeCadToolId =
  | 'compromissos'
  | 'mensagens'
  | 'documentos'
  | 'territorios'
  | 'rituais'
  | 'compositor';

export default function HojeCockpitScreen() {
  const router = useRouter();
  const { events, addEvent } = useLocalEvent();

  const [manifestYaml, setManifestYaml] = useState<string>(DEFAULT_SEKUNDO_APP_YAML);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmedRitualId, setConfirmedRitualId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<HojeCadToolId>('compromissos');
  const [savedScheduleReg, setSavedScheduleReg] = useState<FlatSkeletonEntry[]>(() =>
    buildProgramacaoReuniaoRegistry()
  );
  const [savedTerritoryReg, setSavedTerritoryReg] = useState<FlatSkeletonEntry[]>(() =>
    buildTerritoriosS13HistoricalRegistry()
  );
  const importPipeline = useSekundoImportPipeline();

  useEffect(() => {
    let active = true;
    loadAppManifestYaml().then((saved) => {
      if (active && saved && saved.trim().length > 0) {
        setManifestYaml(saved);
      }
    });
    (async () => {
      try {
        const [sched, terr] = await Promise.all([
          loadSavedScheduleRegistry(),
          loadSavedTerritoryRegistry(),
        ]);
        if (!active) return;
        if (sched && sched.length > 0) {
          setSavedScheduleReg(sched);
        }
        if (terr && terr.length > 0 && !isSampleTerritorySeedRegistry(terr)) {
          setSavedTerritoryReg(terr);
        } else {
          const fullSite = await collectFullSiteOmniBundleFromStorage();
          if (!active) return;
          if (fullSite.territoryRegistry && fullSite.territoryRegistry.length > 0) {
            setSavedTerritoryReg(fullSite.territoryRegistry);
          } else if (terr && terr.length > 0) {
            setSavedTerritoryReg(terr);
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

  const handleYamlChange = (next: string) => {
    setManifestYaml(next);
    saveAppManifestYaml(next).catch(() => {});
  };

  const combinedRegistry = useMemo(() => {
    return [...savedScheduleReg, ...savedTerritoryReg];
  }, [savedScheduleReg, savedTerritoryReg]);

  const { manifest, parseErr } = useMemo(() => {
    try {
      return { manifest: parseAppManifestYaml(manifestYaml), parseErr: null };
    } catch (err: any) {
      return {
        manifest: parseAppManifestYaml(DEFAULT_SEKUNDO_APP_YAML),
        parseErr: err?.message ?? 'Erro no YAML do Compositor',
      };
    }
  }, [manifestYaml]);

  const summary = useMemo(
    () => computeHojeCockpitSummary(manifest, combinedRegistry),
    [manifest, combinedRegistry]
  );

  const handleRunOutput = async (
    kind: 'pdf' | 'whatsapp' | 'csv' | 'yaml',
    template?: string
  ) => {
    try {
      const isTerritorios =
        template?.toLowerCase().includes('territorio') ||
        template?.toLowerCase().includes('multiciclo');
      const targetReg = isTerritorios ? savedTerritoryReg : savedScheduleReg;

      const out = await writeUnifiedOutput(kind, {
        registry: targetReg,
        eventName: manifest.app,
        options: { template },
      });

      const ext =
        kind === 'pdf'
          ? 'pdf'
          : kind === 'whatsapp'
          ? 'whatsapp.txt'
          : kind === 'yaml'
          ? 'data.yaml'
          : 'csv';
      const mime =
        kind === 'pdf'
          ? 'application/pdf'
          : kind === 'yaml'
          ? 'text/yaml;charset=utf-8'
          : 'text/plain;charset=utf-8';
      const fileName = `${(template || manifest.app).trim()}.${ext}`;
      await deliverFile(out, fileName, mime);
      setStatusMsg(`✅ Saída gerada: ${fileName}`);
    } catch (err: any) {
      setStatusMsg(`❌ Erro: ${err?.message ?? err}`);
    }
  };

  const handleExecuteRitual = async (fazer: string, ritualId: string) => {
    if (confirmedRitualId !== ritualId) {
      setConfirmedRitualId(ritualId);
      setStatusMsg(
        `🛡️ Governança Humana: Clique novamente em "${fazer}" para confirmar a execução.`
      );
      return;
    }
    setConfirmedRitualId(null);
    const [kindRaw, tplRaw] = fazer.split(':');
    const kind = (
      ['pdf', 'whatsapp', 'csv', 'yaml'].includes(kindRaw) ? kindRaw : 'whatsapp'
    ) as 'pdf' | 'whatsapp' | 'csv' | 'yaml';
    await handleRunOutput(kind, tplRaw);
  };

  const handleExportOmniCsv = async () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      await saveAppManifestYaml(manifestYaml);
      const csv = await exportFullSiteOmniCsvFromStorage({ hojeManifestYaml: manifestYaml });
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sekundo_omni_geral_salvo_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('🌐 CSV Geral Multi-Planilhas salvo no site exportado!');
    }
  };

  const handleExportSampleOmniCsv = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const csv = exportOmniCsvBundle(
        { hojeManifestYaml: manifestYaml },
        { onlySheets: ['cockpit_hoje'] }
      );
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sekundo_planilha_cockpit_hoje.csv';
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('🧪 Planilha somente do Cockpit Hoje baixada!');
    }
  };

  const handleImportOmniCsv = async () => {
    let trackedId: number | null = null;
    try {
      const outcome = await pickBrowserSpreadsheetFile({
        accept: '.csv,text/csv',
        allowXlsxBinary: false,
        onFileSelected: async ({ fileName, sizeBytes }) => {
          trackedId = importPipeline.beginTracking({
            fileName,
            sizeBytes,
            initialStage: 'reading_file',
            initialDetail: 'Lendo arquivo e verificando formato/codificação...',
          });
        },
      });

      if (outcome.kind === 'cancelled') {
        importPipeline.dismiss();
        return;
      }

      if (outcome.kind === 'error') {
        const errId =
          trackedId ??
          importPipeline.beginTracking({
            fileName: outcome.fileName,
            sizeBytes: outcome.sizeBytes,
            initialStage: 'reading_file',
          });
        importPipeline.failExternal(errId, outcome.error, {
          fileName: outcome.fileName,
          binarySignature: outcome.binarySignature,
          stageFailed: 'reading_file',
        });
        return;
      }

      const picked = outcome.file;
      await importPipeline.run(
        {
          fileName: picked.fileName,
          sizeBytes: picked.sizeBytes,
          initialStage: 'parsing_rows',
          initialDetail:
            picked.decoded.detectedEncoding === 'windows-1252'
              ? 'Codificação ANSI/Windows-1252 detectada e convertida para UTF-8.'
              : 'Lendo e validando planilhas do CSV Geral...',
          diagnosticContext: {
            fileName: picked.fileName,
            detectedEncoding: picked.decoded.detectedEncoding,
          },
        },
        async ({ signal, reportProgress }) => {
          const text = picked.decoded.text;
          if (!text.trim()) {
            throw new Error(`O arquivo "${picked.fileName}" está vazio.`);
          }

          const committed = await commitOmniCsvBundleToStorage(text, {
            signal,
            onProgress: (p) => reportProgress(p),
          });
          const presentSet = new Set(committed.bundle.presentSheets || []);
          if (
            (presentSet.size === 0 || presentSet.has('cockpit_hoje')) &&
            committed.bundle.hojeManifestYaml
          ) {
            handleYamlChange(committed.bundle.hojeManifestYaml);
          }

          if (committed.bundle.scheduleRegistry.length > 0) {
            setSavedScheduleReg(committed.bundle.scheduleRegistry);
          }
          if (committed.bundle.territoryRegistry.length > 0) {
            setSavedTerritoryReg(committed.bundle.territoryRegistry);
          }

          reportProgress({
            stage: 'opening_table',
            stageLabel: 'Atualizando painel Hoje...',
            percent: 100,
          });
          await yieldToUiFrame();

          const summary = `CSV "${picked.fileName}" (${presentSet.size || 1} planilhas) importado com sucesso!`;
          setStatusMsg(`✅ ${summary}`);
          return {
            result: committed,
            summary,
          };
        }
      );
    } catch (err) {
      const errId =
        trackedId ??
        importPipeline.beginTracking({
          fileName: 'sekundo_omni_geral.csv',
          initialStage: 'reading_file',
        });
      importPipeline.failExternal(errId, err, { stageFailed: 'reading_file' });
    }
  };

  const { theme } = useSekundoTheme();
  const c = theme.colors;

  const hojeTabs: Array<{
    id: HojeCadToolId;
    label: string;
    icon: 'calendar' | 'message' | 'studio' | 'map' | 'shield' | 'code';
    count?: number;
  }> = [
    { id: 'compromissos', label: 'Compromissos', icon: 'calendar', count: summary.compromissosDoDia.length },
    { id: 'mensagens', label: 'WhatsApp', icon: 'message', count: summary.mensagensAEnviar.length },
    { id: 'documentos', label: 'Documentos PDF', icon: 'studio', count: summary.documentosAImprimir.length },
    { id: 'territorios', label: 'Territórios', icon: 'map', count: summary.territoriosVencendo.length },
    { id: 'rituais', label: 'Rituais HITL', icon: 'shield', count: manifest.rituais.length },
    { id: 'compositor', label: 'app.yaml', icon: 'code' },
  ];

  return (
    <SekundoAppShell
      activeRoute="hoje"
      title="Cockpit Hoje & Rituais"
      subtitle="Agenda operacional, saídas determinísticas e rituais sob confirmação humana"
      toastMessage={parseErr ? parseErr : statusMsg}
      headerRight={
        <>
          <SekundoOverflowMenu
            triggerLabel="Dados & CSV"
            triggerIcon="upload"
            menuTitle="Backup & Importação Geral"
            actions={[
              {
                id: 'import-omni',
                label: 'Importar CSV Geral',
                description: 'Carregar backup unificado Omni-CSV',
                icon: 'upload',
                onPress: handleImportOmniCsv,
              },
              {
                id: 'export-omni',
                label: 'Baixar Backup CSV Geral',
                description: 'Exportar todo o estado salvo no navegador',
                icon: 'download',
                onPress: handleExportOmniCsv,
              },
              {
                id: 'sample-omni',
                label: 'Baixar Modelo CSV de Exemplo',
                description: 'Planilha sintética pronta para testes',
                icon: 'fileText',
                onPress: handleExportSampleOmniCsv,
              },
              {
                id: 'pdf-forms',
                label: 'Formulários Oficiais PDF',
                description: 'Preenchimento 4-Up e AcroForms',
                icon: 'printer',
                section: 'Documentos',
                onPress: () => router.push('/pdf-forms' as any),
              },
            ]}
          />
          <SekundoButton
            testID="hoje-open-studio-btn"
            variant="primary"
            size="sm"
            icon="studio"
            label="Estúdio PDF"
            onPress={() => router.push('/studio' as any)}
          />
        </>
      }
    >
      <ScrollView contentContainerStyle={styles.pageScroll}>
        <View style={styles.pageInner}>
          <SekundoStatStrip
            items={[
              { label: 'Compromissos', value: summary.compromissosDoDia.length, icon: 'calendar', tone: 'accent' },
              { label: 'Mensagens WhatsApp', value: summary.mensagensAEnviar.length, icon: 'message', tone: 'emerald' },
              { label: 'Documentos PDF', value: summary.documentosAImprimir.length, icon: 'printer', tone: 'amber' },
              { label: 'Territórios em atenção', value: summary.territoriosVencendo.length, icon: 'map', tone: 'violet' },
            ]}
          />

          <SekundoSegmentedTabs
            options={hojeTabs}
            value={activeTool}
            onChange={(next) => setActiveTool(next)}
          />

          {activeTool === 'compromissos' && (
            <View style={styles.sectionBlock}>
              <SekundoSectionHeader
                title={`Compromissos do dia (${summary.compromissosDoDia.length})`}
                meta="Designações ativas carregadas da programação local"
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="calendar"
                    label="Abrir Escalas"
                    onPress={() => router.push('/schedule-hub' as any)}
                  />
                }
              />
              {summary.compromissosDoDia.length === 0 ? (
                <SekundoEmptyState
                  icon="calendar"
                  title="Nenhum compromisso agendado"
                  description="Abra o módulo de Escalas & Agenda ou importe um CSV Geral para listar as designações do período."
                  primaryAction={{
                    label: 'Abrir Escalas',
                    icon: 'calendar',
                    onPress: () => router.push('/schedule-hub' as any),
                  }}
                />
              ) : (
                <View style={styles.rowsList}>
                  {summary.compromissosDoDia.slice(0, 12).map((item) => (
                    <SekundoDataRow
                      key={item.key}
                      code={item.key}
                      title={item.partTitle}
                      subtitle={`${item.assignee}${item.assistant ? ` + ${item.assistant}` : ''} · ${item.room || 'Auditório Principal'}`}
                      status={{ label: item.date || 'Ativo', tone: 'accent' }}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          {activeTool === 'mensagens' && (
            <View style={styles.sectionBlock}>
              <SekundoSectionHeader
                title={`Mensagens a enviar (${summary.mensagensAEnviar.length})`}
                meta="Disparo formatado para WhatsApp com zero edição manual"
              />
              <View style={styles.rowsList}>
                {summary.mensagensAEnviar.slice(0, 12).map((msg, idx) => (
                  <SekundoDataRow
                    key={`${msg.recipient}-${idx}`}
                    icon="message"
                    title={msg.recipient}
                    subtitle={msg.summary}
                    primaryAction={{
                      label: 'Gerar WhatsApp',
                      icon: 'share',
                      variant: 'secondary',
                      onPress: () => handleRunOutput('whatsapp', 'quadro_semanal'),
                    }}
                  />
                ))}
              </View>
            </View>
          )}

          {activeTool === 'documentos' && (
            <View style={styles.sectionBlock}>
              <SekundoSectionHeader
                title={`Saídas e impressão PDF (${summary.documentosAImprimir.length})`}
                meta="Compilação vetorial offline diretamente no navegador"
              />
              <View style={styles.rowsList}>
                {summary.documentosAImprimir.map((doc, idx) => (
                  <SekundoDataRow
                    key={`${doc.pranchetaId}-${idx}`}
                    icon="printer"
                    title={doc.template || doc.pranchetaNome}
                    subtitle={`Origem: ${doc.pranchetaNome} · Formato ${doc.kind.toUpperCase()}`}
                    status={{ label: doc.kind.toUpperCase(), tone: 'violet' }}
                    primaryAction={{
                      label: 'Baixar',
                      icon: 'download',
                      variant: 'primary',
                      onPress: () => handleRunOutput(doc.kind, doc.template),
                    }}
                    overflowActions={[
                      {
                        id: 'open-studio',
                        label: 'Abrir no Estúdio PDF',
                        icon: 'studio',
                        onPress: () => router.push('/studio' as any),
                      },
                    ]}
                  />
                ))}
              </View>
            </View>
          )}

          {activeTool === 'territorios' && (
            <View style={styles.sectionBlock}>
              <SekundoSectionHeader
                title={`Territórios em atenção (${summary.territoriosVencendo.length})`}
                meta="Ordenados por recência desde a última conclusão"
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="map"
                    label="Abrir Mapa CAD"
                    onPress={() => router.push('/territory-map' as any)}
                  />
                }
              />
              <View style={styles.rowsList}>
                {summary.territoriosVencendo.slice(0, 12).map((t) => (
                  <SekundoDataRow
                    key={t.territoryNumber}
                    code={String(t.territoryNumber)}
                    title={`Setor ${t.territoryNumber} — ${t.label}`}
                    subtitle={`${t.daysSinceCompleted} dias desde a última conclusão`}
                    status={{
                      label: `${t.percent}% concluído`,
                      tone: t.percent >= 100 ? 'emerald' : 'amber',
                    }}
                    primaryAction={{
                      label: 'Abrir Prancheta',
                      icon: 'checklist',
                      onPress: () => router.push('/territory-checklist' as any),
                    }}
                  />
                ))}
              </View>
            </View>
          )}

          {activeTool === 'rituais' && (
            <View style={styles.sectionBlock} testID="hoje-rituais-section">
              <SekundoSectionHeader
                title={`Rituais governados (${manifest.rituais.length})`}
                meta="Nenhuma ação executa sem confirmação humana explícita (HITL)"
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="bot"
                    label="Agent Hub A2A"
                    onPress={() => router.push('/agent-hub' as any)}
                  />
                }
              />
              <View style={styles.rowsList}>
                {manifest.rituais.map((r, i) => {
                  const rId = r.id || `ritual_${i}`;
                  const isArmed = confirmedRitualId === rId;
                  return (
                    <SekundoDataRow
                      key={rId}
                      icon="shield"
                      title={r.fazer}
                      subtitle={`Cadência: ${r.quando}`}
                      status={
                        isArmed
                          ? { label: 'Aguardando confirmação', tone: 'amber', icon: 'alert' }
                          : { label: 'HITL ativo', tone: 'emerald', icon: 'shield' }
                      }
                      primaryAction={{
                        label: isArmed ? 'Confirmar agora' : 'Executar ritual',
                        icon: isArmed ? 'check' : 'play',
                        variant: isArmed ? 'success' : 'primary',
                        onPress: () => handleExecuteRitual(r.fazer, rId),
                      }}
                    />
                  );
                })}
              </View>
            </View>
          )}

          {activeTool === 'compositor' && (
            <SekundoCard style={{ gap: 12 }}>
              <SekundoSectionHeader
                title="Compositor declarativo (sekundo.app.yaml)"
                meta="Define pranchetas, rituais HITL e saídas automatizadas em formato YAML versionável"
                right={
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="undo"
                    label="Restaurar padrão"
                    onPress={() => handleYamlChange(DEFAULT_SEKUNDO_APP_YAML)}
                  />
                }
              />
              <TextInput
                testID="hoje-manifest-editor"
                style={[
                  styles.yamlEditor,
                  {
                    backgroundColor: c.inputBg,
                    borderColor: c.inputBorder,
                    color: c.inkPrimary,
                  },
                ]}
                multiline
                value={manifestYaml}
                onChangeText={handleYamlChange}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <SekundoBadge label="Zero tokens LLM" tone="emerald" icon="check" />
                <SekundoBadge label="Compatível com MCP & A2A v1.0" tone="accent" icon="bot" />
              </View>
            </SekundoCard>
          )}
        </View>
      </ScrollView>

      <SekundoImportModal
        state={importPipeline.state}
        technicalReport={importPipeline.technicalReport}
        onCancel={importPipeline.cancelImport}
        onResolveWarning={importPipeline.resolveWarningReview}
        onRetry={() => {
          importPipeline.dismiss();
          handleImportOmniCsv();
        }}
        onDismiss={importPipeline.dismiss}
      />
    </SekundoAppShell>
  );
}

const styles = StyleSheet.create({
  pageScroll: {
    padding: 20,
    paddingBottom: 40,
  },
  pageInner: {
    width: '100%',
    maxWidth: 1180,
    alignSelf: 'center',
    gap: 16,
  },
  sectionBlock: {
    gap: 12,
  },
  rowsList: {
    gap: 8,
  },
  yamlEditor: {
    minHeight: 380,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    fontSize: 12,
    lineHeight: 19,
    textAlignVertical: 'top',
  },
});
