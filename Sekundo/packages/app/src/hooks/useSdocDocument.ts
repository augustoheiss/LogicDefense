import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  FlatRegistry, SdocDocument, SdocPrimitive, PreflightReport, DocFieldOperation, FormFieldValue,
  parseSdocYaml, SdocCstMutator, solveLayout, renderDisplayListToPdf, fillAcroForm,
  runDocumentPreflight, extractInitialFormRecord, stringifyFormRecordYaml, parseFormRecordYaml,
  createSetFieldValueOp, reconcileDocFieldOps, createHLC, tickHLC,
  computeTemplateFingerprintSha256, sdocProvenanceBus, SdocTransactionOrigin,
  S89_4UP_SDOC_YAML, S13S_MULTICYCLE_SDOC_YAML, autoGenerateSdocFromRegistry, writeUnifiedOutput,
  buildAssignmentBoardSdocYaml, renderSdocWithEditableAcroForm, extractSdocBundleFromPdf,
  BOARD_TEMPLATES, type BoardTemplateId, type PageFormatId,
} from '@sekundo/core';
import {
  saveSdocTemplate, loadSdocTemplate, loadBlob, saveFormYaml, loadFormYaml,
} from '../storage/localStorage';
import { deliverFile } from '../utils/deliverFile';
import { streamPdfToSdocIngestion } from '../pdf/ingestPipeline';
import { rasterizeUnderlayPage } from '../pdf/underlayRaster';
import { buildShareableDocDelta, parseReceivedDocDelta } from '../sync/blobExchange';

export interface UseSdocDocumentOptions {
  eventId?: string;
  eventName?: string;
  boardTitle?: string;
  registry?: FlatRegistry;
  /** When false, defers initial template hydration/persistence until async storage finishes loading. */
  isRegistryReady?: boolean;
  initialPreset?: 'quadro-designacoes' | 'saved-board' | 'fichas-4up' | 'territorios-multiciclo' | 'auto' | string;
  explicitPreset?: boolean;
}

function isPoisonedDemoBoardYaml(savedYaml: string): boolean {
  if (!savedYaml) return false;
  return (
    savedYaml.includes('Unidade Operacional Demo') ||
    savedYaml.includes('MÓDULO 40, 41') ||
    savedYaml.includes('MODULO 40, 41') ||
    savedYaml.includes('9 de outubro de 2026') ||
    savedYaml.includes('Participante 01') ||
    savedYaml.includes('Participante 02') ||
    savedYaml.includes('Módulo 40')
  );
}

function isNonDemoRealRegistry(reg: FlatRegistry): boolean {
  if (!reg || reg.length === 0) return false;
  return !reg.some(
    (entry) =>
      String(entry.label || '').includes('MÓDULO 40, 41') ||
      String(entry.value || '') === 'Participante 01'
  );
}

