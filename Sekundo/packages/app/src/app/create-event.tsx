/**
 * Page: create-event
 *
 * Sekundo — AutoCAD Icon-Only Event & Multi-Engine Station (`100dvh`, Zero Roll-Down).
 *
 * Features:
 * - Compact Icon Grid (`58x54px`) for all Universal Engines (click to toggle & inspect)
 * - Direct Download & Import of the **CSV GERAL (`sekundo_omni_geral.csv`)** via `omniStorageBridge`
 * - Zero clipped controls on Mobile (`390x844`) and minimal static text
 */

import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  Pressable,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useSekundoTheme } from '../theme/ThemeContext';
import { SekundoIcon, type SekundoIconName } from '../components/ui/SekundoIcons';
import {
  SekundoAppShell,
  SekundoBadge,
  SekundoButton,
  SekundoCard,
  SekundoOverflowMenu,
  SekundoSectionHeader,
  SekundoSegmentedTabs,
} from '../components/ui/kit';
import { useLocalEvent } from '../hooks/useLocalEvent';
import * as storage from '../storage/localStorage';
import {
  engineRegistry,
  detectEnginesFromCSV,
  importGranularCSV,
  importTerritoryMultiFormatAsync,
  isSampleTerritorySeedRegistry,
  selectEnginePartitionNodes,
  exportTemplateCSV,
  getEngineTemplate,
  generateOmniMasterSampleCsv,
  exportSingleEngineSampleCsv,
  isOmniCsvText,
  importOmniCsvBundleAsync,
  buildProgramacaoReuniaoRegistry,
  buildTerritoriosS13HistoricalRegistry,
  buildCombinedMultiEngineSkeleton,
  autoAssignScheduleRegistry,
  ImportCancelledError,
  mapImportErrorToDiagnostics,
  yieldToUiFrame,
  type Frequency,
  type EngineId,
  type FlatSkeletonEntry,
} from '@sekundo/core';
import {
  commitOmniCsvBundleToStorage,
  exportFullSiteOmniCsvFromStorage,
  exportSingleEngineOmniCsvFromStorage,
  loadSavedPrivilegeParticipants,
  loadSavedTerritoryRegistry,
  savePrivilegeParticipants,
  saveScheduleRegistry,
  saveTerritoryRegistry,
  persistTerritoryRegistryMutation,
} from '../storage/omniStorageBridge';
import { deliverFile } from '../utils/deliverFile';
import {
  pickBrowserSpreadsheetFile,
  useSekundoImportPipeline,
} from '../hooks/useSekundoImportPipeline';
import { SekundoImportModal } from '../components/csv/SekundoImportModal';

const ENGINE_SVG_ICONS: Record<string, SekundoIconName> = {
  territory_logistics: 'map',
  roster_assignments: 'calendar',
  study_synthesis: 'fileText',
  financial_ledger: 'wallet',
  inventory_assets: 'layers',
  action_tracker: 'checklist',
  live_production_ros: 'clock',
  incident_command: 'shield',
  tournament_pairings: 'trophy',
  CheckInEngine: 'users',
  DocumentEngine: 'studio',
  custom: 'sliders',
};

