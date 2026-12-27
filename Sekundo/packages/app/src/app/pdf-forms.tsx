/**
 * Page: pdf-forms
 *
 * 1-Click Document Printing, Single-Sheet Notice Board PDF ("Quadro de Designações"),
 * Official AcroForm Form-Filler Console & MCP-Editable SDOC Exporter.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  Platform,
  Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSkeleton } from '../hooks/useSkeleton';
import {
  fillAcroForm,
  fillAcroFormMailMerge,
  stampCoordinateMapOnPDF,
  inspectPDFForm,
  autoRecognizePDFFields,
  computeTemplateFingerprintSha256,
  generateTerritoryS13AndCardsPDF,
  computeTerritoryRecencyList,
  buildTerritoriosS13HistoricalRegistry,
  buildProgramacaoReuniaoRegistry,
  extractStructuredSessions,
  extractAssignmentBoardItemsFromRegistry,
  buildAssignmentBoardSdocYaml,
  inspectAssignmentBoardPdf,
  inspectAssignmentBoardSdocYaml,
  generateAssignmentBoardPdf,
  compileSdocToPdf,
  S89_4UP_SDOC_YAML,
  isSampleTerritorySeedRegistry,
  selectEnginePartitionNodes,
  normalizePdfTemplateId,
  PROGRAMACAO_UNIT_NAME,
  BOARD_TEMPLATES,
  type FlatSkeletonEntry,
  type S89Assignment,
  type AssignmentBoardItem,
  type BoardTemplateId,
  type BoardColumnsOption,
  type PageFormatId,
  type PageOrientation,
  type FieldMappingCandidate,
  type TemplateRecognitionResult,
} from '@sekundo/core';
import { deliverFile } from '../utils/deliverFile';
import { loadPDFMap, saveSdocTemplate, saveFormYaml } from '../storage/localStorage';
import {
  loadSavedScheduleRegistry,
  loadSavedTerritoryRegistry,
  collectFullSiteOmniBundleFromStorage,
} from '../storage/omniStorageBridge';
import {
  AssignmentBoardSection,
  CustomPdfSection,
  TerritoryS13Section,
  S89AssignmentsSection,
} from '../components/forms/PdfFormsSections';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useSekundoTheme } from '../theme/ThemeContext';
import { SekundoIcon, type SekundoIconName } from '../components/ui/SekundoIcons';
import {
  SekundoAppShell,
  SekundoButton,
  SekundoSectionHeader,
} from '../components/ui/kit';

export default function PDFFormsConsole() {
  const router = useRouter();
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const { id, template } = useLocalSearchParams<{ id?: string; template?: string }>();
  const eventId = id || '';
  const { flatRegistry } = useSkeleton(eventId);

  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<
    'assignment_board' | 'slips_4up' | 'territory_ledger' | 'custom'
  >(() => (template ? normalizePdfTemplateId(template) : 'assignment_board'));
  const [s13ServiceYear, setS13ServiceYear] = useState<'all' | '2027' | '2026'>('all');
  const [mailMergeAllRecords, setMailMergeAllRecords] = useState<boolean>(false);

  const [customPdfBytes, setCustomPdfBytes] = useState<Uint8Array | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [recognitionResult, setRecognitionResult] = useState<TemplateRecognitionResult | null>(
    null
  );
  const [fieldMappings, setFieldMappings] = useState<FieldMappingCandidate[]>([]);
  const [savedScheduleRegistry, setSavedScheduleRegistry] = useState<FlatSkeletonEntry[] | null>(
    null
  );
  const [savedTerritoryRegistry, setSavedTerritoryRegistry] = useState<FlatSkeletonEntry[] | null>(
    null
  );

  // Notice Board Editable State (Multi-Sheet A3/A4/A5 & 6 Editorial Templates)
  const [selectedSessionKey, setSelectedSessionKey] = useState<string>('ALL');
  const [boardTemplate, setBoardTemplate] = useState<BoardTemplateId>('editorial_slate');
  const [boardPageFormat, setBoardPageFormat] = useState<PageFormatId>('a4');
  const [boardOrientation, setBoardOrientation] = useState<PageOrientation>('portrait');
  const [boardColumns, setBoardColumns] = useState<BoardColumnsOption>('auto');
  const [boardTitle, setBoardTitle] = useState<string>('QUADRO DE DESIGNACOES');
  const [boardSubtitle, setBoardSubtitle] = useState<string>(
    `${PROGRAMACAO_UNIT_NAME} — Folha Unica para Quadro de Avisos`
  );
  const [boardPeriod, setBoardPeriod] = useState<string>('');
  const [boardPeriodDirty, setBoardPeriodDirty] = useState<boolean>(false);
  const [boardFooter, setBoardFooter] = useState<string>(
    'Quadro Geral — Smart PDF Editavel via Sekundo App, API & MCP'
  );
  const [customBoardItems, setCustomBoardItems] = useState<AssignmentBoardItem[] | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [sched, savedTerr] = await Promise.all([
          loadSavedScheduleRegistry(),
          loadSavedTerritoryRegistry(),
        ]);
        if (!active) return;
        if (sched && sched.length > 0) {
          setSavedScheduleRegistry(sched);
        }
        if (savedTerr && savedTerr.length > 0 && !isSampleTerritorySeedRegistry(savedTerr)) {
          setSavedTerritoryRegistry(savedTerr);
          return;
        }
        const fullSite = await collectFullSiteOmniBundleFromStorage();
        if (!active) return;
        if (!sched?.length && fullSite.scheduleRegistry && fullSite.scheduleRegistry.length > 0) {
          setSavedScheduleRegistry(fullSite.scheduleRegistry);
        }
        if (fullSite.territoryRegistry && fullSite.territoryRegistry.length > 0) {
          setSavedTerritoryRegistry(fullSite.territoryRegistry);
        } else if (savedTerr && savedTerr.length > 0) {
          setSavedTerritoryRegistry(savedTerr);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const effectiveScheduleRegistry = useMemo(() => {
    const partitioned = selectEnginePartitionNodes(flatRegistry, 'roster_assignments');
    if (partitioned.length > 0) return partitioned;
    if (savedScheduleRegistry && savedScheduleRegistry.length > 0) return savedScheduleRegistry;
    return buildProgramacaoReuniaoRegistry();
  }, [flatRegistry, savedScheduleRegistry]);

  const scheduleSessions = useMemo(
    () => extractStructuredSessions(effectiveScheduleRegistry),
    [effectiveScheduleRegistry]
  );

  const sessionOptions = useMemo(() => {
    const opts = [{ id: 'ALL', label: `📋 Todas as Semanas em 1 Folha (${scheduleSessions.length} sessões)` }];
    for (const s of scheduleSessions) {
      opts.push({ id: s.key, label: `📅 ${s.label}` });
    }
    return opts;
  }, [scheduleSessions]);

  const baseBoardItems = useMemo(
    () =>
      extractAssignmentBoardItemsFromRegistry(effectiveScheduleRegistry, {
        sessionKey: selectedSessionKey === 'ALL' ? undefined : selectedSessionKey,
      }),
    [effectiveScheduleRegistry, selectedSessionKey]
  );

  const activeBoardItems = customBoardItems ?? baseBoardItems;

  const computedBoardPeriod = useMemo(() => {
    const parseSortKey = (d: string): string => {
      const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      return d;
    };
    const dates = Array.from(
      new Set(baseBoardItems.map((it) => it.sessionDate || it.date || '').filter(Boolean))
    ).sort((a, b) => parseSortKey(a).localeCompare(parseSortKey(b)));
    if (dates.length === 1) return dates[0];
    if (dates.length > 1) return `${dates[0]} a ${dates[dates.length - 1]}`;
    return '';
  }, [baseBoardItems]);

  useEffect(() => {
    if (!boardPeriodDirty && computedBoardPeriod) {
      setBoardPeriod(computedBoardPeriod);
    }
  }, [computedBoardPeriod, boardPeriodDirty]);

  const extractedAssignments: S89Assignment[] = useMemo(
    () =>
      baseBoardItems.map((it) => ({
        studentName: it.assignee,
        assistantName: it.assistant,
        date: it.date || new Date().toLocaleDateString('pt-BR'),
        partTitle: it.partTitle,
        roomOrHall: it.room || 'Auditório Principal',
      })),
    [baseBoardItems]
  );

  const effectiveTerritoryRegistry = useMemo(() => {
    const partitioned = selectEnginePartitionNodes(flatRegistry, 'territory_logistics');
    if (partitioned.length > 0 && !isSampleTerritorySeedRegistry(partitioned)) {
      return partitioned;
    }
    if (
      savedTerritoryRegistry &&
      savedTerritoryRegistry.length > 0 &&
      !isSampleTerritorySeedRegistry(savedTerritoryRegistry)
    ) {
      return savedTerritoryRegistry;
    }
    if (partitioned.length > 0) return partitioned;
    if (savedTerritoryRegistry && savedTerritoryRegistry.length > 0) return savedTerritoryRegistry;
    return buildTerritoriosS13HistoricalRegistry();
  }, [flatRegistry, savedTerritoryRegistry]);

  const territoryRecencySummary = computeTerritoryRecencyList(
    effectiveTerritoryRegistry,
    'hierarchical'
  );

  const currentBoardConfig = useMemo(
    () => ({
      title: boardTitle,
      subtitle: boardSubtitle,
      periodLabel: boardPeriod || undefined,
      footerNote: boardFooter,
      template: boardTemplate,
      pageFormat: boardPageFormat,
      orientation: boardOrientation,
      columns: boardColumns,
      includeEditableFields: true,
      embedSource: true,
    }),
    [
      boardTitle,
      boardSubtitle,
      boardPeriod,
      boardFooter,
      boardTemplate,
      boardPageFormat,
      boardOrientation,
      boardColumns,
    ]
  );

  const applyImportedBoardBytesOrYaml = async (fileName: string, bytes: Uint8Array) => {
    const lower = fileName.toLowerCase();
    const inspected =
      lower.endsWith('.pdf')
        ? await inspectAssignmentBoardPdf(bytes)
        : inspectAssignmentBoardSdocYaml(new TextDecoder('utf-8').decode(bytes));
    if (!inspected) {
      setStatusMessage(
        '⚠️ Não encontrei fonte editável (Smart PDF ou .sdoc.yaml) neste arquivo. Use PDFs gerados pelo Sekundo.'
      );
      return;
    }
    setBoardTitle(inspected.title);
    setBoardSubtitle(inspected.subtitle);
    setBoardPeriod(inspected.periodLabel);
    setBoardPeriodDirty(Boolean(inspected.periodLabel));
    setBoardFooter(inspected.footerNote);
    setBoardTemplate(inspected.template);
    setBoardPageFormat(inspected.pageFormat);
    setBoardOrientation(inspected.orientation);
    setBoardColumns(inspected.columns);
    setCustomBoardItems(inspected.assignments);
    setStatusMessage(
      `✅ Quadro "${fileName}" carregado para edição sem perda (${BOARD_TEMPLATES[inspected.template].name} · ${inspected.pageFormat.toUpperCase()} · ${inspected.assignments.length} itens)!`
    );
  };

  const handleImportExistingBoard = async () => {
    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/pdf,.pdf,.yaml,.yml,.sdoc.yaml';
      input.onchange = async (e: any) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          setLoading(true);
          const bytes = new Uint8Array(await file.arrayBuffer());
          await applyImportedBoardBytesOrYaml(file.name, bytes);
        } catch (err: any) {
          setStatusMessage(`❌ Erro ao importar quadro: ${err?.message ?? err}`);
        } finally {
          setLoading(false);
        }
      };
      input.click();
    } else {
      try {
        const DocumentPicker = await import('expo-document-picker');
        const res = await DocumentPicker.getDocumentAsync({
          type: ['application/pdf', 'text/yaml', 'text/plain'],
          copyToCacheDirectory: true,
        });
        if (res.canceled || !res.assets?.[0]) return;
        const asset = res.assets[0];
        setLoading(true);
        const { File: ExpoFile } = await import('expo-file-system');
        const rawBytes = await new ExpoFile(asset.uri).bytes();
        const bytes = new Uint8Array(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
        await applyImportedBoardBytesOrYaml(asset.name, bytes);
      } catch (err: any) {
        setStatusMessage(`❌ Erro ao importar quadro: ${err?.message ?? err}`);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleUpdateBoardItem = (itemId: string, patch: Partial<AssignmentBoardItem>) => {
    setCustomBoardItems((prev) => {
      const list = prev ? [...prev] : [...baseBoardItems];
      return list.map((it) => (it.id === itemId ? { ...it, ...patch } : it));
    });
  };

  const handleAddBoardItem = () => {
    setCustomBoardItems((prev) => {
      const list = prev ? [...prev] : [...baseBoardItems];
      const nextNum = list.length + 1;
      return [
        ...list,
        {
          id: `custom_${Date.now()}_${nextNum}`,
          partTitle: `Nova Designação #${nextNum}`,
          assignee: 'Responsável',
          date: new Date().toLocaleDateString('pt-BR'),
          room: 'Auditório Principal',
        },
      ];
    });
  };

  const handleRemoveBoardItem = (itemId: string) => {
    setCustomBoardItems((prev) => {
      const list = prev ? [...prev] : [...baseBoardItems];
      return list.filter((it) => it.id !== itemId);
    });
  };

  const handleSelectSessionScope = (key: string) => {
    setSelectedSessionKey(key);
    setCustomBoardItems(null);
    setBoardPeriodDirty(false);
    setBoardPeriod('');
  };

  const handleGenerateAssignmentBoard = async (editableAcroForm: boolean) => {
    try {
      setLoading(true);
      const fmtUpper = boardPageFormat.toUpperCase();
      const tplName = BOARD_TEMPLATES[boardTemplate].name;
      setStatusMessage(
        editableAcroForm
          ? `Gerando Smart PDF Editável (${tplName} · ${fmtUpper} AcroForm + .sdoc.yaml embutido)...`
          : `Gerando Smart PDF Quadro (${tplName} · ${fmtUpper} + .sdoc.yaml embutido)...`
      );
      const res = await generateAssignmentBoardPdf(activeBoardItems, {
        ...currentBoardConfig,
        editableAcroForm,
      });
      const suffix = editableAcroForm ? 'Editavel_AcroForm' : 'SmartPDF';
      const filename = `Quadro_${boardTemplate}_${fmtUpper}_${suffix}_${new Date().toISOString().slice(0, 10)}.pdf`;
      await deliverFile(res.pdfBytes, filename, 'application/pdf');
      setStatusMessage(
        `✅ Smart PDF gerado (${tplName} · ${fmtUpper} · ${res.columnCount} col.) com ${res.renderedItemCount}/${res.itemCount} itens${editableAcroForm ? ` e ${res.editableFieldCount} campos AcroForm` : ''}${res.smartEmbedded ? ' + fonte YAML embutida!' : '!'}`
      );
    } catch (err: any) {
      setStatusMessage(`❌ Erro ao gerar Quadro de Designações: ${err?.message ?? err}`);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenBoardInStudio = async () => {
    try {
      const targetEventId = eventId || 'seed-programacao';
      const sdocYaml = buildAssignmentBoardSdocYaml(activeBoardItems, currentBoardConfig);
      await saveSdocTemplate(`studio_${targetEventId}`, sdocYaml);
      await saveFormYaml(`studio_${targetEventId}`, '');
      router.push(`/studio?id=${encodeURIComponent(targetEventId)}&preset=saved-board` as any);
    } catch (err: any) {
      setStatusMessage(`❌ Erro ao abrir Quadro no Estúdio: ${err?.message ?? err}`);
    }
  };

  const handleDownloadBoardYaml = async () => {
    try {
      const sdocYaml = buildAssignmentBoardSdocYaml(activeBoardItems, currentBoardConfig);
      const filename = `quadro_designacoes_${new Date().toISOString().slice(0, 10)}.sdoc.yaml`;
      await deliverFile(sdocYaml, filename, 'text/yaml;charset=utf-8');
      setStatusMessage(
        '💾 Template .sdoc.yaml exportado! Pode ser editado no Estúdio PDF ou via MCP (sekundo_board_patch / sekundo_board_render_pdf).'
      );
    } catch (err: any) {
      setStatusMessage(`❌ Erro ao exportar YAML: ${err?.message ?? err}`);
    }
  };

  const handleGenerateS13AndCards = async () => {
    try {
      setLoading(true);
      setStatusMessage(
        `Gerando Registro Multi-Ciclo (4 Colunas — Ciclo ${s13ServiceYear}) e Cartões de Quadra (100% local)...`
      );
      const res = await generateTerritoryS13AndCardsPDF(effectiveTerritoryRegistry, {
        eventName: eventId ? `Territórios (${eventId})` : PROGRAMACAO_UNIT_NAME,
        serviceYear: s13ServiceYear,
        includeQuadraCards: true,
      });

      const filename = `Registro_Territorios_${s13ServiceYear}_e_Cartoes_${new Date().toISOString().slice(0, 10)}.pdf`;
      await deliverFile(res.pdfBytes, filename, 'application/pdf');
      setStatusMessage(
        `✅ PDF Registro (4 Colunas) + Cartões gerado com sucesso! ${res.territoryCount} territórios, ${res.quadraCount} quadras (${res.workedUnits}/${res.totalUnits} unidades concluídas).`
      );
    } catch (err: any) {
      setStatusMessage(`❌ Erro ao gerar PDF de Territórios: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const inspectAndRecognizeBytes = async (bytes: Uint8Array, name: string) => {
    setUploadedFileName(name);
    setCustomPdfBytes(bytes);
    const fields = await inspectPDFForm(bytes);
    const sha256Hash = await computeTemplateFingerprintSha256(bytes);
    const recognition = autoRecognizePDFFields(fields, bytes, effectiveScheduleRegistry);
    recognition.templateHash = sha256Hash;
    setRecognitionResult(recognition);
    setFieldMappings(recognition.mappings);
    setStatusMessage(
      `✅ Reconhecimento concluído: ${recognition.autoMatchedCount} de ${fields.length} campos mapeados automaticamente (${Math.round(recognition.overallConfidence * 100)}% de precisão)!`
    );
  };

  const handlePickCustomPDF = async () => {
    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/pdf';
      input.onchange = async (e: any) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setLoading(true);
        setStatusMessage(`Analisando estrutura de campos em ${file.name}...`);
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          await inspectAndRecognizeBytes(bytes, file.name);
        } catch (err: any) {
          setStatusMessage(`❌ Erro ao analisar PDF: ${err.message}`);
        } finally {
          setLoading(false);
        }
      };
      input.click();
    } else {
      try {
        const DocumentPicker = await import('expo-document-picker');
        const res = await DocumentPicker.getDocumentAsync({
          type: 'application/pdf',
          copyToCacheDirectory: true,
        });
        if (res.canceled || !res.assets?.[0]) return;
        const asset = res.assets[0];
        setLoading(true);
        setStatusMessage(`Lendo arquivo ${asset.name}...`);
        const { File: ExpoFile } = await import('expo-file-system');
        const rawBytes = await new ExpoFile(asset.uri).bytes();
        const bytes = new Uint8Array(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
        await inspectAndRecognizeBytes(bytes, asset.name);
      } catch (err: any) {
        setStatusMessage(`❌ Erro ao ler PDF: ${err.message}`);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleGenerateCustomPDF = async () => {
    if (!customPdfBytes) {
      Alert.alert('Atenção', 'Carregue um arquivo PDF primeiro.');
      return;
    }
    try {
      setLoading(true);
      setStatusMessage('Injetando dados do evento no PDF...');
      const sha256Hash = await computeTemplateFingerprintSha256(customPdfBytes);
      const savedCoordMap = await loadPDFMap(sha256Hash);
      const sourceEntries =
        flatRegistry.length > 0 ? flatRegistry : effectiveScheduleRegistry;
      const nonEmptyEntries = sourceEntries.filter(
        (e) => e.type !== 'header' && e.value && e.value.trim().length > 0
      );
      const targetEntries = mailMergeAllRecords
        ? nonEmptyEntries.length > 0
          ? nonEmptyEntries
          : sourceEntries.slice(0, 1)
        : [nonEmptyEntries[0] || sourceEntries[0]].filter(Boolean);

      let outputPdfBytes: Uint8Array;
      let filledCount = 0;

      if (fieldMappings.length > 0) {
        const records = targetEntries.map((sampleEntry) => {
          const valuesToInject: Record<string, string | boolean | number> = {};
          for (const m of fieldMappings) {
            if (!m.matchedAttribute || m.matchedAttribute === 'ignore') continue;
            let val: string | undefined;
            if (m.matchedAttribute === 'value') val = sampleEntry?.value || '';
            else if (m.matchedAttribute === 'label') val = sampleEntry?.label || '';
            else if (m.matchedAttribute.startsWith('meta.')) {
              val = String(sampleEntry?.meta?.[m.matchedAttribute.slice(5)] ?? '');
            } else if (m.suggestedValue) val = m.suggestedValue;
            if (val !== undefined) valuesToInject[m.pdfFieldName] = val;
          }
          return valuesToInject;
        });

        const result = mailMergeAllRecords
          ? await fillAcroFormMailMerge(customPdfBytes, records)
          : await fillAcroForm(customPdfBytes, records[0] || {}, { flatten: true });
        outputPdfBytes = result.pdfBytes;
        filledCount = result.filledFieldCount;
      } else if (savedCoordMap) {
        const stamped = await stampCoordinateMapOnPDF(customPdfBytes, savedCoordMap, sourceEntries);
        outputPdfBytes = stamped.pdfBytes;
        filledCount = stamped.stampedCount;
      } else {
        setStatusMessage(
          '⚠️ Este PDF não possui campos AcroForm nem mapa de coordenadas salvo. Use o "Mapeador mm" ou "Estúdio PDF" para mapear campos.'
        );
        return;
      }

      const cleanName = uploadedFileName ? uploadedFileName.replace(/\.pdf$/i, '') : 'Formulario';
      await deliverFile(
        outputPdfBytes,
        `${cleanName}_Preenchido_${new Date().toISOString().slice(0, 10)}.pdf`,
        'application/pdf'
      );
      setStatusMessage(
        `🎉 PDF compilado com sucesso! ${filledCount} campos preenchidos (${targetEntries.length} registro(s)).`
      );
    } catch (err: any) {
      setStatusMessage(`❌ Erro ao preencher PDF: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateS89 = async () => {
    try {
      setLoading(true);
      setStatusMessage('Gerando cartões individuais 4-Up com layout completo...');
      const { pdfBytes, displayList } = await compileSdocToPdf(
        S89_4UP_SDOC_YAML,
        effectiveScheduleRegistry
      );
      await deliverFile(
        pdfBytes,
        `Fichas_Designacao_4Up_${new Date().toISOString().slice(0, 10)}.pdf`,
        'application/pdf'
      );
      setStatusMessage(
        `✅ PDF 4-Up compilado com sucesso (${displayList.pages.length} página(s), ${extractedAssignments.length} designações).`
      );
    } catch (err: any) {
      setStatusMessage(`❌ Erro ao compilar PDF 4-Up: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SekundoAppShell
      activeRoute="pdf-forms"
      title="Formulários & Quadro PDF"
      subtitle="Quadro único A4 editável (App & MCP), AcroForm, Mala Direta e Territórios 100% offline"
      eventId={eventId}
      toastMessage={statusMessage}
      headerRight={
        <>
          <SekundoButton
            size="sm"
            variant="secondary"
            icon="mapPin"
            label="Mapeador mm"
            onPress={() => router.push(`/pdf-mapper?id=${eventId}` as any)}
          />
          <SekundoButton
            size="sm"
            variant="primary"
            icon="studio"
            label="Estúdio PDF"
            onPress={() => router.push(`/studio?id=${eventId}` as any)}
          />
        </>
      }
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.section}>
          <SekundoSectionHeader
            title="Selecione o modelo de documento PDF"
            meta="Compilação vetorial local sem envio de arquivos a servidores"
          />
          <View style={styles.templateRow}>
            {(
              [
                [
                  'assignment_board',
                  'calendar' as SekundoIconName,
                  'Quadro de Designações (1 Folha A4)',
                  'Todas as designações em uma única folha A4 para fixar no quadro. Editável no App, em AcroForm PDF e via MCP.',
                ],
                [
                  'slips_4up',
                  'printer' as SekundoIconName,
                  'Fichas Individuais 4-Up',
                  'Cartões individuais (4 por folha A4) para entrega pessoal com corte em guilhotina.',
                ],
                [
                  'territory_ledger',
                  'map' as SekundoIconName,
                  'Registro Multi-Ciclo de Territórios',
                  'Tabela histórica em 4 colunas + cartões táticos de quadras para trabalho de campo.',
                ],
                [
                  'custom',
                  'upload' as SekundoIconName,
                  'Reconhecimento Automático de PDF',
                  'Carregue qualquer PDF com campos interativos para detecção e mapeamento semântico automático.',
                ],
              ] as const
            ).map(([key, icon, title, desc]) => {
              const active = selectedTemplate === key;
              return (
                <Pressable
                  key={key}
                  testID={`pdf-template-card-${key}`}
                  onPress={() => setSelectedTemplate(key)}
                  style={[
                    styles.templateCard,
                    {
                      backgroundColor: active ? c.accentSoft : c.surface,
                      borderColor: active ? c.accent : c.border,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 8,
                        backgroundColor: active ? c.accent : c.surfaceMuted,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <SekundoIcon name={icon} size={16} color={active ? '#FFFFFF' : c.accent} />
                    </View>
                    <Text style={[styles.templateCardTitle, { marginBottom: 0, flex: 1 }]}>{title}</Text>
                  </View>
                  <Text style={styles.templateCardDesc}>{desc}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {selectedTemplate === 'assignment_board' ? (
          <AssignmentBoardSection
            boardTitle={boardTitle}
            boardSubtitle={boardSubtitle}
            boardPeriod={boardPeriod}
            boardFooter={boardFooter}
            template={boardTemplate}
            pageFormat={boardPageFormat}
            orientation={boardOrientation}
            columns={boardColumns}
            selectedSessionKey={selectedSessionKey}
            sessionOptions={sessionOptions}
            items={activeBoardItems}
            loading={loading}
            onChangeHeader={(patch) => {
              if (patch.title !== undefined) setBoardTitle(patch.title);
              if (patch.subtitle !== undefined) setBoardSubtitle(patch.subtitle);
              if (patch.period !== undefined) {
                setBoardPeriodDirty(true);
                setBoardPeriod(patch.period);
              }
              if (patch.footer !== undefined) setBoardFooter(patch.footer);
            }}
            onChangeTemplate={setBoardTemplate}
            onChangePageFormat={setBoardPageFormat}
            onChangeOrientation={setBoardOrientation}
            onChangeColumns={setBoardColumns}
            onSelectSessionKey={handleSelectSessionScope}
            onUpdateItem={handleUpdateBoardItem}
            onAddItem={handleAddBoardItem}
            onRemoveItem={handleRemoveBoardItem}
            onResetFromSchedule={() => {
              setCustomBoardItems(null);
              setBoardPeriodDirty(false);
              setStatusMessage('↻ Quadro recarregado a partir da escala ativa.');
            }}
            onImportExistingBoard={handleImportExistingBoard}
            onGenerateBoardPdf={handleGenerateAssignmentBoard}
            onOpenInStudio={handleOpenBoardInStudio}
            onDownloadBoardYaml={handleDownloadBoardYaml}
          />
        ) : selectedTemplate === 'custom' ? (
          <CustomPdfSection
            uploadedFileName={uploadedFileName}
            recognitionResult={recognitionResult}
            fieldMappings={fieldMappings}
            mailMergeAllRecords={mailMergeAllRecords}
            onSetMailMergeAllRecords={setMailMergeAllRecords}
            onPickCustomPDF={handlePickCustomPDF}
            onGenerateCustomPDF={handleGenerateCustomPDF}
          />
        ) : selectedTemplate === 'territory_ledger' ? (
          <TerritoryS13Section
            s13ServiceYear={s13ServiceYear}
            onSetS13ServiceYear={setS13ServiceYear}
            territoryRecencySummary={territoryRecencySummary}
            loading={loading}
            onGenerateS13AndCards={handleGenerateS13AndCards}
          />
        ) : (
          <S89AssignmentsSection
            extractedAssignments={extractedAssignments}
            loading={loading}
            onGenerateS89={handleGenerateS89}
          />
        )}
      </ScrollView>
    </SekundoAppShell>
  );
}

const rawStyles = StyleSheet.create({
  scrollContent: { padding: 24, maxWidth: 1020, alignSelf: 'center', width: '100%' },
  section: { marginBottom: 24 },
  templateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  templateCard: { flex: 1, minWidth: 220, backgroundColor: '#121722', borderWidth: 1, borderColor: '#1E2638', borderRadius: 12, padding: 14 },
  templateCardTitle: { fontSize: 14, fontWeight: '700', color: '#F0F4F8', marginBottom: 6 },
  templateCardDesc: { fontSize: 12, color: '#8A99AD', lineHeight: 17 },
});
