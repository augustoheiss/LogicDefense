/**
 * @heisslab/sekundo-mcp — Zero-Dependency Multi-Sheet, Multi-Template Smart Notice Board Engine
 * (`boardPdfEngine.mjs`)
 *
 * Pure Node.js ESM (0 external npm dependencies — uses only built-in `node:zlib`):
 * - Generates & parses Sekundo `.sdoc.yaml` Single-Sheet Notice Board documents (`100% compatible`
 *   with `@sekundo/core/doc`, Sekundo App `/studio` & `/pdf-forms`, and Sekundo Backend API).
 * - Supports ALL 6 editorial templates (`editorial_slate`, `swiss_grid`, `imperial_gold`,
 *   `botanical_sage`, `blueprint_cad`, `high_contrast_mural`) and ALL physical sheet sizes
 *   (`a3`, `a4`, `a5`, `letter`, `legal`, `tabloid`, `executive`, `custom` mm), plus 1/2/3 columns!
 * - Renders valid, standards-compliant PDF 1.4 vector documents with:
 *     * `editable: false` -> Print-ready flattened vector Notice Board (1 single sheet)
 *     * `editable: true`  -> Interactive native AcroForm PDF (`/AcroForm` + `/Tx` `/Widget` fields)
 *     * `embedSource: true` (default) -> Smart Hybrid PDF (`/Names /EmbeddedFiles`) embedding
 *       lossless `sekundo-source.sdoc.yaml` + `sekundo-board.json` directly inside the PDF so
 *       any AI Agent can inspect, patch, restyle, or resize ANY generated PDF without starting over!
 */

import zlib from 'node:zlib';

const PT_PER_MM = 72 / 25.4;
const MAX_EMBEDDED_BYTES = 256 * 1024;

export const SEKUNDO_SDOC_ATTACHMENT = 'sekundo-source.sdoc.yaml';
export const SEKUNDO_MANIFEST_ATTACHMENT = 'sekundo-board.json';

export const BOARD_PAGE_FORMATS = {
  a4: { id: 'a4', name: 'A4', label: 'A4 (210 x 297 mm)', widthMm: 210, heightMm: 297 },
  a3: { id: 'a3', name: 'A3', label: 'A3 (297 x 420 mm)', widthMm: 297, heightMm: 420 },
  a5: { id: 'a5', name: 'A5', label: 'A5 (148 x 210 mm)', widthMm: 148, heightMm: 210 },
  letter: { id: 'letter', name: 'Letter', label: 'US Letter (215.9 x 279.4 mm)', widthMm: 215.9, heightMm: 279.4 },
  legal: { id: 'legal', name: 'Legal', label: 'US Legal (215.9 x 355.6 mm)', widthMm: 215.9, heightMm: 355.6 },
  tabloid: { id: 'tabloid', name: 'Tabloid', label: 'Tabloid (279.4 x 431.8 mm)', widthMm: 279.4, heightMm: 431.8 },
  executive: { id: 'executive', name: 'Executive', label: 'Executive (184.15 x 266.7 mm)', widthMm: 184.15, heightMm: 266.7 },
};

export const BOARD_TEMPLATES = {
  editorial_slate: {
    id: 'editorial_slate',
    name: 'Editorial Executivo',
    tagline: 'Arquitetura limpa para murais A4 & Carta',
    idealFormats: ['a4', 'letter', 'a3'],
    fontBoost: 1.0,
    pageBg: '#FFFFFF',
    headerStyle: 'pillar',
    headerBg: '#F1F5F9',
    headerStroke: '#CBD5E1',
    accent: '#1D4ED8',
    accentSecondary: '#0F172A',
    titleColor: '#0F172A',
    subtitleColor: '#334155',
    periodBg: '#EFF6FF',
    periodBorder: '#BFDBFE',
    periodColor: '#1D4ED8',
    tableHeaderBg: '#0F172A',
    tableHeaderText: '#F8FAFC',
    tableHeaderMetaText: '#CBD5E1',
    groupBg: '#E2E8F0',
    groupBorder: '#CBD5E1',
    groupMarkerColor: '#1D4ED8',
    groupTextColor: '#0F172A',
    groupStyle: 'left_bar',
    rowBgEven: '#FFFFFF',
    rowBgOdd: '#F8FAFC',
    rowBorder: '#CBD5E1',
    rowVerticalDivider: '#E2E8F0',
    partTextColor: '#1E293B',
    assigneeTextColor: '#0F172A',
    metaTextColor: '#475569',
    footerLineColor: '#CBD5E1',
    footerTextColor: '#475569',
  },
  swiss_grid: {
    id: 'swiss_grid',
    name: 'Suíço Internacional',
    tagline: 'Tipografia brutalista & grade vermelha (A3 / A4)',
    idealFormats: ['a3', 'a4', 'tabloid'],
    fontBoost: 1.04,
    pageBg: '#FFFFFF',
    headerStyle: 'swiss_rule',
    headerBg: '#FFFFFF',
    headerStroke: '#18181B',
    accent: '#DC2626',
    accentSecondary: '#09090B',
    titleColor: '#09090B',
    subtitleColor: '#52525B',
    periodBg: '#FEF2F2',
    periodBorder: '#DC2626',
    periodColor: '#B91C1C',
    tableHeaderBg: '#09090B',
    tableHeaderText: '#FFFFFF',
    tableHeaderMetaText: '#E4E4E7',
    groupBg: '#F4F4F5',
    groupBorder: '#18181B',
    groupMarkerColor: '#DC2626',
    groupTextColor: '#09090B',
    groupStyle: 'swiss_square',
    rowBgEven: '#FFFFFF',
    rowBgOdd: '#FFFFFF',
    rowBorder: '#D4D4D8',
    rowVerticalDivider: null,
    partTextColor: '#18181B',
    assigneeTextColor: '#09090B',
    metaTextColor: '#52525B',
    footerLineColor: '#18181B',
    footerTextColor: '#52525B',
  },
  imperial_gold: {
    id: 'imperial_gold',
    name: 'Cerimonial Marinho & Ouro',
    tagline: 'Moldura dupla em papel marfim para auditórios',
    idealFormats: ['a4', 'a3', 'letter'],
    fontBoost: 1.0,
    pageBg: '#FDFBF7',
    outerFrame: { color: '#B4832C', widthMm: 0.55, innerColor: '#D6C7A9', innerInsetMm: 1.3 },
    headerStyle: 'imperial_crest',
    headerBg: '#0B1F3A',
    headerStroke: '#B4832C',
    accent: '#B4832C',
    accentSecondary: '#D4A34A',
    titleColor: '#FFFFFF',
    subtitleColor: '#E5D3B3',
    periodBg: '#132C50',
    periodBorder: '#D4A34A',
    periodColor: '#F3D078',
    tableHeaderBg: '#1C2E4A',
    tableHeaderText: '#FDFBF7',
    tableHeaderMetaText: '#E5D3B3',
    groupBg: '#F3EBDC',
    groupBorder: '#D6C7A9',
    groupMarkerColor: '#B4832C',
    groupTextColor: '#0B1F3A',
    groupStyle: 'champagne_rule',
    rowBgEven: '#FDFBF7',
    rowBgOdd: '#F8F4EC',
    rowBorder: '#E4DAC4',
    rowVerticalDivider: '#E4DAC4',
    partTextColor: '#1C2536',
    assigneeTextColor: '#0B1F3A',
    metaTextColor: '#5C5342',
    footerLineColor: '#B4832C',
    footerTextColor: '#5C5342',
  },
  botanical_sage: {
    id: 'botanical_sage',
    name: 'Botânico Sálvia & Linho',
    tagline: 'Harmonia natural para quadros de madeira/cortiça',
    idealFormats: ['a4', 'a5', 'letter'],
    fontBoost: 1.0,
    pageBg: '#F7FAF8',
    headerStyle: 'botanical_split',
    headerBg: '#14362B',
    headerStroke: '#1F7A5C',
    accent: '#1F7A5C',
    accentSecondary: '#14362B',
    titleColor: '#F8FAFC',
    subtitleColor: '#B7DFC9',
    periodBg: '#E2EFE8',
    periodBorder: '#1F7A5C',
    periodColor: '#14362B',
    tableHeaderBg: '#1D4D3E',
    tableHeaderText: '#F8FAFC',
    tableHeaderMetaText: '#CFE7DB',
    groupBg: '#E4EFE9',
    groupBorder: '#B7D4C5',
    groupMarkerColor: '#1F7A5C',
    groupTextColor: '#14362B',
    groupStyle: 'sage_pill',
    rowBgEven: '#FFFFFF',
    rowBgOdd: '#F2F7F4',
    rowBorder: '#C7DCD1',
    rowVerticalDivider: '#D7E7DF',
    partTextColor: '#1C2B25',
    assigneeTextColor: '#0F2A21',
    metaTextColor: '#486357',
    footerLineColor: '#1F7A5C',
    footerTextColor: '#486357',
  },
  blueprint_cad: {
    id: 'blueprint_cad',
    name: 'Blueprint Técnico CAD',
    tagline: 'Prancha de engenharia com marcas de corte (A3 / Paisagem)',
    idealFormats: ['a3', 'tabloid', 'a4'],
    fontBoost: 0.98,
    pageBg: '#F4F8FC',
    outerFrame: { color: '#0284C7', widthMm: 0.45, cornerTicksColor: '#0A2540' },
    headerStyle: 'cad_cartouche',
    headerBg: '#FFFFFF',
    headerStroke: '#0A2540',
    accent: '#0284C7',
    accentSecondary: '#0A2540',
    titleColor: '#0A2540',
    subtitleColor: '#334155',
    periodBg: '#E0F2FE',
    periodBorder: '#0284C7',
    periodColor: '#0369A1',
    tableHeaderBg: '#0A2540',
    tableHeaderText: '#F0F9FF',
    tableHeaderMetaText: '#BAE6FD',
    groupBg: '#DBEAFE',
    groupBorder: '#93C5FD',
    groupMarkerColor: '#0284C7',
    groupTextColor: '#0A2540',
    groupStyle: 'cad_tag',
    rowBgEven: '#FFFFFF',
    rowBgOdd: '#F0F7FF',
    rowBorder: '#BAE6FD',
    rowVerticalDivider: '#BAE6FD',
    partTextColor: '#0C1E33',
    assigneeTextColor: '#0A2540',
    metaTextColor: '#0369A1',
    footerLineColor: '#0284C7',
    footerTextColor: '#0C4A6E',
  },
  high_contrast_mural: {
    id: 'high_contrast_mural',
    name: 'Alto Contraste Mural',
    tagline: 'Leitura a 2–3 metros & impressão laser P&B (A3 / A5)',
    idealFormats: ['a3', 'a4', 'a5'],
    fontBoost: 1.16,
    pageBg: '#FFFFFF',
    outerFrame: { color: '#000000', widthMm: 0.75 },
    headerStyle: 'mural_bold',
    headerBg: '#000000',
    headerStroke: '#000000',
    accent: '#D97706',
    accentSecondary: '#000000',
    titleColor: '#FFFFFF',
    subtitleColor: '#E5E7EB',
    periodBg: '#18181B',
    periodBorder: '#F59E0B',
    periodColor: '#FDE68A',
    tableHeaderBg: '#111827',
    tableHeaderText: '#FFFFFF',
    tableHeaderMetaText: '#FDE68A',
    groupBg: '#E5E7EB',
    groupBorder: '#000000',
    groupMarkerColor: '#000000',
    groupTextColor: '#000000',
    groupStyle: 'heavy_anchor',
    rowBgEven: '#FFFFFF',
    rowBgOdd: '#F3F4F6',
    rowBorder: '#6B7280',
    rowVerticalDivider: '#9CA3AF',
    partTextColor: '#111827',
    assigneeTextColor: '#000000',
    metaTextColor: '#374151',
    footerLineColor: '#000000',
    footerTextColor: '#111827',
  },
};

