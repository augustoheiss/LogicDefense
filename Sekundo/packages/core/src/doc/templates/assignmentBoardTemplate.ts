/**
 * Sekundo Document Engine — Multi-Sheet, Multi-Template Smart Notice Board PDF Engine
 * (`assignmentBoardTemplate.ts`)
 *
 * Generates publication-grade, 100% clean-room, single-sheet Notice Boards ("Quadro de Anúncios /
 * Quadro de Designações") across ALL physical paper formats (A3, A4, A5, Letter, Legal, Tabloid,
 * Executive, Custom mm) and 6 distinctive editorial templates — while remaining 100% lossless
 * editable for both humans and AI Agents:
 *
 *   1. Smart Hybrid PDF (`/EmbeddedFiles` ZUGFeRD pattern): embeds `sekundo-source.sdoc.yaml` +
 *      `sekundo-board.json` directly inside every generated PDF so any Agent or App can inspect,
 *      patch, restyle, or resize (A4 → A3/A5) an existing PDF without rebuilding from scratch.
 *   2. Native interactive AcroForm PDF (`editableAcroForm: true`) with live editable fields.
 *   3. Bidirectional Sekundo Studio (`/studio` YAML ⇄ mm Canvas) & `/pdf-forms` inline editor.
 *   4. Offline MCP (`@heisslab/sekundo-mcp`) & Stateless Backend API (`/api/v1/boards/*`).
 */

import type { FlatRegistry } from '../../skeleton/types';
import { extractStructuredSessions } from '../../schedule/whatsappFormatter';
import { PROGRAMACAO_UNIT_NAME } from '../../schedule/programacaoReuniaoSeed';
import { sanitizeForWinAnsiWithWarnings } from '../../pdf/unicodeFont';
import { inspectPDFForm } from '../../pdf/acroFormFiller';
import { parseSdocYaml } from '../schema';
import { solveLayout, measureTextWidthMm } from '../layoutSolver';
import { renderDisplayListToPdf, parseHexColorToRgb } from '../painters/pdfPainter';
import { attachSdocBundleToPdfDoc, extractSdocBundleFromPdf } from '../smartPdf';
import { mmToPt, toPdf, resolvePageDimensions, PAGE_FORMATS } from '../units';
import type { DisplayList, PageFormatId, PageOrientation } from '../types';

export type BoardTemplateId =
  | 'editorial_slate'
  | 'swiss_grid'
  | 'imperial_gold'
  | 'botanical_sage'
  | 'blueprint_cad'
  | 'high_contrast_mural';

export type BoardColumnsOption = 'auto' | 1 | 2 | 3;

export interface BoardTemplateSpec {
  id: BoardTemplateId;
  name: string;
  tagline: string;
  description: string;
  idealFormats: PageFormatId[];
  fontBoost: number;
  pageBg: string;
  outerFrame?: {
    color: string;
    widthMm: number;
    innerColor?: string;
    innerInsetMm?: number;
    cornerTicksColor?: string;
  };
  headerStyle: 'pillar' | 'swiss_rule' | 'imperial_crest' | 'botanical_split' | 'cad_cartouche' | 'mural_bold';
  headerBg: string;
  headerStroke: string;
  accent: string;
  accentSecondary: string;
  titleColor: string;
  subtitleColor: string;
  periodBg: string;
  periodBorder: string;
  periodColor: string;
  tableHeaderBg: string;
  tableHeaderText: string;
  tableHeaderMetaText: string;
  groupBg: string;
  groupBorder: string;
  groupMarkerColor: string;
  groupTextColor: string;
  groupStyle: 'left_bar' | 'swiss_square' | 'champagne_rule' | 'sage_pill' | 'cad_tag' | 'heavy_anchor';
  rowBgEven: string;
  rowBgOdd: string;
  rowBorder: string;
  rowVerticalDivider: string | null;
  partTextColor: string;
  assigneeTextColor: string;
  metaTextColor: string;
  footerLineColor: string;
  footerTextColor: string;
  swatches: {
    bg: string;
    header: string;
    accent: string;
    group: string;
    text: string;
  };
}

export const BOARD_TEMPLATES: Record<BoardTemplateId, BoardTemplateSpec> = {
  editorial_slate: {
    id: 'editorial_slate',
    name: 'Editorial Executivo',
    tagline: 'Arquitetura limpa para murais A4 & Carta',
    description:
      'Cabeçalho assimétrico em ardósia clara com pilar escuro, filete azul cobalto, selo de período destacado e leitura cristalina em 1–3 colunas.',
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
    swatches: {
      bg: '#FFFFFF',
      header: '#F1F5F9',
      accent: '#1D4ED8',
      group: '#E2E8F0',
      text: '#0F172A',
    },
  },

  swiss_grid: {
    id: 'swiss_grid',
    name: 'Suíço Internacional',
    tagline: 'Tipografia brutalista & grade vermelha (A3 / A4)',
    description:
      'Inspirado no design suíço clássico: barra superior carmesim, branco puro sem ruído visual, carimbo de período emoldurado e marcadores quadrados por seção.',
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
    swatches: {
      bg: '#FFFFFF',
      header: '#09090B',
      accent: '#DC2626',
      group: '#F4F4F5',
      text: '#09090B',
    },
  },

  imperial_gold: {
    id: 'imperial_gold',
    name: 'Cerimonial Marinho & Ouro',
    tagline: 'Moldura dupla em papel marfim para auditórios',
    description:
      'Elegância institucional com moldura dupla dourada, cabeçalho azul-marinho profundo com filete ouro antigo e fundo pergaminho suave.',
    idealFormats: ['a4', 'a3', 'letter'],
    fontBoost: 1.0,
    pageBg: '#FDFBF7',
    outerFrame: {
      color: '#B4832C',
      widthMm: 0.55,
      innerColor: '#D6C7A9',
      innerInsetMm: 1.3,
    },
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
    swatches: {
      bg: '#FDFBF7',
      header: '#0B1F3A',
      accent: '#B4832C',
      group: '#F3EBDC',
      text: '#0B1F3A',
    },
  },

  botanical_sage: {
    id: 'botanical_sage',
    name: 'Botânico Sálvia & Linho',
    tagline: 'Harmonia natural para quadros de madeira/cortiça',
    description:
      'Cabeçalho bipartido em verde-floresta profundo e placa de período em sálvia suave, fundo linho sereno e excelente conforto visual.',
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
    swatches: {
      bg: '#F7FAF8',
      header: '#14362B',
      accent: '#1F7A5C',
      group: '#E4EFE9',
      text: '#14362B',
    },
  },

  blueprint_cad: {
    id: 'blueprint_cad',
    name: 'Blueprint Técnico CAD',
    tagline: 'Prancha de engenharia com marcas de corte (A3 / Paisagem)',
    description:
      'DNA técnico do Sekundo: moldura de desenho técnico com cantoneiras de registro, carimbo CAD compartimentado e grade ciano de precisão.',
    idealFormats: ['a3', 'tabloid', 'a4'],
    fontBoost: 0.98,
    pageBg: '#F4F8FC',
    outerFrame: {
      color: '#0284C7',
      widthMm: 0.45,
      cornerTicksColor: '#0A2540',
    },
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
    swatches: {
      bg: '#F4F8FC',
      header: '#0A2540',
      accent: '#0284C7',
      group: '#DBEAFE',
      text: '#0A2540',
    },
  },

  high_contrast_mural: {
    id: 'high_contrast_mural',
    name: 'Alto Contraste Mural',
    tagline: 'Leitura a 2–3 metros & impressão laser P&B (A3 / A5)',
    description:
      'Tipografia ampliada (+16%), contraste máximo preto no branco, faixa âmbar de sinalização e bordas firmes para corredores, murais e cartões A5.',
    idealFormats: ['a3', 'a4', 'a5'],
    fontBoost: 1.16,
    pageBg: '#FFFFFF',
    outerFrame: {
      color: '#000000',
      widthMm: 0.75,
    },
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
    swatches: {
      bg: '#FFFFFF',
      header: '#000000',
      accent: '#D97706',
      group: '#E5E7EB',
      text: '#000000',
    },
  },
};

export const BOARD_TEMPLATE_LIST: BoardTemplateSpec[] = Object.values(BOARD_TEMPLATES);

export const BOARD_PAGE_FORMAT_OPTIONS: Array<{
  id: Exclude<PageFormatId, 'custom'>;
  name: string;
  label: string;
  widthMm: number;
  heightMm: number;
  badge: string;
}> = [
  { id: 'a4', name: 'A4', label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297, badge: 'Padrão' },
  { id: 'a3', name: 'A3', label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420, badge: 'Mural' },
  { id: 'a5', name: 'A5', label: 'A5 (148 × 210 mm)', widthMm: 148, heightMm: 210, badge: 'Bolso' },
  { id: 'letter', name: 'Letter', label: 'Carta (215.9 × 279.4 mm)', widthMm: 215.9, heightMm: 279.4, badge: 'US' },
  { id: 'legal', name: 'Legal', label: 'Ofício (215.9 × 355.6 mm)', widthMm: 215.9, heightMm: 355.6, badge: 'Longo' },
  { id: 'tabloid', name: 'Tabloid', label: 'Tabloid (279.4 × 431.8 mm)', widthMm: 279.4, heightMm: 431.8, badge: 'Poster' },
  { id: 'executive', name: 'Executive', label: 'Executive (184.2 × 266.7 mm)', widthMm: 184.15, heightMm: 266.7, badge: 'Compacto' },
];

export function resolveBoardTemplateId(raw?: string): BoardTemplateId {
  if (raw && raw in BOARD_TEMPLATES) {
    return raw as BoardTemplateId;
  }
  return 'editorial_slate';
}

export interface AssignmentBoardItem {
  id: string;
  key?: string;
  sessionLabel?: string;
  sessionDate?: string;
  sectionLabel?: string;
  sectionColor?: string;
  partTitle: string;
  assignee: string;
  assistant?: string;
  date?: string;
  durationMinutes?: number;
  room?: string;
  groupTag?: string;
}

export interface AssignmentBoardConfig {
  title?: string;
  subtitle?: string;
  periodLabel?: string;
  footerNote?: string;
  template?: BoardTemplateId;
  pageFormat?: PageFormatId;
  widthMm?: number;
  heightMm?: number;
  orientation?: PageOrientation;
  columns?: BoardColumnsOption;
  accentColor?: string;
  fontScale?: number;
  /** When true, exposes interactive `fields[]` in SDOC YAML so Studio QuickFill & AcroForm can edit every cell */
  includeEditableFields?: boolean;
  /** When true (default), embeds lossless `sekundo-source.sdoc.yaml` + `sekundo-board.json` in `/EmbeddedFiles` */
  embedSource?: boolean;
}

export interface ResolvedAssignmentBoardConfig {
  title: string;
  subtitle: string;
  periodLabel: string;
  footerNote: string;
  template: BoardTemplateId;
  pageFormat: PageFormatId;
  widthMm?: number;
  heightMm?: number;
  orientation: PageOrientation;
  columns: BoardColumnsOption;
  accentColor?: string;
  fontScale: number;
  includeEditableFields: boolean;
  embedSource: boolean;
}

