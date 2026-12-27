/**
 * Sekundo — Client-Side Executive Sector Coverage & Quadra Cards PDF Generator
 *
 * 100% local, zero server egress: builds printable A4 PDF documents directly in the browser/device
 * using `pdf-lib` with Sekundo's original executive layout (dark-slate header banner, flat zebra rows,
 * and automatic continuation rows when a sector exceeds 4 cycles in an operational year).
 *
 * Skills: agency-pdf-engine-architect, agency-clean-room-data-hygiene-engineer
 */

import type { FlatSkeletonEntry } from '../skeleton/types';
import type { TerritoryAssignmentCycle } from '../engines/types';
import { computeTerritoryRecencyList } from '../engines/territoryEngine';
import { extractQuadrasFromRegistry, formatQuadraPerimeterDescription } from '../geo/quadraPolygonEngine';
import type {
  AssignmentBoardItem,
  BoardTemplateId,
} from '../doc/templates/assignmentBoardTemplate';
import type { PageFormatId, PageOrientation } from '../doc/types';

export type TerritoryPdfRenderMode =
  | 'multi_cycle_with_cards'
  | 'multi_cycle'
  | 'quadra_cards'
  | 'priority_board';

async function getPdfLib() {
  return await import('pdf-lib');
}

/** Strips characters outside WinAnsi (Latin-1) so StandardFonts.Helvetica never throws on emojis. */
function toWinAnsiSafe(text: string): string {
  return (text || '')
    .replace(/[\u{1F000}-\u{1FFFF}]/gu, '')
    .replace(/[✓✔]/g, '[OK]')
    .replace(/[⬜□]/g, '[ ]')
    .replace(/[•·]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .trim();
}

export interface TerritoryPDFResult {
  pdfBytes: Uint8Array;
  territoryCount: number;
  quadraCount: number;
  totalUnits: number;
  workedUnits: number;
  rowCount?: number;
}

interface NormalizedS13RowGroup {
  territoryNumber: string;
  locality: string;
  lastCompletedDate: string;
  serviceYear: string;
  cycles: TerritoryAssignmentCycle[];
}

/**
 * Splits an array of assignment cycles into chunks of 4 (since each multi-cycle row holds 4 cycles).
 */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fitTextToWidth(
  rawText: string,
  font: any,
  nominalSize: number,
  maxWidthPt: number,
  minSize?: number
): { text: string; size: number } {
  const safe = toWinAnsiSafe(rawText).trim();
  if (!safe || maxWidthPt <= 6) return { text: safe, size: nominalSize };
  const floorSize = minSize ?? Math.max(5.2, Number((nominalSize - 0.8).toFixed(1)));
  let size = nominalSize;
  if (font.widthOfTextAtSize(safe, size) <= maxWidthPt) {
    return { text: safe, size };
  }
  while (size > floorSize && font.widthOfTextAtSize(safe, size) > maxWidthPt) {
    size = Number(Math.max(floorSize, size - 0.25).toFixed(2));
  }
  if (font.widthOfTextAtSize(safe, size) <= maxWidthPt) {
    return { text: safe, size };
  }
  const ellipsis = '...';
  let lo = 0;
  let hi = safe.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = safe.slice(0, mid).trimEnd() + ellipsis;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidthPt) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return {
    text: lo > 0 ? safe.slice(0, lo).trimEnd() + ellipsis : safe.slice(0, 1),
    size,
  };
}

export function formatDeduplicatedQuadraTitle(territoryNumber: string, label: string): string {
  const code = String(territoryNumber || '').trim();
  let cleanLabel = String(label || '').trim();
  if (code && cleanLabel) {
    const dupPrefixRe = new RegExp(`^\\[?${escapeRegExp(code)}\\]?[\\s\\u2014\\u2013:-]*`, 'i');
    cleanLabel = cleanLabel.replace(dupPrefixRe, '').trim();
  }
  if (!code) return cleanLabel || 'Quadra';
  return cleanLabel ? `[${code}] ${cleanLabel}` : `[${code}]`;
}