export function resolveBoardTemplateId(raw) {
  return raw && Object.prototype.hasOwnProperty.call(BOARD_TEMPLATES, raw)
    ? raw
    : 'editorial_slate';
}

export function resolveBoardPageDimensions(pageFormat = 'a4', orientation = 'portrait', widthMm, heightMm) {
  const fmt = String(pageFormat || 'a4').toLowerCase();
  let baseW = 210;
  let baseH = 297;
  let resolvedFormat = 'a4';
  if (fmt === 'custom' && Number(widthMm) > 0 && Number(heightMm) > 0) {
    baseW = Math.max(50, Math.min(2000, Number(widthMm)));
    baseH = Math.max(50, Math.min(2000, Number(heightMm)));
    resolvedFormat = 'custom';
  } else if (Object.prototype.hasOwnProperty.call(BOARD_PAGE_FORMATS, fmt)) {
    baseW = BOARD_PAGE_FORMATS[fmt].widthMm;
    baseH = BOARD_PAGE_FORMATS[fmt].heightMm;
    resolvedFormat = fmt;
  }
  const ori = orientation === 'landscape' ? 'landscape' : 'portrait';
  const pageW = ori === 'landscape' ? Math.max(baseW, baseH) : Math.min(baseW, baseH);
  const pageH = ori === 'landscape' ? Math.min(baseW, baseH) : Math.max(baseW, baseH);
  return { format: resolvedFormat, orientation: ori, pageW, pageH };
}

function round2(n) {
  return Number(Number(n).toFixed(2));
}

function mmToPt(mm) {
  return Number((mm * PT_PER_MM).toFixed(2));
}

function pdfYFromTopMm(yMm, hMm, pageHeightMm) {
  return Number(((pageHeightMm - yMm - hMm) * PT_PER_MM).toFixed(2));
}

function yamlSafe(value) {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .trim();
}

function isValidHexColor(hex) {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

/**
 * Normalizes UTF-8 text to WinAnsi-safe Latin-1 PDF string bytes (keeps PT-BR accents áéíóúãõçâêô).
 */
function toWinAnsiAsciiSafe(str) {
  const normalized = String(str ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022|\u00B7/g, '-')
    .replace(/\r?\n/g, ' ');
  let out = '';
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      out += normalized[i];
    }
  }
  return out.trim();
}

function pdfEscapeString(str) {
  const safe = toWinAnsiAsciiSafe(str);
  let out = '';
  for (let i = 0; i < safe.length; i++) {
    const ch = safe[i];
    const code = safe.charCodeAt(i);
    if (ch === '\\' || ch === '(' || ch === ')') {
      out += '\\' + ch;
    } else if (code > 126) {
      out += '\\' + code.toString(8).padStart(3, '0');
    } else {
      out += ch;
    }
  }
  return out;
}

function hexToPdfRgb(hex) {
  const clean = String(hex || '#0F172A').replace(/^#/, '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
    }
  }
  return '0.060 0.090 0.160';
}

const NARROW_CHARS = new Set(" !|iIljft1.,;:'`()[]/\\-");
const WIDE_CHARS = new Set('MWQO@%&mw');
const UPPER_MED_CHARS = new Set('ABCDEFGHKLNPRSTUVXYZ023456789');

export function estimateHelveticaWidthPt(text, fontSizePt, isBold = false) {
  const safe = toWinAnsiAsciiSafe(text);
  let units = 0;
  for (let i = 0; i < safe.length; i++) {
    const ch = safe[i];
    if (NARROW_CHARS.has(ch)) units += 0.30;
    else if (WIDE_CHARS.has(ch)) units += 0.84;
    else if (UPPER_MED_CHARS.has(ch) || (ch >= '\u00C0' && ch <= '\u00DF')) units += 0.67;
    else units += 0.54;
  }
  return units * fontSizePt * (isBold ? 1.06 : 1.0);
}

export function fitTextToBoxWidthPt(text, fontSizePt, isBold, maxWidthPt) {
  const safe = toWinAnsiAsciiSafe(text);
  if (!safe || maxWidthPt <= 4) {
    return { text: safe, fontSize: fontSizePt, widthPt: 0, truncated: false };
  }
  const usableW = Math.max(4, maxWidthPt - 1.5);
  let size = Number(fontSizePt || 8);
  let widthPt = estimateHelveticaWidthPt(safe, size, isBold);
  if (widthPt <= usableW) {
    return { text: safe, fontSize: size, widthPt, truncated: false };
  }

  const minSize = Number(Math.max(4.8, size * 0.78).toFixed(1));
  while (size > minSize && widthPt > usableW) {
    size = Number(Math.max(minSize, size - 0.3).toFixed(1));
    widthPt = estimateHelveticaWidthPt(safe, size, isBold);
  }
  if (widthPt <= usableW) {
    return { text: safe, fontSize: size, widthPt, truncated: false };
  }

  const ellipsis = '...';
  let lo = 0;
  let hi = safe.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = safe.slice(0, mid).trimEnd() + ellipsis;
    if (estimateHelveticaWidthPt(candidate, size, isBold) <= usableW) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const finalStr = lo > 0 ? safe.slice(0, lo).trimEnd() + ellipsis : safe.slice(0, 1);
  return {
    text: finalStr,
    fontSize: size,
    widthPt: estimateHelveticaWidthPt(finalStr, size, isBold),
    truncated: true,
  };
}

export const DEFAULT_DEMO_BOARD_ASSIGNMENTS = [
  { id: 'item_1', sectionLabel: 'BLOCO 1 — ABERTURA E FUNDAMENTOS', partTitle: '1. Coordenação da Sessão', assignee: 'Participante 12', date: '09/10/2026', room: 'Auditório Principal' },
  { id: 'item_2', sectionLabel: 'BLOCO 1 — ABERTURA E FUNDAMENTOS', partTitle: '2. Diretrizes e Fundamentos do Ciclo (10m)', assignee: 'Participante 01', date: '09/10/2026', room: 'Auditório Principal' },
  { id: 'item_3', sectionLabel: 'BLOCO 1 — ABERTURA E FUNDAMENTOS', partTitle: '3. Análise de Indicadores e Metas (10m)', assignee: 'Participante 07', date: '09/10/2026', room: 'Auditório Principal' },
  { id: 'item_4', sectionLabel: 'BLOCO 2 — PRÁTICA E COMUNICAÇÃO', partTitle: '4. Simulação de Atendimento Inicial (3m)', assignee: 'Participante 13', assistant: 'Participante 05', date: '09/10/2026', room: 'Auditório Principal' },
  { id: 'item_5', sectionLabel: 'BLOCO 2 — PRÁTICA E COMUNICAÇÃO', partTitle: '5. Prática de Acompanhamento Operacional (4m)', assignee: 'Participante 08', assistant: 'Participante 02', date: '09/10/2026', room: 'Auditório Principal' },
  { id: 'item_6', sectionLabel: 'BLOCO 2 — PRÁTICA E COMUNICAÇÃO', partTitle: '6. Apresentação de Caso Prático (5m)', assignee: 'Participante 16', date: '09/10/2026', room: 'Auditório Principal' },
  { id: 'item_7', sectionLabel: 'BLOCO 3 — APLICAÇÃO E SÍNTESE', partTitle: '7. Análise Operacional da Unidade (15m)', assignee: 'Participante 03', date: '09/10/2026', room: 'Auditório Principal' },
  { id: 'item_8', sectionLabel: 'BLOCO 3 — APLICAÇÃO E SÍNTESE', partTitle: '8. Revisão de Procedimentos em Equipe (30m)', assignee: 'Participante 12', assistant: 'Participante 09', date: '09/10/2026', room: 'Auditório Principal' },
];