export function useSdocDocument({
  eventId = 'global',
  eventName = 'Sekundo',
  boardTitle = 'QUADRO DE DESIGNACOES',
  registry = [],
  isRegistryReady = true,
  initialPreset = 'quadro-designacoes',
  explicitPreset = false,
}: UseSdocDocumentOptions) {
  const templateStorageId = `studio_${eventId}`;
  const [yamlText, setYamlTextState] = useState<string>(() =>
    initialPreset === 'fichas-4up'
      ? S89_4UP_SDOC_YAML
      : initialPreset === 'territorios-multiciclo'
      ? S13S_MULTICYCLE_SDOC_YAML
      : buildAssignmentBoardSdocYaml(registry, {
          title: boardTitle,
          subtitle: `${eventName} — Folha Unica para Quadro de Avisos`,
          includeEditableFields: true,
        })
  );
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(0);
  const [snapMm, setSnapMm] = useState<number>(1);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showRulers, setShowRulers] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);
  const [ingestionStage, setIngestionStage] = useState<string | null>(null);
  const [underlayBytes, setUnderlayBytes] = useState<Uint8Array | undefined>(undefined);
  const [underlayDataUrl, setUnderlayDataUrl] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<Record<string, FormFieldValue>>({});
  const [hlcOps, setHlcOps] = useState<DocFieldOperation[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const hlcClockRef = useRef(createHLC('node-studio'));
  const initializedStorageKeyRef = useRef<string | null>(null);
  const prevFieldDefaultsRef = useRef<Record<string, FormFieldValue>>({});

  useEffect(() => {
    if (!isRegistryReady) return;
    if (initializedStorageKeyRef.current === templateStorageId) return;
    initializedStorageKeyRef.current = templateStorageId;
    const hasRealData = isNonDemoRealRegistry(registry);
    Promise.all([loadSdocTemplate(templateStorageId), loadFormYaml(templateStorageId)]).then(
      ([saved, savedForm]) => {
        const isLegacyImitatedTemplate =
          saved &&
          (saved.includes('REGISTRO DE DESIGNACAO') ||
            saved.includes('Registro de Designação') ||
            saved.includes('Terr. n.o') ||
            saved.includes('Ao iniciar uma nova folha') ||
            saved.includes('REG-TERR-4C') ||
            saved.includes('territorios-multiciclo.sdoc.yaml') ||
            saved.includes('fichas-4up.sdoc.yaml'));
        // Auto-heal any cached template that was poisoned by Demo fallback while async storage was loading
        const isStaleDemoCache = Boolean(saved && hasRealData && isPoisonedDemoBoardYaml(saved));

        let resolvedYaml: string;
        if (explicitPreset && initialPreset !== 'saved-board') {
          if (initialPreset.startsWith('board:')) {
            const [, tplRaw, fmtRaw, oriRaw] = initialPreset.split(':');
            const template = (tplRaw in BOARD_TEMPLATES ? tplRaw : 'editorial_slate') as BoardTemplateId;
            const pageFormat = (fmtRaw || 'a4') as PageFormatId;
            const orientation = oriRaw === 'landscape' ? 'landscape' : 'portrait';
            resolvedYaml = buildAssignmentBoardSdocYaml(registry, {
              title: boardTitle,
              subtitle: `${eventName} — Folha Unica ${pageFormat.toUpperCase()} para Quadro de Avisos`,
              template,
              pageFormat,
              orientation,
              includeEditableFields: true,
            });
          } else {
            resolvedYaml =
              initialPreset === 'territorios-multiciclo'
                ? S13S_MULTICYCLE_SDOC_YAML
                : initialPreset === 'fichas-4up'
                ? S89_4UP_SDOC_YAML
                : initialPreset === 'auto' && registry.length > 0
                ? autoGenerateSdocFromRegistry(registry, eventName)
                : buildAssignmentBoardSdocYaml(registry, {
                    title: boardTitle,
                    subtitle: `${eventName} — Folha Unica para Quadro de Avisos`,
                    includeEditableFields: true,
                  });
          }
          if (hasRealData) {
            saveSdocTemplate(templateStorageId, resolvedYaml).catch(() => {});
          }
        } else if (saved && saved.trim().length > 0 && !isLegacyImitatedTemplate && !isStaleDemoCache) {
          resolvedYaml = saved;
        } else if (initialPreset === 'auto' && registry.length > 0) {
          resolvedYaml = autoGenerateSdocFromRegistry(registry, eventName);
          if (hasRealData) saveSdocTemplate(templateStorageId, resolvedYaml).catch(() => {});
        } else if (
          initialPreset === 'territorios-multiciclo' ||
          (isLegacyImitatedTemplate && saved?.includes('Terr. n.o'))
        ) {
          resolvedYaml = S13S_MULTICYCLE_SDOC_YAML;
          saveSdocTemplate(templateStorageId, resolvedYaml).catch(() => {});
        } else if (initialPreset === 'fichas-4up') {
          resolvedYaml = S89_4UP_SDOC_YAML;
          saveSdocTemplate(templateStorageId, resolvedYaml).catch(() => {});
        } else {
          resolvedYaml = buildAssignmentBoardSdocYaml(registry, {
            title: boardTitle,
            subtitle: `${eventName} — Folha Unica para Quadro de Avisos`,
            includeEditableFields: true,
          });
          if (hasRealData) {
            saveSdocTemplate(templateStorageId, resolvedYaml).catch(() => {});
            if (isStaleDemoCache) {
              saveFormYaml(templateStorageId, '').catch(() => {});
              setStatusMessage(`✨ Dados reais de "${eventName}" sincronizados automaticamente no Estúdio.`);
            }
          }
        }

        setYamlTextState(resolvedYaml);

        const parsedDoc = parseSdocYaml(resolvedYaml).doc;
        const yamlDefaults: Record<string, FormFieldValue> = {};
        for (const f of parsedDoc?.fields || []) {
          const key = f.name || f.bind.replace(/^input\./, '') || f.id;
          if (f.defaultValue !== undefined) {
            yamlDefaults[key] = f.defaultValue;
          }
        }
        prevFieldDefaultsRef.current = yamlDefaults;

        let mergedValues: Record<string, FormFieldValue> = { ...yamlDefaults };
        if (!explicitPreset && !isStaleDemoCache && savedForm && savedForm.trim().length > 0) {
          try {
            const firstVals = parseFormRecordYaml(savedForm).records[0]?.values;
            if (firstVals) {
              mergedValues = { ...yamlDefaults, ...firstVals };
            }
          } catch {
            // ignore malformed saved form
          }
        }
        setFormValues(mergedValues);
        setIsHydrated(true);
      }
    );
  }, [templateStorageId, initialPreset, explicitPreset, registry, eventName, boardTitle, isRegistryReady]);

  const commitYamlChange = useCallback(
    (nextYaml: string, origin: SdocTransactionOrigin = 'editor') => {
      sdocProvenanceBus.execute(origin, () => {
        setYamlTextState((prev) => {
          if (prev === nextYaml) return prev;
          setUndoStack((u) => [...u.slice(-29), prev]);
          setRedoStack([]);
          return nextYaml;
        });
      });
      saveSdocTemplate(templateStorageId, nextYaml).catch(() => {});
    },
    [templateStorageId]
  );

  const undo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setYamlTextState((curr) => {
        setRedoStack((r) => [...r, curr]);
        saveSdocTemplate(templateStorageId, previous).catch(() => {});
        return previous;
      });
      return u.slice(0, -1);
    });
  }, [templateStorageId]);

  const redo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setYamlTextState((curr) => {
        setUndoStack((u) => [...u, curr]);
        saveSdocTemplate(templateStorageId, next).catch(() => {});
        return next;
      });
      return r.slice(0, -1);
    });
  }, [templateStorageId]);

  const { sdoc, parseError } = useMemo(() => {
    const res = parseSdocYaml(yamlText);
    if (!res.doc) {
      return {
        sdoc: null,
        parseError: res.issues.map((i) => i.message).join(' | ') || 'Erro de sintaxe YAML',
      };
    }
    return { sdoc: res.doc, parseError: null };
  }, [yamlText]);

  useEffect(() => {
    if (!isHydrated || !sdoc?.fields || sdoc.fields.length === 0) return;
    const prevDefaults = prevFieldDefaultsRef.current;
    const nextDefaults: Record<string, FormFieldValue> = {};
    for (const f of sdoc.fields) {
      const key = f.name || f.bind.replace(/^input\./, '') || f.id;
      if (f.defaultValue !== undefined) {
        nextDefaults[key] = f.defaultValue;
      }
    }
    setFormValues((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [key, defVal] of Object.entries(nextDefaults)) {
        if (next[key] === undefined || prevDefaults[key] !== defVal) {
          if (next[key] !== defVal) {
            next[key] = defVal;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
    prevFieldDefaultsRef.current = nextDefaults;
  }, [isHydrated, sdoc?.fields]);

  useEffect(() => {
    const ref = sdoc?.underlay?.source;
    if (!ref) {
      setUnderlayBytes(undefined);
      setUnderlayDataUrl(null);
      return;
    }
    loadBlob(ref).then((bytes) => {
      setUnderlayBytes(bytes ?? undefined);
      if (!bytes) setUnderlayDataUrl(null);
    });
  }, [sdoc?.underlay?.source]);

  useEffect(() => {
    if (!underlayBytes || !sdoc?.underlay?.source) return setUnderlayDataUrl(null);
    let cancelled = false;
    rasterizeUnderlayPage(underlayBytes, currentPageIndex + 1, sdoc.underlay.source).then((url) => {
      if (!cancelled) setUnderlayDataUrl(url);
    });
    return () => { cancelled = true; };
  }, [underlayBytes, currentPageIndex, sdoc?.underlay?.source]);

  const { displayList, layoutError } = useMemo(() => {
    if (!sdoc) return { displayList: null, layoutError: null };
    try {
      return { displayList: solveLayout(sdoc, registry, { formValues }), layoutError: null };
    } catch (err: any) {
      return { displayList: null, layoutError: err?.message ?? 'Erro de layout' };
    }
  }, [sdoc, registry, formValues]);

  const preflight = useMemo<PreflightReport | null>(() => {
    if (!sdoc) return null;
    const blobs = sdoc.underlay?.source && underlayBytes ? { [sdoc.underlay.source]: underlayBytes } : {};
    return runDocumentPreflight({ doc: sdoc, displayList: displayList ?? undefined, values: formValues, blobs });
  }, [sdoc, underlayBytes, formValues, displayList]);

  const updateFormField = useCallback(
    (fieldKey: string, value: string | boolean) => {
      hlcClockRef.current = tickHLC(hlcClockRef.current, 'node-studio');
      setHlcOps((prev) => [...prev, createSetFieldValueOp('rec_1', fieldKey, value, hlcClockRef.current)]);
      setFormValues((prev) => {
        const next = { ...prev, [fieldKey]: value };
        if (sdoc) {
          const yamlRec = stringifyFormRecordYaml({
            form: 1, template: sdoc.underlay?.source || sdoc.name, records: [{ id: 'rec_1', values: next }],
          });
          saveFormYaml(templateStorageId, yamlRec).catch(() => {});
        }
        return next;
      });
    },
    [sdoc, templateStorageId]
  );

  const exportHlcDelta = useCallback(
    (): string => buildShareableDocDelta(sdoc?.underlay?.source || sdoc?.name || eventId, hlcOps),
    [sdoc?.name, sdoc?.underlay?.source, eventId, hlcOps]
  );

  const importHlcDelta = useCallback((envelopeStr: string) => {
    try {
      const env = parseReceivedDocDelta(envelopeStr);
      if (!env) return setStatusMessage('⚠️ Envelope Delta HLC inválido.');
      const fieldOps = env.ops.filter((o): o is DocFieldOperation => o.kind === 'setFieldValue');
      setHlcOps((prev) => {
        const combined = [...prev, ...fieldOps];
        setFormValues((curr) => {
          const reconciled = reconcileDocFieldOps(
            { form: 1, records: [{ id: 'rec_1', values: curr }] },
            combined
          );
          return reconciled.doc.records[0]?.values || curr;
        });
        return combined;
      });
      setStatusMessage(`Delta HLC sincronizado (${env.ops.length} operações).`);
    } catch (err: any) {
      setStatusMessage(`Erro ao importar Delta HLC: ${err?.message ?? err}`);
    }
  }, []);

  const updatePrimitive = useCallback(
    (id: string, patch: Record<string, unknown>) => {
      try {
        const nextYaml = SdocCstMutator.updatePrimitiveInPlace(yamlText, id, patch);
        if (nextYaml !== yamlText) commitYamlChange(nextYaml, 'canvas');
      } catch (err: any) {
        setStatusMessage(`Erro ao atualizar elemento: ${err?.message ?? err}`);
      }
    },
    [yamlText, commitYamlChange]
  );

  const addPrimitive = useCallback(
    (primitive: SdocPrimitive) => {
      try {
        const nextYaml = SdocCstMutator.addPrimitiveInPlace(
          yamlText,
          primitive as unknown as Record<string, unknown>
        );
        commitYamlChange(nextYaml, 'canvas');
        setSelectedId(primitive.id);
      } catch (err: any) {
        setStatusMessage(`Erro ao adicionar elemento: ${err?.message ?? err}`);
      }
    },
    [yamlText, commitYamlChange]
  );

  const loadBuiltinPreset = useCallback(
    (
      preset: 'quadro-designacoes' | 'fichas-4up' | 'territorios-multiciclo' | 'auto' | string,
      registryOverride?: FlatRegistry,
      overrides?: { title?: string; subtitle?: string }
    ) => {
      const targetRegistry = registryOverride ?? registry;
      const effectiveTitle = overrides?.title || boardTitle;
      setCurrentPageIndex(0);
      setSelectedId(null);
      setHlcOps([]);
      prevFieldDefaultsRef.current = {};
      setFormValues({});
      saveFormYaml(templateStorageId, '').catch(() => {});
      if (preset.startsWith('board-format:')) {
        const [, fmtRaw, oriRaw] = preset.split(':');
        const pageFormat = (fmtRaw || 'a4') as PageFormatId;
        const orientation = oriRaw === 'landscape' ? 'landscape' : 'portrait';
        // Preserve currently active template from YAML metadata if possible
        const currentTplMatch = yamlText.match(/template["']?\s*[:=]\s*["']?([a-z_]+)/i);
        const tplRaw = currentTplMatch?.[1] || 'editorial_slate';
        const template = (tplRaw in BOARD_TEMPLATES ? tplRaw : 'editorial_slate') as BoardTemplateId;
        const next = buildAssignmentBoardSdocYaml(targetRegistry, {
          title: effectiveTitle,
          subtitle:
            overrides?.subtitle ||
            `${eventName} — Folha Unica ${pageFormat.toUpperCase()} para Quadro de Avisos`,
          template,
          pageFormat,
          orientation,
          includeEditableFields: true,
        });
        commitYamlChange(next, 'editor');
        setStatusMessage(
          `Formato alterado para ${pageFormat.toUpperCase()} (${orientation === 'landscape' ? 'Paisagem' : 'Retrato'}) mantendo estilo "${BOARD_TEMPLATES[template].name}".`
        );
      } else if (preset.startsWith('board:')) {
        const [, tplRaw, fmtRaw, oriRaw] = preset.split(':');
        const template = (tplRaw in BOARD_TEMPLATES ? tplRaw : 'editorial_slate') as BoardTemplateId;
        const pageFormat = (fmtRaw || 'a4') as PageFormatId;
        const orientation = oriRaw === 'landscape' ? 'landscape' : 'portrait';
        const next = buildAssignmentBoardSdocYaml(targetRegistry, {
          title: effectiveTitle,
          subtitle:
            overrides?.subtitle ||
            `${eventName} — Folha Unica ${pageFormat.toUpperCase()} para Quadro de Avisos`,
          template,
          pageFormat,
          orientation,
          includeEditableFields: true,
        });
        commitYamlChange(next, 'editor');
        setStatusMessage(
          `Quadro "${BOARD_TEMPLATES[template].name}" (${pageFormat.toUpperCase()}) carregado.`
        );
      } else if (preset === 'quadro-designacoes' || preset === 'assignment_board') {
        const next = buildAssignmentBoardSdocYaml(targetRegistry, {
          title: effectiveTitle,
          subtitle:
            overrides?.subtitle || `${eventName} — Folha Unica para Quadro de Avisos`,
          includeEditableFields: true,
        });
        commitYamlChange(next, 'editor');
        setStatusMessage(`Quadro "${effectiveTitle}" carregado a partir dos dados ativos.`);
      } else if (preset === 'fichas-4up' || preset === 'slips_4up' || preset.endsWith('-4up')) {
        commitYamlChange(S89_4UP_SDOC_YAML, 'editor');
        setStatusMessage('Template Fichas 4-Up (4 por folha A4) carregado.');
      } else if (preset === 'territorios-multiciclo' || preset === 'territory_ledger') {
        commitYamlChange(S13S_MULTICYCLE_SDOC_YAML, 'editor');
        setStatusMessage('Template Registro de Territórios Multi-Ciclo carregado.');
      } else {
        commitYamlChange(autoGenerateSdocFromRegistry(targetRegistry, eventName), 'editor');
        setStatusMessage('Auto-Template gerado a partir do evento.');
      }
    },
    [registry, eventName, boardTitle, commitYamlChange, templateStorageId, yamlText]
  );

  const ingestPdfBytes = useCallback(
    async (pdfBytes: Uint8Array, mode: 'overlay' | 'rebuild', fileName = 'documento.pdf') => {
      try {
        setIngestionStage('Verificando Smart Hybrid PDF (/EmbeddedFiles)...');
        const embedded = await extractSdocBundleFromPdf(pdfBytes);
        if (embedded.found && embedded.sdocYaml) {
          setUnderlayBytes(undefined);
          setUnderlayDataUrl(null);
          setCurrentPageIndex(0);
          setSelectedId(null);
          setHlcOps([]);
          commitYamlChange(embedded.sdocYaml, 'ingest');
          const parsed = parseSdocYaml(embedded.sdocYaml).doc;
          if (parsed) {
            setFormValues(extractInitialFormRecord(parsed).records[0]?.values || {});
          }
          setIngestionStage(null);
          setStatusMessage(
            `✨ Smart PDF "${fileName}" restaurado 100% sem perda a partir de /EmbeddedFiles (${embedded.attachments.join(', ')})!`
          );
          return;
        }
        setIngestionStage('Iniciando ingestão PDF...');
        setUnderlayBytes(pdfBytes);
        setCurrentPageIndex(0);
        setSelectedId(null);
        setHlcOps([]);
        let finalDoc: SdocDocument | null = null;
        for await (const progress of streamPdfToSdocIngestion(pdfBytes, fileName, mode, registry)) {
          setIngestionStage(progress.stageLabel);
          commitYamlChange(progress.yaml, 'ingest');
          finalDoc = progress.doc;
        }
        if (finalDoc) setFormValues(extractInitialFormRecord(finalDoc).records[0]?.values || {});
        setIngestionStage(null);
        setStatusMessage(
          mode === 'overlay'
            ? `PDF "${fileName}" importado em modo Camada Híbrida (Overlay + PDF Fundo).`
            : `PDF "${fileName}" reconstruído para primitivas editáveis SDOC.`
        );
      } catch (err: any) {
        setIngestionStage(null);
        setStatusMessage(`⚠️ Erro ao importar PDF: ${err?.message ?? err}`);
      }
    },
    [registry, commitYamlChange]
  );

  const exportEditableAcroFormPdf = useCallback(
    async (stripSignatures = false) => {
      try {
        const slug = (sdoc?.name || eventName || 'sekundo-doc').trim();
        if (underlayBytes) {
          const strMap: Record<string, string> = {};
          for (const [k, v] of Object.entries(formValues)) {
            strMap[k] = typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
          }
          const editableRes = await fillAcroForm(underlayBytes, strMap, {
            flatten: false,
            stripSignatures,
          });
          const suffix = stripSignatures ? '-copia-sem-assinatura.pdf' : '-editavel.pdf';
          await deliverFile(editableRes.pdfBytes, `${slug}${suffix}`, 'application/pdf');
          setStatusMessage(`PDF exportado: ${slug}${suffix}`);
          return;
        }
        if (sdoc?.fields && sdoc.fields.length > 0) {
          const { pdfBytes, fieldCount } = await renderSdocWithEditableAcroForm(
            yamlText,
            registry,
            formValues
          );
          await deliverFile(pdfBytes, `${slug}-editavel.pdf`, 'application/pdf');
          setStatusMessage(`PDF editável (AcroForm com ${fieldCount} campos) exportado: ${slug}-editavel.pdf`);
          return;
        }
        if (displayList) {
          const pdfBytes = await renderDisplayListToPdf(displayList, {
            embedSource: { sdocYaml: yamlText },
          });
          await deliverFile(pdfBytes, `${slug}.pdf`, 'application/pdf');
          setStatusMessage(`Smart PDF exportado: ${slug}.pdf`);
        }
      } catch (err: any) {
        setStatusMessage(`Erro ao exportar PDF editável: ${err?.message ?? err}`);
      }
    },
    [sdoc?.name, sdoc?.fields, yamlText, registry, eventName, underlayBytes, formValues, displayList]
  );

  const exportDocument = useCallback(
    async (kind: 'pdf' | 'whatsapp' | 'csv' | 'yaml' | 'sdoc' | 'form-yaml') => {
      try {
        const slug = (sdoc?.name || eventName || 'sekundo-doc').trim();
        if (kind === 'sdoc') {
          await deliverFile(yamlText, `${slug}.sdoc.yaml`, 'text/yaml;charset=utf-8');
          return setStatusMessage(`Template salvo: ${slug}.sdoc.yaml`);
        }
        if (kind === 'form-yaml') {
          const formYaml = stringifyFormRecordYaml({
            form: 1,
            template: sdoc?.underlay?.source || slug,
            records: [{ id: 'rec_1', values: formValues }],
          });
          await deliverFile(formYaml, `${slug}.form.yaml`, 'text/yaml;charset=utf-8');
          return setStatusMessage(`Respostas salvas: ${slug}.form.yaml`);
        }
        const blobs: Record<string, Uint8Array> = {};
        if (sdoc?.underlay?.source && underlayBytes) blobs[sdoc.underlay.source] = underlayBytes;
        if (kind === 'pdf' && displayList) {
          const dataBytes = new TextEncoder().encode(JSON.stringify(formValues));
          const dataHash = await computeTemplateFingerprintSha256(dataBytes);
          const pdfBytes = await renderDisplayListToPdf(displayList, {
            blobs,
            provenance: { templateHash: sdoc?.underlay?.source, dataHash },
            embedSource: { sdocYaml: yamlText },
          });
          await deliverFile(pdfBytes, `${slug}.pdf`, 'application/pdf');
          return setStatusMessage(`Exportado com sucesso (Smart PDF com .sdoc.yaml embutido): ${slug}.pdf`);
        }
        const output = await writeUnifiedOutput(kind, {
          registry,
          eventName: sdoc?.name || eventName,
          sdocYaml: yamlText,
          options: { blobs },
        });
        const extMap = {
          pdf: { ext: 'pdf', mime: 'application/pdf' },
          whatsapp: { ext: 'whatsapp.txt', mime: 'text/plain;charset=utf-8' },
          csv: { ext: 'csv', mime: 'text/csv;charset=utf-8' },
          yaml: { ext: 'data.yaml', mime: 'text/yaml;charset=utf-8' },
        };
        const meta = extMap[kind];
        await deliverFile(output, `${slug}.${meta.ext}`, meta.mime);
        setStatusMessage(`Exportado com sucesso: ${slug}.${meta.ext}`);
      } catch (err: any) {
        setStatusMessage(`Erro na exportação (${kind}): ${err?.message ?? err}`);
      }
    },
    [registry, yamlText, underlayBytes, displayList, formValues, sdoc?.name, sdoc?.underlay?.source, eventName]
  );

  return {
    yamlText, setYamlText: (val: string) => commitYamlChange(val, 'editor'),
    sdoc, parseError, displayList, layoutError, preflight, underlayDataUrl,
    formValues, updateFormField, hlcOps, exportHlcDelta, importHlcDelta,
    currentPageIndex, setCurrentPageIndex, selectedId, setSelectedId,
    snapMm, setSnapMm, showGrid, setShowGrid, showRulers, setShowRulers, zoom, setZoom,
    undo, redo, canUndo: undoStack.length > 0, canRedo: redoStack.length > 0,
    updatePrimitive, addPrimitive, loadBuiltinPreset, ingestPdfBytes, exportDocument,
    exportEditableAcroFormPdf: () => exportEditableAcroFormPdf(false),
    exportUnsignedCopy: () => exportEditableAcroFormPdf(true),
    ingestionStage, statusMessage, setStatusMessage,
  };
}