export interface AssignmentBoardPdfResult {
  pdfBytes: Uint8Array;
  sdocYaml: string;
  displayList: DisplayList;
  pageCount: number;
  itemCount: number;
  renderedItemCount: number;
  editableFieldCount: number;
  columnCount: 1 | 2 | 3;
  editableAcroForm: boolean;
  template: BoardTemplateId;
  pageFormat: PageFormatId;
  pageWidthMm: number;
  pageHeightMm: number;
  smartEmbedded: boolean;
}

export interface InspectedBoardState {
  title: string;
  subtitle: string;
  periodLabel: string;
  footerNote: string;
  template: BoardTemplateId;
  pageFormat: PageFormatId;
  widthMm?: number;
  heightMm?: number;
  orientation: PageOrientation;
  columns: BoardColumnsOption;
  accentColor?: string;
  fontScale: number;
  fieldCount: number;
  assignments: Array<AssignmentBoardItem & { index: number }>;
  sourceKind?: 'smart_pdf_embedded' | 'sdoc_yaml' | 'acroform_fallback';
  sdocYaml?: string;
}

export interface BoardPatchInput {
  title?: string;
  subtitle?: string;
  periodLabel?: string;
  footerNote?: string;
  template?: BoardTemplateId;
  pageFormat?: PageFormatId;
  widthMm?: number;
  heightMm?: number;
  orientation?: PageOrientation;
  columns?: BoardColumnsOption;
  accentColor?: string;
  fontScale?: number;
  updates?: Array<Partial<AssignmentBoardItem> & { index?: number; id?: string }>;
  add?: Array<Partial<AssignmentBoardItem>>;
  removeIndices?: number[];
  removeIds?: string[];
}

interface BoardRowSpec {
  kind: 'group' | 'item';
  groupTitle?: string;
  groupMeta?: string;
  accentColor?: string;
  item?: AssignmentBoardItem;
  itemIndex?: number;
}

interface ComputedCellRect {
  key: string;
  label: string;
  value: string;
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  sizePt: number;
  weight: 'normal' | 'bold';
  align: 'left' | 'center' | 'right';
  colorHex: string;
}