export function normalizeBoardState(input = {}) {
  const rawItems =
    Array.isArray(input.assignments) && input.assignments.length > 0
      ? input.assignments
      : DEFAULT_DEMO_BOARD_ASSIGNMENTS;

  const assignments = rawItems.map((it, idx) => ({
    id: String(it.id || `item_${idx + 1}`).trim(),
    sessionLabel: it.sessionLabel ? String(it.sessionLabel).trim() : undefined,
    sectionLabel: it.sectionLabel ? String(it.sectionLabel).trim() : undefined,
    partTitle: String(it.partTitle || it.part || it.label || `Designação ${idx + 1}`).trim(),
    assignee: String(it.assignee || it.studentName || it.responsible || 'A designar').trim(),
    assistant: it.assistant ? String(it.assistant).trim() : undefined,
    date: it.date ? String(it.date).trim() : '',
    room: it.room ? String(it.room).trim() : 'Auditório Principal',
  }));

  const uniqueDates = Array.from(new Set(assignments.map((a) => a.date).filter(Boolean)));
  const autoPeriod =
    uniqueDates.length === 0
      ? new Date().toISOString().slice(0, 10)
      : uniqueDates.length === 1
        ? uniqueDates[0]
        : `${uniqueDates[0]} a ${uniqueDates[uniqueDates.length - 1]}`;

  const dims = resolveBoardPageDimensions(
    input.pageFormat || input.format || 'a4',
    input.orientation,
    input.widthMm,
    input.heightMm
  );
  const fmtUpper =
    dims.format === 'custom'
      ? `${Math.round(dims.pageW)}x${Math.round(dims.pageH)}mm`
      : BOARD_PAGE_FORMATS[dims.format].name;
  const cols =
    input.columns === 1 || input.columns === 2 || input.columns === 3 ? input.columns : 'auto';
  const fontScale =
    typeof input.fontScale === 'number' && Number.isFinite(input.fontScale)
      ? Math.max(0.75, Math.min(1.35, input.fontScale))
      : 1.0;

  return {
    title: String(input.title || 'QUADRO DE DESIGNACOES').trim(),
    subtitle: String(
      input.subtitle || `Unidade Operacional — Folha Unica ${fmtUpper} para Quadro de Avisos`
    ).trim(),
    periodLabel: String(input.periodLabel || input.period || autoPeriod).trim(),
    footerNote: String(
      input.footerNote ||
        input.footer ||
        `Quadro Geral (${assignments.length} designacoes · ${fmtUpper}) — Smart PDF Editavel via Sekundo App, API & MCP`
    ).trim(),
    template: resolveBoardTemplateId(input.template),
    pageFormat: dims.format,
    widthMm: dims.format === 'custom' ? dims.pageW : undefined,
    heightMm: dims.format === 'custom' ? dims.pageH : undefined,
    orientation: dims.orientation,
    columns: cols,
    accentColor: isValidHexColor(input.accentColor) ? input.accentColor.trim() : undefined,
    fontScale,
    assignments,
  };
}

function splitRowsAcrossColumns(rows, colCount) {
  if (colCount === 1) return [rows];
  const totalUnits = rows.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0);
  const slices = [];
  let cursor = 0;
  for (let c = 0; c < colCount; c++) {
    if (c === colCount - 1) {
      slices.push(rows.slice(cursor));
      break;
    }
    const target = totalUnits / colCount;
    let acc = 0;
    let split = cursor;
    for (let i = cursor; i < rows.length; i++) {
      acc += rows[i].kind === 'group' ? 0.78 : 1;
      split = i + 1;
      if (acc >= target) break;
    }
    if (split > cursor + 1 && rows[split - 1]?.kind === 'group') split -= 1;
    slices.push(rows.slice(cursor, split));
    cursor = split;
  }
  return slices;
}

