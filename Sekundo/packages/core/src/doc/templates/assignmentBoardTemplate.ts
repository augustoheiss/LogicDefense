/**
 * Sekundo Document Engine — Single-Sheet Notice Board PDF Template (`assignmentBoardTemplate.ts`)
 *
 * Generates a publication-grade, 100% clean-room, single-page A4 Notice Board ("Quadro de Designações")
 * containing ALL assignments on ONE sheet ready to pin on a bulletin board — while staying fully editable:
 *   1. Via Sekundo App (`/pdf-forms` inline editor & `/studio` YAML ⇄ mm Canvas + QuickFill)
 *   2. Via native interactive AcroForm PDF (`generateEditableAssignmentBoardPdf`)
 *   3. Via `@heisslab/sekundo-mcp` tools (`sekundo_board_create`, `sekundo_board_inspect`,
 *      `sekundo_board_patch`, `sekundo_board_render_pdf`)
 */

import type { FlatRegistry } from '../../skeleton/types';
import { extractStructuredSessions } from '../../schedule/whatsappFormatter';
import { PROGRAMACAO_UNIT_NAME } from '../../schedule/programacaoReuniaoSeed';
import { sanitizeForWinAnsiWithWarnings } from '../../pdf/unicodeFont';
import { parseSdocYaml } from '../schema';
import { solveLayout } from '../layoutSolver';
import { renderDisplayListToPdf, parseHexColorToRgb } from '../painters/pdfPainter';
import { mmToPt, toPdf } from '../units';
import type { DisplayList, PageOrientation } from '../types';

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
  orientation?: PageOrientation;
  columns?: 'auto' | 1 | 2;
  /** When true, exposes interactive `fields[]` in SDOC YAML so Studio QuickFill & AcroForm can edit every cell */
  includeEditableFields?: boolean;
}

export interface ResolvedAssignmentBoardConfig {
  title: string;
  subtitle: string;
  periodLabel: string;
  footerNote: string;
  orientation: PageOrientation;
  columns: 'auto' | 1 | 2;
  includeEditableFields: boolean;
}

export interface AssignmentBoardPdfResult {
  pdfBytes: Uint8Array;
  sdocYaml: string;
  displayList: DisplayList;
  pageCount: number;
  itemCount: number;
  renderedItemCount: number;
  editableFieldCount: number;
  columnCount: 1 | 2;
  editableAcroForm: boolean;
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
  margin: number;
  colCount: 1 | 2;
  colW: number;
  colGap: number;
  headerH: number;
  bodyTopY: number;
  bodyBottomY: number;
  rowH: number;
  groupRowH: number;
  fontSizePt: number;
  groupFontSizePt: number;
  staticRects: Array<{ id: string; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; strokeWidth?: number }>;
  staticLines: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; stroke: string; strokeWidth: number }>;
  staticTexts: Array<{ id: string; x: number; y: number; w: number; text: string; size: number; weight: 'normal' | 'bold'; align: 'left' | 'center' | 'right'; color: string }>;
  editableCells: ComputedCellRect[];
  renderedItemCount: number;
  omittedItemCount: number;
}