export default function CreateEvent() {
  const router = useRouter();
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const { addEvent, refreshEvents } = useLocalEvent();

  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('weekly');
  const [selectedEngines, setSelectedEngines] = useState<EngineId[]>([
    'roster_assignments',
    'territory_logistics',
  ]);
  const [inspectedEngineId, setInspectedEngineId] = useState<EngineId>('roster_assignments');
  const [autoFillWithPrivileges, setAutoFillWithPrivileges] = useState<boolean>(true);
  const [strictSameCategoryPairing, setStrictSameCategoryPairing] = useState<boolean>(true);
  const [showInfoBox, setShowInfoBox] = useState<boolean>(false);

  const [autoDetectNotice, setAutoDetectNotice] = useState<string | null>(null);
  const [uploadedCsvText, setUploadedCsvText] = useState<string | null>(null);
  const [uploadedMultiNodes, setUploadedMultiNodes] = useState<FlatSkeletonEntry[] | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const importPipeline = useSekundoImportPipeline<string>();

  const availableEngines = engineRegistry.list();
  const inspectedEngine =
    availableEngines.find((e) => e.id === inspectedEngineId) || availableEngines[0];
  const inspectedTemplate = getEngineTemplate(inspectedEngineId);

  const handleEngineClick = (id: EngineId) => {
    setInspectedEngineId(id);
    if (selectedEngines.includes(id)) {
      if (selectedEngines.length > 1) {
        setSelectedEngines(selectedEngines.filter((e) => e !== id));
      }
    } else {
      setSelectedEngines([...selectedEngines, id]);
    }
  };

  const handleDownloadEngineSampleCsv = async (engineId: EngineId) => {
    const tpl = getEngineTemplate(engineId);
    const csv = exportTemplateCSV(engineId, 'canonical');
    await deliverFile(
      csv,
      tpl.suggestedFilename || `exemplo_${engineId}.csv`,
      'text/csv;charset=utf-8'
    );
    setAutoDetectNotice(`📥 Exemplo "${tpl.name}" baixado!`);
  };

  // Top Ribbon: Downloads ALL Planilhas (Geral de Tudo)
  const handleDownloadSavedOmniCsv = async () => {
    const csv = await exportFullSiteOmniCsvFromStorage();
    await deliverFile(csv, 'sekundo_omni_geral.csv', 'text/csv;charset=utf-8');
    setAutoDetectNotice('🌐 CSV Geral Multi-Planilhas (Todas as Engines) baixado!');
  };

  const handleDownloadSampleOmniCsv = async () => {
    const csv = generateOmniMasterSampleCsv();
    await deliverFile(csv, 'sekundo_omni_exemplo.csv', 'text/csv;charset=utf-8');
    setAutoDetectNotice('🧪 CSV Geral Multi-Planilhas de Exemplo baixado!');
  };

  // Inspector Panel: Downloads ONLY the selected Engine's Planilha!
  const handleDownloadSavedInspectedEngineCsv = async () => {
    const csv = await exportSingleEngineOmniCsvFromStorage(inspectedEngineId);
    await deliverFile(csv, `planilha_${inspectedEngineId}.csv`, 'text/csv;charset=utf-8');
    setAutoDetectNotice(`🌐 Planilha somente da Engine "${inspectedEngine?.name}" baixada!`);
  };

  const handleDownloadSampleInspectedEngineCsv = async () => {
    const csv = exportSingleEngineSampleCsv(inspectedEngineId);
    await deliverFile(
      csv,
      `exemplo_planilha_${inspectedEngineId}.csv`,
      'text/csv;charset=utf-8'
    );
    setAutoDetectNotice(`🧪 Exemplo somente da Planilha "${inspectedEngine?.name}" baixado!`);
  };

  const handlePickCsvFile = async () => {
    let trackedId: number | null = null;
    try {
      const outcome = await pickBrowserSpreadsheetFile({
        accept: '.csv,.xlsx,.kml,.geojson,.json',
        allowXlsxBinary: true,
        onFileSelected: async ({ fileName, sizeBytes }) => {
          setUploadedFileName(fileName);
          trackedId = importPipeline.beginTracking({
            fileName,
            sizeBytes,
            initialStage: 'reading_file',
            initialDetail: 'Lendo arquivo selecionado e verificando codificação...',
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
      const lowerName = picked.fileName.toLowerCase();

      await importPipeline.run(
        {
          fileName: picked.fileName,
          sizeBytes: picked.sizeBytes,
          initialStage: 'decoding',
          initialDetail:
            picked.decoded.detectedEncoding === 'windows-1252'
              ? 'Codificação ANSI/Windows-1252 convertida automaticamente para UTF-8.'
              : 'Analisando estrutura do arquivo selecionado...',
          diagnosticContext: {
            fileName: picked.fileName,
            binarySignature: picked.binarySignature,
            allowXlsxBinary: true,
            detectedEncoding: picked.decoded.detectedEncoding,
          },
        },
        async ({ signal, reportProgress, requestWarningReview }) => {
          if (
            lowerName.endsWith('.xlsx') ||
            lowerName.endsWith('.kml') ||
            lowerName.endsWith('.geojson') ||
            lowerName.endsWith('.json') ||
            picked.binarySignature === 'zip_or_xlsx'
          ) {
            const parsedMulti = await importTerritoryMultiFormatAsync(
              {
                bytes: picked.binarySignature === 'zip_or_xlsx' ? picked.bytes : undefined,
                text: picked.binarySignature === 'zip_or_xlsx' ? undefined : picked.decoded.text,
                fileName: picked.fileName,
              },
              {
                privacySafeMode: false,
                signal,
                onProgress: (p) => reportProgress(p),
              }
            );
            if (!parsedMulti.nodes || parsedMulti.nodes.length === 0) {
              throw new Error(
                `Nenhum território ou endereço válido foi encontrado em "${picked.fileName}".`
              );
            }
            setUploadedMultiNodes(parsedMulti.nodes);
            setUploadedCsvText(null);
            setSelectedEngines(['territory_logistics']);
            setInspectedEngineId('territory_logistics');
            if (!name.trim()) {
              const cleanName = picked.fileName.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
              setName(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
            }
            setAutoDetectNotice(
              `✅ "${picked.fileName}" (${parsedMulti.territoriesCount} territórios • ${parsedMulti.addressesCount} endereços)`
            );
            setValidationError(null);
            return {
              result: picked.fileName,
              summary: `${parsedMulti.territoriesCount} territórios prontos para criação do evento.`,
              suppressSuccessModal: true,
            };
          }

          const text = picked.decoded.text;
          if (!text.trim()) {
            throw new Error(`O arquivo "${picked.fileName}" está vazio.`);
          }

          if (isOmniCsvText(text)) {
            const bundle = await importOmniCsvBundleAsync(text, {
              signal,
              onProgress: (p) => reportProgress(p),
            });
            setUploadedCsvText(text);
            setUploadedMultiNodes(null);
            if (!name.trim()) setName(`${bundle.unitName} — Multi-Engine`);
            setAutoDetectNotice(
              `🌐 "${picked.fileName}" (${bundle.presentSheets?.length || 1} planilhas): ${bundle.participants.length} 👤 • ${bundle.scheduleRegistry.length} 📅 • ${bundle.territoryRegistry.length} 🗺️ • ${(bundle.coinLedgerRows || []).length} 🪙`
            );
            setValidationError(null);
            return {
              result: picked.fileName,
              summary: 'CSV Geral reconhecido com sucesso.',
              suppressSuccessModal: true,
            };
          }

          reportProgress({
            stage: 'parsing_rows',
            stageLabel: 'Identificando engine e validando linhas CSV...',
            percent: 45,
          });
          await yieldToUiFrame();

          const report = detectEnginesFromCSV(text);
          const previewImport = importGranularCSV([], text, { forceOverwriteState: true });

          reportProgress({
            stage: 'validating',
            stageLabel: 'Validando colunas e registros...',
            processedCount: previewImport.validRows.length,
            totalCount: previewImport.validRows.length + previewImport.quarantinedRows.length,
            percent: 82,
          });
          await yieldToUiFrame();

          if (previewImport.validRows.length === 0) {
            const reasons = previewImport.quarantinedRows
              .slice(0, 6)
              .map((q) => `Linha ${q.rowNumber}: ${q.reason}`)
              .join('\n');
            throw new Error(
              reasons ||
                'Nenhuma linha válida encontrada. Confira o cabeçalho (_key/_type ou colunas de endereço/território).'
            );
          }

          if (previewImport.quarantinedRows.length > 0) {
            const qMsgs = previewImport.quarantinedRows
              .slice(0, 8)
              .map((q) => `Linha ${q.rowNumber}: ${q.reason}`);
            const issues = mapImportErrorToDiagnostics(qMsgs, {
              fileName: picked.fileName,
              stageFailed: 'validating',
            });
            const proceed = await requestWarningReview({
              summary: `${previewImport.validRows.length} linhas válidas prontas, mas ${previewImport.quarantinedRows.length} linha(s) ficaram em quarentena.`,
              validCount: previewImport.validRows.length,
              skippedCount: previewImport.quarantinedRows.length,
              issues,
            });
            if (!proceed) {
              throw new ImportCancelledError();
            }
          }

          setUploadedCsvText(text);
          setUploadedMultiNodes(null);
          if (report.suggestedEngines.length > 0) {
            setSelectedEngines(report.suggestedEngines);
            setInspectedEngineId(report.suggestedEngines[0]);
          }
          if (!name.trim()) {
            const cleanName = picked.fileName.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
            setName(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
          }
          setAutoDetectNotice(`✅ CSV "${picked.fileName}" pronto!`);
          setValidationError(null);

          return {
            result: picked.fileName,
            summary: `${previewImport.validRows.length} linhas validadas.`,
            suppressSuccessModal: true,
          };
        }
      );
    } catch (err) {
      const errId =
        trackedId ??
        importPipeline.beginTracking({
          fileName: uploadedFileName || 'planilha.csv',
          initialStage: 'reading_file',
        });
      importPipeline.failExternal(errId, err, { stageFailed: 'reading_file' });
    }
  };

  const handleCreate = async () => {
    let finalName = name.trim();
    if (!finalName) {
      if (uploadedFileName) {
        finalName = uploadedFileName.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
      } else {
        finalName = `Evento ${inspectedEngine?.name.split('&')[0]?.trim() || 'Sekundo'}`;
      }
    }

    setValidationError(null);

    // 1. Check if uploaded CSV is a Multi-Planilha Omni-CSV Bundle
    if (uploadedCsvText && isOmniCsvText(uploadedCsvText)) {
      const targetRoute = await importPipeline.run<string>(
        {
          fileName: uploadedFileName || `${finalName}.csv`,
          sizeBytes: uploadedCsvText.length,
          initialStage: 'saving_storage',
          initialDetail: 'Gravando multi-planilha no armazenamento local...',
        },
        async ({ signal, reportProgress }) => {
          const { primaryEventId } = await commitOmniCsvBundleToStorage(uploadedCsvText, {
            customEventName: finalName,
            signal,
            onProgress: (p) => reportProgress({ ...p, cancellable: false }),
          });
          await refreshEvents();
          reportProgress({
            stage: 'opening_table',
            stageLabel: 'Abrindo workspace do evento...',
            percent: 100,
          });
          await yieldToUiFrame();
          return {
            result: `/schedule-hub?id=${primaryEventId}`,
            summary: 'Evento criado e importado!',
            suppressSuccessModal: true,
          };
        }
      );
      if (targetRoute) {
        router.replace(targetRoute as any);
      }
      return;
    }

    // 2A. If multi-format (.xlsx, .kml, .geojson, .json) territory file was uploaded, commit it
    if (uploadedMultiNodes && uploadedMultiNodes.length > 0) {
      const targetRoute = await importPipeline.run<string>(
        {
          fileName: uploadedFileName || `${finalName}.xlsx`,
          initialStage: 'saving_storage',
          initialDetail: 'Gravando territórios e endereços no cofre local...',
        },
        async ({ reportProgress }) => {
          const state = await addEvent(finalName, frequency, ['01'], selectedEngines);
          await storage.saveSkeleton(state.config.id, uploadedMultiNodes);
          await saveTerritoryRegistry(uploadedMultiNodes);
          await persistTerritoryRegistryMutation({
            eventId: state.config.id,
            rawRegistry: uploadedMultiNodes,
            cleanTerritoryNodes: uploadedMultiNodes,
          });
          await refreshEvents();
          reportProgress({
            stage: 'opening_table',
            stageLabel: 'Abrindo territórios...',
            percent: 100,
          });
          await yieldToUiFrame();
          return {
            result: `/territory-checklist?id=${state.config.id}`,
            summary: 'Territórios importados com sucesso!',
            suppressSuccessModal: true,
          };
        }
      );
      if (targetRoute) {
        router.replace(targetRoute as any);
      }
      return;
    }

    // 2B. If single-engine CSV was uploaded, commit it (fail loudly with diagnostics instead of navigating empty!)
    if (uploadedCsvText) {
      const targetRoute = await importPipeline.run<string>(
        {
          fileName: uploadedFileName || `${finalName}.csv`,
          sizeBytes: uploadedCsvText.length,
          initialStage: 'saving_storage',
          initialDetail: 'Gravando registros CSV no armazenamento local...',
        },
        async ({ reportProgress }) => {
          const importRes = importGranularCSV([], uploadedCsvText, { forceOverwriteState: true });
          const updatedRegistry = importRes.updatedRegistry;
          if (!updatedRegistry || updatedRegistry.length === 0) {
            throw new Error(
              'Nenhum nó válido foi gerado a partir do CSV fornecido para criar o evento.'
            );
          }

          const state = await addEvent(finalName, frequency, ['01'], selectedEngines);
          await storage.saveSkeleton(state.config.id, updatedRegistry);

          const isTerritoryImport =
            selectedEngines.includes('territory_logistics') ||
            updatedRegistry.some(
              (n) =>
                n.type === 'territory' ||
                Boolean(n.meta?.territory_number || n.meta?.territoryNumber)
            );

          let dest = `/skeleton-editor?id=${state.config.id}`;
          if (isTerritoryImport && updatedRegistry.length > 0) {
            const terrNodes = selectEnginePartitionNodes(updatedRegistry, 'territory_logistics');
            const effectiveTerrNodes = terrNodes.length > 0 ? terrNodes : updatedRegistry;
            await saveTerritoryRegistry(effectiveTerrNodes);
            await persistTerritoryRegistryMutation({
              eventId: state.config.id,
              rawRegistry: updatedRegistry,
              cleanTerritoryNodes: effectiveTerrNodes,
            });
            dest = `/territory-checklist?id=${state.config.id}`;
          }

          await refreshEvents();
          reportProgress({
            stage: 'opening_table',
            stageLabel: 'Preparando e abrindo planilha...',
            percent: 100,
          });
          await yieldToUiFrame();
          return {
            result: dest,
            summary: 'Planilha criada com sucesso!',
            suppressSuccessModal: true,
          };
        }
      );
      if (targetRoute) {
        router.replace(targetRoute as any);
      }
      return;
    }

    const state = await addEvent(finalName, frequency, ['01'], selectedEngines);

    // 3. Auto-Fill Multi-Engine Workspace (Schedule + Territory + Privileges)
    if (autoFillWithPrivileges) {
      const directory = await loadSavedPrivilegeParticipants();
      const baseSchedule = buildProgramacaoReuniaoRegistry(undefined, directory);
      const { updatedRegistry, updatedParticipants } = autoAssignScheduleRegistry(
        baseSchedule,
        directory,
        { strictSameCategoryPairing }
      );
      const existingSavedTerritory = await loadSavedTerritoryRegistry();
      const territoryRegistry =
        existingSavedTerritory &&
        existingSavedTerritory.length > 0 &&
        !isSampleTerritorySeedRegistry(existingSavedTerritory)
          ? existingSavedTerritory
          : buildTerritoriosS13HistoricalRegistry();
      await savePrivilegeParticipants(updatedParticipants);
      await saveScheduleRegistry(updatedRegistry);
      if (!isSampleTerritorySeedRegistry(territoryRegistry)) {
        await saveTerritoryRegistry(territoryRegistry);
      }

      const combinedSkeleton = buildCombinedMultiEngineSkeleton({
        scheduleRegistry: updatedRegistry,
        territoryRegistry,
      });
      await storage.saveSkeleton(state.config.id, combinedSkeleton);
      router.replace(`/schedule-hub?id=${state.config.id}` as any);
      return;
    }

    router.replace(`/skeleton-editor?id=${state.config.id}`);
  };

  return (
    <SekundoAppShell
      activeRoute="create-event"
      title="Novo Evento Multi-Engine"
      subtitle="Combine engines operacionais em um único workspace ou importe planilhas"
      toastMessage={validationError || autoDetectNotice}
      headerRight={
        <>
          <SekundoOverflowMenu
            triggerLabel="Importar & Modelos"
            triggerIcon="upload"
            menuTitle="Planilhas & Backups"
            actions={[
              {
                id: 'pick-file',
                label: 'Importar Arquivo (.CSV / .XLSX / .KML / .GeoJSON)',
                icon: 'upload',
                section: 'Importação',
                onPress: handlePickCsvFile,
              },
              {
                id: 'download-saved-omni',
                label: 'Baixar Backup CSV Geral (Todas as Planilhas)',
                icon: 'download',
                section: 'Modelos Omni-CSV',
                onPress: handleDownloadSavedOmniCsv,
              },
              {
                id: 'download-sample-omni',
                label: 'Baixar Modelo CSV Geral de Exemplo',
                icon: 'fileText',
                section: 'Modelos Omni-CSV',
                onPress: handleDownloadSampleOmniCsv,
              },
              {
                id: 'open-csv-station',
                label: 'Abrir Central de Dados & Modelos',
                icon: 'folder',
                section: 'Navegação',
                onPress: () => router.push('/csv-import'),
              },
            ]}
          />
          <SekundoButton
            testID="create-event-submit-btn"
            size="sm"
            variant="primary"
            icon="plus"
            label={`Criar Evento (${selectedEngines.length})`}
            onPress={handleCreate}
          />
        </>
      }
    >
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <View style={{ width: '100%', maxWidth: 1120, alignSelf: 'center', gap: 16 }}>
          {/* Event Identity & Frequency Card */}
          <SekundoCard style={{ gap: 14 }}>
            <SekundoSectionHeader
              title="Identificação e recorrência"
              meta="Dê um nome ao workspace ou importe um arquivo para preenchimento automático"
              right={
                <SekundoButton
                  testID="create-event-pick-csv-btn"
                  size="sm"
                  variant="secondary"
                  icon="upload"
                  label={uploadedFileName ? `Arquivo: ${uploadedFileName}` : 'Importar Planilha / GIS'}
                  onPress={handlePickCsvFile}
                />
              }
            />

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
              <View style={{ flex: 1, minWidth: 240 }}>
                <TextInput
                  style={[
                    styles.nameInput,
                    {
                      backgroundColor: c.inputBg,
                      borderColor: c.inputBorder,
                      color: c.inkPrimary,
                      minHeight: 42,
                    },
                  ]}
                  placeholder="Nome do evento ou projeto (ex: Programação Mensal 2026)..."
                  placeholderTextColor={c.inkMuted}
                  value={name}
                  onChangeText={setName}
                />
              </View>

              <SekundoSegmentedTabs
                value={frequency}
                onChange={(next) => setFrequency(next)}
                options={[
                  { id: 'weekly', label: 'Semanal' },
                  { id: 'monthly', label: 'Mensal' },
                  { id: 'annual', label: 'Anual' },
                  { id: 'once', label: 'Único' },
                ]}
              />
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <SekundoButton
                testID="create-event-toggle-autofill-btn"
                size="sm"
                variant={autoFillWithPrivileges ? 'success' : 'secondary'}
                icon="sparkles"
                label={
                  autoFillWithPrivileges
                    ? 'Auto-Designar c/ Privilégios: Ativo'
                    : 'Auto-Designar c/ Privilégios: Desligado'
                }
                onPress={() => setAutoFillWithPrivileges((prev) => !prev)}
              />
              {autoFillWithPrivileges ? (
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="link"
                  label={
                    strictSameCategoryPairing
                      ? 'Duplas: Mesma Grade'
                      : 'Duplas: Pareamento Livre'
                  }
                  onPress={() => setStrictSameCategoryPairing((prev) => !prev)}
                />
              ) : null}
            </View>
          </SekundoCard>

          {/* Named Multi-Engine Selector Grid (Zero mystery E01..E10 squares!) */}
          <View style={{ gap: 12 }}>
            <SekundoSectionHeader
              title={`Engines ativas (${selectedEngines.length} selecionadas)`}
              meta="Clique em uma engine para ativar ou desativar e inspecionar os modelos CSV"
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {availableEngines.map((eng) => {
                const isChecked = selectedEngines.includes(eng.id);
                const isInspected = inspectedEngineId === eng.id;
                const iconName = ENGINE_SVG_ICONS[eng.id] || 'sliders';
                return (
                  <Pressable
                    key={eng.id}
                    testID={`engine-select-btn-${eng.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={eng.name}
                    onPress={() => handleEngineClick(eng.id)}
                    style={{
                      flexGrow: 1,
                      flexBasis: 250,
                      maxWidth: 370,
                      padding: 14,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      backgroundColor: isChecked ? c.accentSoft : c.surface,
                      borderColor: isInspected
                        ? c.accent
                        : isChecked
                        ? c.accent
                        : c.border,
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                        <View
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            backgroundColor: isChecked ? c.accent : c.surfaceMuted,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <SekundoIcon
                            name={iconName}
                            size={16}
                            color={isChecked ? '#FFFFFF' : c.accent}
                          />
                        </View>
                        <Text
                          style={{
                            color: c.inkPrimary,
                            fontSize: 13.5,
                            fontWeight: '700',
                            flex: 1,
                          }}
                          numberOfLines={1}
                        >
                          {eng.name}
                        </Text>
                      </View>
                      <SekundoBadge
                        label={isChecked ? 'Ativa' : 'Inativa'}
                        tone={isChecked ? 'emerald' : 'neutral'}
                        icon={isChecked ? 'check' : undefined}
                      />
                    </View>
                    <Text
                      style={{ color: c.inkSecondary, fontSize: 12, lineHeight: 17 }}
                      numberOfLines={2}
                    >
                      {eng.description}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Selected Engine CSV Template Inspector */}
          {inspectedEngine ? (
            <SekundoCard style={{ gap: 12 }}>
              <SekundoSectionHeader
                title={`Engine em foco: ${inspectedEngine.name}`}
                meta={`Modelo sugerido: ${inspectedTemplate?.suggestedFilename || 'modelo.csv'}`}
                right={
                  <SekundoButton
                    testID="inspector-submit-create-btn"
                    size="sm"
                    variant="primary"
                    icon="play"
                    label="Criar e Abrir Workspace"
                    onPress={handleCreate}
                  />
                }
              />
              <Text style={{ color: c.inkSecondary, fontSize: 12.5, lineHeight: 18 }}>
                {inspectedEngine.description}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <SekundoButton
                  testID="inspector-download-engine-csv-btn"
                  size="sm"
                  variant="secondary"
                  icon="download"
                  label="Baixar CSV Canônico"
                  onPress={() => handleDownloadEngineSampleCsv(inspectedEngineId)}
                />
                <SekundoButton
                  testID="inspector-download-saved-omni-btn"
                  size="sm"
                  variant="secondary"
                  icon="folder"
                  label="Baixar Planilha Salva"
                  onPress={handleDownloadSavedInspectedEngineCsv}
                />
                <SekundoButton
                  testID="inspector-download-sample-omni-btn"
                  size="sm"
                  variant="ghost"
                  icon="fileText"
                  label="Baixar Exemplo"
                  onPress={handleDownloadSampleInspectedEngineCsv}
                />
              </View>
            </SekundoCard>
          ) : null}
        </View>
      </ScrollView>

      <SekundoImportModal
        state={importPipeline.state}
        technicalReport={importPipeline.technicalReport}
        onCancel={importPipeline.cancelImport}
        onResolveWarning={importPipeline.resolveWarningReview}
        onRetry={() => {
          importPipeline.dismiss();
          handlePickCsvFile();
        }}
        onDismiss={importPipeline.dismiss}
      />
    </SekundoAppShell>
  );
}

const rawStyles = StyleSheet.create({
  cadViewport: {
    flex: 1,
    height: Platform.OS === 'web' ? ('100dvh' as any) : '100%',
    maxHeight: Platform.OS === 'web' ? ('100dvh' as any) : '100%',
    backgroundColor: '#060A12',
    overflow: 'hidden',
  },
  topRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 6,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ribbonTitle: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '900',
  },
  topActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGlyph: {
    fontSize: 16,
    color: '#F8FAFC',
  },
  cadBtnBlue: {
    backgroundColor: '#1D4ED8',
    borderColor: '#60A5FA',
  },
  cadBtnPurple: {
    backgroundColor: '#6D28D9',
    borderColor: '#A78BFA',
  },
  cadBtnEmerald: {
    backgroundColor: '#059669',
    borderColor: '#34D399',
  },
  cadBtnMuted: {
    backgroundColor: '#1E293B',
    borderColor: '#475569',
  },
  cadBtnGold: {
    backgroundColor: '#FFB800',
    borderColor: '#FDE68A',
  },
  configRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#0B1120',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  nameInput: {
    flex: 1,
    minWidth: 130,
    backgroundColor: '#060A12',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    color: '#F8FAFC',
    fontSize: 12,
  },
  freqGroup: {
    flexDirection: 'row',
    gap: 4,
  },
  freqPillActive: {
    backgroundColor: '#0284C7',
    borderColor: '#7DD3FC',
  },
  noticeStrip: {
    backgroundColor: '#064E3B',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#10B981',
  },
  noticeText: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '700',
  },
  workspaceSplit: {
    flex: 1,
    padding: 8,
    gap: 8,
    overflow: 'hidden',
  },
  matrixPanel: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 8,
    overflow: 'hidden',
  },
  panelHeaderLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 6,
  },
  enginesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  engineButton: {
    width: 60,
    height: 54,
    backgroundColor: '#0B1120',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  engineButtonActive: {
    backgroundColor: '#064E3B',
    borderColor: '#10B981',
  },
  engineIcon: {
    fontSize: 18,
  },
  engineBtnCode: {
    color: '#34D399',
    fontSize: 9,
    fontWeight: '900',
  },
  inspectorPanel: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 10,
    gap: 8,
    overflow: 'hidden',
  },
  inspectorHeader: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 5,
    borderLeftWidth: 3,
    borderLeftColor: '#38BDF8',
  },
  inspectorHeaderTitle: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '900',
  },
  inspectorCsvMeta: {
    color: '#38BDF8',
    fontSize: 10.5,
    fontWeight: '700',
  },
  inspectorBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  privilegeInfoBox: {
    backgroundColor: '#0B1120',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 8,
  },
  privilegeInfoDesc: {
    color: '#94A3B8',
    fontSize: 10.5,
    lineHeight: 15,
  },
});