export function computeBoardLayout(state) {
  const baseTpl = BOARD_TEMPLATES[resolveBoardTemplateId(state.template)];
  const tpl = state.accentColor
    ? {
        ...baseTpl,
        accent: state.accentColor,
        groupMarkerColor: baseTpl.id === 'high_contrast_mural' ? baseTpl.groupMarkerColor : state.accentColor,
        periodBorder: state.accentColor,
      }
    : baseTpl;

  const dims = resolveBoardPageDimensions(state.pageFormat, state.orientation, state.widthMm, state.heightMm);
  const pageW = dims.pageW;
  const pageH = dims.pageH;
  const isLandscape = pageW > pageH;

  const sheetScale = Math.max(0.7, Math.min(1.42, Math.sqrt((pageW * pageH) / (210 * 297))));
  const baseMargin = round2(Math.max(5.5, Math.min(14, 8.2 * sheetScale)));
  const frameInset = tpl.outerFrame ? round2(Math.max(2.2, 3.2 * sheetScale)) : 0;
  const margin = round2(baseMargin + frameInset);
  const usableW = round2(pageW - margin * 2);

  const headerTopY = margin;
  const headerH = round2(Math.max(13, Math.min(28, (isLandscape ? 16.5 : 19) * sheetScale)));
  const headerBodyGap = round2(Math.max(2.0, 2.8 * sheetScale));
  const tableHeaderH = round2(Math.max(5.2, Math.min(9.2, 6.4 * sheetScale)));
  const footerH = round2(Math.max(5.5, Math.min(10, 7.2 * sheetScale)));
  const bodyTopY = round2(headerTopY + headerH + headerBodyGap + tableHeaderH);
  const bodyBottomY = round2(pageH - margin - footerH - 1.5);
  const availH = Math.max(35, bodyBottomY - bodyTopY);

  const uniqueSessions = Array.from(new Set(state.assignments.map((a) => a.sessionLabel || '').filter(Boolean)));
  const multiSession = uniqueSessions.length > 1;
  const rows = [];
  let lastGroup = '';
  state.assignments.forEach((item, idx) => {
    const grp = multiSession ? (item.sessionLabel || 'Programação') : (item.sectionLabel || '');
    if (grp && grp !== lastGroup) {
      lastGroup = grp;
      rows.push({ kind: 'group', groupTitle: grp });
    }
    rows.push({ kind: 'item', item, itemIndex: idx });
  });

  const totalUnits = rows.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0);
  let colCount;
  if (state.columns === 1 || state.columns === 2 || state.columns === 3) {
    colCount = state.columns;
  } else if (pageW >= 290 && totalUnits > 48) {
    colCount = 3;
  } else if (pageW >= 260) {
    colCount = totalUnits > 16 ? 2 : 1;
  } else if (pageW <= 165) {
    colCount = totalUnits > 22 ? 2 : 1;
  } else if (isLandscape) {
    colCount = totalUnits > 16 ? 2 : 1;
  } else {
    colCount = totalUnits > 26 ? 2 : 1;
  }

  const colGap = colCount === 1 ? 0 : round2(Math.max(3.0, (colCount === 3 ? 3.5 : 4.2) * sheetScale));
  const colW = round2((usableW - colGap * (colCount - 1)) / colCount);
  const colSlices = splitRowsAcrossColumns(rows, colCount);

  const maxColUnits = Math.max(
    1,
    ...colSlices.map((s) => s.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0))
  );
  const minRowH = round2(Math.max(3.8, 4.3 * sheetScale));
  const maxRowH = round2((colCount === 1 ? 13.8 : colCount === 2 ? 9.4 : 7.6) * sheetScale);
  const rowH = round2(Math.max(minRowH, Math.min(maxRowH, availH / maxColUnits)));
  const groupRowH = round2(Math.max(minRowH * 0.85, Math.min(maxRowH * 0.72, rowH * 0.74)));

  const combinedScale = tpl.fontBoost * (state.fontScale || 1.0);
  const rawBodyPt = Math.min(
    (colCount === 1 ? 10.4 : colCount === 2 ? 8.4 : 7.2) * sheetScale * combinedScale,
    rowH * 0.96 * combinedScale
  );
  const fontSizePt = Number(Math.max(5.2, Math.min(14.5, rawBodyPt)).toFixed(1));
  const groupFontSizePt = Number(Math.max(5.2, Math.min(13.0, fontSizePt * 0.92)).toFixed(1));
  const titleSizePt = Number(Math.max(8.5, Math.min(20, 12.2 * sheetScale * combinedScale)).toFixed(1));
  const subtitleSizePt = Number(Math.max(6.0, Math.min(12.5, 7.6 * sheetScale * (state.fontScale || 1.0))).toFixed(1));
  const periodSizePt = Number(Math.max(6.8, Math.min(14, 8.8 * sheetScale * combinedScale)).toFixed(1));
  const thFontSizePt = Number(Math.max(5.2, Math.min(10.5, 6.6 * sheetScale * combinedScale)).toFixed(1));

  const rects = [];
  const lines = [];
  const texts = [];
  const fields = [];

  if (tpl.outerFrame) {
    const fM = baseMargin;
    const fW = round2(pageW - fM * 2);
    const fH = round2(pageH - fM * 2);
    rects.push({ id: 'board_outer_frame', x: fM, y: fM, w: fW, h: fH, fill: 'none', stroke: tpl.outerFrame.color, strokeWidth: tpl.outerFrame.widthMm });
    if (tpl.outerFrame.innerColor && tpl.outerFrame.innerInsetMm) {
      const ins = tpl.outerFrame.innerInsetMm;
      rects.push({ id: 'board_inner_frame', x: round2(fM + ins), y: round2(fM + ins), w: round2(fW - ins * 2), h: round2(fH - ins * 2), fill: 'none', stroke: tpl.outerFrame.innerColor, strokeWidth: 0.25 });
    }
    if (tpl.outerFrame.cornerTicksColor) {
      const tick = round2(Math.max(3.5, 5.2 * sheetScale));
      const cCol = tpl.outerFrame.cornerTicksColor;
      const xL = fM, xR = round2(fM + fW), yT = fM, yB = round2(fM + fH);
      lines.push(
        { id: 'cad_tl_h', x1: xL, y1: yT, x2: round2(xL + tick), y2: yT, stroke: cCol, strokeWidth: 0.85 },
        { id: 'cad_tl_v', x1: xL, y1: yT, x2: xL, y2: round2(yT + tick), stroke: cCol, strokeWidth: 0.85 },
        { id: 'cad_tr_h', x1: round2(xR - tick), y1: yT, x2: xR, y2: yT, stroke: cCol, strokeWidth: 0.85 },
        { id: 'cad_tr_v', x1: xR, y1: yT, x2: xR, y2: round2(yT + tick), stroke: cCol, strokeWidth: 0.85 },
        { id: 'cad_bl_h', x1: xL, y1: yB, x2: round2(xL + tick), y2: yB, stroke: cCol, strokeWidth: 0.85 },
        { id: 'cad_bl_v', x1: xL, y1: round2(yB - tick), x2: xL, y2: yB, stroke: cCol, strokeWidth: 0.85 },
        { id: 'cad_br_h', x1: round2(xR - tick), y1: yB, x2: xR, y2: yB, stroke: cCol, strokeWidth: 0.85 },
        { id: 'cad_br_v', x1: xR, y1: round2(yB - tick), x2: xR, y2: yB, stroke: cCol, strokeWidth: 0.85 }
      );
    }
  }

  const periodBoxW = round2(Math.max(36 * sheetScale, usableW * 0.27));
  const periodBoxX = round2(margin + usableW - periodBoxW);

  if (tpl.headerStyle === 'swiss_rule') {
    const topBandH = round2(Math.max(1.8, 2.5 * sheetScale));
    rects.push({ id: 'swiss_top_bar', x: margin, y: headerTopY, w: usableW, h: topBandH, fill: tpl.accent, stroke: tpl.accent, strokeWidth: 0.1 });
    lines.push({ id: 'swiss_hdr_bottom', x1: margin, y1: round2(headerTopY + headerH), x2: round2(margin + usableW), y2: round2(headerTopY + headerH), stroke: tpl.accentSecondary, strokeWidth: 0.75 });
    const pPadY = round2(topBandH + 1.8);
    const pBoxH = round2(headerH - pPadY - 2.0);
    rects.push({ id: 'swiss_period_stamp', x: periodBoxX, y: round2(headerTopY + pPadY), w: periodBoxW, h: pBoxH, fill: tpl.periodBg, stroke: tpl.periodBorder, strokeWidth: 0.65 });
    fields.push(
      { key: 'board_title', value: state.title, x: margin, y: round2(headerTopY + topBandH + 1.6), w: round2(usableW - periodBoxW - 4), h: round2(headerH * 0.44), size: Number((titleSizePt * 1.08).toFixed(1)), weight: 'bold', align: 'left', color: tpl.titleColor },
      { key: 'board_subtitle', value: state.subtitle, x: margin, y: round2(headerTopY + topBandH + headerH * 0.48), w: round2(usableW - periodBoxW - 4), h: round2(headerH * 0.28), size: subtitleSizePt, weight: 'normal', align: 'left', color: tpl.subtitleColor },
      { key: 'board_period', value: state.periodLabel, x: round2(periodBoxX + 2), y: round2(headerTopY + pPadY + Math.max(0.6, (pBoxH - 6.5 * sheetScale) / 2)), w: round2(periodBoxW - 4), h: round2(Math.min(pBoxH - 1, 7.2 * sheetScale)), size: periodSizePt, weight: 'bold', align: 'center', color: tpl.periodColor }
    );
  } else if (tpl.headerStyle === 'imperial_crest') {
    rects.push({ id: 'imperial_hdr_bg', x: margin, y: headerTopY, w: usableW, h: headerH, fill: tpl.headerBg, stroke: tpl.accent, strokeWidth: 0.45 });
    lines.push(
      { id: 'imperial_gold_top', x1: margin, y1: round2(headerTopY + 1.1), x2: round2(margin + usableW), y2: round2(headerTopY + 1.1), stroke: tpl.accentSecondary, strokeWidth: 0.45 },
      { id: 'imperial_gold_bottom', x1: margin, y1: round2(headerTopY + headerH), x2: round2(margin + usableW), y2: round2(headerTopY + headerH), stroke: tpl.accent, strokeWidth: 1.0 }
    );
    const badgeH = round2(headerH * 0.56);
    const badgeY = round2(headerTopY + (headerH - badgeH) / 2);
    rects.push({ id: 'imperial_period_badge', x: round2(periodBoxX - 2.5), y: badgeY, w: periodBoxW, h: badgeH, fill: tpl.periodBg, stroke: tpl.periodBorder, strokeWidth: 0.4 });
    fields.push(
      { key: 'board_title', value: state.title, x: round2(margin + 4.5), y: round2(headerTopY + headerH * 0.17), w: round2(usableW - periodBoxW - 10), h: round2(headerH * 0.42), size: titleSizePt, weight: 'bold', align: 'left', color: tpl.titleColor },
      { key: 'board_subtitle', value: state.subtitle, x: round2(margin + 4.5), y: round2(headerTopY + headerH * 0.6), w: round2(usableW - periodBoxW - 10), h: round2(headerH * 0.28), size: subtitleSizePt, weight: 'normal', align: 'left', color: tpl.subtitleColor },
      { key: 'board_period', value: state.periodLabel, x: round2(periodBoxX - 0.5), y: round2(badgeY + Math.max(0.6, (badgeH - 6.2 * sheetScale) / 2)), w: round2(periodBoxW - 4), h: round2(Math.min(badgeH - 1, 6.8 * sheetScale)), size: periodSizePt, weight: 'bold', align: 'center', color: tpl.periodColor }
    );
  } else if (tpl.headerStyle === 'botanical_split') {
    const gap = round2(2.6 * sheetScale);
    const leftW = round2(usableW - periodBoxW - gap);
    rects.push(
      { id: 'botanical_left_card', x: margin, y: headerTopY, w: leftW, h: headerH, fill: tpl.headerBg, stroke: tpl.headerBg, strokeWidth: 0.2 },
      { id: 'botanical_right_plaque', x: round2(margin + leftW + gap), y: headerTopY, w: periodBoxW, h: headerH, fill: tpl.periodBg, stroke: tpl.periodBorder, strokeWidth: 0.45 },
      { id: 'botanical_right_accent', x: round2(margin + leftW + gap), y: headerTopY, w: 1.8, h: headerH, fill: tpl.accent, stroke: tpl.accent, strokeWidth: 0.1 }
    );
    texts.push({ id: 'botanical_period_kicker', x: round2(margin + leftW + gap + 3.5), y: round2(headerTopY + 2.0 * sheetScale), w: round2(periodBoxW - 5.5), text: 'PERIODO', size: Number(Math.max(5.2, 5.8 * sheetScale).toFixed(1)), weight: 'bold', align: 'left', color: tpl.accent });
    fields.push(
      { key: 'board_title', value: state.title, x: round2(margin + 4.2), y: round2(headerTopY + headerH * 0.15), w: round2(leftW - 7), h: round2(headerH * 0.42), size: titleSizePt, weight: 'bold', align: 'left', color: tpl.titleColor },
      { key: 'board_subtitle', value: state.subtitle, x: round2(margin + 4.2), y: round2(headerTopY + headerH * 0.59), w: round2(leftW - 7), h: round2(headerH * 0.3), size: subtitleSizePt, weight: 'normal', align: 'left', color: tpl.subtitleColor },
      { key: 'board_period', value: state.periodLabel, x: round2(margin + leftW + gap + 3.5), y: round2(headerTopY + headerH * 0.44), w: round2(periodBoxW - 5.5), h: round2(headerH * 0.42), size: periodSizePt, weight: 'bold', align: 'left', color: tpl.periodColor }
    );
  } else if (tpl.headerStyle === 'cad_cartouche') {
    const leftW = round2(usableW - periodBoxW);
    const topStripH = round2(3.6 * sheetScale);
    rects.push(
      { id: 'cad_hdr_main', x: margin, y: headerTopY, w: leftW, h: headerH, fill: tpl.headerBg, stroke: tpl.headerStroke, strokeWidth: 0.45 },
      { id: 'cad_hdr_period', x: round2(margin + leftW), y: headerTopY, w: periodBoxW, h: headerH, fill: tpl.periodBg, stroke: tpl.headerStroke, strokeWidth: 0.45 },
      { id: 'cad_hdr_top_strip', x: margin, y: headerTopY, w: usableW, h: topStripH, fill: tpl.accentSecondary, stroke: tpl.accentSecondary, strokeWidth: 0.1 }
    );
    const fmtTag = dims.format === 'custom' ? `${Math.round(pageW)}x${Math.round(pageH)}mm` : BOARD_PAGE_FORMATS[dims.format].name;
    texts.push(
      { id: 'cad_spec_left', x: round2(margin + 2.5), y: round2(headerTopY + 1.15 * sheetScale), w: round2(leftW - 5), text: `SEKUNDO CAD SPEC // FOLHA ${fmtTag.toUpperCase()} ${isLandscape ? 'PAISAGEM' : 'RETRATO'}`, size: Number(Math.max(4.8, 5.4 * sheetScale).toFixed(1)), weight: 'bold', align: 'left', color: '#BAE6FD' },
      { id: 'cad_spec_right', x: round2(margin + leftW + 2), y: round2(headerTopY + 1.15 * sheetScale), w: round2(periodBoxW - 4), text: 'PERIODO / CICLO', size: Number(Math.max(4.8, 5.4 * sheetScale).toFixed(1)), weight: 'bold', align: 'right', color: '#7DD3FC' }
    );
    const innerTop = round2(headerTopY + topStripH);
    const innerH = round2(headerH - topStripH);
    fields.push(
      { key: 'board_title', value: state.title, x: round2(margin + 3.2), y: round2(innerTop + innerH * 0.1), w: round2(leftW - 6), h: round2(innerH * 0.48), size: titleSizePt, weight: 'bold', align: 'left', color: tpl.titleColor },
      { key: 'board_subtitle', value: state.subtitle, x: round2(margin + 3.2), y: round2(innerTop + innerH * 0.58), w: round2(leftW - 6), h: round2(innerH * 0.34), size: subtitleSizePt, weight: 'normal', align: 'left', color: tpl.subtitleColor },
      { key: 'board_period', value: state.periodLabel, x: round2(margin + leftW + 2.5), y: round2(innerTop + Math.max(0.8, (innerH - 7 * sheetScale) / 2)), w: round2(periodBoxW - 5), h: round2(Math.min(innerH - 1.5, 7.5 * sheetScale)), size: periodSizePt, weight: 'bold', align: 'center', color: tpl.periodColor }
    );
  } else if (tpl.headerStyle === 'mural_bold') {
    const stripeH = round2(Math.max(1.8, 2.3 * sheetScale));
    rects.push(
      { id: 'mural_hdr_bg', x: margin, y: headerTopY, w: usableW, h: round2(headerH - stripeH), fill: tpl.headerBg, stroke: tpl.headerBg, strokeWidth: 0.2 },
      { id: 'mural_hdr_stripe', x: margin, y: round2(headerTopY + headerH - stripeH), w: usableW, h: stripeH, fill: tpl.accent, stroke: tpl.accent, strokeWidth: 0.1 }
    );
    const badgeH = round2((headerH - stripeH) * 0.62);
    const badgeY = round2(headerTopY + (headerH - stripeH - badgeH) / 2);
    rects.push({ id: 'mural_period_box', x: round2(periodBoxX - 2), y: badgeY, w: periodBoxW, h: badgeH, fill: tpl.periodBg, stroke: tpl.periodBorder, strokeWidth: 0.6 });
    fields.push(
      { key: 'board_title', value: state.title, x: round2(margin + 4), y: round2(headerTopY + (headerH - stripeH) * 0.12), w: round2(usableW - periodBoxW - 8), h: round2((headerH - stripeH) * 0.48), size: titleSizePt, weight: 'bold', align: 'left', color: tpl.titleColor },
      { key: 'board_subtitle', value: state.subtitle, x: round2(margin + 4), y: round2(headerTopY + (headerH - stripeH) * 0.62), w: round2(usableW - periodBoxW - 8), h: round2((headerH - stripeH) * 0.3), size: subtitleSizePt, weight: 'normal', align: 'left', color: tpl.subtitleColor },
      { key: 'board_period', value: state.periodLabel, x: periodBoxX, y: round2(badgeY + Math.max(0.6, (badgeH - 7 * sheetScale) / 2)), w: round2(periodBoxW - 4), h: round2(Math.min(badgeH - 1, 7.5 * sheetScale)), size: periodSizePt, weight: 'bold', align: 'center', color: tpl.periodColor }
    );
  } else {
    rects.push(
      { id: 'board_hdr_bg', x: margin, y: headerTopY, w: usableW, h: headerH, fill: tpl.headerBg, stroke: tpl.headerStroke, strokeWidth: 0.35 },
      { id: 'board_hdr_left_bar', x: margin, y: headerTopY, w: round2(Math.max(2.0, 2.4 * sheetScale)), h: headerH, fill: tpl.accentSecondary, stroke: tpl.accentSecondary, strokeWidth: 0.1 }
    );
    lines.push({ id: 'board_hdr_accent', x1: margin, y1: round2(headerTopY + headerH), x2: round2(margin + usableW), y2: round2(headerTopY + headerH), stroke: tpl.accent, strokeWidth: 0.9 });
    const badgeH = round2(headerH * 0.54);
    const badgeY = round2(headerTopY + (headerH - badgeH) / 2);
    rects.push({ id: 'board_period_pill', x: round2(periodBoxX - 2.2), y: badgeY, w: periodBoxW, h: badgeH, fill: tpl.periodBg, stroke: tpl.periodBorder, strokeWidth: 0.35 });
    fields.push(
      { key: 'board_title', value: state.title, x: round2(margin + 4.8 * sheetScale), y: round2(headerTopY + headerH * 0.14), w: round2(usableW - periodBoxW - 9 * sheetScale), h: round2(headerH * 0.42), size: titleSizePt, weight: 'bold', align: 'left', color: tpl.titleColor },
      { key: 'board_subtitle', value: state.subtitle, x: round2(margin + 4.8 * sheetScale), y: round2(headerTopY + headerH * 0.58), w: round2(usableW - periodBoxW - 9 * sheetScale), h: round2(headerH * 0.3), size: subtitleSizePt, weight: 'normal', align: 'left', color: tpl.subtitleColor },
      { key: 'board_period', value: state.periodLabel, x: round2(periodBoxX - 0.5), y: round2(badgeY + Math.max(0.5, (badgeH - 6.2 * sheetScale) / 2)), w: round2(periodBoxW - 3.4), h: round2(Math.min(badgeH - 1, 6.8 * sheetScale)), size: periodSizePt, weight: 'bold', align: 'center', color: tpl.periodColor }
    );
  }

  const showRoomCol = colCount === 1 || (colCount === 2 && colW >= 180);
  const partRatio = showRoomCol ? 0.43 : 0.52;
  const whoRatio = showRoomCol ? 0.33 : 0.48;
  const roomRatio = showRoomCol ? 0.24 : 0;

  let renderedItems = 0;
  let omittedItems = 0;

  for (let colIdx = 0; colIdx < colCount; colIdx++) {
    const colX = round2(margin + colIdx * (colW + colGap));
    const thY = round2(headerTopY + headerH + headerBodyGap);
    const partW = round2(colW * partRatio);
    const whoW = round2(colW * whoRatio);
    const roomW = round2(colW * roomRatio);

    rects.push({ id: `tbl_hdr_bg_c${colIdx}`, x: colX, y: thY, w: colW, h: tableHeaderH, fill: tpl.tableHeaderBg, stroke: tpl.tableHeaderBg, strokeWidth: 0.2 });
    if (tpl.headerStyle === 'cad_cartouche') {
      lines.push({ id: `tbl_hdr_cad_line_c${colIdx}`, x1: colX, y1: round2(thY + tableHeaderH), x2: round2(colX + colW), y2: round2(thY + tableHeaderH), stroke: tpl.accent, strokeWidth: 0.6 });
    }
    const thTextY = round2(thY + Math.max(0.8, (tableHeaderH - (thFontSizePt * 0.9) / PT_PER_MM) / 2));
    texts.push(
      { id: `tbl_hdr_part_c${colIdx}`, x: round2(colX + 1.8), y: thTextY, w: round2(partW - 2.5), text: 'DESIGNACAO / ATIVIDADE', size: thFontSizePt, weight: 'bold', align: 'left', color: tpl.tableHeaderText },
      { id: `tbl_hdr_who_c${colIdx}`, x: round2(colX + partW + 1.5), y: thTextY, w: round2(whoW - 2.5), text: 'RESPONSAVEL / APOIO', size: thFontSizePt, weight: 'bold', align: 'left', color: tpl.tableHeaderText }
    );
    if (showRoomCol) {
      texts.push({ id: `tbl_hdr_room_c${colIdx}`, x: round2(colX + partW + whoW + 1.5), y: thTextY, w: round2(roomW - 2.5), text: 'DATA / AMBIENTE', size: thFontSizePt, weight: 'bold', align: 'right', color: tpl.tableHeaderMetaText });
    }

    let curY = bodyTopY;
    let zebra = 0;
    for (let rIdx = 0; rIdx < colSlices[colIdx].length; rIdx++) {
      const row = colSlices[colIdx][rIdx];
      const h = row.kind === 'group' ? groupRowH : rowH;
      if (curY + h > bodyBottomY + 0.5) {
        if (row.kind === 'item') omittedItems++;
        continue;
      }

      if (row.kind === 'group') {
        const gy = round2(curY);
        const markerCol = tpl.groupMarkerColor;
        rects.push({ id: `grp_bg_c${colIdx}_r${rIdx}`, x: colX, y: gy, w: colW, h: groupRowH, fill: tpl.groupBg, stroke: tpl.groupBorder, strokeWidth: tpl.groupStyle === 'swiss_square' || tpl.groupStyle === 'heavy_anchor' ? 0.35 : 0.2 });
        let textInset = 3.2;
        if (tpl.groupStyle === 'swiss_square') {
          const sq = round2(Math.min(groupRowH - 1.6, 2.8 * sheetScale));
          rects.push({ id: `grp_sq_c${colIdx}_r${rIdx}`, x: round2(colX + 1.8), y: round2(gy + (groupRowH - sq) / 2), w: sq, h: sq, fill: markerCol, stroke: markerCol, strokeWidth: 0.1 });
          textInset = round2(3.2 + sq);
        } else if (tpl.groupStyle === 'champagne_rule') {
          rects.push({ id: `grp_bar_c${colIdx}_r${rIdx}`, x: colX, y: gy, w: 2.2, h: groupRowH, fill: markerCol, stroke: markerCol, strokeWidth: 0.1 });
          lines.push({ id: `grp_gold_line_c${colIdx}_r${rIdx}`, x1: colX, y1: round2(gy + groupRowH), x2: round2(colX + colW), y2: round2(gy + groupRowH), stroke: markerCol, strokeWidth: 0.4 });
          textInset = 3.8;
        } else if (tpl.groupStyle === 'heavy_anchor') {
          rects.push({ id: `grp_bar_c${colIdx}_r${rIdx}`, x: colX, y: gy, w: 3.0, h: groupRowH, fill: markerCol, stroke: markerCol, strokeWidth: 0.1 });
          lines.push({ id: `grp_btm_c${colIdx}_r${rIdx}`, x1: colX, y1: round2(gy + groupRowH), x2: round2(colX + colW), y2: round2(gy + groupRowH), stroke: '#000000', strokeWidth: 0.55 });
          textInset = 4.5;
        } else {
          rects.push({ id: `grp_bar_c${colIdx}_r${rIdx}`, x: colX, y: gy, w: tpl.groupStyle === 'cad_tag' ? 2.4 : 1.8, h: groupRowH, fill: markerCol, stroke: markerCol, strokeWidth: 0.1 });
          textInset = 3.4;
        }
        texts.push({ id: `grp_txt_c${colIdx}_r${rIdx}`, x: round2(colX + textInset), y: round2(gy + Math.max(0.5, (groupRowH - groupFontSizePt * 0.36) / 2)), w: round2(colW - textInset - 1.5), text: row.groupTitle, size: groupFontSizePt, weight: 'bold', align: 'left', color: tpl.groupTextColor });
        zebra = 0;
      } else {
        const it = row.item;
        const seq = row.itemIndex + 1;
        const ry = round2(curY);
        const rowFill = zebra % 2 === 0 ? tpl.rowBgEven : tpl.rowBgOdd;
        zebra++;
        renderedItems++;

        if (tpl.rowVerticalDivider === null) {
          if (rowFill !== tpl.pageBg) {
            rects.push({ id: `row_bg_${seq}`, x: colX, y: ry, w: colW, h: rowH, fill: rowFill, stroke: 'none', strokeWidth: 0 });
          }
          lines.push({ id: `row_rule_${seq}`, x1: colX, y1: round2(ry + rowH), x2: round2(colX + colW), y2: round2(ry + rowH), stroke: tpl.rowBorder, strokeWidth: 0.25 });
        } else {
          rects.push({ id: `row_bg_${seq}`, x: colX, y: ry, w: colW, h: rowH, fill: rowFill, stroke: tpl.rowBorder, strokeWidth: tpl.id === 'high_contrast_mural' ? 0.35 : 0.2 });
          lines.push({ id: `row_div1_${seq}`, x1: round2(colX + partW), y1: ry, x2: round2(colX + partW), y2: round2(ry + rowH), stroke: tpl.rowVerticalDivider, strokeWidth: 0.22 });
          if (showRoomCol) {
            lines.push({ id: `row_div2_${seq}`, x1: round2(colX + partW + whoW), y1: ry, x2: round2(colX + partW + whoW), y2: round2(ry + rowH), stroke: tpl.rowVerticalDivider, strokeWidth: 0.22 });
          }
        }
        const whoText = it.assistant ? `${it.assignee} / ${it.assistant}` : it.assignee;
        fields.push(
          { key: `slot_${seq}_part`, value: it.partTitle, x: round2(colX + 1.4), y: round2(ry + 0.3), w: round2(partW - 2.4), h: round2(rowH - 0.6), size: fontSizePt, weight: 'normal', align: 'left', color: tpl.partTextColor },
          { key: `slot_${seq}_assignee`, value: whoText, x: round2(colX + partW + 1.4), y: round2(ry + 0.3), w: round2(whoW - 2.4), h: round2(rowH - 0.6), size: fontSizePt, weight: 'bold', align: 'left', color: tpl.assigneeTextColor }
        );
        if (showRoomCol) {
          fields.push({
            key: `slot_${seq}_meta`,
            value: [it.date, it.room].filter(Boolean).join(' · '),
            x: round2(colX + partW + whoW + 1.0),
            y: round2(ry + 0.3),
            w: round2(roomW - 2.0),
            h: round2(rowH - 0.6),
            size: Number(Math.max(5.0, fontSizePt - 0.6).toFixed(1)),
            weight: 'normal',
            align: 'right',
            color: tpl.metaTextColor,
          });
        }
      }
      curY = round2(curY + h);
    }
  }

  const footerY = round2(pageH - margin - footerH + 1.0);
  lines.push({ id: 'board_footer_div', x1: margin, y1: round2(footerY - 1.2), x2: round2(margin + usableW), y2: round2(footerY - 1.2), stroke: tpl.footerLineColor, strokeWidth: tpl.id === 'swiss_grid' || tpl.id === 'high_contrast_mural' ? 0.55 : 0.3 });
  fields.push({
    key: 'board_footer',
    value: omittedItems > 0 ? `${state.footerNote} (+${omittedItems} excedentes)` : state.footerNote,
    x: margin,
    y: footerY,
    w: usableW,
    h: round2(Math.max(4.5, 5.5 * sheetScale)),
    size: Number(Math.max(5.5, Math.min(9.5, 6.8 * sheetScale * (state.fontScale || 1.0))).toFixed(1)),
    weight: 'normal',
    align: 'left',
    color: tpl.footerTextColor,
  });

  return {
    pageW,
    pageH,
    pageFormat: dims.format,
    pageBg: tpl.pageBg,
    colCount,
    rects,
    lines,
    texts,
    fields,
    renderedItems,
    omittedItems,
  };
}