interface ComputedBoardGeometry {
  pageW: number;
  pageH: number;
  pageFormat: PageFormatId;
  pageBg: string;
  margin: number;
  colCount: 1 | 2 | 3;
  colW: number;
  colGap: number;
  headerH: number;
  bodyTopY: number;
  bodyBottomY: number;
  rowH: number;
  groupRowH: number;
  fontSizePt: number;
  groupFontSizePt: number;
  staticRects: Array<{
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
  }>;
  staticLines: Array<{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    stroke: string;
    strokeWidth: number;
  }>;
  staticTexts: Array<{
    id: string;
    x: number;
    y: number;
    w: number;
    text: string;
    size: number;
    weight: 'normal' | 'bold';
    align: 'left' | 'center' | 'right';
    color: string;
  }>;
  editableCells: ComputedCellRect[];
  renderedItemCount: number;
  omittedItemCount: number;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function yamlSafeString(value: string): string {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .trim();
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const NodeBuffer = (globalThis as { Buffer?: { from: (data: Uint8Array) => { toString: (enc: string) => string } } }).Buffer;
  if (NodeBuffer && typeof NodeBuffer.from === 'function') {
    return NodeBuffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeUtf8Base64(b64: string): string {
  const NodeBuffer = (globalThis as { Buffer?: { from: (data: string, enc: string) => { toString: (enc: string) => string } } }).Buffer;
  if (NodeBuffer && typeof NodeBuffer.from === 'function') {
    return NodeBuffer.from(b64, 'base64').toString('utf8');
  }
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function formatBrDate(raw?: string): string {
  if (!raw) return '';
  const clean = raw.trim();
  const iso = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return clean;
}

function shortenSessionDate(sessionLabel?: string, sessionDate?: string): string {
  if (sessionDate) {
    const br = formatBrDate(sessionDate);
    if (br) return br;
  }
  if (!sessionLabel) return '';
  const pipeIdx = sessionLabel.indexOf('|');
  return (pipeIdx >= 0 ? sessionLabel.slice(0, pipeIdx) : sessionLabel).trim();
}

function isValidHexColor(hex?: string): boolean {
  return Boolean(hex && /^#[0-9a-fA-F]{6}$/.test(hex.trim()));
}

function fitTextToBoxMm(
  text: string,
  maxWidthMm: number,
  fontSizePt: number,
  weight: 'normal' | 'bold'
): { text: string; fontSizePt: number } {
  const safe = sanitizeForWinAnsiWithWarnings(text).text.trim();
  if (!safe || maxWidthMm <= 2) return { text: safe, fontSizePt };
  const usableW = Math.max(2, maxWidthMm - 0.6);
  let size = fontSizePt;
  if (measureTextWidthMm(safe, size, weight) <= usableW) {
    return { text: safe, fontSizePt: size };
  }
  const minSize = Number(Math.max(4.8, size * 0.78).toFixed(1));
  while (size > minSize && measureTextWidthMm(safe, size, weight) > usableW) {
    size = Number(Math.max(minSize, size - 0.3).toFixed(1));
  }
  if (measureTextWidthMm(safe, size, weight) <= usableW) {
    return { text: safe, fontSizePt: size };
  }
  const ellipsis = '...';
  let lo = 0;
  let hi = safe.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const cand = safe.slice(0, mid).trimEnd() + ellipsis;
    if (measureTextWidthMm(cand, size, weight) <= usableW) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const trimmed = lo > 0 ? safe.slice(0, lo).trimEnd() + ellipsis : safe.slice(0, 1);
  return { text: trimmed, fontSizePt: size };
}

/**
 * Extracts normalized `AssignmentBoardItem[]` from any `FlatRegistry`, preserving sessions,
 * thematic sections, chairpersons/openings, dates, durations, rooms, and paired assistants.
 */
export function extractAssignmentBoardItemsFromRegistry(
  registry: FlatRegistry,
  options?: { sessionKey?: string }
): AssignmentBoardItem[] {
  if (!Array.isArray(registry) || registry.length === 0) return [];

  const sessions = extractStructuredSessions(registry);
  if (sessions.length > 0) {
    const filteredSessions = options?.sessionKey
      ? sessions.filter((s) => s.key === options.sessionKey)
      : sessions;
    const targetSessions = filteredSessions.length > 0 ? filteredSessions : sessions;
    const items: AssignmentBoardItem[] = [];
    let counter = 0;

    for (const session of targetSessions) {
      const sDate = shortenSessionDate(session.label, session.sessionDate);
      if (session.chairPerson && session.chairPerson.trim()) {
        counter++;
        items.push({
          id: `item_${counter}`,
          key: `${session.key}-chair`,
          sessionLabel: session.label,
          sessionDate: sDate,
          sectionLabel: 'COORDENAÇÃO DA SESSÃO',
          sectionColor: '#1E293B',
          partTitle: 'Coordenação / Presidente',
          assignee: session.chairPerson.trim(),
          assistant: session.openingPrayer ? `Abertura: ${session.openingPrayer}` : undefined,
          date: sDate,
          room: 'Auditório Principal',
        });
      }

      for (const sec of session.sections) {
        for (const slot of sec.slots) {
          const meta = (slot.meta || {}) as Record<string, any>;
          const assignee = String(meta.assignedTo || slot.value || '').trim();
          const assistant = String(meta.assistantTo || meta.ajudante || '').trim() || undefined;
          const slotDate = formatBrDate(
            String(meta.date || meta.data || meta.sessionDate || session.sessionDate || '')
          );
          counter++;
          items.push({
            id: `item_${counter}`,
            key: slot.key,
            sessionLabel: session.label,
            sessionDate: sDate,
            sectionLabel: sec.label,
            sectionColor: sec.accentColor || '#334155',
            partTitle: slot.label || `Designação ${counter}`,
            assignee: assignee || 'A designar',
            assistant,
            date: slotDate || sDate,
            durationMinutes: typeof meta.durationMinutes === 'number' ? meta.durationMinutes : undefined,
            room: String(meta.room || meta.sala || 'Auditório Principal').trim(),
            groupTag: meta.groupTag ? String(meta.groupTag) : undefined,
          });
        }
      }

      if (session.closingPrayer && session.closingPrayer.trim()) {
        counter++;
        items.push({
          id: `item_${counter}`,
          key: `${session.key}-close`,
          sessionLabel: session.label,
          sessionDate: sDate,
          sectionLabel: 'ENCERRAMENTO',
          sectionColor: '#334155',
          partTitle: 'Síntese Final / Encerramento',
          assignee: session.closingPrayer.trim(),
          date: sDate,
          room: 'Auditório Principal',
        });
      }
    }

    if (items.length > 0) return items;
  }

  // Generic fallback for flat non-session registries
  return registry
    .filter((entry) => entry.type !== 'header' && entry.value && entry.value.trim().length > 0)
    .map((entry, idx) => {
      const meta = (entry.meta || {}) as Record<string, any>;
      return {
        id: `item_${idx + 1}`,
        key: entry.key,
        partTitle: entry.label || `Designação ${idx + 1}`,
        assignee: entry.value.trim(),
        assistant: String(meta.assistantTo || meta.ajudante || '').trim() || undefined,
        date: formatBrDate(String(meta.date || meta.data || meta.sessionDate || '')),
        durationMinutes: typeof meta.durationMinutes === 'number' ? meta.durationMinutes : undefined,
        room: String(meta.room || meta.sala || 'Auditório Principal').trim(),
        groupTag: meta.groupTag ? String(meta.groupTag) : undefined,
      };
    });
}

function resolveBoardConfig(
  items: AssignmentBoardItem[],
  config?: AssignmentBoardConfig
): ResolvedAssignmentBoardConfig {
  const uniqueDates = Array.from(
    new Set(items.map((it) => it.sessionDate || it.date || '').filter(Boolean))
  );
  const autoPeriod =
    uniqueDates.length === 0
      ? new Date().toLocaleDateString('pt-BR')
      : uniqueDates.length === 1
        ? uniqueDates[0]
        : `${uniqueDates[0]} a ${uniqueDates[uniqueDates.length - 1]}`;

  const rawFmt = config?.pageFormat || 'a4';
  const validFormat: PageFormatId =
    rawFmt === 'custom' || rawFmt in PAGE_FORMATS ? rawFmt : 'a4';
  const fmtUpper = validFormat === 'custom' ? 'Personalizado' : PAGE_FORMATS[validFormat].name;
  const template = resolveBoardTemplateId(config?.template);
  const cols =
    config?.columns === 1 || config?.columns === 2 || config?.columns === 3
      ? config.columns
      : 'auto';
  const fontScale =
    typeof config?.fontScale === 'number' && Number.isFinite(config.fontScale)
      ? Math.max(0.75, Math.min(1.35, config.fontScale))
      : 1.0;

  return {
    title: (config?.title || 'QUADRO DE DESIGNACOES').trim(),
    subtitle: (
      config?.subtitle || `${PROGRAMACAO_UNIT_NAME} — Folha Unica ${fmtUpper} para Quadro de Avisos`
    ).trim(),
    periodLabel: (config?.periodLabel || autoPeriod).trim(),
    footerNote: (
      config?.footerNote ||
      `Quadro Geral (${items.length} designacoes · ${fmtUpper}) — Smart PDF Editavel via Sekundo App, API & MCP`
    ).trim(),
    template,
    pageFormat: validFormat,
    widthMm: config?.widthMm,
    heightMm: config?.heightMm,
    orientation: config?.orientation === 'landscape' ? 'landscape' : 'portrait',
    columns: cols,
    accentColor: isValidHexColor(config?.accentColor) ? config!.accentColor!.trim() : undefined,
    fontScale,
    includeEditableFields: config?.includeEditableFields !== false,
    embedSource: config?.embedSource !== false,
  };
}

function buildVisualRows(items: AssignmentBoardItem[]): BoardRowSpec[] {
  const uniqueSessions = Array.from(new Set(items.map((i) => i.sessionLabel || '').filter(Boolean)));
  const multiSession = uniqueSessions.length > 1;
  const rows: BoardRowSpec[] = [];

  if (multiSession) {
    let lastSession = '';
    items.forEach((item, idx) => {
      const sLbl = item.sessionLabel || 'Programação Geral';
      if (sLbl !== lastSession) {
        lastSession = sLbl;
        rows.push({
          kind: 'group',
          groupTitle: sLbl,
          groupMeta: item.sessionDate || '',
          accentColor: '#1E293B',
        });
      }
      rows.push({ kind: 'item', item, itemIndex: idx });
    });
    return rows;
  }

  let lastSection = '';
  items.forEach((item, idx) => {
    const sec = item.sectionLabel || '';
    if (sec && sec !== lastSection) {
      lastSection = sec;
      rows.push({
        kind: 'group',
        groupTitle: sec,
        accentColor: item.sectionColor || '#1E293B',
      });
    }
    rows.push({ kind: 'item', item, itemIndex: idx });
  });

  return rows;
}

function splitRowsAcrossColumns(allRows: BoardRowSpec[], colCount: 1 | 2 | 3): BoardRowSpec[][] {
  if (colCount === 1) return [allRows];
  const totalUnits = allRows.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0);
  const slices: BoardRowSpec[][] = [];
  let cursor = 0;

  for (let c = 0; c < colCount; c++) {
    if (c === colCount - 1) {
      slices.push(allRows.slice(cursor));
      break;
    }
    const targetUnits = totalUnits / colCount;
    let acc = 0;
    let split = cursor;
    for (let i = cursor; i < allRows.length; i++) {
      acc += allRows[i].kind === 'group' ? 0.78 : 1;
      split = i + 1;
      if (acc >= targetUnits) break;
    }
    if (split > cursor + 1 && allRows[split - 1]?.kind === 'group') {
      split -= 1;
    }
    slices.push(allRows.slice(cursor, split));
    cursor = split;
  }

  return slices;
}

function computeBoardGeometry(
  items: AssignmentBoardItem[],
  config: ResolvedAssignmentBoardConfig
): ComputedBoardGeometry {
  const baseTpl = BOARD_TEMPLATES[config.template];
  const accent = config.accentColor || baseTpl.accent;
  const tpl: BoardTemplateSpec = config.accentColor
    ? {
        ...baseTpl,
        accent,
        groupMarkerColor: baseTpl.id === 'high_contrast_mural' ? baseTpl.groupMarkerColor : accent,
        periodBorder: accent,
      }
    : baseTpl;

  const dims = resolvePageDimensions({
    format: config.pageFormat,
    orientation: config.orientation,
    widthMm: config.widthMm,
    heightMm: config.heightMm,
  });
  const pageW = dims.widthMm;
  const pageH = dims.heightMm;
  const isLandscape = pageW > pageH;

  // Physical proportional scale relative to A4 (A5 ≈ 0.71, A4 = 1.0, A3 ≈ 1.41)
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

  const allRows = buildVisualRows(items);
  const effectiveRowUnits = allRows.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0);

  // Adaptive column selection scaled by physical sheet width (supports 1, 2, or 3 cols!)
  let colCount: 1 | 2 | 3;
  if (config.columns === 1 || config.columns === 2 || config.columns === 3) {
    colCount = config.columns;
  } else if (pageW >= 290 && effectiveRowUnits > 48) {
    colCount = 3;
  } else if (pageW >= 260) {
    colCount = effectiveRowUnits > 16 ? 2 : 1;
  } else if (pageW <= 165) {
    colCount = effectiveRowUnits > 22 ? 2 : 1;
  } else if (isLandscape) {
    colCount = effectiveRowUnits > 16 ? 2 : 1;
  } else {
    colCount = effectiveRowUnits > 26 ? 2 : 1;
  }

  const colGap = colCount === 1 ? 0 : round2(Math.max(3.0, (colCount === 3 ? 3.5 : 4.2) * sheetScale));
  const colW = round2((usableW - colGap * (colCount - 1)) / colCount);
  const colSlices = splitRowsAcrossColumns(allRows, colCount);

  const maxColUnits = Math.max(
    1,
    ...colSlices.map((slice) => slice.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0))
  );

  const minRowH = round2(Math.max(3.8, 4.3 * sheetScale));
  const maxRowH = round2((colCount === 1 ? 13.8 : colCount === 2 ? 9.4 : 7.6) * sheetScale);
  const idealRowH = availH / maxColUnits;
  const rowH = round2(Math.max(minRowH, Math.min(maxRowH, idealRowH)));
  const groupRowH = round2(Math.max(minRowH * 0.85, Math.min(maxRowH * 0.72, rowH * 0.74)));

  const combinedScale = tpl.fontBoost * config.fontScale;
  const rawBodyPt = Math.min(
    (colCount === 1 ? 10.4 : colCount === 2 ? 8.4 : 7.2) * sheetScale * combinedScale,
    rowH * 0.96 * combinedScale
  );
  const fontSizePt = Number(Math.max(5.2, Math.min(14.5, rawBodyPt)).toFixed(1));
  const groupFontSizePt = Number(Math.max(5.2, Math.min(13.0, fontSizePt * 0.92)).toFixed(1));
  const titleSizePt = Number(
    Math.max(8.5, Math.min(20, 12.2 * sheetScale * combinedScale)).toFixed(1)
  );
  const subtitleSizePt = Number(
    Math.max(6.0, Math.min(12.5, 7.6 * sheetScale * config.fontScale)).toFixed(1)
  );
  const periodSizePt = Number(
    Math.max(6.8, Math.min(14, 8.8 * sheetScale * combinedScale)).toFixed(1)
  );
  const thFontSizePt = Number(
    Math.max(5.2, Math.min(10.5, 6.6 * sheetScale * combinedScale)).toFixed(1)
  );

  const staticRects: ComputedBoardGeometry['staticRects'] = [];
  const staticLines: ComputedBoardGeometry['staticLines'] = [];
  const staticTexts: ComputedBoardGeometry['staticTexts'] = [];
  const editableCells: ComputedCellRect[] = [];

  // -------------------------------------------------------------------------
  // 1. Optional Architectural Outer Frame & Corner Registration Marks
  // -------------------------------------------------------------------------
  if (tpl.outerFrame) {
    const fM = baseMargin;
    const fW = round2(pageW - fM * 2);
    const fH = round2(pageH - fM * 2);
    staticRects.push({
      id: 'board_outer_frame',
      x: fM,
      y: fM,
      w: fW,
      h: fH,
      fill: 'none',
      stroke: tpl.outerFrame.color,
      strokeWidth: tpl.outerFrame.widthMm,
    });
    if (tpl.outerFrame.innerColor && tpl.outerFrame.innerInsetMm) {
      const ins = tpl.outerFrame.innerInsetMm;
      staticRects.push({
        id: 'board_inner_frame',
        x: round2(fM + ins),
        y: round2(fM + ins),
        w: round2(fW - ins * 2),
        h: round2(fH - ins * 2),
        fill: 'none',
        stroke: tpl.outerFrame.innerColor,
        strokeWidth: 0.25,
      });
    }
    if (tpl.outerFrame.cornerTicksColor) {
      const tick = round2(Math.max(3.5, 5.2 * sheetScale));
      const cCol = tpl.outerFrame.cornerTicksColor;
      const xL = fM;
      const xR = round2(fM + fW);
      const yT = fM;
      const yB = round2(fM + fH);
      staticLines.push(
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

  // -------------------------------------------------------------------------
  // 2. Distinctive Header Architecture per Template
  // -------------------------------------------------------------------------
  const periodBoxW = round2(Math.max(36 * sheetScale, usableW * 0.27));
  const periodBoxX = round2(margin + usableW - periodBoxW);

  if (tpl.headerStyle === 'swiss_rule') {
    const topBandH = round2(Math.max(1.8, 2.5 * sheetScale));
    staticRects.push({
      id: 'swiss_top_bar',
      x: margin,
      y: headerTopY,
      w: usableW,
      h: topBandH,
      fill: tpl.accent,
      stroke: tpl.accent,
      strokeWidth: 0.1,
    });
    staticLines.push({
      id: 'swiss_hdr_bottom',
      x1: margin,
      y1: round2(headerTopY + headerH),
      x2: round2(margin + usableW),
      y2: round2(headerTopY + headerH),
      stroke: tpl.accentSecondary,
      strokeWidth: 0.75,
    });
    const pPadY = round2(topBandH + 1.8);
    const pBoxH = round2(headerH - pPadY - 2.0);
    staticRects.push({
      id: 'swiss_period_stamp',
      x: periodBoxX,
      y: round2(headerTopY + pPadY),
      w: periodBoxW,
      h: pBoxH,
      fill: tpl.periodBg,
      stroke: tpl.periodBorder,
      strokeWidth: 0.65,
    });
    editableCells.push(
      {
        key: 'board_title',
        label: 'Título do Quadro',
        value: config.title,
        xMm: margin,
        yMm: round2(headerTopY + topBandH + 1.6),
        wMm: round2(usableW - periodBoxW - 4),
        hMm: round2(headerH * 0.44),
        sizePt: Number((titleSizePt * 1.08).toFixed(1)),
        weight: 'bold',
        align: 'left',
        colorHex: tpl.titleColor,
      },
      {
        key: 'board_subtitle',
        label: 'Unidade / Subtítulo',
        value: config.subtitle,
        xMm: margin,
        yMm: round2(headerTopY + topBandH + headerH * 0.48),
        wMm: round2(usableW - periodBoxW - 4),
        hMm: round2(headerH * 0.28),
        sizePt: subtitleSizePt,
        weight: 'normal',
        align: 'left',
        colorHex: tpl.subtitleColor,
      },
      {
        key: 'board_period',
        label: 'Período / Data',
        value: config.periodLabel,
        xMm: round2(periodBoxX + 2),
        yMm: round2(headerTopY + pPadY + Math.max(0.6, (pBoxH - 6.5 * sheetScale) / 2)),
        wMm: round2(periodBoxW - 4),
        hMm: round2(Math.min(pBoxH - 1, 7.2 * sheetScale)),
        sizePt: periodSizePt,
        weight: 'bold',
        align: 'center',
        colorHex: tpl.periodColor,
      }
    );
  } else if (tpl.headerStyle === 'imperial_crest') {
    staticRects.push({
      id: 'imperial_hdr_bg',
      x: margin,
      y: headerTopY,
      w: usableW,
      h: headerH,
      fill: tpl.headerBg,
      stroke: tpl.accent,
      strokeWidth: 0.45,
    });
    staticLines.push(
      {
        id: 'imperial_gold_top',
        x1: margin,
        y1: round2(headerTopY + 1.1),
        x2: round2(margin + usableW),
        y2: round2(headerTopY + 1.1),
        stroke: tpl.accentSecondary,
        strokeWidth: 0.45,
      },
      {
        id: 'imperial_gold_bottom',
        x1: margin,
        y1: round2(headerTopY + headerH),
        x2: round2(margin + usableW),
        y2: round2(headerTopY + headerH),
        stroke: tpl.accent,
        strokeWidth: 1.0,
      }
    );
    const badgeH = round2(headerH * 0.56);
    const badgeY = round2(headerTopY + (headerH - badgeH) / 2);
    staticRects.push({
      id: 'imperial_period_badge',
      x: round2(periodBoxX - 2.5),
      y: badgeY,
      w: periodBoxW,
      h: badgeH,
      fill: tpl.periodBg,
      stroke: tpl.periodBorder,
      strokeWidth: 0.4,
    });
    editableCells.push(
      {
        key: 'board_title',
        label: 'Título do Quadro',
        value: config.title,
        xMm: round2(margin + 4.5),
        yMm: round2(headerTopY + headerH * 0.17),
        wMm: round2(usableW - periodBoxW - 10),
        hMm: round2(headerH * 0.42),
        sizePt: titleSizePt,
        weight: 'bold',
        align: 'left',
        colorHex: tpl.titleColor,
      },
      {
        key: 'board_subtitle',
        label: 'Unidade / Subtítulo',
        value: config.subtitle,
        xMm: round2(margin + 4.5),
        yMm: round2(headerTopY + headerH * 0.6),
        wMm: round2(usableW - periodBoxW - 10),
        hMm: round2(headerH * 0.28),
        sizePt: subtitleSizePt,
        weight: 'normal',
        align: 'left',
        colorHex: tpl.subtitleColor,
      },
      {
        key: 'board_period',
        label: 'Período / Data',
        value: config.periodLabel,
        xMm: round2(periodBoxX - 0.5),
        yMm: round2(badgeY + Math.max(0.6, (badgeH - 6.2 * sheetScale) / 2)),
        wMm: round2(periodBoxW - 4),
        hMm: round2(Math.min(badgeH - 1, 6.8 * sheetScale)),
        sizePt: periodSizePt,
        weight: 'bold',
        align: 'center',
        colorHex: tpl.periodColor,
      }
    );
  } else if (tpl.headerStyle === 'botanical_split') {
    const gap = round2(2.6 * sheetScale);
    const leftW = round2(usableW - periodBoxW - gap);
    staticRects.push(
      {
        id: 'botanical_left_card',
        x: margin,
        y: headerTopY,
        w: leftW,
        h: headerH,
        fill: tpl.headerBg,
        stroke: tpl.headerBg,
        strokeWidth: 0.2,
      },
      {
        id: 'botanical_right_plaque',
        x: round2(margin + leftW + gap),
        y: headerTopY,
        w: periodBoxW,
        h: headerH,
        fill: tpl.periodBg,
        stroke: tpl.periodBorder,
        strokeWidth: 0.45,
      },
      {
        id: 'botanical_right_accent',
        x: round2(margin + leftW + gap),
        y: headerTopY,
        w: 1.8,
        h: headerH,
        fill: tpl.accent,
        stroke: tpl.accent,
        strokeWidth: 0.1,
      }
    );
    staticTexts.push({
      id: 'botanical_period_kicker',
      x: round2(margin + leftW + gap + 3.5),
      y: round2(headerTopY + 2.0 * sheetScale),
      w: round2(periodBoxW - 5.5),
      text: 'PERIODO',
      size: Number(Math.max(5.2, 5.8 * sheetScale).toFixed(1)),
      weight: 'bold',
      align: 'left',
      color: tpl.accent,
    });
    editableCells.push(
      {
        key: 'board_title',
        label: 'Título do Quadro',
        value: config.title,
        xMm: round2(margin + 4.2),
        yMm: round2(headerTopY + headerH * 0.15),
        wMm: round2(leftW - 7),
        hMm: round2(headerH * 0.42),
        sizePt: titleSizePt,
        weight: 'bold',
        align: 'left',
        colorHex: tpl.titleColor,
      },
      {
        key: 'board_subtitle',
        label: 'Unidade / Subtítulo',
        value: config.subtitle,
        xMm: round2(margin + 4.2),
        yMm: round2(headerTopY + headerH * 0.59),
        wMm: round2(leftW - 7),
        hMm: round2(headerH * 0.3),
        sizePt: subtitleSizePt,
        weight: 'normal',
        align: 'left',
        colorHex: tpl.subtitleColor,
      },
      {
        key: 'board_period',
        label: 'Período / Data',
        value: config.periodLabel,
        xMm: round2(margin + leftW + gap + 3.5),
        yMm: round2(headerTopY + headerH * 0.44),
        wMm: round2(periodBoxW - 5.5),
        hMm: round2(headerH * 0.42),
        sizePt: periodSizePt,
        weight: 'bold',
        align: 'left',
        colorHex: tpl.periodColor,
      }
    );
  } else if (tpl.headerStyle === 'cad_cartouche') {
    const leftW = round2(usableW - periodBoxW);
    staticRects.push(
      {
        id: 'cad_hdr_main',
        x: margin,
        y: headerTopY,
        w: leftW,
        h: headerH,
        fill: tpl.headerBg,
        stroke: tpl.headerStroke,
        strokeWidth: 0.45,
      },
      {
        id: 'cad_hdr_period',
        x: round2(margin + leftW),
        y: headerTopY,
        w: periodBoxW,
        h: headerH,
        fill: tpl.periodBg,
        stroke: tpl.headerStroke,
        strokeWidth: 0.45,
      },
      {
        id: 'cad_hdr_top_strip',
        x: margin,
        y: headerTopY,
        w: usableW,
        h: round2(3.6 * sheetScale),
        fill: tpl.accentSecondary,
        stroke: tpl.accentSecondary,
        strokeWidth: 0.1,
      }
    );
    const fmtTag =
      config.pageFormat === 'custom'
        ? `${Math.round(pageW)}x${Math.round(pageH)}mm`
        : PAGE_FORMATS[config.pageFormat].name;
    staticTexts.push(
      {
        id: 'cad_spec_left',
        x: round2(margin + 2.5),
        y: round2(headerTopY + 1.15 * sheetScale),
        w: round2(leftW - 5),
        text: `SEKUNDO CAD SPEC // FOLHA ${fmtTag.toUpperCase()} ${isLandscape ? 'PAISAGEM' : 'RETRATO'}`,
        size: Number(Math.max(4.8, 5.4 * sheetScale).toFixed(1)),
        weight: 'bold',
        align: 'left',
        color: '#BAE6FD',
      },
      {
        id: 'cad_spec_right',
        x: round2(margin + leftW + 2),
        y: round2(headerTopY + 1.15 * sheetScale),
        w: round2(periodBoxW - 4),
        text: 'PERIODO / CICLO',
        size: Number(Math.max(4.8, 5.4 * sheetScale).toFixed(1)),
        weight: 'bold',
        align: 'right',
        color: '#7DD3FC',
      }
    );
    const innerTop = round2(headerTopY + 3.6 * sheetScale);
    const innerH = round2(headerH - 3.6 * sheetScale);
    editableCells.push(
      {
        key: 'board_title',
        label: 'Título do Quadro',
        value: config.title,
        xMm: round2(margin + 3.2),
        yMm: round2(innerTop + innerH * 0.1),
        wMm: round2(leftW - 6),
        hMm: round2(innerH * 0.48),
        sizePt: titleSizePt,
        weight: 'bold',
        align: 'left',
        colorHex: tpl.titleColor,
      },
      {
        key: 'board_subtitle',
        label: 'Unidade / Subtítulo',
        value: config.subtitle,
        xMm: round2(margin + 3.2),
        yMm: round2(innerTop + innerH * 0.58),
        wMm: round2(leftW - 6),
        hMm: round2(innerH * 0.34),
        sizePt: subtitleSizePt,
        weight: 'normal',
        align: 'left',
        colorHex: tpl.subtitleColor,
      },
      {
        key: 'board_period',
        label: 'Período / Data',
        value: config.periodLabel,
        xMm: round2(margin + leftW + 2.5),
        yMm: round2(innerTop + Math.max(0.8, (innerH - 7 * sheetScale) / 2)),
        wMm: round2(periodBoxW - 5),
        hMm: round2(Math.min(innerH - 1.5, 7.5 * sheetScale)),
        sizePt: periodSizePt,
        weight: 'bold',
        align: 'center',
        colorHex: tpl.periodColor,
      }
    );
  } else if (tpl.headerStyle === 'mural_bold') {
    const stripeH = round2(Math.max(1.8, 2.3 * sheetScale));
    staticRects.push(
      {
        id: 'mural_hdr_bg',
        x: margin,
        y: headerTopY,
        w: usableW,
        h: round2(headerH - stripeH),
        fill: tpl.headerBg,
        stroke: tpl.headerBg,
        strokeWidth: 0.2,
      },
      {
        id: 'mural_hdr_stripe',
        x: margin,
        y: round2(headerTopY + headerH - stripeH),
        w: usableW,
        h: stripeH,
        fill: tpl.accent,
        stroke: tpl.accent,
        strokeWidth: 0.1,
      }
    );
    const badgeH = round2((headerH - stripeH) * 0.62);
    const badgeY = round2(headerTopY + (headerH - stripeH - badgeH) / 2);
    staticRects.push({
      id: 'mural_period_box',
      x: round2(periodBoxX - 2),
      y: badgeY,
      w: periodBoxW,
      h: badgeH,
      fill: tpl.periodBg,
      stroke: tpl.periodBorder,
      strokeWidth: 0.6,
    });
    editableCells.push(
      {
        key: 'board_title',
        label: 'Título do Quadro',
        value: config.title,
        xMm: round2(margin + 4),
        yMm: round2(headerTopY + (headerH - stripeH) * 0.12),
        wMm: round2(usableW - periodBoxW - 8),
        hMm: round2((headerH - stripeH) * 0.48),
        sizePt: titleSizePt,
        weight: 'bold',
        align: 'left',
        colorHex: tpl.titleColor,
      },
      {
        key: 'board_subtitle',
        label: 'Unidade / Subtítulo',
        value: config.subtitle,
        xMm: round2(margin + 4),
        yMm: round2(headerTopY + (headerH - stripeH) * 0.62),
        wMm: round2(usableW - periodBoxW - 8),
        hMm: round2((headerH - stripeH) * 0.3),
        sizePt: subtitleSizePt,
        weight: 'normal',
        align: 'left',
        colorHex: tpl.subtitleColor,
      },
      {
        key: 'board_period',
        label: 'Período / Data',
        value: config.periodLabel,
        xMm: round2(periodBoxX),
        yMm: round2(badgeY + Math.max(0.6, (badgeH - 7 * sheetScale) / 2)),
        wMm: round2(periodBoxW - 4),
        hMm: round2(Math.min(badgeH - 1, 7.5 * sheetScale)),
        sizePt: periodSizePt,
        weight: 'bold',
        align: 'center',
        colorHex: tpl.periodColor,
      }
    );
  } else {
    // Default: editorial_slate ('pillar')
    staticRects.push(
      {
        id: 'board_hdr_bg',
        x: margin,
        y: headerTopY,
        w: usableW,
        h: headerH,
        fill: tpl.headerBg,
        stroke: tpl.headerStroke,
        strokeWidth: 0.35,
      },
      {
        id: 'board_hdr_left_bar',
        x: margin,
        y: headerTopY,
        w: round2(Math.max(2.0, 2.4 * sheetScale)),
        h: headerH,
        fill: tpl.accentSecondary,
        stroke: tpl.accentSecondary,
        strokeWidth: 0.1,
      }
    );
    staticLines.push({
      id: 'board_hdr_accent',
      x1: margin,
      y1: round2(headerTopY + headerH),
      x2: round2(margin + usableW),
      y2: round2(headerTopY + headerH),
      stroke: tpl.accent,
      strokeWidth: 0.9,
    });
    const badgeH = round2(headerH * 0.54);
    const badgeY = round2(headerTopY + (headerH - badgeH) / 2);
    staticRects.push({
      id: 'board_period_pill',
      x: round2(periodBoxX - 2.2),
      y: badgeY,
      w: periodBoxW,
      h: badgeH,
      fill: tpl.periodBg,
      stroke: tpl.periodBorder,
      strokeWidth: 0.35,
    });
    editableCells.push(
      {
        key: 'board_title',
        label: 'Título do Quadro',
        value: config.title,
        xMm: round2(margin + 4.8 * sheetScale),
        yMm: round2(headerTopY + headerH * 0.14),
        wMm: round2(usableW - periodBoxW - 9 * sheetScale),
        hMm: round2(headerH * 0.42),
        sizePt: titleSizePt,
        weight: 'bold',
        align: 'left',
        colorHex: tpl.titleColor,
      },
      {
        key: 'board_subtitle',
        label: 'Unidade / Subtítulo',
        value: config.subtitle,
        xMm: round2(margin + 4.8 * sheetScale),
        yMm: round2(headerTopY + headerH * 0.58),
        wMm: round2(usableW - periodBoxW - 9 * sheetScale),
        hMm: round2(headerH * 0.3),
        sizePt: subtitleSizePt,
        weight: 'normal',
        align: 'left',
        colorHex: tpl.subtitleColor,
      },
      {
        key: 'board_period',
        label: 'Período / Data',
        value: config.periodLabel,
        xMm: round2(periodBoxX - 0.5),
        yMm: round2(badgeY + Math.max(0.5, (badgeH - 6.2 * sheetScale) / 2)),
        wMm: round2(periodBoxW - 3.4),
        hMm: round2(Math.min(badgeH - 1, 6.8 * sheetScale)),
        sizePt: periodSizePt,
        weight: 'bold',
        align: 'center',
        colorHex: tpl.periodColor,
      }
    );
  }

  // -------------------------------------------------------------------------
  // 3. Column Tables, Distinct Group Banners & Editable Assignment Rows
  // -------------------------------------------------------------------------
  const showRoomCol = colCount === 1 || (colCount === 2 && colW >= 180);
  const partRatio = showRoomCol ? 0.43 : 0.52;
  const whoRatio = showRoomCol ? 0.33 : 0.48;
  const roomRatio = showRoomCol ? 0.24 : 0;

  let renderedItemCount = 0;
  let omittedItemCount = 0;

  for (let colIdx = 0; colIdx < colCount; colIdx++) {
    const colX = round2(margin + colIdx * (colW + colGap));
    const thY = round2(headerTopY + headerH + headerBodyGap);
    const partW = round2(colW * partRatio);
    const whoW = round2(colW * whoRatio);
    const roomW = round2(colW * roomRatio);

    staticRects.push({
      id: `tbl_hdr_bg_c${colIdx}`,
      x: colX,
      y: thY,
      w: colW,
      h: tableHeaderH,
      fill: tpl.tableHeaderBg,
      stroke: tpl.tableHeaderBg,
      strokeWidth: 0.2,
    });
    if (tpl.headerStyle === 'cad_cartouche') {
      staticLines.push({
        id: `tbl_hdr_cad_line_c${colIdx}`,
        x1: colX,
        y1: round2(thY + tableHeaderH),
        x2: round2(colX + colW),
        y2: round2(thY + tableHeaderH),
        stroke: tpl.accent,
        strokeWidth: 0.6,
      });
    }
    const thTextY = round2(thY + Math.max(0.8, (tableHeaderH - (thFontSizePt * 0.9) / (72 / 25.4)) / 2));
    staticTexts.push(
      {
        id: `tbl_hdr_part_c${colIdx}`,
        x: round2(colX + 1.8),
        y: thTextY,
        w: round2(partW - 2.5),
        text: 'DESIGNACAO / ATIVIDADE',
        size: thFontSizePt,
        weight: 'bold',
        align: 'left',
        color: tpl.tableHeaderText,
      },
      {
        id: `tbl_hdr_who_c${colIdx}`,
        x: round2(colX + partW + 1.5),
        y: thTextY,
        w: round2(whoW - 2.5),
        text: 'RESPONSAVEL / APOIO',
        size: thFontSizePt,
        weight: 'bold',
        align: 'left',
        color: tpl.tableHeaderText,
      }
    );
    if (showRoomCol) {
      staticTexts.push({
        id: `tbl_hdr_room_c${colIdx}`,
        x: round2(colX + partW + whoW + 1.5),
        y: thTextY,
        w: round2(roomW - 2.5),
        text: 'DATA / AMBIENTE',
        size: thFontSizePt,
        weight: 'bold',
        align: 'right',
        color: tpl.tableHeaderMetaText,
      });
    }

    let curY = bodyTopY;
    let zebraCounter = 0;

    for (let rIdx = 0; rIdx < colSlices[colIdx].length; rIdx++) {
      const row = colSlices[colIdx][rIdx];
      const h = row.kind === 'group' ? groupRowH : rowH;

      if (curY + h > bodyBottomY + 0.5) {
        if (row.kind === 'item') omittedItemCount++;
        continue;
      }

      if (row.kind === 'group') {
        const gy = round2(curY);
        const markerCol = tpl.groupMarkerColor;
        staticRects.push({
          id: `grp_bg_c${colIdx}_r${rIdx}`,
          x: colX,
          y: gy,
          w: colW,
          h: groupRowH,
          fill: tpl.groupBg,
          stroke: tpl.groupBorder,
          strokeWidth: tpl.groupStyle === 'swiss_square' || tpl.groupStyle === 'heavy_anchor' ? 0.35 : 0.2,
        });

        let textInset = 3.2;
        if (tpl.groupStyle === 'swiss_square') {
          const sq = round2(Math.min(groupRowH - 1.6, 2.8 * sheetScale));
          staticRects.push({
            id: `grp_sq_c${colIdx}_r${rIdx}`,
            x: round2(colX + 1.8),
            y: round2(gy + (groupRowH - sq) / 2),
            w: sq,
            h: sq,
            fill: markerCol,
            stroke: markerCol,
            strokeWidth: 0.1,
          });
          textInset = round2(3.2 + sq);
        } else if (tpl.groupStyle === 'champagne_rule') {
          staticRects.push({
            id: `grp_bar_c${colIdx}_r${rIdx}`,
            x: colX,
            y: gy,
            w: 2.2,
            h: groupRowH,
            fill: markerCol,
            stroke: markerCol,
            strokeWidth: 0.1,
          });
          staticLines.push({
            id: `grp_gold_line_c${colIdx}_r${rIdx}`,
            x1: colX,
            y1: round2(gy + groupRowH),
            x2: round2(colX + colW),
            y2: round2(gy + groupRowH),
            stroke: markerCol,
            strokeWidth: 0.4,
          });
          textInset = 3.8;
        } else if (tpl.groupStyle === 'heavy_anchor') {
          staticRects.push({
            id: `grp_bar_c${colIdx}_r${rIdx}`,
            x: colX,
            y: gy,
            w: 3.0,
            h: groupRowH,
            fill: markerCol,
            stroke: markerCol,
            strokeWidth: 0.1,
          });
          staticLines.push({
            id: `grp_btm_c${colIdx}_r${rIdx}`,
            x1: colX,
            y1: round2(gy + groupRowH),
            x2: round2(colX + colW),
            y2: round2(gy + groupRowH),
            stroke: '#000000',
            strokeWidth: 0.55,
          });
          textInset = 4.5;
        } else {
          staticRects.push({
            id: `grp_bar_c${colIdx}_r${rIdx}`,
            x: colX,
            y: gy,
            w: tpl.groupStyle === 'cad_tag' ? 2.4 : 1.8,
            h: groupRowH,
            fill: markerCol,
            stroke: markerCol,
            strokeWidth: 0.1,
          });
          textInset = 3.4;
        }

        staticTexts.push({
          id: `grp_txt_c${colIdx}_r${rIdx}`,
          x: round2(colX + textInset),
          y: round2(gy + Math.max(0.5, (groupRowH - groupFontSizePt * 0.36) / 2)),
          w: round2(colW - textInset - 1.5),
          text: row.groupTitle || '',
          size: groupFontSizePt,
          weight: 'bold',
          align: 'left',
          color: tpl.groupTextColor,
        });
        zebraCounter = 0;
      } else if (row.item) {
        const it = row.item;
        const seq = (row.itemIndex ?? renderedItemCount) + 1;
        const ry = round2(curY);
        const rowFill = zebraCounter % 2 === 0 ? tpl.rowBgEven : tpl.rowBgOdd;
        zebraCounter++;
        renderedItemCount++;

        if (tpl.rowVerticalDivider === null) {
          // Swiss minimalist horizontal-rule only rows
          if (rowFill !== tpl.pageBg) {
            staticRects.push({
              id: `row_bg_${seq}`,
              x: colX,
              y: ry,
              w: colW,
              h: rowH,
              fill: rowFill,
              stroke: 'none',
              strokeWidth: 0,
            });
          }
          staticLines.push({
            id: `row_rule_${seq}`,
            x1: colX,
            y1: round2(ry + rowH),
            x2: round2(colX + colW),
            y2: round2(ry + rowH),
            stroke: tpl.rowBorder,
            strokeWidth: 0.25,
          });
        } else {
          staticRects.push({
            id: `row_bg_${seq}`,
            x: colX,
            y: ry,
            w: colW,
            h: rowH,
            fill: rowFill,
            stroke: tpl.rowBorder,
            strokeWidth: tpl.id === 'high_contrast_mural' ? 0.35 : 0.2,
          });
          staticLines.push({
            id: `row_div1_${seq}`,
            x1: round2(colX + partW),
            y1: ry,
            x2: round2(colX + partW),
            y2: round2(ry + rowH),
            stroke: tpl.rowVerticalDivider,
            strokeWidth: 0.22,
          });
          if (showRoomCol) {
            staticLines.push({
              id: `row_div2_${seq}`,
              x1: round2(colX + partW + whoW),
              y1: ry,
              x2: round2(colX + partW + whoW),
              y2: round2(ry + rowH),
              stroke: tpl.rowVerticalDivider,
              strokeWidth: 0.22,
            });
          }
        }

        const partText = it.durationMinutes
          ? `${it.partTitle} (${it.durationMinutes}m)`
          : it.partTitle;
        const whoText = it.assistant
          ? `${it.assignee} / ${it.assistant}`
          : it.assignee;
        const metaRightText = [it.date, it.room].filter(Boolean).join(' · ');

        editableCells.push(
          {
            key: `slot_${seq}_part`,
            label: `Parte #${seq}`,
            value: partText,
            xMm: round2(colX + 1.4),
            yMm: round2(ry + 0.3),
            wMm: round2(partW - 2.4),
            hMm: round2(rowH - 0.6),
            sizePt: fontSizePt,
            weight: 'normal',
            align: 'left',
            colorHex: tpl.partTextColor,
          },
          {
            key: `slot_${seq}_assignee`,
            label: `Responsável #${seq}`,
            value: whoText,
            xMm: round2(colX + partW + 1.4),
            yMm: round2(ry + 0.3),
            wMm: round2(whoW - 2.4),
            hMm: round2(rowH - 0.6),
            sizePt: fontSizePt,
            weight: 'bold',
            align: 'left',
            colorHex: tpl.assigneeTextColor,
          }
        );

        if (showRoomCol) {
          editableCells.push({
            key: `slot_${seq}_meta`,
            label: `Data/Ambiente #${seq}`,
            value: metaRightText,
            xMm: round2(colX + partW + whoW + 1.0),
            yMm: round2(ry + 0.3),
            wMm: round2(roomW - 2.0),
            hMm: round2(rowH - 0.6),
            sizePt: Number(Math.max(5.0, fontSizePt - 0.6).toFixed(1)),
            weight: 'normal',
            align: 'right',
            colorHex: tpl.metaTextColor,
          });
        }
      }

      curY = round2(curY + h);
    }
  }

  // -------------------------------------------------------------------------
  // 4. Footer Bar
  // -------------------------------------------------------------------------
  const footerY = round2(pageH - margin - footerH + 1.0);
  staticLines.push({
    id: 'board_footer_div',
    x1: margin,
    y1: round2(footerY - 1.2),
    x2: round2(margin + usableW),
    y2: round2(footerY - 1.2),
    stroke: tpl.footerLineColor,
    strokeWidth: tpl.id === 'swiss_grid' || tpl.id === 'high_contrast_mural' ? 0.55 : 0.3,
  });

  const effectiveFooter =
    omittedItemCount > 0
      ? `${config.footerNote} (+${omittedItemCount} designacoes excedentes)`
      : config.footerNote;

  editableCells.push({
    key: 'board_footer',
    label: 'Rodapé / Aviso do Quadro',
    value: effectiveFooter,
    xMm: margin,
    yMm: footerY,
    wMm: usableW,
    hMm: round2(Math.max(4.5, 5.5 * sheetScale)),
    sizePt: Number(Math.max(5.5, Math.min(9.5, 6.8 * sheetScale * config.fontScale)).toFixed(1)),
    weight: 'normal',
    align: 'left',
    colorHex: tpl.footerTextColor,
  });

  return {
    pageW,
    pageH,
    pageFormat: dims.format,
    pageBg: tpl.pageBg,
    margin,
    colCount,
    colW,
    colGap,
    headerH,
    bodyTopY,
    bodyBottomY,
    rowH,
    groupRowH,
    fontSizePt,
    groupFontSizePt,
    staticRects,
    staticLines,
    staticTexts,
    editableCells,
    renderedItemCount,
    omittedItemCount,
  };
}

function buildBoardManifestPayload(
  items: AssignmentBoardItem[],
  resolved: ResolvedAssignmentBoardConfig
): Record<string, unknown> {
  return {
    schemaVersion: 'sekundo-board-v2',
    title: resolved.title,
    subtitle: resolved.subtitle,
    periodLabel: resolved.periodLabel,
    footerNote: resolved.footerNote,
    template: resolved.template,
    pageFormat: resolved.pageFormat,
    ...(resolved.widthMm ? { widthMm: resolved.widthMm } : {}),
    ...(resolved.heightMm ? { heightMm: resolved.heightMm } : {}),
    orientation: resolved.orientation,
    columns: resolved.columns,
    ...(resolved.accentColor ? { accentColor: resolved.accentColor } : {}),
    fontScale: resolved.fontScale,
    assignments: items.map((a, idx) => ({
      id: a.id || `item_${idx + 1}`,
      sessionLabel: a.sessionLabel || undefined,
      sessionDate: a.sessionDate || undefined,
      sectionLabel: a.sectionLabel || undefined,
      sectionColor: a.sectionColor || undefined,
      partTitle: a.partTitle,
      assignee: a.assignee,
      assistant: a.assistant || undefined,
      date: a.date || '',
      durationMinutes: a.durationMinutes,
      room: a.room || 'Auditório Principal',
      groupTag: a.groupTag || undefined,
    })),
  };
}

/**
 * Generates a single-sheet `.sdoc.yaml` Notice Board document (`quadro-designacoes.sdoc.yaml`)
 * supporting all 6 visual templates and all physical paper formats (A3, A4, A5, Letter, Legal, Tabloid, Custom).
 */
export function buildAssignmentBoardSdocYaml(
  itemsOrRegistry: AssignmentBoardItem[] | FlatRegistry,
  config?: AssignmentBoardConfig
): string {
  const items: AssignmentBoardItem[] =
    Array.isArray(itemsOrRegistry) &&
    itemsOrRegistry.length > 0 &&
    'partTitle' in itemsOrRegistry[0]
      ? (itemsOrRegistry as AssignmentBoardItem[])
      : extractAssignmentBoardItemsFromRegistry(itemsOrRegistry as FlatRegistry);

  const resolved = resolveBoardConfig(items, config);
  const geom = computeBoardGeometry(items, resolved);
  return serializeComputedBoardToSdocYaml(items, resolved, geom);
}

/**
 * Inspects a Sekundo Notice Board `.sdoc.yaml` string and extracts its full structured header,
 * visual template, page format, and assignment list losslessly.
 */
export function inspectAssignmentBoardSdocYaml(sdocYaml: string): InspectedBoardState {
  const src = String(sdocYaml || '');
  const oriMatch = src.match(/^\s*orientation:\s*(portrait|landscape)\s*$/m);
  const fmtMatch = src.match(/^\s*format:\s*(a4|a3|a5|letter|legal|tabloid|executive|custom)\s*$/m);

  const fieldRe =
    /^\s*-\s*\{\s*id:\s*([A-Za-z0-9_]+)\s*,.*?defaultValue:\s*"((?:[^"\\]|\\.)*)"\s*\}\s*$/gm;
  const fieldMap = new Map<string, string>();
  let m: RegExpExecArray | null;
  while ((m = fieldRe.exec(src)) !== null) {
    fieldMap.set(m[1], m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
  }

  let meta: Record<string, any> = {};
  const metaMatch = src.match(/^#\s*sekundo-board-meta:\s*([A-Za-z0-9+/=]+)\s*$/m);
  if (metaMatch) {
    try {
      const parsed = JSON.parse(decodeUtf8Base64(metaMatch[1]));
      if (parsed && typeof parsed === 'object') meta = parsed;
    } catch {
      // fallback to fields only
    }
  }

  const slotNums = new Set<number>();
  for (const k of fieldMap.keys()) {
    const sm = k.match(/^slot_(\d+)_(part|assignee|meta)$/);
    if (sm) slotNums.add(Number(sm[1]));
  }
  const sortedNums = Array.from(slotNums).sort((a, b) => a - b);
  const metaRows = Array.isArray(meta.rows) ? meta.rows : [];

  const assignments = sortedNums.map((num, idx) => {
    const rawWho = fieldMap.get(`slot_${num}_assignee`) || '';
    const [assignee, ...rest] = rawWho
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    const rawMeta = fieldMap.get(`slot_${num}_meta`) || '';
    const metaParts = rawMeta
      .split('·')
      .map((s) => s.trim())
      .filter(Boolean);
    const savedRow = metaRows[num - 1] || metaRows[idx] || {};
    return {
      index: num,
      id: savedRow.id || `item_${num}`,
      sessionLabel: savedRow.sessionLabel || undefined,
      sectionLabel: savedRow.sectionLabel || undefined,
      sectionColor: savedRow.sectionColor || undefined,
      partTitle: fieldMap.get(`slot_${num}_part`) || `Designação ${num}`,
      assignee: assignee || rawWho || 'A designar',
      assistant: rest.length > 0 ? rest.join(' / ') : undefined,
      date: metaParts[0] || savedRow.date || '',
      room: metaParts[1] || savedRow.room || 'Auditório Principal',
      groupTag: savedRow.groupTag || undefined,
    };
  });

  const orientation: PageOrientation =
    oriMatch && oriMatch[1] === 'landscape' ? 'landscape' : 'portrait';
  const pageFormat: PageFormatId =
    (meta.pageFormat as PageFormatId) || (fmtMatch?.[1] as PageFormatId) || 'a4';

  return {
    title: fieldMap.get('board_title') || 'QUADRO DE DESIGNACOES',
    subtitle: fieldMap.get('board_subtitle') || '',
    periodLabel: fieldMap.get('board_period') || '',
    footerNote: fieldMap.get('board_footer') || '',
    template: resolveBoardTemplateId(meta.template),
    pageFormat,
    widthMm: typeof meta.widthMm === 'number' ? meta.widthMm : undefined,
    heightMm: typeof meta.heightMm === 'number' ? meta.heightMm : undefined,
    orientation,
    columns:
      meta.columns === 1 || meta.columns === 2 || meta.columns === 3 || meta.columns === 'auto'
        ? meta.columns
        : 'auto',
    accentColor: isValidHexColor(meta.accentColor) ? meta.accentColor : undefined,
    fontScale: typeof meta.fontScale === 'number' ? meta.fontScale : 1.0,
    fieldCount: fieldMap.size,
    assignments,
    sourceKind: 'sdoc_yaml',
    sdocYaml: src,
  };
}

/**
 * Inspects ANY Sekundo Notice Board PDF binary — first checking lossless Smart Hybrid PDF
 * `/EmbeddedFiles` (`sekundo-source.sdoc.yaml` / `sekundo-board.json`), and falling back
 * to native AcroForm fields if it's an older AcroForm-only PDF!
 */
export async function inspectAssignmentBoardPdf(
  pdfBytes: Uint8Array
): Promise<InspectedBoardState | null> {
  const embedded = await extractSdocBundleFromPdf(pdfBytes);
  if (embedded.found) {
    if (embedded.manifest && Array.isArray((embedded.manifest as any).assignments)) {
      const man = embedded.manifest as Record<string, any>;
      const list = (man.assignments as any[]).map((a, idx) => ({
        index: idx + 1,
        id: String(a.id || `item_${idx + 1}`),
        sessionLabel: a.sessionLabel ? String(a.sessionLabel) : undefined,
        sessionDate: a.sessionDate ? String(a.sessionDate) : undefined,
        sectionLabel: a.sectionLabel ? String(a.sectionLabel) : undefined,
        sectionColor: a.sectionColor ? String(a.sectionColor) : undefined,
        partTitle: String(a.partTitle || `Designação ${idx + 1}`),
        assignee: String(a.assignee || 'A designar'),
        assistant: a.assistant ? String(a.assistant) : undefined,
        date: a.date ? String(a.date) : '',
        durationMinutes: typeof a.durationMinutes === 'number' ? a.durationMinutes : undefined,
        room: a.room ? String(a.room) : 'Auditório Principal',
        groupTag: a.groupTag ? String(a.groupTag) : undefined,
      }));
      return {
        title: String(man.title || 'QUADRO DE DESIGNACOES'),
        subtitle: String(man.subtitle || ''),
        periodLabel: String(man.periodLabel || ''),
        footerNote: String(man.footerNote || ''),
        template: resolveBoardTemplateId(man.template),
        pageFormat: (man.pageFormat as PageFormatId) || 'a4',
        widthMm: typeof man.widthMm === 'number' ? man.widthMm : undefined,
        heightMm: typeof man.heightMm === 'number' ? man.heightMm : undefined,
        orientation: man.orientation === 'landscape' ? 'landscape' : 'portrait',
        columns:
          man.columns === 1 || man.columns === 2 || man.columns === 3 || man.columns === 'auto'
            ? man.columns
            : 'auto',
        accentColor: isValidHexColor(man.accentColor) ? man.accentColor : undefined,
        fontScale: typeof man.fontScale === 'number' ? man.fontScale : 1.0,
        fieldCount: list.length * 2 + 4,
        assignments: list,
        sourceKind: 'smart_pdf_embedded',
        sdocYaml: embedded.sdocYaml || undefined,
      };
    }
    if (embedded.sdocYaml) {
      return {
        ...inspectAssignmentBoardSdocYaml(embedded.sdocYaml),
        sourceKind: 'smart_pdf_embedded',
      };
    }
  }

  // Fallback: inspect native AcroForm fields directly
  try {
    const fields = await inspectPDFForm(pdfBytes);
    if (fields.length === 0) return null;
    const fMap = new Map<string, string>();
    for (const f of fields) {
      fMap.set(f.fieldName, String(f.defaultValue ?? ''));
    }
    const slotNums = new Set<number>();
    for (const k of fMap.keys()) {
      const sm = k.match(/^slot_(\d+)_(part|assignee|meta)$/);
      if (sm) slotNums.add(Number(sm[1]));
    }
    const sorted = Array.from(slotNums).sort((a, b) => a - b);
    if (sorted.length === 0 && !fMap.has('board_title')) return null;

    const assignments = sorted.map((num) => {
      const rawWho = fMap.get(`slot_${num}_assignee`) || '';
      const [assignee, ...rest] = rawWho
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      const rawMeta = fMap.get(`slot_${num}_meta`) || '';
      const metaParts = rawMeta
        .split('·')
        .map((s) => s.trim())
        .filter(Boolean);
      return {
        index: num,
        id: `item_${num}`,
        partTitle: fMap.get(`slot_${num}_part`) || `Designação ${num}`,
        assignee: assignee || rawWho || 'A designar',
        assistant: rest.length > 0 ? rest.join(' / ') : undefined,
        date: metaParts[0] || '',
        room: metaParts[1] || 'Auditório Principal',
      };
    });

    return {
      title: fMap.get('board_title') || 'QUADRO DE DESIGNACOES',
      subtitle: fMap.get('board_subtitle') || '',
      periodLabel: fMap.get('board_period') || '',
      footerNote: fMap.get('board_footer') || '',
      template: 'editorial_slate',
      pageFormat: 'a4',
      orientation: 'portrait',
      columns: 'auto',
      fontScale: 1.0,
      fieldCount: fields.length,
      assignments,
      sourceKind: 'acroform_fallback',
    };
  } catch {
    return null;
  }
}

/**
 * Applies structured patches (template, sheet size, headers, slot updates/additions/removals)
 * to an inspected board state and regenerates the `.sdoc.yaml` deterministically.
 */
export function patchAssignmentBoardState(
  currentState: InspectedBoardState,
  patch: BoardPatchInput
): { sdocYaml: string; config: ResolvedAssignmentBoardConfig; assignments: AssignmentBoardItem[] } {
  let list: AssignmentBoardItem[] = currentState.assignments.map((a) => ({ ...a }));

  if (Array.isArray(patch.updates)) {
    for (const upd of patch.updates) {
      if (!upd || typeof upd !== 'object') continue;
      let targetIdx = -1;
      if (
        typeof upd.index === 'number' &&
        Number.isInteger(upd.index) &&
        upd.index >= 1 &&
        upd.index <= list.length
      ) {
        targetIdx = upd.index - 1;
      } else if (upd.id) {
        targetIdx = list.findIndex((x) => x.id === String(upd.id));
      }
      if (targetIdx >= 0) {
        list[targetIdx] = {
          ...list[targetIdx],
          ...(upd.partTitle !== undefined ? { partTitle: String(upd.partTitle).trim() } : {}),
          ...(upd.assignee !== undefined ? { assignee: String(upd.assignee).trim() } : {}),
          ...(upd.assistant !== undefined
            ? { assistant: upd.assistant ? String(upd.assistant).trim() : undefined }
            : {}),
          ...(upd.date !== undefined ? { date: String(upd.date).trim() } : {}),
          ...(upd.room !== undefined ? { room: String(upd.room).trim() } : {}),
          ...(upd.sectionLabel !== undefined
            ? { sectionLabel: upd.sectionLabel ? String(upd.sectionLabel).trim() : undefined }
            : {}),
        };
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

  const nextConfig = resolveBoardConfig(list, {
    title: patch.title ?? currentState.title,
    subtitle: patch.subtitle ?? currentState.subtitle,
    periodLabel: patch.periodLabel ?? currentState.periodLabel,
    footerNote: patch.footerNote ?? currentState.footerNote,
    template: patch.template ?? currentState.template,
    pageFormat: patch.pageFormat ?? currentState.pageFormat,
    widthMm: patch.widthMm ?? currentState.widthMm,
    heightMm: patch.heightMm ?? currentState.heightMm,
    orientation: patch.orientation ?? currentState.orientation,
    columns: patch.columns ?? currentState.columns,
    accentColor: patch.accentColor ?? currentState.accentColor,
    fontScale: patch.fontScale ?? currentState.fontScale,
  });

  const geom = computeBoardGeometry(list, nextConfig);
  const sdocYaml = serializeComputedBoardToSdocYaml(list, nextConfig, geom);
  return { sdocYaml, config: nextConfig, assignments: list };
}

/**
 * Compiles a single-sheet Notice Board PDF across ANY template & paper format — either:
 * - `editableAcroForm: false` (default): crisp print-ready flattened 1-page vector Smart PDF
 * - `editableAcroForm: true`: 1-page vector Smart PDF with REAL interactive AcroForm text fields
 *   on EVERY header and assignment cell.
 * In BOTH modes (when `embedSource !== false`), embeds lossless `sekundo-source.sdoc.yaml` +
 * `sekundo-board.json` in `/EmbeddedFiles` so AI agents can inspect & patch the PDF directly!
 */
export async function generateAssignmentBoardPdf(
  itemsOrRegistry: AssignmentBoardItem[] | FlatRegistry,
  options?: AssignmentBoardConfig & { editableAcroForm?: boolean }
): Promise<AssignmentBoardPdfResult> {
  const items: AssignmentBoardItem[] =
    Array.isArray(itemsOrRegistry) &&
    itemsOrRegistry.length > 0 &&
    'partTitle' in itemsOrRegistry[0]
      ? (itemsOrRegistry as AssignmentBoardItem[])
      : extractAssignmentBoardItemsFromRegistry(itemsOrRegistry as FlatRegistry);

  const resolved = resolveBoardConfig(items, {
    ...options,
    includeEditableFields: options?.includeEditableFields ?? true,
  });
  const geom = computeBoardGeometry(items, resolved);
  const sdocYaml = serializeComputedBoardToSdocYaml(items, resolved, geom);
  const manifest = buildBoardManifestPayload(items, resolved);

  const { doc, issues } = parseSdocYaml(sdocYaml);
  if (!doc) {
    throw new Error(`Falha ao compilar Quadro SDOC: ${issues.map((i) => i.message).join('; ')}`);
  }

  const displayList = solveLayout(doc, []);

  if (!options?.editableAcroForm) {
    const pdfBytes = await renderDisplayListToPdf(displayList, {
      embedSource: resolved.embedSource ? { sdocYaml, manifest } : undefined,
    });
    return {
      pdfBytes,
      sdocYaml,
      displayList,
      pageCount: displayList.pages.length,
      itemCount: items.length,
      renderedItemCount: geom.renderedItemCount,
      editableFieldCount: geom.editableCells.length,
      columnCount: geom.colCount,
      editableAcroForm: false,
      template: resolved.template,
      pageFormat: geom.pageFormat,
      pageWidthMm: geom.pageW,
      pageHeightMm: geom.pageH,
      smartEmbedded: resolved.embedSource,
    };
  }

  // Native interactive AcroForm Smart PDF
  const { PDFDocument, StandardFonts, rgb, TextAlignment } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  pdfDoc.setTitle(`${resolved.title} (Editável)`);
  pdfDoc.setCreator('Sekundo Document Studio & MCP');
  pdfDoc.setProducer('Sekundo Smart Notice Board Engine v2');
  pdfDoc.setKeywords([
    'sekundo:smart-pdf=v2',
    `template=${resolved.template}`,
    `format=${geom.pageFormat}`,
  ]);

  const pageW = mmToPt(geom.pageW);
  const pageH = mmToPt(geom.pageH);
  const page = pdfDoc.addPage([pageW, pageH]);

  const toRgb = (hex?: string, fb = { r: 0.08, g: 0.08, b: 0.1 }) => {
    const p = parseHexColorToRgb(hex) || fb;
    return rgb(p.r, p.g, p.b);
  };

  if (geom.pageBg && geom.pageBg !== '#FFFFFF') {
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
      color: toRgb(geom.pageBg),
    });
  }

  for (const r of geom.staticRects) {
    const { xPt, yPt } = toPdf(r.x, r.y, geom.pageH, r.h);
    const drawOpts: Record<string, any> = {
      x: xPt,
      y: yPt,
      width: mmToPt(r.w),
      height: mmToPt(r.h),
    };
    if (r.fill && r.fill !== 'none') drawOpts.color = toRgb(r.fill);
    if (r.stroke && r.stroke !== 'none') {
      drawOpts.borderColor = toRgb(r.stroke);
      drawOpts.borderWidth = mmToPt(r.strokeWidth ?? 0.25);
    }
    page.drawRectangle(drawOpts);
  }

  for (const l of geom.staticLines) {
    const s = toPdf(l.x1, l.y1, geom.pageH, 0);
    const e = toPdf(l.x2, l.y2, geom.pageH, 0);
    page.drawLine({
      start: { x: s.xPt, y: s.yPt },
      end: { x: e.xPt, y: e.yPt },
      thickness: mmToPt(l.strokeWidth),
      color: toRgb(l.stroke),
    });
  }

  for (const t of geom.staticTexts) {
    const fitted = fitTextToBoxMm(t.text, t.w, t.size, t.weight);
    if (!fitted.text) continue;
    const font = t.weight === 'bold' ? fontBold : fontRegular;
    const baselineMm = (fitted.fontSizePt * 0.82) / (72 / 25.4);
    const { yPt } = toPdf(t.x, t.y + baselineMm, geom.pageH, 0);
    let xPt = mmToPt(t.x);
    const txtW = font.widthOfTextAtSize(fitted.text, fitted.fontSizePt);
    const boxW = mmToPt(t.w);
    if (t.align === 'center') xPt += Math.max(0, (boxW - txtW) / 2);
    else if (t.align === 'right') xPt += Math.max(0, boxW - txtW);
    page.drawText(fitted.text, {
      x: xPt,
      y: yPt,
      size: fitted.fontSizePt,
      font,
      color: toRgb(t.color),
    });
  }

  const form = pdfDoc.getForm();
  for (const cell of geom.editableCells) {
    const tf = form.createTextField(cell.key);
    const safeVal = sanitizeForWinAnsiWithWarnings(cell.value).text.trim();
    if (cell.align === 'right') tf.setAlignment(TextAlignment.Right);
    else if (cell.align === 'center') tf.setAlignment(TextAlignment.Center);
    else tf.setAlignment(TextAlignment.Left);

    const { xPt, yPt } = toPdf(cell.xMm, cell.yMm, geom.pageH, cell.hMm);
    tf.addToPage(page, {
      x: xPt,
      y: yPt,
      width: mmToPt(cell.wMm),
      height: mmToPt(cell.hMm),
      font: cell.weight === 'bold' ? fontBold : fontRegular,
      textColor: toRgb(cell.colorHex),
      borderWidth: 0,
    });
    tf.setFontSize(Math.max(5.2, Math.min(18, cell.sizePt)));
    tf.setText(safeVal);
  }

  let smartEmbedded = false;
  if (resolved.embedSource) {
    smartEmbedded = await attachSdocBundleToPdfDoc(pdfDoc, { sdocYaml, manifest });
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  return {
    pdfBytes,
    sdocYaml,
    displayList,
    pageCount: 1,
    itemCount: items.length,
    renderedItemCount: geom.renderedItemCount,
    editableFieldCount: geom.editableCells.length,
    columnCount: geom.colCount,
    editableAcroForm: true,
    template: resolved.template,
    pageFormat: geom.pageFormat,
    pageWidthMm: geom.pageW,
    pageHeightMm: geom.pageH,
    smartEmbedded,
  };
}

function serializeComputedBoardToSdocYaml(
  items: AssignmentBoardItem[],
  resolved: ResolvedAssignmentBoardConfig,
  geom: ComputedBoardGeometry
): string {
  const fmtName =
    geom.pageFormat === 'custom'
      ? `${Math.round(geom.pageW)}x${Math.round(geom.pageH)}mm`
      : PAGE_FORMATS[geom.pageFormat].name;
  const metaPayload = {
    template: resolved.template,
    pageFormat: resolved.pageFormat,
    ...(resolved.widthMm ? { widthMm: resolved.widthMm } : {}),
    ...(resolved.heightMm ? { heightMm: resolved.heightMm } : {}),
    columns: resolved.columns,
    ...(resolved.accentColor ? { accentColor: resolved.accentColor } : {}),
    fontScale: resolved.fontScale,
    rows: items.map((a) => ({
      id: a.id,
      sessionLabel: a.sessionLabel || undefined,
      sectionLabel: a.sectionLabel || undefined,
      sectionColor: a.sectionColor || undefined,
      date: a.date || '',
      room: a.room || 'Auditório Principal',
      groupTag: a.groupTag || undefined,
    })),
  };
  const encodedMeta = encodeUtf8Base64(JSON.stringify(metaPayload));

  const lines: string[] = [
    `# quadro-designacoes.sdoc.yaml — Quadro Geral de Designações (${fmtName} · ${BOARD_TEMPLATES[resolved.template].name})`,
    '# Editável no Sekundo App (/pdf-forms & /studio), Backend API (/api/v1/boards/*) ou MCP (@heisslab/sekundo-mcp).',
    `# sekundo-board-meta: ${encodedMeta}`,
    'sdoc: 1',
    `name: "${yamlSafeString(resolved.title)} (${fmtName})"`,
    'page:',
    `  format: ${resolved.pageFormat}`,
    `  orientation: ${resolved.orientation}`,
    '  unit: mm',
  ];

  if (resolved.pageFormat === 'custom') {
    lines.push(`  widthMm: ${geom.pageW}`, `  heightMm: ${geom.pageH}`);
  }
  if (geom.pageBg && geom.pageBg !== '#FFFFFF') {
    lines.push(`  background: "${geom.pageBg}"`);
  }

  lines.push('fonts:', '  body:', '    family: Helvetica');

  if (resolved.includeEditableFields && geom.editableCells.length > 0) {
    lines.push('fields:');
    for (const cell of geom.editableCells) {
      lines.push(
        `  - { id: ${cell.key}, from: grid, name: ${cell.key}, page: 1, rect: [${cell.xMm}, ${cell.yMm}, ${cell.wMm}, ${cell.hMm}], bind: "input.${cell.key}", size: ${cell.sizePt}, weight: ${cell.weight}, align: ${cell.align}, color: "${cell.colorHex}", fieldType: text, defaultValue: "${yamlSafeString(cell.value)}" }`
      );
    }
  }

  lines.push(
    'layers:',
    '  - id: estrutura_quadro',
    `    name: Estrutura Visual (${BOARD_TEMPLATES[resolved.template].name} · ${fmtName})`,
    '    locked: true',
    '    items:'
  );

  for (const r of geom.staticRects) {
    lines.push(
      `      - { id: ${r.id}, type: rect, x: ${r.x}, y: ${r.y}, w: ${r.w}, h: ${r.h}, fill: "${r.fill || 'none'}", stroke: "${r.stroke || 'none'}", stroke_width: ${r.strokeWidth ?? 0.25} }`
    );
  }
  for (const l of geom.staticLines) {
    lines.push(
      `      - { id: ${l.id}, type: line, x1: ${l.x1}, y1: ${l.y1}, x2: ${l.x2}, y2: ${l.y2}, stroke: "${l.stroke}", stroke_width: ${l.strokeWidth} }`
    );
  }

  lines.push('  - id: cabecalhos_quadro', '    name: Cabecalhos e Grupos', '    items:');
  for (const t of geom.staticTexts) {
    lines.push(
      `      - { id: ${t.id}, type: text, x: ${t.x}, y: ${t.y}, w: ${t.w}, text: "${yamlSafeString(t.text)}", size: ${t.size}, weight: ${t.weight}, align: ${t.align}, color: "${t.color}", max_lines: 1 }`
    );
  }

  if (!resolved.includeEditableFields) {
    for (const cell of geom.editableCells) {
      lines.push(
        `      - { id: ${cell.key}, type: text, x: ${cell.xMm}, y: ${cell.yMm}, w: ${cell.wMm}, h: ${cell.hMm}, text: "${yamlSafeString(cell.value)}", size: ${cell.sizePt}, weight: ${cell.weight}, align: ${cell.align}, color: "${cell.colorHex}", max_lines: 1 }`
      );
    }
  }

  lines.push('');
  return lines.join('\n');
}

/**
 * Renders ANY `.sdoc.yaml` document that contains `fields[]` into a native interactive AcroForm Smart PDF
 * (static layers painted as crisp vector graphics + every entry in `doc.fields` emitted as a real
 * fillable PDF AcroForm widget + lossless `.sdoc.yaml` embedded in `/EmbeddedFiles`).
 */
export async function renderSdocWithEditableAcroForm(
  sdocYaml: string,
  registry: FlatRegistry = [],
  formValues: Record<string, string | boolean | number> = {},
  options?: { embedSource?: boolean }
): Promise<{ pdfBytes: Uint8Array; fieldCount: number; pageCount: number; smartEmbedded: boolean }> {
  const { doc, issues } = parseSdocYaml(sdocYaml);
  if (!doc) {
    throw new Error(`Documento SDOC inválido: ${issues.map((i) => i.message).join('; ')}`);
  }

  const staticDoc = { ...doc, fields: [] };
  const staticDisplayList = solveLayout(staticDoc, registry, { formValues });
  const basePdfBytes = await renderDisplayListToPdf(staticDisplayList);

  const { PDFDocument, StandardFonts, rgb, TextAlignment } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.load(basePdfBytes);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();
  let fieldCount = 0;

  const toRgb = (hex?: string) => {
    const p = parseHexColorToRgb(hex) || { r: 0.06, g: 0.09, b: 0.16 };
    return rgb(p.r, p.g, p.b);
  };

  if (doc.fields && doc.fields.length > 0) {
    const form = pdfDoc.getForm();
    for (const f of doc.fields) {
      if (f.fieldType === 'signature') continue;
      const pageIdx = Math.max(0, Math.min(pages.length - 1, (f.page || 1) - 1));
      const page = pages[pageIdx];
      const dPage = staticDisplayList.pages[pageIdx];
      if (!page || !dPage) continue;

      const fieldKey = f.name || f.id;
      const rawVal = formValues[fieldKey] ?? formValues[f.id] ?? f.defaultValue ?? '';
      const [fx, fy, fw, fh] = f.rect;
      const { xPt, yPt } = toPdf(fx, fy, dPage.heightMm, fh);

      if (f.fieldType === 'checkbox') {
        const cb = form.createCheckBox(fieldKey);
        cb.addToPage(page, {
          x: xPt,
          y: yPt,
          width: mmToPt(fw),
          height: mmToPt(fh),
        });
        const norm = String(rawVal).trim().toLowerCase();
        if (rawVal === true || ['true', '1', 'yes', 'sim', 'on', 'x'].includes(norm)) {
          cb.check();
        }
        fieldCount++;
      } else {
        const tf = form.createTextField(fieldKey);
        const safeVal = sanitizeForWinAnsiWithWarnings(String(rawVal)).text.trim();
        if (f.align === 'right') tf.setAlignment(TextAlignment.Right);
        else if (f.align === 'center') tf.setAlignment(TextAlignment.Center);
        else tf.setAlignment(TextAlignment.Left);
        tf.addToPage(page, {
          x: xPt,
          y: yPt,
          width: mmToPt(fw),
          height: mmToPt(fh),
          font: f.weight === 'bold' ? fontBold : fontRegular,
          textColor: toRgb(f.color),
          borderWidth: 0,
        });
        tf.setFontSize(Math.max(5.2, Math.min(18, f.size ?? 8.5)));
        tf.setText(safeVal);
        fieldCount++;
      }
    }
  }

  let smartEmbedded = false;
  if (options?.embedSource !== false) {
    smartEmbedded = await attachSdocBundleToPdfDoc(pdfDoc, { sdocYaml });
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  return {
    pdfBytes,
    fieldCount,
    pageCount: pages.length,
    smartEmbedded,
  };
}