function yamlSafeString(value: string): string {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .trim();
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
          const slotDate = formatBrDate(String(meta.date || meta.data || meta.sessionDate || session.sessionDate || ''));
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

  return {
    title: (config?.title || 'QUADRO DE DESIGNACOES').trim(),
    subtitle: (config?.subtitle || `${PROGRAMACAO_UNIT_NAME} — Folha Unica para Quadro de Avisos`).trim(),
    periodLabel: (config?.periodLabel || autoPeriod).trim(),
    footerNote: (
      config?.footerNote ||
      `Quadro Geral (${items.length} designacoes) — Editavel via Sekundo App & MCP`
    ).trim(),
    orientation: config?.orientation === 'landscape' ? 'landscape' : 'portrait',
    columns: config?.columns === 1 || config?.columns === 2 ? config.columns : 'auto',
    includeEditableFields: config?.includeEditableFields !== false,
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

function computeBoardGeometry(
  items: AssignmentBoardItem[],
  config: ResolvedAssignmentBoardConfig
): ComputedBoardGeometry {
  const isLandscape = config.orientation === 'landscape';
  const pageW = isLandscape ? 297 : 210;
  const pageH = isLandscape ? 210 : 297;
  const margin = 8;
  const usableW = pageW - margin * 2;
  const headerTopY = margin;
  const headerH = isLandscape ? 16 : 18;
  const tableHeaderH = 6.2;
  const footerH = 7;
  const bodyTopY = headerTopY + headerH + 2.5 + tableHeaderH;
  const bodyBottomY = pageH - margin - footerH - 1.5;
  const availH = Math.max(40, bodyBottomY - bodyTopY);

  const allRows = buildVisualRows(items);
  const effectiveRowUnits = allRows.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0);

  // Pick 1 or 2 columns so every assignment stays crisp and readable on ONE single A4 page
  let colCount: 1 | 2;
  if (config.columns === 1 || config.columns === 2) {
    colCount = config.columns;
  } else if (isLandscape) {
    colCount = effectiveRowUnits > 16 ? 2 : 1;
  } else {
    colCount = effectiveRowUnits > 26 ? 2 : 1;
  }

  const colGap = colCount === 2 ? 4 : 0;
  const colW = Number(((usableW - colGap * (colCount - 1)) / colCount).toFixed(2));

  // Split rows across columns cleanly (never leave an orphan group header at the bottom of col 0)
  const colSlices: BoardRowSpec[][] = colCount === 1 ? [allRows] : [[], []];
  if (colCount === 2) {
    const targetHalfUnits = effectiveRowUnits / 2;
    let accUnits = 0;
    let splitIdx = Math.ceil(allRows.length / 2);
    for (let i = 0; i < allRows.length; i++) {
      accUnits += allRows[i].kind === 'group' ? 0.78 : 1;
      if (accUnits >= targetHalfUnits) {
        splitIdx = i + 1;
        break;
      }
    }
    // Avoid ending col 0 with a lone group header
    if (splitIdx > 1 && allRows[splitIdx - 1]?.kind === 'group') {
      splitIdx -= 1;
    }
    colSlices[0] = allRows.slice(0, splitIdx);
    colSlices[1] = allRows.slice(splitIdx);
  }

  const maxColUnits = Math.max(
    1,
    ...colSlices.map((slice) => slice.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0))
  );

  // Compute adaptive row height strictly bounded to fit within [bodyTopY, bodyBottomY]
  const idealRowH = availH / maxColUnits;
  const rowH = Number(Math.max(4.4, Math.min(colCount === 1 ? 9.6 : 7.4, idealRowH)).toFixed(2));
  const groupRowH = Number(Math.max(3.8, Math.min(6.4, rowH * 0.76)).toFixed(2));
  const fontSizePt = Number(
    Math.max(5.5, Math.min(colCount === 1 ? 8.6 : 7.2, rowH * 0.92)).toFixed(1)
  );
  const groupFontSizePt = Number(Math.max(5.5, Math.min(7.5, fontSizePt - 0.3)).toFixed(1));

  const staticRects: ComputedBoardGeometry['staticRects'] = [];
  const staticLines: ComputedBoardGeometry['staticLines'] = [];
  const staticTexts: ComputedBoardGeometry['staticTexts'] = [];
  const editableCells: ComputedCellRect[] = [];

  // Header Banner (Editorial light slate surface + royal-blue accent strip for >12:1 contrast
  // across flattened SDOC canvas, print-ready PDF, AND editable AcroForm PDF fields)
  staticRects.push({
    id: 'board_hdr_bg',
    x: margin,
    y: headerTopY,
    w: usableW,
    h: headerH,
    fill: '#F1F5F9',
    stroke: '#CBD5E1',
    strokeWidth: 0.35,
  });
  staticRects.push({
    id: 'board_hdr_left_bar',
    x: margin,
    y: headerTopY,
    w: 2.2,
    h: headerH,
    fill: '#0F172A',
    stroke: '#0F172A',
    strokeWidth: 0.1,
  });
  staticLines.push({
    id: 'board_hdr_accent',
    x1: margin,
    y1: Number((headerTopY + headerH).toFixed(2)),
    x2: Number((margin + usableW).toFixed(2)),
    y2: Number((headerTopY + headerH).toFixed(2)),
    stroke: '#2563EB',
    strokeWidth: 0.9,
  });

  // Editable Header Fields
  editableCells.push(
    {
      key: 'board_title',
      label: 'Título do Quadro',
      value: config.title,
      xMm: margin + 4.5,
      yMm: headerTopY + 2.2,
      wMm: Number((usableW * 0.64).toFixed(2)),
      hMm: 6.5,
      sizePt: 11.5,
      weight: 'bold',
      align: 'left',
      colorHex: '#0F172A',
    },
    {
      key: 'board_subtitle',
      label: 'Unidade / Subtítulo',
      value: config.subtitle,
      xMm: margin + 4.5,
      yMm: headerTopY + (isLandscape ? 9.5 : 10.5),
      wMm: Number((usableW * 0.67).toFixed(2)),
      hMm: 5.2,
      sizePt: 7.5,
      weight: 'normal',
      align: 'left',
      colorHex: '#334155',
    },
    {
      key: 'board_period',
      label: 'Período / Data',
      value: config.periodLabel,
      xMm: Number((margin + usableW * 0.7).toFixed(2)),
      yMm: headerTopY + 5.2,
      wMm: Number((usableW * 0.3 - 3.5).toFixed(2)),
      hMm: 6.5,
      sizePt: 8.5,
      weight: 'bold',
      align: 'right',
      colorHex: '#1D4ED8',
    }
  );

  // Column proportions inside each table column
  const showRoomCol = colCount === 1;
  const partRatio = showRoomCol ? 0.44 : 0.50;
  const whoRatio = showRoomCol ? 0.38 : 0.50;
  const roomRatio = showRoomCol ? 0.18 : 0;

  let renderedItemCount = 0;
  let omittedItemCount = 0;

  for (let colIdx = 0; colIdx < colCount; colIdx++) {
    const colX = Number((margin + colIdx * (colW + colGap)).toFixed(2));
    const thY = Number((headerTopY + headerH + 2.5).toFixed(2));
    const partW = Number((colW * partRatio).toFixed(2));
    const whoW = Number((colW * whoRatio).toFixed(2));
    const roomW = Number((colW * roomRatio).toFixed(2));

    // Table column header bar
    staticRects.push({
      id: `tbl_hdr_bg_c${colIdx}`,
      x: colX,
      y: thY,
      w: colW,
      h: tableHeaderH,
      fill: '#1E293B',
      stroke: '#1E293B',
      strokeWidth: 0.2,
    });
    staticTexts.push(
      {
        id: `tbl_hdr_part_c${colIdx}`,
        x: Number((colX + 1.8).toFixed(2)),
        y: Number((thY + 1.6).toFixed(2)),
        w: Number((partW - 2.5).toFixed(2)),
        text: 'DESIGNACAO / ATIVIDADE',
        size: 6.5,
        weight: 'bold',
        align: 'left',
        color: '#F8FAFC',
      },
      {
        id: `tbl_hdr_who_c${colIdx}`,
        x: Number((colX + partW + 1.5).toFixed(2)),
        y: Number((thY + 1.6).toFixed(2)),
        w: Number((whoW - 2.5).toFixed(2)),
        text: 'RESPONSAVEL / APOIO',
        size: 6.5,
        weight: 'bold',
        align: 'left',
        color: '#F8FAFC',
      }
    );
    if (showRoomCol) {
      staticTexts.push({
        id: `tbl_hdr_room_c${colIdx}`,
        x: Number((colX + partW + whoW + 1.5).toFixed(2)),
        y: Number((thY + 1.6).toFixed(2)),
        w: Number((roomW - 2.5).toFixed(2)),
        text: 'DATA / AMBIENTE',
        size: 6.5,
        weight: 'bold',
        align: 'right',
        color: '#E2E8F0',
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
        staticRects.push({
          id: `grp_bg_c${colIdx}_r${rIdx}`,
          x: colX,
          y: Number(curY.toFixed(2)),
          w: colW,
          h: groupRowH,
          fill: '#E2E8F0',
          stroke: '#CBD5E1',
          strokeWidth: 0.2,
        });
        staticRects.push({
          id: `grp_bar_c${colIdx}_r${rIdx}`,
          x: colX,
          y: Number(curY.toFixed(2)),
          w: 1.8,
          h: groupRowH,
          fill: row.accentColor || '#2563EB',
          stroke: row.accentColor || '#2563EB',
          strokeWidth: 0.1,
        });
        staticTexts.push({
          id: `grp_txt_c${colIdx}_r${rIdx}`,
          x: Number((colX + 3.2).toFixed(2)),
          y: Number((curY + Math.max(0.6, (groupRowH - groupFontSizePt * 0.36) / 2)).toFixed(2)),
          w: Number((colW - 4.5).toFixed(2)),
          text: row.groupTitle || '',
          size: groupFontSizePt,
          weight: 'bold',
          align: 'left',
          color: '#0F172A',
        });
        zebraCounter = 0;
      } else if (row.item) {
        const it = row.item;
        const seq = (row.itemIndex ?? renderedItemCount) + 1;
        const rowFill = zebraCounter % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
        zebraCounter++;
        renderedItemCount++;

        staticRects.push({
          id: `row_bg_${seq}`,
          x: colX,
          y: Number(curY.toFixed(2)),
          w: colW,
          h: rowH,
          fill: rowFill,
          stroke: '#CBD5E1',
          strokeWidth: 0.2,
        });
        staticLines.push({
          id: `row_div1_${seq}`,
          x1: Number((colX + partW).toFixed(2)),
          y1: Number(curY.toFixed(2)),
          x2: Number((colX + partW).toFixed(2)),
          y2: Number((curY + rowH).toFixed(2)),
          stroke: '#E2E8F0',
          strokeWidth: 0.2,
        });
        if (showRoomCol) {
          staticLines.push({
            id: `row_div2_${seq}`,
            x1: Number((colX + partW + whoW).toFixed(2)),
            y1: Number(curY.toFixed(2)),
            x2: Number((colX + partW + whoW).toFixed(2)),
            y2: Number((curY + rowH).toFixed(2)),
            stroke: '#E2E8F0',
            strokeWidth: 0.2,
          });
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
            xMm: Number((colX + 1.4).toFixed(2)),
            yMm: Number((curY + 0.35).toFixed(2)),
            wMm: Number((partW - 2.4).toFixed(2)),
            hMm: Number((rowH - 0.7).toFixed(2)),
            sizePt: fontSizePt,
            weight: 'normal',
            align: 'left',
            colorHex: '#1E293B',
          },
          {
            key: `slot_${seq}_assignee`,
            label: `Responsável #${seq}`,
            value: whoText,
            xMm: Number((colX + partW + 1.4).toFixed(2)),
            yMm: Number((curY + 0.35).toFixed(2)),
            wMm: Number((whoW - 2.4).toFixed(2)),
            hMm: Number((rowH - 0.7).toFixed(2)),
            sizePt: fontSizePt,
            weight: 'bold',
            align: 'left',
            colorHex: '#0F172A',
          }
        );

        if (showRoomCol) {
          editableCells.push({
            key: `slot_${seq}_meta`,
            label: `Data/Ambiente #${seq}`,
            value: metaRightText,
            xMm: Number((colX + partW + whoW + 1.0).toFixed(2)),
            yMm: Number((curY + 0.35).toFixed(2)),
            wMm: Number((roomW - 2.0).toFixed(2)),
            hMm: Number((rowH - 0.7).toFixed(2)),
            sizePt: Number(Math.max(5.5, fontSizePt - 0.6).toFixed(1)),
            weight: 'normal',
            align: 'right',
            colorHex: '#475569',
          });
        }
      }

      curY = Number((curY + h).toFixed(2));
    }
  }

  // Footer strip
  const footerY = Number((pageH - margin - footerH + 1).toFixed(2));
  staticLines.push({
    id: 'board_footer_div',
    x1: margin,
    y1: Number((footerY - 1.2).toFixed(2)),
    x2: Number((margin + usableW).toFixed(2)),
    y2: Number((footerY - 1.2).toFixed(2)),
    stroke: '#CBD5E1',
    strokeWidth: 0.25,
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
    hMm: 5.5,
    sizePt: 7,
    weight: 'normal',
    align: 'left',
    colorHex: '#475569',
  });

  return {
    pageW,
    pageH,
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

/**
 * Generates a single-sheet A4 `.sdoc.yaml` Notice Board document (`quadro-designacoes.sdoc.yaml`).
 * Guaranteed to fit on 1 page and expose editable `fields[]` for both Sekundo Studio & MCP!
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
  return serializeComputedBoardToSdocYaml(resolved, geom);
}

/**
 * Compiles a single-sheet A4 Notice Board PDF — either:
 * - `editableAcroForm: false` (default): crisp print-ready flattened 1-page A4 vector PDF
 * - `editableAcroForm: true`: 1-page A4 vector PDF with REAL interactive AcroForm text fields
 *   on EVERY header and assignment cell so it remains directly editable in any PDF viewer or MCP!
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

  const sdocYaml = serializeComputedBoardToSdocYaml(resolved, geom);
  const { doc, issues } = parseSdocYaml(sdocYaml);
  if (!doc) {
    throw new Error(`Falha ao compilar Quadro SDOC: ${issues.map((i) => i.message).join('; ')}`);
  }

  const displayList = solveLayout(doc, []);

  if (!options?.editableAcroForm) {
    const pdfBytes = await renderDisplayListToPdf(displayList);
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
    };
  }

  // Native interactive AcroForm PDF: draw static structure/groups + attach real editable TextFields!
  const { PDFDocument, StandardFonts, rgb, TextAlignment } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  pdfDoc.setTitle(`${resolved.title} (Editável)`);
  pdfDoc.setCreator('Sekundo Document Studio & MCP');
  pdfDoc.setProducer('Sekundo Single-Sheet Notice Board Engine');

  const pageW = mmToPt(geom.pageW);
  const pageH = mmToPt(geom.pageH);
  const page = pdfDoc.addPage([pageW, pageH]);

  const toRgb = (hex?: string, fb = { r: 0.08, g: 0.08, b: 0.1 }) => {
    const p = parseHexColorToRgb(hex) || fb;
    return rgb(p.r, p.g, p.b);
  };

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
    const safe = sanitizeForWinAnsiWithWarnings(t.text).text.trim();
    if (!safe) continue;
    const font = t.weight === 'bold' ? fontBold : fontRegular;
    const baselineMm = (t.size * 0.82) / (72 / 25.4);
    const { yPt } = toPdf(t.x, t.y + baselineMm, geom.pageH, 0);
    let xPt = mmToPt(t.x);
    const txtW = font.widthOfTextAtSize(safe, t.size);
    const boxW = mmToPt(t.w);
    if (t.align === 'center') xPt += Math.max(0, (boxW - txtW) / 2);
    else if (t.align === 'right') xPt += Math.max(0, boxW - txtW);
    page.drawText(safe, {
      x: xPt,
      y: yPt,
      size: t.size,
      font,
      color: toRgb(t.color),
    });
  }

  // Create real editable AcroForm text fields for EVERY header + assignment cell!
  // Note: pdf-lib requires addToPage() BEFORE setFontSize()/setText() so /DA is initialized.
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
    tf.setFontSize(Math.max(5.5, Math.min(11, cell.sizePt)));
    tf.setText(safeVal);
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
  };
}

function serializeComputedBoardToSdocYaml(
  resolved: ResolvedAssignmentBoardConfig,
  geom: ComputedBoardGeometry
): string {
  const lines: string[] = [
    '# quadro-designacoes.sdoc.yaml — Quadro Geral de Designações em Folha Única A4 (Sekundo)',
    '# Editável no Sekundo App (Estúdio YAML ⇄ mm / Preencher Rápido) ou via MCP (@heisslab/sekundo-mcp).',
    'sdoc: 1',
    `name: "${yamlSafeString(resolved.title)} (Folha Unica A4)"`,
    'page:',
    '  format: a4',
    `  orientation: ${resolved.orientation}`,
    '  unit: mm',
    'fonts:',
    '  body:',
    '    family: Helvetica',
  ];

  if (resolved.includeEditableFields && geom.editableCells.length > 0) {
    lines.push('fields:');
    for (const cell of geom.editableCells) {
      lines.push(
        `  - { id: ${cell.key}, from: grid, name: ${cell.key}, page: 1, rect: [${cell.xMm}, ${cell.yMm}, ${cell.wMm}, ${cell.hMm}], bind: "input.${cell.key}", size: ${cell.sizePt}, weight: ${cell.weight}, align: ${cell.align}, fieldType: text, defaultValue: "${yamlSafeString(cell.value)}" }`
      );
    }
  }

  lines.push(
    'layers:',
    '  - id: estrutura_quadro',
    '    name: Estrutura Visual do Quadro (A4 Folha Unica)',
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

  lines.push(
    '  - id: cabecalhos_quadro',
    '    name: Cabecalhos e Grupos',
    '    items:'
  );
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
 * Renders ANY `.sdoc.yaml` document that contains `fields[]` into a native interactive AcroForm PDF
 * (static layers painted as crisp vector graphics + every entry in `doc.fields` emitted as a real
 * fillable PDF AcroForm widget so it remains editable in PDF viewers, Sekundo App, and MCP).
 */
export async function renderSdocWithEditableAcroForm(
  sdocYaml: string,
  registry: FlatRegistry = [],
  formValues: Record<string, string | boolean | number> = {}
): Promise<{ pdfBytes: Uint8Array; fieldCount: number; pageCount: number }> {
  const { doc, issues } = parseSdocYaml(sdocYaml);
  if (!doc) {
    throw new Error(`Documento SDOC inválido: ${issues.map((i) => i.message).join('; ')}`);
  }

  const staticDoc = { ...doc, fields: [] };
  const staticDisplayList = solveLayout(staticDoc, registry, { formValues });
  const basePdfBytes = await renderDisplayListToPdf(staticDisplayList);

  if (!doc.fields || doc.fields.length === 0) {
    return {
      pdfBytes: basePdfBytes,
      fieldCount: 0,
      pageCount: staticDisplayList.pages.length,
    };
  }

  const { PDFDocument, StandardFonts, rgb, TextAlignment } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.load(basePdfBytes);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const form = pdfDoc.getForm();
  const pages = pdfDoc.getPages();
  let fieldCount = 0;

  for (const f of doc.fields) {
    if (f.fieldType === 'signature') continue;
    const pageIdx = Math.max(0, Math.min(pages.length - 1, (f.page || 1) - 1));
    const page = pages[pageIdx];
    const dPage = staticDisplayList.pages[pageIdx];
    if (!page || !dPage) continue;

    const fieldKey = f.name || f.id;
    const rawVal =
      formValues[fieldKey] ??
      formValues[f.id] ??
      f.defaultValue ??
      '';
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
        textColor: rgb(0.06, 0.09, 0.16),
        borderWidth: 0,
      });
      tf.setFontSize(Math.max(5.5, Math.min(12, f.size ?? 8.5)));
      tf.setText(safeVal);
      fieldCount++;
    }
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  return {
    pdfBytes,
    fieldCount,
    pageCount: pages.length,
  };
}