export function buildBoardSdocYaml(input) {
  const state = normalizeBoardState(input);
  const geom = computeBoardLayout(state);
  const fmtName =
    geom.pageFormat === 'custom'
      ? `${Math.round(geom.pageW)}x${Math.round(geom.pageH)}mm`
      : BOARD_PAGE_FORMATS[geom.pageFormat].name;
  const metaPayload = {
    template: state.template,
    pageFormat: state.pageFormat,
    ...(state.widthMm ? { widthMm: state.widthMm } : {}),
    ...(state.heightMm ? { heightMm: state.heightMm } : {}),
    columns: state.columns,
    ...(state.accentColor ? { accentColor: state.accentColor } : {}),
    fontScale: state.fontScale,
    rows: state.assignments.map((a) => ({
      id: a.id,
      sessionLabel: a.sessionLabel || undefined,
      sectionLabel: a.sectionLabel || undefined,
      date: a.date || '',
      room: a.room || 'Auditório Principal',
    })),
  };
  const encodedMeta = Buffer.from(JSON.stringify(metaPayload), 'utf8').toString('base64');

  const out = [
    `# quadro-designacoes.sdoc.yaml — Quadro Geral de Designações (${fmtName} · ${BOARD_TEMPLATES[state.template].name})`,
    '# Editável pelo Sekundo App (/studio & /pdf-forms), Backend API (/api/v1/boards/*) ou MCP (@heisslab/sekundo-mcp).',
    `# sekundo-board-meta: ${encodedMeta}`,
    'sdoc: 1',
    `name: "${yamlSafe(state.title)} (${fmtName})"`,
    'page:',
    `  format: ${state.pageFormat}`,
    `  orientation: ${state.orientation}`,
    '  unit: mm',
  ];
  if (state.pageFormat === 'custom') {
    out.push(`  widthMm: ${geom.pageW}`, `  heightMm: ${geom.pageH}`);
  }
  if (geom.pageBg && geom.pageBg !== '#FFFFFF') {
    out.push(`  background: "${geom.pageBg}"`);
  }
  out.push('fonts:', '  body:', '    family: Helvetica', 'fields:');
  for (const f of geom.fields) {
    out.push(
      `  - { id: ${f.key}, from: grid, name: ${f.key}, page: 1, rect: [${f.x}, ${f.y}, ${f.w}, ${f.h}], bind: "input.${f.key}", size: ${f.size}, weight: ${f.weight}, align: ${f.align}, color: "${f.color}", fieldType: text, defaultValue: "${yamlSafe(f.value)}" }`
    );
  }
  out.push(
    'layers:',
    '  - id: estrutura_quadro',
    `    name: Estrutura Visual (${BOARD_TEMPLATES[state.template].name} · ${fmtName})`,
    '    locked: true',
    '    items:'
  );
  for (const r of geom.rects) {
    out.push(`      - { id: ${r.id}, type: rect, x: ${r.x}, y: ${r.y}, w: ${r.w}, h: ${r.h}, fill: "${r.fill || 'none'}", stroke: "${r.stroke || 'none'}", stroke_width: ${r.strokeWidth ?? 0.25} }`);
  }
  for (const l of geom.lines) {
    out.push(`      - { id: ${l.id}, type: line, x1: ${l.x1}, y1: ${l.y1}, x2: ${l.x2}, y2: ${l.y2}, stroke: "${l.stroke}", stroke_width: ${l.strokeWidth} }`);
  }
  out.push('  - id: cabecalhos_quadro', '    name: Cabecalhos e Grupos', '    items:');
  for (const t of geom.texts) {
    out.push(`      - { id: ${t.id}, type: text, x: ${t.x}, y: ${t.y}, w: ${t.w}, text: "${yamlSafe(t.text)}", size: ${t.size}, weight: ${t.weight}, align: ${t.align}, color: "${t.color}", max_lines: 1 }`);
  }
  out.push('');
  return { sdocYaml: out.join('\n'), state, geom };
}