export function chunkCyclesBy4(
  cycles: TerritoryAssignmentCycle[]
): TerritoryAssignmentCycle[][] {
  if (!cycles || cycles.length === 0) {
    return [[]];
  }
  const chunks: TerritoryAssignmentCycle[][] = [];
  for (let i = 0; i < cycles.length; i += 4) {
    chunks.push(cycles.slice(i, i + 4));
  }
  return chunks;
}

/**
 * Generates a complete A4 Territory Assignment Record (4-Column Multi-Cycle Table)
 * + optional Territory Quadra Cards 100% on the client using `pdf-lib`.
 */
export async function generateTerritoryS13AndCardsPDF(
  flatRegistry: FlatSkeletonEntry[],
  options: {
    eventName?: string;
    serviceYear?: string; // e.g. '2027', '2026', or 'all'
    includeQuadraCards?: boolean;
    mode?: TerritoryPdfRenderMode;
    boardTemplate?: BoardTemplateId;
    pageFormat?: PageFormatId;
    orientation?: PageOrientation;
    editableAcroForm?: boolean;
  } = {}
): Promise<TerritoryPDFResult> {
  const resolvedMode: TerritoryPdfRenderMode =
    options.mode ||
    (options.includeQuadraCards === false ? 'multi_cycle' : 'multi_cycle_with_cards');

  // Mode parity with MCP `sekundo_territory_render_pdf` (`priority_board`)
  if (resolvedMode === 'priority_board') {
    const priorityList = computeTerritoryRecencyList(flatRegistry, 'priority_oldest_first');
    const quadras = extractQuadrasFromRegistry(flatRegistry);
    const totalUnits = priorityList.reduce((acc, r) => acc + r.totalUnits, 0);
    const workedUnits = priorityList.reduce((acc, r) => acc + r.workedUnits, 0);
    const boardItems: AssignmentBoardItem[] = priorityList.map((t, idx) => {
      const days = t.daysSinceCompleted;
      const statusBadge =
        days === null || days === undefined
          ? t.percent >= 100
            ? 'Concluído (sem data)'
            : `Em andamento (${t.percent}%)`
          : days >= 90
            ? `URGENTE (${days}d sem trabalhar)`
            : days >= 60
              ? `Atenção (${days}d)`
              : `Recente (${days}d)`;
      const sectionLabel =
        days !== null && days !== undefined && days >= 90
          ? 'PRIORIDADE CRÍTICA (90+ dias)'
          : days !== null && days !== undefined && days >= 60
            ? 'ATENÇÃO (60–89 dias)'
            : t.percent < 100
              ? 'EM ANDAMENTO'
              : 'COBERTURA RECENTE';
      return {
        id: `terr_prio_${idx + 1}`,
        key: t.territoryNumber,
        sessionLabel: options.eventName || 'Quadro de Prioridade de Territórios',
        sectionLabel,
        partTitle: `Território ${t.territoryNumber} — ${t.label}`,
        assignee: statusBadge,
        assistant: t.completedAt ? `Últ. conclusão: ${t.completedAt}` : `${t.workedUnits}/${t.totalUnits} unid.`,
        date: t.completedAt || '',
        room: `${t.percent}%`,
      };
    });
    const { generateAssignmentBoardPdf } = await import('../doc/templates/assignmentBoardTemplate');
    const boardRes = await generateAssignmentBoardPdf(boardItems, {
      title: 'QUADRO DE PRIORIDADE DE TERRITORIOS',
      subtitle: `${options.eventName || 'Gestão de Campo'} — Ordenado por Recência (Mais Atrasados Primeiro)`,
      footerNote: `Sekundo Territory Priority Board · ${priorityList.length} territórios (${workedUnits}/${totalUnits} unid.)`,
      template: options.boardTemplate || 'editorial_slate',
      pageFormat: options.pageFormat || 'a4',
      orientation: options.orientation || 'portrait',
      editableAcroForm: Boolean(options.editableAcroForm),
      embedSource: true,
    });
    return {
      pdfBytes: boardRes.pdfBytes,
      territoryCount: priorityList.length,
      quadraCount: quadras.length,
      totalUnits,
      workedUnits,
      rowCount: boardItems.length,
    };
  }

  const includeMultiCycleTable = resolvedMode !== 'quadra_cards';
  const includeQuadraCardsEffective =
    resolvedMode === 'quadra_cards' || resolvedMode === 'multi_cycle_with_cards';

  const { PDFDocument, StandardFonts, rgb } = await getPdfLib();
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const recencyList = computeTerritoryRecencyList(flatRegistry, 'hierarchical');
  const quadras = extractQuadrasFromRegistry(flatRegistry);

  const totalUnits = recencyList.reduce((acc, r) => acc + r.totalUnits, 0);
  const workedUnits = recencyList.reduce((acc, r) => acc + r.workedUnits, 0);

  // Gather volunteer/worker names & explicit assignmentHistory per territory
  const workerByTerritory = new Map<string, string>();
  for (const q of quadras) {
    for (const s of q.streets) {
      for (const u of s.units) {
        if (u.workerName && u.workerName !== 'Trabalhado' && !workerByTerritory.has(q.territoryNumber)) {
          workerByTerritory.set(q.territoryNumber, u.workerName);
        }
      }
    }
  }

  const historyByTerritory = new Map<
    string,
    {
      locality: string;
      lastCompletedBeforeYear?: string;
      lastCompleted2027?: string;
      lastCompleted2026?: string;
      cycles: TerritoryAssignmentCycle[];
    }
  >();

  for (const entry of flatRegistry) {
    const meta = (entry.meta || {}) as Record<string, any>;
    const tNum = meta.territoryNumber || meta.territory_number;
    if (tNum && Array.isArray(meta.assignmentHistory)) {
      historyByTerritory.set(String(tNum), {
        locality: String(meta.locality || entry.label.split('—')[1] || '').trim(),
        lastCompletedBeforeYear: meta.lastCompletedBeforeYear ? String(meta.lastCompletedBeforeYear) : undefined,
        lastCompleted2027: meta.lastCompleted2027 ? String(meta.lastCompleted2027) : undefined,
        lastCompleted2026: meta.lastCompleted2026 ? String(meta.lastCompleted2026) : undefined,
        cycles: meta.assignmentHistory as TerritoryAssignmentCycle[],
      });
    }
  }

  // Determine which Service Years to render
  const requestedYear = options.serviceYear || '2027';
  const yearsToRender: string[] = [];
  if (requestedYear === 'all') {
    yearsToRender.push('2027', '2026');
  } else {
    yearsToRender.push(requestedYear);
  }

  let totalRenderedRows = 0;

  // Render Multi-Cycle pages per Service Year
  if (includeMultiCycleTable)
  for (const currentYear of yearsToRender) {
    const rowGroups: NormalizedS13RowGroup[] = [];

    for (const item of recencyList) {
      const explicit = historyByTerritory.get(item.territoryNumber);
      if (explicit) {
        const filteredCycles = explicit.cycles.filter(
          (c) => !c.serviceYear || String(c.serviceYear) === currentYear
        );
        const lastComp =
          currentYear === '2027'
            ? explicit.lastCompleted2027 || explicit.lastCompletedBeforeYear || ''
            : explicit.lastCompleted2026 || explicit.lastCompletedBeforeYear || '';

        rowGroups.push({
          territoryNumber: item.territoryNumber,
          locality: explicit.locality || item.locality || '',
          lastCompletedDate: lastComp,
          serviceYear: currentYear,
          cycles: filteredCycles,
        });
      } else {
        const fallbackWorker =
          workerByTerritory.get(item.territoryNumber) ||
          (item.workedUnits > 0 ? 'Equipe Operacional' : '');
        const fallbackCycles: TerritoryAssignmentCycle[] = fallbackWorker
          ? [
              {
                assignedTo: fallbackWorker,
                assignedAt: item.assignedAt || '-',
                completedAt: item.isCompleted ? item.completedAt : undefined,
              },
            ]
          : [];

        rowGroups.push({
          territoryNumber: item.territoryNumber,
          locality: item.locality || item.label.replace(item.territoryNumber, '').replace(/^[\s—-]+/, ''),
          lastCompletedDate: item.completedAt || '',
          serviceYear: currentYear,
          cycles: fallbackCycles,
        });
      }
    }

    // Flatten into visual rows (each row holds up to 4 cycles)
    const visualRows: {
      territoryNumber: string;
      locality: string;
      lastCompletedDate: string;
      fourCycles: TerritoryAssignmentCycle[];
    }[] = [];

    for (const grp of rowGroups) {
      const chunks = chunkCyclesBy4(grp.cycles);
      for (const chunk of chunks) {
        visualRows.push({
          territoryNumber: grp.territoryNumber,
          locality: grp.locality,
          lastCompletedDate: grp.lastCompletedDate,
          fourCycles: chunk,
        });
      }
    }

    // Ensure at least 1 page even if empty
    const rowsPerPage = 20;
    const pageChunks: (typeof visualRows)[] = [];
    for (let i = 0; i < Math.max(visualRows.length, 1); i += rowsPerPage) {
      pageChunks.push(visualRows.slice(i, i + rowsPerPage));
    }

    for (const pageRows of pageChunks) {
      const page = pdfDoc.addPage([595.28, 841.89]); // A4
      const tableX = 34;
      const tableW = 527;
      const colTerrW = 90;
      const colLastW = 62;
      const colCycleW = (tableW - colTerrW - colLastW) / 4;

      // Sekundo Executive Top Banner (#0F172A)
      page.drawRectangle({
        x: tableX,
        y: 774,
        width: tableW,
        height: 40,
        color: rgb(0.06, 0.09, 0.16),
      });
      page.drawLine({
        start: { x: tableX, y: 774 },
        end: { x: tableX + tableW, y: 774 },
        thickness: 2,
        color: rgb(0.23, 0.51, 0.96),
      });

      page.drawText('CONTROLE OPERACIONAL DE SETORES E CICLOS', {
        x: tableX + 12,
        y: 796,
        size: 11.5,
        font: fontBold,
        color: rgb(0.97, 0.98, 0.99),
      });
      page.drawText('SEKUNDO ENGINE — PAINEL AGNOSTICO DE COBERTURA', {
        x: tableX + 12,
        y: 782,
        size: 7.5,
        font: fontRegular,
        color: rgb(0.58, 0.64, 0.72),
      });
      page.drawText(`CICLO ${toWinAnsiSafe(currentYear)}`, {
        x: tableX + tableW - 82,
        y: 790,
        size: 10,
        font: fontBold,
        color: rgb(0.22, 0.74, 0.97),
      });

      // Column Header Bar (#1E293B)
      const headerTopY = 766;
      const headerH = 24;
      const headerBottomY = headerTopY - headerH;

      page.drawRectangle({
        x: tableX,
        y: headerBottomY,
        width: tableW,
        height: headerH,
        color: rgb(0.12, 0.16, 0.23),
      });

      page.drawText('SETOR / LOCAL', {
        x: tableX + 6,
        y: headerBottomY + 8,
        size: 7,
        font: fontBold,
        color: rgb(0.97, 0.98, 0.99),
      });
      page.drawText('ULT. CICLO', {
        x: tableX + colTerrW + 6,
        y: headerBottomY + 8,
        size: 7,
        font: fontBold,
        color: rgb(0.97, 0.98, 0.99),
      });

      for (let c = 0; c < 4; c++) {
        const cx = tableX + colTerrW + colLastW + c * colCycleW;
        const fittedHdr = fitTextToWidth(
          `CICLO 0${c + 1} (RESP. / DATAS)`,
          fontBold,
          6.2,
          colCycleW - 8,
          5.4
        );
        page.drawText(fittedHdr.text, {
          x: cx + 4,
          y: headerBottomY + 8,
          size: fittedHdr.size,
          font: fontBold,
          color: rgb(0.89, 0.91, 0.94),
        });
      }

      // Render 20 clean flat zebra rows per page (no split sub-cells)
      const rowH = 33;
      let cursorY = headerBottomY;

      for (let r = 0; r < rowsPerPage; r++) {
        const rowBottomY = cursorY - rowH;
        const rowData = pageRows[r];
        const fillRgb = r % 2 === 0 ? rgb(0.97, 0.98, 0.99) : rgb(1, 1, 1);

        page.drawRectangle({
          x: tableX,
          y: rowBottomY,
          width: tableW,
          height: rowH,
          color: fillRgb,
          borderColor: rgb(0.8, 0.84, 0.88),
          borderWidth: 0.5,
        });

        page.drawLine({
          start: { x: tableX + colTerrW, y: cursorY },
          end: { x: tableX + colTerrW, y: rowBottomY },
          thickness: 0.5,
          color: rgb(0.8, 0.84, 0.88),
        });
        page.drawLine({
          start: { x: tableX + colTerrW + colLastW, y: cursorY },
          end: { x: tableX + colTerrW + colLastW, y: rowBottomY },
          thickness: 0.5,
          color: rgb(0.8, 0.84, 0.88),
        });

        if (rowData) {
          totalRenderedRows++;
          const fittedCode = fitTextToWidth(rowData.territoryNumber, fontBold, 7.5, colTerrW - 10, 6.2);
          const fittedLoc = fitTextToWidth(rowData.locality, fontRegular, 6.4, colTerrW - 10, 5.4);
          const fittedLast = fitTextToWidth(rowData.lastCompletedDate, fontRegular, 6.8, colLastW - 10, 5.6);

          page.drawText(fittedCode.text, {
            x: tableX + 5,
            y: rowBottomY + 19,
            size: fittedCode.size,
            font: fontBold,
            color: rgb(0.06, 0.09, 0.16),
          });
          if (fittedLoc.text) {
            page.drawText(fittedLoc.text, {
              x: tableX + 5,
              y: rowBottomY + 8,
              size: fittedLoc.size,
              font: fontRegular,
              color: rgb(0.28, 0.33, 0.41),
            });
          }
          if (fittedLast.text) {
            page.drawText(fittedLast.text, {
              x: tableX + colTerrW + 5,
              y: rowBottomY + 13,
              size: fittedLast.size,
              font: fontRegular,
              color: rgb(0.2, 0.25, 0.33),
            });
          }
        }

        for (let c = 0; c < 4; c++) {
          const cx = tableX + colTerrW + colLastW + c * colCycleW;
          if (c > 0) {
            page.drawLine({
              start: { x: cx, y: cursorY },
              end: { x: cx, y: rowBottomY },
              thickness: 0.4,
              color: rgb(0.88, 0.91, 0.94),
            });
          }

          const cycle = rowData?.fourCycles[c];
          if (cycle) {
            const fittedAssignee = fitTextToWidth(cycle.assignedTo, fontBold, 6.8, colCycleW - 8, 5.4);
            const safeStart = toWinAnsiSafe(cycle.assignedAt).slice(0, 10);
            const safeEnd = toWinAnsiSafe(cycle.completedAt || '').slice(0, 10);
            const dateRange = safeEnd ? `${safeStart} -> ${safeEnd}` : safeStart;
            const fittedDates = fitTextToWidth(dateRange, fontRegular, 6.0, colCycleW - 8, 5.0);

            page.drawText(fittedAssignee.text, {
              x: cx + 4,
              y: rowBottomY + 19,
              size: fittedAssignee.size,
              font: fontBold,
              color: rgb(0.06, 0.09, 0.16),
            });
            page.drawText(fittedDates.text, {
              x: cx + 4,
              y: rowBottomY + 8,
              size: fittedDates.size,
              font: fontRegular,
              color: rgb(0.39, 0.45, 0.55),
            });
          }
        }

        cursorY = rowBottomY;
      }

      // Clean Sekundo Footer
      page.drawText(
        'SEKUNDO ENGINE — Relatorio gerado localmente (100% agnostico e offline).',
        {
          x: tableX,
          y: cursorY - 14,
          size: 7.5,
          font: fontRegular,
          color: rgb(0.39, 0.45, 0.55),
        }
      );
    }
  }

  // Optional Section: Printable Quadra Cards (Tactical Cards)
  if (includeQuadraCardsEffective && quadras.length > 0) {
    let page = pdfDoc.addPage([595.28, 841.89]);
    let y = 795;

    page.drawText('CARTOES TATICOS DE QUADRAS & RUAS DELIMITADORAS', {
      x: 40,
      y,
      size: 12,
      font: fontBold,
      color: rgb(0.07, 0.09, 0.15),
    });
    y -= 18;

    const cardInnerW = 498;
    const minBottomY = 50;
    const streetRowH = 13;

    for (const q of quadras) {
      const baseTitle = formatDeduplicatedQuadraTitle(q.territoryNumber, q.label);
      const statsSuffix = ` - ${q.workedUnits}/${q.totalUnits} (${q.coveragePercent}%)`;
      const perimText = formatQuadraPerimeterDescription(q.perimeterStreets);

      // Paginate ALL streets across one or more continuation cards — zero dropped streets!
      const streetsList = q.streets.length > 0 ? q.streets : [];
      let streetCursor = 0;
      let isContinuation = false;

      do {
        const availableH = y - minBottomY;
        const headerOverhead = isContinuation ? 30 : 44;
        const maxStreetsHere = Math.max(
          1,
          Math.floor((availableH - headerOverhead - 12) / streetRowH)
        );
        if (availableH < headerOverhead + streetRowH + 14) {
          page = pdfDoc.addPage([595.28, 841.89]);
          y = 795;
          continue;
        }

        const chunkStreets = streetsList.slice(streetCursor, streetCursor + maxStreetsHere);
        const cardHeight = headerOverhead + Math.max(1, chunkStreets.length) * streetRowH + 8;

        page.drawRectangle({
          x: 40,
          y: y - cardHeight + 12,
          width: 515,
          height: cardHeight,
          borderColor: rgb(0.75, 0.78, 0.84),
          borderWidth: 1,
          color: rgb(0.98, 0.99, 1),
        });

        const headingRaw = isContinuation
          ? `${baseTitle} (cont.)${statsSuffix}`
          : `${baseTitle}${statsSuffix}`;
        const fittedTitle = fitTextToWidth(headingRaw, fontBold, 9.5, cardInnerW, 7.2);
        page.drawText(fittedTitle.text, {
          x: 48,
          y: y - 2,
          size: fittedTitle.size,
          font: fontBold,
          color: rgb(0.08, 0.12, 0.2),
        });

        let sy = y - 16;
        if (!isContinuation) {
          const fittedPerim = fitTextToWidth(perimText, fontRegular, 8.2, cardInnerW, 6.6);
          page.drawText(fittedPerim.text, {
            x: 48,
            y: sy,
            size: fittedPerim.size,
            font: fontRegular,
            color: rgb(0.3, 0.36, 0.45),
          });
          sy -= 14;
        }

        if (chunkStreets.length === 0) {
          page.drawText('Sem enderecos cadastrados neste setor.', {
            x: 54,
            y: sy,
            size: 8,
            font: fontRegular,
            color: rgb(0.45, 0.5, 0.58),
          });
        } else {
          for (const st of chunkStreets) {
            const nums = st.units
              .map((u) => `${u.worked === 1 ? '[OK]' : '[ ]'} ${u.numberOrComplement}`)
              .join('  ');
            const fittedStreet = fitTextToWidth(
              `${st.streetName}: ${nums}`,
              fontRegular,
              7.8,
              cardInnerW - 10,
              6.4
            );
            page.drawText(fittedStreet.text, {
              x: 54,
              y: sy,
              size: fittedStreet.size,
              font: fontRegular,
              color: rgb(0.18, 0.22, 0.3),
            });
            sy -= streetRowH;
          }
        }

        y -= cardHeight + 10;
        streetCursor += chunkStreets.length;
        isContinuation = true;
      } while (streetCursor < streetsList.length);
    }
  }

  // Stamp page numbers (1/N) on all pages
  const allPages = pdfDoc.getPages();
  const totalPages = allPages.length;
  allPages.forEach((p, idx) => {
    p.drawText(`${idx + 1}/${totalPages}`, {
      x: 542,
      y: 42,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.15, 0.15, 0.15),
    });
  });

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBytes,
    territoryCount: recencyList.length,
    quadraCount: quadras.length,
    totalUnits,
    workedUnits,
    rowCount: totalRenderedRows,
  };
}
