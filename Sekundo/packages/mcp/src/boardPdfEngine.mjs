/**
 * @heisslab/sekundo-mcp — Zero-Dependency Single-Sheet A4 Notice Board Engine (`boardPdfEngine.mjs`)
 *
 * Pure Node.js ESM (0 external npm dependencies):
 * - Generates & parses Sekundo `.sdoc.yaml` Single-Sheet Notice Board documents (`100% compatible`
 *   with `@sekundo/core/doc` and Sekundo App `/studio` & `/pdf-forms`).
 * - Renders valid, standards-compliant PDF 1.4 single-page A4 vector documents:
 *     * `editable: false` -> Print-ready flattened vector Notice Board (1 page A4)
 *     * `editable: true`  -> Interactive native AcroForm PDF (`/AcroForm` + `/Tx` `/Widget` fields)
 *       so every header and assignment cell can be edited directly inside PDF viewers, Sekundo App, or MCP!
 */

const PT_PER_MM = 72 / 25.4;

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

// Compact Helvetica proportional width ratios (fraction of 1em) for zero-dep metric fitting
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

/**
 * Fits text inside `maxWidthPt` by auto-shrinking fontSize down to `minFontSizePt`
 * and truncating cleanly with `...` only if still wider.
 */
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

  // Step 1: Progressive auto-shrink (down to 78% of nominal, floor 4.8pt)
  const minSize = Number(Math.max(4.8, size * 0.78).toFixed(1));
  while (size > minSize && widthPt > usableW) {
    size = Number(Math.max(minSize, size - 0.3).toFixed(1));
    widthPt = estimateHelveticaWidthPt(safe, size, isBold);
  }
  if (widthPt <= usableW) {
    return { text: safe, fontSize: size, widthPt, truncated: false };
  }

  // Step 2: Binary-search truncation with ellipsis "..."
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
  const rawItems = Array.isArray(input.assignments) && input.assignments.length > 0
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

  return {
    title: String(input.title || 'QUADRO DE DESIGNACOES').trim(),
    subtitle: String(input.subtitle || 'Unidade Operacional — Folha Unica para Quadro de Avisos').trim(),
    periodLabel: String(input.periodLabel || input.period || autoPeriod).trim(),
    footerNote: String(
      input.footerNote || input.footer || `Quadro Geral (${assignments.length} designacoes) — Editavel via Sekundo App & MCP`
    ).trim(),
    orientation: input.orientation === 'landscape' ? 'landscape' : 'portrait',
    columns: input.columns === 1 || input.columns === 2 ? input.columns : 'auto',
    assignments,
  };
}