export function inspectBoardSdocYaml(sdocYaml) {
  const src = String(sdocYaml || '');
  const oriMatch = src.match(/^\s*orientation:\s*(portrait|landscape)\s*$/m);
  const fmtMatch = src.match(/^\s*format:\s*(a4|a3|a5|letter|legal|tabloid|executive|custom)\s*$/m);
  const orientation = oriMatch ? oriMatch[1] : 'portrait';
  const fieldRe =
    /^\s*-\s*\{\s*id:\s*([A-Za-z0-9_]+)\s*,.*?defaultValue:\s*"((?:[^"\\]|\\.)*)"\s*\}\s*$/gm;

  const fieldMap = new Map();
  let m;
  while ((m = fieldRe.exec(src)) !== null) {
    fieldMap.set(m[1], m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
  }

  const slotNums = new Set();
  for (const k of fieldMap.keys()) {
    const sm = k.match(/^slot_(\d+)_(part|assignee|meta)$/);
    if (sm) slotNums.add(Number(sm[1]));
  }
  const sortedNums = Array.from(slotNums).sort((a, b) => a - b);

  let meta = {};
  const metaMatch = src.match(/^#\s*sekundo-board-meta:\s*([A-Za-z0-9+/=]+)\s*$/m);
  if (metaMatch) {
    try {
      const parsedMeta = JSON.parse(Buffer.from(metaMatch[1], 'base64').toString('utf8'));
      if (parsedMeta && typeof parsedMeta === 'object') meta = parsedMeta;
    } catch {
      // ignore malformed comment
    }
  }
  const metaRows = Array.isArray(meta.rows) ? meta.rows : [];

  const assignments = sortedNums.map((num, idx) => {
    const rawWho = fieldMap.get(`slot_${num}_assignee`) || '';
    const [assignee, ...rest] = rawWho.split('/').map((s) => s.trim()).filter(Boolean);
    const rawMeta = fieldMap.get(`slot_${num}_meta`) || '';
    const metaParts = rawMeta.split('·').map((s) => s.trim()).filter(Boolean);
    const savedRow = metaRows[num - 1] || metaRows[idx] || {};
    return {
      index: num,
      id: savedRow.id || `item_${num}`,
      sessionLabel: savedRow.sessionLabel || undefined,
      sectionLabel: savedRow.sectionLabel || undefined,
      partTitle: fieldMap.get(`slot_${num}_part`) || `Designação ${num}`,
      assignee: assignee || rawWho || 'A designar',
      assistant: rest.length > 0 ? rest.join(' / ') : undefined,
      date: metaParts[0] || savedRow.date || '',
      room: metaParts[1] || savedRow.room || 'Auditório Principal',
    };
  });

  return {
    title: fieldMap.get('board_title') || 'QUADRO DE DESIGNACOES',
    subtitle: fieldMap.get('board_subtitle') || '',
    periodLabel: fieldMap.get('board_period') || '',
    footerNote: fieldMap.get('board_footer') || '',
    template: resolveBoardTemplateId(meta.template),
    pageFormat: meta.pageFormat || (fmtMatch ? fmtMatch[1] : 'a4'),
    widthMm: typeof meta.widthMm === 'number' ? meta.widthMm : undefined,
    heightMm: typeof meta.heightMm === 'number' ? meta.heightMm : undefined,
    orientation,
    columns: meta.columns === 1 || meta.columns === 2 || meta.columns === 3 || meta.columns === 'auto' ? meta.columns : 'auto',
    accentColor: isValidHexColor(meta.accentColor) ? meta.accentColor : undefined,
    fontScale: typeof meta.fontScale === 'number' ? meta.fontScale : 1.0,
    fieldCount: fieldMap.size,
    assignments,
    sourceKind: 'sdoc_yaml',
  };
}

/**
 * Extracts lossless `sekundo-source.sdoc.yaml` and `sekundo-board.json` directly from ANY
 * Sekundo Smart PDF buffer (uncompressed OR FlateDecode compressed, zero external npm deps!).
 */
export function extractBoardFromPdfBuffer(pdfBuffer) {
  const buf = Buffer.isBuffer(pdfBuffer) ? pdfBuffer : Buffer.from(pdfBuffer);
  const latin = buf.toString('latin1');

  // Parse all indirect objects `N 0 obj ... endobj`
  const objMap = new Map();
  const objHeaderRe = /(\d+)\s+0\s+obj\b/g;
  let m;
  while ((m = objHeaderRe.exec(latin)) !== null) {
    const objNum = Number(m[1]);
    const bodyStart = m.index + m[0].length;
    const endIdx = latin.indexOf('endobj', bodyStart);
    if (endIdx < 0) continue;
    objMap.set(objNum, { start: bodyStart, end: endIdx, raw: latin.slice(bodyStart, endIdx) });
  }

  const readEmbeddedStreamByObjNum = (num) => {
    const entry = objMap.get(num);
    if (!entry) return null;
    const streamRel = entry.raw.indexOf('stream');
    if (streamRel < 0) return null;
    const dictPart = entry.raw.slice(0, streamRel);
    let dataStart = entry.start + streamRel + 6;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a || buf[dataStart] === 0x0d) dataStart += 1;

    // Honor explicit integer /Length when present (prevents premature endobj/endstream truncation)
    const lenMatch = dictPart.match(/\/Length\s+(\d+)\b/);
    let dataEnd;
    if (lenMatch) {
      const declaredLen = Number(lenMatch[1]);
      if (declaredLen < 0 || declaredLen > MAX_EMBEDDED_BYTES * 2 || dataStart + declaredLen > buf.length) {
        return null;
      }
      dataEnd = dataStart + declaredLen;
    } else {
      const endStreamRel = entry.raw.lastIndexOf('endstream');
      if (endStreamRel < 0) return null;
      dataEnd = entry.start + endStreamRel;
      if (dataEnd > dataStart && buf[dataEnd - 1] === 0x0a) dataEnd -= 1;
      if (dataEnd > dataStart && buf[dataEnd - 1] === 0x0d) dataEnd -= 1;
    }

    const rawSlice = buf.subarray(dataStart, dataEnd);
    if (rawSlice.length > MAX_EMBEDDED_BYTES * 2) return null;
    const isFlate = /\/Filter\s*(?:\[\s*)?\/FlateDecode\b/.test(dictPart);
    let decoded = rawSlice;
    if (isFlate) {
      try {
        decoded = zlib.inflateSync(rawSlice, { maxOutputLength: MAX_EMBEDDED_BYTES });
      } catch {
        return null;
      }
    }
    if (decoded.length > MAX_EMBEDDED_BYTES) return null;
    return decoded.toString('utf8');
  };

  let sdocYaml = null;
  let manifest = null;

  for (const [, entry] of objMap) {
    if (!entry.raw.includes('/Filespec')) continue;
    const nameMatch = entry.raw.match(/\/(?:UF|F)\s*\(([^)]+)\)/);
    const efMatch = entry.raw.match(/\/EF\s*<<[\s\S]*?\/(?:UF|F)\s+(\d+)\s+0\s+R/);
    if (!nameMatch || !efMatch) continue;
    const fName = nameMatch[1].replace(/\\\(/g, '(').replace(/\\\)/g, ')');
    const targetObj = Number(efMatch[1]);
    if (fName === SEKUNDO_SDOC_ATTACHMENT || fName.endsWith('.sdoc.yaml')) {
      const txt = readEmbeddedStreamByObjNum(targetObj);
      if (txt) sdocYaml = txt;
    } else if (fName === SEKUNDO_MANIFEST_ATTACHMENT) {
      const txt = readEmbeddedStreamByObjNum(targetObj);
      if (txt) {
        try {
          manifest = JSON.parse(txt);
        } catch {
          // ignore
        }
      }
    }
  }

  if (manifest && Array.isArray(manifest.assignments)) {
    const normalized = normalizeBoardState(manifest);
    return {
      ...normalized,
      fieldCount: normalized.assignments.length * 2 + 4,
      assignments: normalized.assignments.map((a, idx) => ({ index: idx + 1, ...a })),
      sourceKind: 'smart_pdf_embedded',
      sdocYaml: sdocYaml || buildBoardSdocYaml(normalized).sdocYaml,
    };
  }
  if (sdocYaml) {
    return {
      ...inspectBoardSdocYaml(sdocYaml),
      sourceKind: 'smart_pdf_embedded',
      sdocYaml,
    };
  }
  return null;
}

export function patchBoardState(currentState, patch = {}) {
  const next = normalizeBoardState(currentState);
  if (patch.title !== undefined) next.title = String(patch.title).trim();
  if (patch.subtitle !== undefined) next.subtitle = String(patch.subtitle).trim();
  if (patch.periodLabel !== undefined) next.periodLabel = String(patch.periodLabel).trim();
  if (patch.footerNote !== undefined) next.footerNote = String(patch.footerNote).trim();
  if (patch.template !== undefined) next.template = resolveBoardTemplateId(patch.template);
  if (patch.pageFormat !== undefined) next.pageFormat = String(patch.pageFormat).toLowerCase();
  if (patch.widthMm !== undefined) next.widthMm = Number(patch.widthMm);
  if (patch.heightMm !== undefined) next.heightMm = Number(patch.heightMm);
  if (patch.orientation === 'portrait' || patch.orientation === 'landscape') {
    next.orientation = patch.orientation;
  }
  if (patch.columns === 'auto' || patch.columns === 1 || patch.columns === 2 || patch.columns === 3) {
    next.columns = patch.columns;
  }
  if (patch.accentColor !== undefined) {
    next.accentColor = isValidHexColor(patch.accentColor) ? patch.accentColor.trim() : undefined;
  }
  if (typeof patch.fontScale === 'number' && Number.isFinite(patch.fontScale)) {
    next.fontScale = Math.max(0.75, Math.min(1.35, patch.fontScale));
  }

  let list = next.assignments.map((a) => ({ ...a }));

  if (Array.isArray(patch.updates)) {
    for (const upd of patch.updates) {
      if (!upd || typeof upd !== 'object') continue;
      let targetIdx = -1;
      if (typeof upd.index === 'number' && Number.isInteger(upd.index) && upd.index >= 1 && upd.index <= list.length) {
        targetIdx = upd.index - 1;
      } else if (upd.id) {
        targetIdx = list.findIndex((x) => x.id === String(upd.id));
      }
      if (targetIdx >= 0) {
        const cur = list[targetIdx];
        if (upd.partTitle !== undefined) cur.partTitle = String(upd.partTitle).trim();
        if (upd.assignee !== undefined) cur.assignee = String(upd.assignee).trim();
        if (upd.assistant !== undefined) cur.assistant = upd.assistant ? String(upd.assistant).trim() : undefined;
        if (upd.date !== undefined) cur.date = String(upd.date).trim();
        if (upd.room !== undefined) cur.room = String(upd.room).trim();
        if (upd.sectionLabel !== undefined) cur.sectionLabel = upd.sectionLabel ? String(upd.sectionLabel).trim() : undefined;
      }
    }
  }

  if (Array.isArray(patch.removeIndices) && patch.removeIndices.length > 0) {
    const removeSet = new Set(patch.removeIndices.map(Number));
    list = list.filter((_, idx) => !removeSet.has(idx + 1));
  }
  if (Array.isArray(patch.removeIds) && patch.removeIds.length > 0) {
    const removeIdSet = new Set(patch.removeIds.map(String));
    list = list.filter((x) => !removeIdSet.has(x.id));
  }

  if (Array.isArray(patch.add)) {
    for (const item of patch.add) {
      if (!item || typeof item !== 'object') continue;
      list.push({
        id: String(item.id || `item_${list.length + 1}`),
        sessionLabel: item.sessionLabel ? String(item.sessionLabel).trim() : undefined,
        sectionLabel: item.sectionLabel ? String(item.sectionLabel).trim() : undefined,
        partTitle: String(item.partTitle || `Designação ${list.length + 1}`).trim(),
        assignee: String(item.assignee || 'A designar').trim(),
        assistant: item.assistant ? String(item.assistant).trim() : undefined,
        date: item.date ? String(item.date).trim() : '',
        room: item.room ? String(item.room).trim() : 'Auditório Principal',
      });
    }
  }

  next.assignments = list;
  return buildBoardSdocYaml(next);
}

/**
 * Pure Zero-Dependency PDF 1.4 Single-Sheet Notice Board Smart Hybrid Generator.
 * Supports ALL 6 templates, ALL physical paper sizes (A3/A4/A5/Letter/Legal/Tabloid/Custom),
 * interactive AcroForm `/Tx` fields (`editable: true`), AND lossless `/EmbeddedFiles`
 * (`sekundo-source.sdoc.yaml` + `sekundo-board.json`) so ANY agent can inspect & edit the PDF!
 */