export function computeBoardLayout(state) {
  const isLandscape = state.orientation === 'landscape';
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

  // Build rows with optional group headers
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
  const colCount =
    state.columns === 1 || state.columns === 2
      ? state.columns
      : (isLandscape ? totalUnits > 16 : totalUnits > 26)
        ? 2
        : 1;

  const colGap = colCount === 2 ? 4 : 0;
  const colW = Number(((usableW - colGap * (colCount - 1)) / colCount).toFixed(2));

  const colSlices = colCount === 1 ? [rows] : [[], []];
  if (colCount === 2) {
    let acc = 0;
    let split = Math.ceil(rows.length / 2);
    for (let i = 0; i < rows.length; i++) {
      acc += rows[i].kind === 'group' ? 0.78 : 1;
      if (acc >= totalUnits / 2) {
        split = i + 1;
        break;
      }
    }
    if (split > 1 && rows[split - 1]?.kind === 'group') split -= 1;
    colSlices[0] = rows.slice(0, split);
    colSlices[1] = rows.slice(split);
  }

  const maxColUnits = Math.max(
    1,
    ...colSlices.map((s) => s.reduce((acc, r) => acc + (r.kind === 'group' ? 0.78 : 1), 0))
  );
  const rowH = Number(Math.max(4.4, Math.min(colCount === 1 ? 9.6 : 7.4, availH / maxColUnits)).toFixed(2));
  const groupRowH = Number(Math.max(3.8, Math.min(6.4, rowH * 0.76)).toFixed(2));
  const fontSizePt = Number(Math.max(5.5, Math.min(colCount === 1 ? 8.6 : 7.2, rowH * 0.92)).toFixed(1));
  const groupFontSizePt = Number(Math.max(5.5, Math.min(7.5, fontSizePt - 0.3)).toFixed(1));

  const rects = [
    { id: 'board_hdr_bg', x: margin, y: headerTopY, w: usableW, h: headerH, fill: '#F1F5F9', stroke: '#CBD5E1', strokeWidth: 0.35 },
    { id: 'board_hdr_left_bar', x: margin, y: headerTopY, w: 2.2, h: headerH, fill: '#0F172A', stroke: '#0F172A', strokeWidth: 0.1 },
  ];
  const lines = [
    { id: 'board_hdr_accent', x1: margin, y1: Number((headerTopY + headerH).toFixed(2)), x2: Number((margin + usableW).toFixed(2)), y2: Number((headerTopY + headerH).toFixed(2)), stroke: '#2563EB', strokeWidth: 0.9 },
  ];
  const texts = [];
  const fields = [
    { key: 'board_title', value: state.title, x: margin + 4.5, y: headerTopY + 2.2, w: Number((usableW * 0.64).toFixed(2)), h: 6.5, size: 11.5, weight: 'bold', align: 'left', color: '#0F172A' },
    { key: 'board_subtitle', value: state.subtitle, x: margin + 4.5, y: headerTopY + (isLandscape ? 9.5 : 10.5), w: Number((usableW * 0.67).toFixed(2)), h: 5.2, size: 7.5, weight: 'normal', align: 'left', color: '#334155' },
    { key: 'board_period', value: state.periodLabel, x: Number((margin + usableW * 0.7).toFixed(2)), y: headerTopY + 5.2, w: Number((usableW * 0.3 - 3.5).toFixed(2)), h: 6.5, size: 8.5, weight: 'bold', align: 'right', color: '#1D4ED8' },
  ];

  const showRoomCol = colCount === 1;
  const partRatio = showRoomCol ? 0.44 : 0.50;
  const whoRatio = showRoomCol ? 0.38 : 0.50;
  const roomRatio = showRoomCol ? 0.18 : 0;

  let renderedItems = 0;
  let omittedItems = 0;

  for (let colIdx = 0; colIdx < colCount; colIdx++) {
    const colX = Number((margin + colIdx * (colW + colGap)).toFixed(2));
    const thY = Number((headerTopY + headerH + 2.5).toFixed(2));
    const partW = Number((colW * partRatio).toFixed(2));
    const whoW = Number((colW * whoRatio).toFixed(2));
    const roomW = Number((colW * roomRatio).toFixed(2));

    rects.push({ id: `tbl_hdr_bg_c${colIdx}`, x: colX, y: thY, w: colW, h: tableHeaderH, fill: '#1E293B', stroke: '#1E293B', strokeWidth: 0.2 });
    texts.push(
      { id: `tbl_hdr_part_c${colIdx}`, x: Number((colX + 1.8).toFixed(2)), y: Number((thY + 1.6).toFixed(2)), w: Number((partW - 2.5).toFixed(2)), text: 'DESIGNACAO / ATIVIDADE', size: 6.5, weight: 'bold', align: 'left', color: '#F8FAFC' },
      { id: `tbl_hdr_who_c${colIdx}`, x: Number((colX + partW + 1.5).toFixed(2)), y: Number((thY + 1.6).toFixed(2)), w: Number((whoW - 2.5).toFixed(2)), text: 'RESPONSAVEL / APOIO', size: 6.5, weight: 'bold', align: 'left', color: '#F8FAFC' }
    );
    if (showRoomCol) {
      texts.push({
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
    let zebra = 0;
    for (let rIdx = 0; rIdx < colSlices[colIdx].length; rIdx++) {
      const row = colSlices[colIdx][rIdx];
      const h = row.kind === 'group' ? groupRowH : rowH;
      if (curY + h > bodyBottomY + 0.5) {
        if (row.kind === 'item') omittedItems++;
        continue;
      }

      if (row.kind === 'group') {
        rects.push(
          { id: `grp_bg_c${colIdx}_r${rIdx}`, x: colX, y: Number(curY.toFixed(2)), w: colW, h: groupRowH, fill: '#E2E8F0', stroke: '#CBD5E1', strokeWidth: 0.2 },
          { id: `grp_bar_c${colIdx}_r${rIdx}`, x: colX, y: Number(curY.toFixed(2)), w: 1.8, h: groupRowH, fill: '#2563EB', stroke: '#2563EB', strokeWidth: 0.1 }
        );
        texts.push({
          id: `grp_txt_c${colIdx}_r${rIdx}`,
          x: Number((colX + 3.2).toFixed(2)),
          y: Number((curY + Math.max(0.6, (groupRowH - groupFontSizePt * 0.36) / 2)).toFixed(2)),
          w: Number((colW - 4.5).toFixed(2)),
          text: row.groupTitle,
          size: groupFontSizePt,
          weight: 'bold',
          align: 'left',
          color: '#0F172A',
        });
        zebra = 0;
      } else {
        const it = row.item;
        const seq = row.itemIndex + 1;
        renderedItems++;
        rects.push({ id: `row_bg_${seq}`, x: colX, y: Number(curY.toFixed(2)), w: colW, h: rowH, fill: zebra % 2 === 0 ? '#FFFFFF' : '#F8FAFC', stroke: '#CBD5E1', strokeWidth: 0.2 });
        zebra++;
        lines.push({ id: `row_div1_${seq}`, x1: Number((colX + partW).toFixed(2)), y1: Number(curY.toFixed(2)), x2: Number((colX + partW).toFixed(2)), y2: Number((curY + rowH).toFixed(2)), stroke: '#E2E8F0', strokeWidth: 0.2 });
        if (showRoomCol) {
          lines.push({ id: `row_div2_${seq}`, x1: Number((colX + partW + whoW).toFixed(2)), y1: Number(curY.toFixed(2)), x2: Number((colX + partW + whoW).toFixed(2)), y2: Number((curY + rowH).toFixed(2)), stroke: '#E2E8F0', strokeWidth: 0.2 });
        }
        const whoText = it.assistant ? `${it.assignee} / ${it.assistant}` : it.assignee;
        fields.push(
          { key: `slot_${seq}_part`, value: it.partTitle, x: Number((colX + 1.4).toFixed(2)), y: Number((curY + 0.35).toFixed(2)), w: Number((partW - 2.4).toFixed(2)), h: Number((rowH - 0.7).toFixed(2)), size: fontSizePt, weight: 'normal', align: 'left', color: '#1E293B' },
          { key: `slot_${seq}_assignee`, value: whoText, x: Number((colX + partW + 1.4).toFixed(2)), y: Number((curY + 0.35).toFixed(2)), w: Number((whoW - 2.4).toFixed(2)), h: Number((rowH - 0.7).toFixed(2)), size: fontSizePt, weight: 'bold', align: 'left', color: '#0F172A' }
        );
        if (showRoomCol) {
          fields.push({
            key: `slot_${seq}_meta`,
            value: [it.date, it.room].filter(Boolean).join(' · '),
            x: Number((colX + partW + whoW + 1.0).toFixed(2)),
            y: Number((curY + 0.35).toFixed(2)),
            w: Number((roomW - 2.0).toFixed(2)),
            h: Number((rowH - 0.7).toFixed(2)),
            size: Number(Math.max(5.5, fontSizePt - 0.6).toFixed(1)),
            weight: 'normal',
            align: 'right',
            color: '#475569',
          });
        }
      }
      curY = Number((curY + h).toFixed(2));
    }
  }

  const footerY = Number((pageH - margin - footerH + 1).toFixed(2));
  lines.push({ id: 'board_footer_div', x1: margin, y1: Number((footerY - 1.2).toFixed(2)), x2: Number((margin + usableW).toFixed(2)), y2: Number((footerY - 1.2).toFixed(2)), stroke: '#CBD5E1', strokeWidth: 0.25 });
  fields.push({
    key: 'board_footer',
    value: omittedItems > 0 ? `${state.footerNote} (+${omittedItems} excedentes)` : state.footerNote,
    x: margin,
    y: footerY,
    w: usableW,
    h: 5.5,
    size: 7,
    weight: 'normal',
    align: 'left',
    color: '#475569',
  });

  return { pageW, pageH, colCount, rects, lines, texts, fields, renderedItems, omittedItems };
}

export function buildBoardSdocYaml(input) {
  const state = normalizeBoardState(input);
  const geom = computeBoardLayout(state);
  const metaPayload = {
    columns: state.columns,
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
    '# quadro-designacoes.sdoc.yaml — Quadro Geral de Designações em Folha Única A4 (Sekundo)',
    '# Editável pelo Sekundo App (Estúdio YAML ⇄ mm / Formulários PDF) ou via MCP (@heisslab/sekundo-mcp).',
    `# sekundo-board-meta: ${encodedMeta}`,
    'sdoc: 1',
    `name: "${yamlSafe(state.title)} (Folha Unica A4)"`,
    'page:',
    '  format: a4',
    `  orientation: ${state.orientation}`,
    '  unit: mm',
    'fonts:',
    '  body:',
    '    family: Helvetica',
    'fields:',
  ];
  for (const f of geom.fields) {
    out.push(
      `  - { id: ${f.key}, from: grid, name: ${f.key}, page: 1, rect: [${f.x}, ${f.y}, ${f.w}, ${f.h}], bind: "input.${f.key}", size: ${f.size}, weight: ${f.weight}, align: ${f.align}, fieldType: text, defaultValue: "${yamlSafe(f.value)}" }`
    );
  }
  out.push(
    'layers:',
    '  - id: estrutura_quadro',
    '    name: Estrutura Visual do Quadro (A4 Folha Unica)',
    '    locked: true',
    '    items:'
  );
  for (const r of geom.rects) {
    out.push(`      - { id: ${r.id}, type: rect, x: ${r.x}, y: ${r.y}, w: ${r.w}, h: ${r.h}, fill: "${r.fill}", stroke: "${r.stroke}", stroke_width: ${r.strokeWidth} }`);
  }
  for (const l of geom.lines) {
    out.push(`      - { id: ${l.id}, type: line, x1: ${l.x1}, y1: ${l.y1}, x2: ${l.x2}, y2: ${l.y2}, stroke: "${l.stroke}", stroke_width: ${l.strokeWidth} }`);
  }
  out.push(
    '  - id: cabecalhos_quadro',
    '    name: Cabecalhos e Grupos',
    '    items:'
  );
  for (const t of geom.texts) {
    out.push(`      - { id: ${t.id}, type: text, x: ${t.x}, y: ${t.y}, w: ${t.w}, text: "${yamlSafe(t.text)}", size: ${t.size}, weight: ${t.weight}, align: ${t.align}, color: "${t.color}", max_lines: 1 }`);
  }
  out.push('');
  return { sdocYaml: out.join('\n'), state, geom };
}

/**
 * Inspects a Sekundo Notice Board `.sdoc.yaml` string and extracts its structured header + slots.
 */
export function inspectBoardSdocYaml(sdocYaml) {
  const src = String(sdocYaml || '');
  const oriMatch = src.match(/^\s*orientation:\s*(portrait|landscape)\s*$/m);
  const orientation = oriMatch ? oriMatch[1] : 'portrait';
  const fieldRe =
    /^\s*-\s*\{\s*id:\s*([A-Za-z0-9_]+)\s*,.*?defaultValue:\s*"((?:[^"\\]|\\.)*)"\s*\}\s*$/gm;

  const fieldMap = new Map();
  let m;
  while ((m = fieldRe.exec(src)) !== null) {
    const key = m[1];
    const val = m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    fieldMap.set(key, val);
  }

  const slotNums = new Set();
  for (const k of fieldMap.keys()) {
    const sm = k.match(/^slot_(\d+)_(part|assignee|meta)$/);
    if (sm) slotNums.add(Number(sm[1]));
  }
  const sortedNums = Array.from(slotNums).sort((a, b) => a - b);

  // Restore lossless group headers, date, room & columns metadata when embedded (preserves 2-col mode!)
  let metaRows = [];
  let columns = 'auto';
  const metaMatch = src.match(/^#\s*sekundo-board-meta:\s*([A-Za-z0-9+/=]+)\s*$/m);
  if (metaMatch) {
    try {
      const parsedMeta = JSON.parse(Buffer.from(metaMatch[1], 'base64').toString('utf8'));
      if (parsedMeta && Array.isArray(parsedMeta.rows)) {
        metaRows = parsedMeta.rows;
      }
      if (parsedMeta && (parsedMeta.columns === 1 || parsedMeta.columns === 2 || parsedMeta.columns === 'auto')) {
        columns = parsedMeta.columns;
      }
    } catch {
      // Ignore malformed comment metadata; rely on YAML fields
    }
  }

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
    orientation,
    columns,
    fieldCount: fieldMap.size,
    assignments,
  };
}

/**
 * Applies structured patches (header fields, slot updates by index/id, additions, removals)
 * to an inspected board state and regenerates the single-sheet A4 `.sdoc.yaml`.
 */
export function patchBoardState(currentState, patch = {}) {
  const next = normalizeBoardState(currentState);
  if (patch.title !== undefined) next.title = String(patch.title).trim();
  if (patch.subtitle !== undefined) next.subtitle = String(patch.subtitle).trim();
  if (patch.periodLabel !== undefined) next.periodLabel = String(patch.periodLabel).trim();
  if (patch.footerNote !== undefined) next.footerNote = String(patch.footerNote).trim();
  if (patch.orientation === 'portrait' || patch.orientation === 'landscape') {
    next.orientation = patch.orientation;
  }
  if (patch.columns === 'auto' || patch.columns === 1 || patch.columns === 2) {
    next.columns = patch.columns;
  }

  let list = next.assignments.map((a) => ({ ...a }));

  // Update existing slots by 1-based index or id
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

  // Remove slots by 1-based index or id
  if (Array.isArray(patch.removeIndices) && patch.removeIndices.length > 0) {
    const removeSet = new Set(patch.removeIndices.map(Number));
    list = list.filter((_, idx) => !removeSet.has(idx + 1));
  }
  if (Array.isArray(patch.removeIds) && patch.removeIds.length > 0) {
    const removeIdSet = new Set(patch.removeIds.map(String));
    list = list.filter((x) => !removeIdSet.has(x.id));
  }

  // Append new assignments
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
 * Pure Zero-Dependency PDF 1.4 Single-Page Notice Board Generator.
 * Produces a standards-compliant 1-page A4 PDF with Helvetica/Helvetica-Bold, crisp vector table,
 * and optional real interactive AcroForm `/Tx` fields (`editable: true`)!
 */
export function renderBoardToPdfBuffer(input, options = {}) {
  const editable = options.editable === true;
  const state = normalizeBoardState(input);
  const geom = computeBoardLayout(state);

  const pageWPt = mmToPt(geom.pageW);
  const pageHPt = mmToPt(geom.pageH);

  // Build page content stream
  const ops = [];
  for (const r of geom.rects) {
    const x = mmToPt(r.x);
    const y = pdfYFromTopMm(r.y, r.h, geom.pageH);
    const w = mmToPt(r.w);
    const h = mmToPt(r.h);
    const hasFill = r.fill && r.fill !== 'none';
    const hasStroke = r.stroke && r.stroke !== 'none';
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

  // Assemble PDF 1.4 objects
  // 1: Catalog, 2: Pages, 3: Page, 4: Font F1 (Helvetica), 5: Font F2 (Helvetica-Bold), 6: Content Stream
  // 7..N: AcroForm Widget Annotations (when editable === true), last: AcroForm Dict
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  // Reserve slots 1..6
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

  objects[0] = acroFormObjId
    ? `<< /Type /Catalog /Pages 2 0 R /AcroForm ${acroFormObjId} 0 R >>`
    : '<< /Type /Catalog /Pages 2 0 R >>';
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
    const entry = Buffer.from(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`, 'latin1');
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
    pageCount: 1,
    editable,
    fieldCount: geom.fields.length,
    columnCount: geom.colCount,
    renderedItems: geom.renderedItems,
    omittedItems: geom.omittedItems,
    state,
  };
}