export function renderBoardToPdfBuffer(input, options = {}) {
  const editable = options.editable === true;
  const embedSource = options.embedSource !== false;
  const { sdocYaml, state, geom } = buildBoardSdocYaml(input);

  const pageWPt = mmToPt(geom.pageW);
  const pageHPt = mmToPt(geom.pageH);

  const ops = [];
  if (geom.pageBg && geom.pageBg !== '#FFFFFF') {
    ops.push('q', `${hexToPdfRgb(geom.pageBg)} rg`, `0 0 ${pageWPt} ${pageHPt} re f`, 'Q');
  }

  for (const r of geom.rects) {
    const x = mmToPt(r.x);
    const y = pdfYFromTopMm(r.y, r.h, geom.pageH);
    const w = mmToPt(r.w);
    const h = mmToPt(r.h);
    const hasFill = r.fill && r.fill !== 'none';
    const hasStroke = r.stroke && r.stroke !== 'none';
    if (!hasFill && !hasStroke) continue;
    ops.push('q');
    if (hasFill) ops.push(`${hexToPdfRgb(r.fill)} rg`);
    if (hasStroke) {
      ops.push(`${hexToPdfRgb(r.stroke)} RG`);
      ops.push(`${mmToPt(r.strokeWidth || 0.25)} w`);
    }
    ops.push(`${x} ${y} ${w} ${h} re ${hasFill && hasStroke ? 'B' : hasFill ? 'f' : 'S'}`);
    ops.push('Q');
  }

  for (const l of geom.lines) {
    const x1 = mmToPt(l.x1);
    const y1 = pdfYFromTopMm(l.y1, 0, geom.pageH);
    const x2 = mmToPt(l.x2);
    const y2 = pdfYFromTopMm(l.y2, 0, geom.pageH);
    ops.push('q');
    ops.push(`${hexToPdfRgb(l.stroke)} RG`);
    ops.push(`${mmToPt(l.strokeWidth || 0.25)} w`);
    ops.push(`${x1} ${y1} m ${x2} ${y2} l S`);
    ops.push('Q');
  }

  const emitTextOp = (t) => {
    const boxWPt = mmToPt(t.w);
    const isBold = t.weight === 'bold';
    const fitted = fitTextToBoxWidthPt(t.text, Number(t.size || 8), isBold, boxWPt);
    const safe = pdfEscapeString(fitted.text);
    if (!safe) return;
    const fontKey = isBold ? '/F2' : '/F1';
    const fontSize = fitted.fontSize;
    const boxXPt = mmToPt(t.x);
    let xPt = boxXPt;
    if (t.align === 'right') {
      xPt = Math.max(boxXPt, boxXPt + boxWPt - fitted.widthPt);
    } else if (t.align === 'center') {
      xPt = boxXPt + Math.max(0, (boxWPt - fitted.widthPt) / 2);
    }
    const baselineMm = (fontSize * 0.82) / PT_PER_MM;
    const yPt = pdfYFromTopMm(t.y + baselineMm, 0, geom.pageH);
    const clipH = mmToPt(t.h || Math.max(4.5, (fontSize * 1.45) / PT_PER_MM));
    const clipY = pdfYFromTopMm(t.y, t.h || Math.max(4.5, (fontSize * 1.45) / PT_PER_MM), geom.pageH);
    ops.push('q');
    ops.push(`${(boxXPt - 0.5).toFixed(2)} ${(clipY - 1).toFixed(2)} ${(boxWPt + 1).toFixed(2)} ${(clipH + 2).toFixed(2)} re W n`);
    ops.push('BT');
    ops.push(`${hexToPdfRgb(t.color)} rg`);
    ops.push(`${fontKey} ${fontSize} Tf`);
    ops.push(`1 0 0 1 ${xPt.toFixed(2)} ${yPt.toFixed(2)} Tm`);
    ops.push(`(${safe}) Tj`);
    ops.push('ET');
    ops.push('Q');
  };

  for (const t of geom.texts) {
    emitTextOp(t);
  }

  if (!editable) {
    for (const f of geom.fields) {
      const capHeightMm = (f.size * 0.72) / PT_PER_MM;
      const topPadMm = Math.max(0.2, (f.h - capHeightMm) / 2 - 0.15);
      emitTextOp({
        x: f.x,
        y: f.y + topPadMm,
        w: f.w,
        h: f.h,
        text: f.value,
        size: f.size,
        weight: f.weight,
        align: f.align,
        color: f.color,
      });
    }
  }

  const streamStr = ops.join('\n') + '\n';
  const streamBytes = Buffer.from(streamStr, 'latin1');

  // Objects can be Buffers (for raw UTF-8 embedded file streams) or latin1 strings
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };
  for (let i = 0; i < 6; i++) objects.push('');

  const annotIds = [];
  let acroFormObjId = null;

  if (editable) {
    for (const f of geom.fields) {
      const x1 = mmToPt(f.x);
      const y1 = pdfYFromTopMm(f.y, f.h, geom.pageH);
      const x2 = Number((x1 + mmToPt(f.w)).toFixed(2));
      const y2 = Number((y1 + mmToPt(f.h)).toFixed(2));
      const fontKey = f.weight === 'bold' ? '/F2' : '/F1';
      const qAlign = f.align === 'right' ? 2 : f.align === 'center' ? 1 : 0;
      const da = `${fontKey} ${f.size} Tf ${hexToPdfRgb(f.color)} rg`;
      const id = addObj(
        `<< /Type /Annot /Subtype /Widget /FT /Tx /P 3 0 R /T (${pdfEscapeString(f.key)}) /V (${pdfEscapeString(f.value)}) /DV (${pdfEscapeString(f.value)}) /Rect [${x1} ${y1} ${x2} ${y2}] /Q ${qAlign} /DA (${da}) /F 4 /BS << /W 0 >> >>`
      );
      annotIds.push(id);
    }

    const fieldRefs = annotIds.map((id) => `${id} 0 R`).join(' ');
    acroFormObjId = addObj(
      `<< /Fields [${fieldRefs}] /NeedAppearances true /DR << /Font << /F1 4 0 R /F2 5 0 R >> >> /DA (/F1 8 Tf 0.06 0.09 0.16 rg) >>`
    );
  }

  // Smart Hybrid PDF `/Names /EmbeddedFiles` (ZUGFeRD/Factur-X pattern — lossless agent re-editing!)
  let namesObjId = null;
  let smartEmbedded = false;
  if (embedSource) {
    const yamlBytes = Buffer.from(sdocYaml, 'utf8');
    const manifestJson = JSON.stringify({ schemaVersion: 'sekundo-board-v2', ...state }, null, 2);
    const manifestBytes = Buffer.from(manifestJson, 'utf8');

    if (yamlBytes.length <= MAX_EMBEDDED_BYTES && manifestBytes.length <= MAX_EMBEDDED_BYTES) {
      const yamlStreamId = addObj(
        Buffer.concat([
          Buffer.from(`<< /Type /EmbeddedFile /Subtype /text#2Fyaml /Length ${yamlBytes.length} >>\nstream\n`, 'latin1'),
          yamlBytes,
          Buffer.from('\nendstream', 'latin1'),
        ])
      );
      const yamlSpecId = addObj(
        `<< /Type /Filespec /F (${SEKUNDO_SDOC_ATTACHMENT}) /UF (${SEKUNDO_SDOC_ATTACHMENT}) /Desc (Sekundo Canonical SDOC YAML Source) /EF << /F ${yamlStreamId} 0 R /UF ${yamlStreamId} 0 R >> >>`
      );

      const manStreamId = addObj(
        Buffer.concat([
          Buffer.from(`<< /Type /EmbeddedFile /Subtype /application#2Fjson /Length ${manifestBytes.length} >>\nstream\n`, 'latin1'),
          manifestBytes,
          Buffer.from('\nendstream', 'latin1'),
        ])
      );
      const manSpecId = addObj(
        `<< /Type /Filespec /F (${SEKUNDO_MANIFEST_ATTACHMENT}) /UF (${SEKUNDO_MANIFEST_ATTACHMENT}) /Desc (Sekundo Structured Board Manifest) /EF << /F ${manStreamId} 0 R /UF ${manStreamId} 0 R >> >>`
      );

      const efTreeId = addObj(
        `<< /Names [(${SEKUNDO_MANIFEST_ATTACHMENT}) ${manSpecId} 0 R (${SEKUNDO_SDOC_ATTACHMENT}) ${yamlSpecId} 0 R] >>`
      );
      namesObjId = addObj(`<< /EmbeddedFiles ${efTreeId} 0 R >>`);
      smartEmbedded = true;
    }
  }

  const catalogEntries = ['/Type /Catalog', '/Pages 2 0 R'];
  if (acroFormObjId) catalogEntries.push(`/AcroForm ${acroFormObjId} 0 R`);
  if (namesObjId) catalogEntries.push(`/Names ${namesObjId} 0 R`);
  objects[0] = `<< ${catalogEntries.join(' ')} >>`;
  objects[1] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
  const annotsEntry = annotIds.length > 0 ? ` /Annots [${annotIds.map((id) => `${id} 0 R`).join(' ')}]` : '';
  objects[2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWPt} ${pageHPt}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R${annotsEntry} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objects[5] = `<< /Length ${streamBytes.length} >>\nstream\n${streamStr}endstream`;

  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const offsets = [0];
  let bytePos = chunks[0].length;

  for (let i = 0; i < objects.length; i++) {
    offsets.push(bytePos);
    const bodyBuf = Buffer.isBuffer(objects[i]) ? objects[i] : Buffer.from(objects[i], 'latin1');
    const entry = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`, 'latin1'),
      bodyBuf,
      Buffer.from('\nendobj\n', 'latin1'),
    ]);
    chunks.push(entry);
    bytePos += entry.length;
  }

  const xrefOffset = bytePos;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xref + trailer, 'latin1'));

  const pdfBuffer = Buffer.concat(chunks);
  return {
    pdfBuffer,
    sdocYaml,
    pageCount: 1,
    editable,
    smartEmbedded,
    template: state.template,
    pageFormat: geom.pageFormat,
    pageWidthMm: geom.pageW,
    pageHeightMm: geom.pageH,
    fieldCount: geom.fields.length,
    columnCount: geom.colCount,
    renderedItems: geom.renderedItems,
    omittedItems: geom.omittedItems,
    state,
  };
}
