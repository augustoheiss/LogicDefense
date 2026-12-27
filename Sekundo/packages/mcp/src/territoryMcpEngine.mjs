/**
 * @heisslab/sekundo-mcp — Offline Territory GIS, LGPD Guard, Recency & Multi-Page PDF Engine (`territoryMcpEngine.mjs`)
 *
 * 100% zero-dependency pure Node.js ESM (`node:zlib` only), 100% offline, 100% Clean-Room.
 * Powers MCP tools:
 *  - #21 `sekundo_territory_import`
 *  - #22 `sekundo_territory_recency_and_assign`
 *  - #23 `sekundo_territory_render_pdf`
 */

import zlib from 'node:zlib';
import { parseCsvMatrix } from './privilegeRotationMcp.mjs';
import { fitTextToBoxWidthPt, renderBoardToPdfBuffer } from './boardPdfEngine.mjs';

const OBSERVATIONAL_LINE2_REGEX =
  /\b(se\s+mudou|mudou|investigar|verificar|checar|perguntar|procurar|falar\s+com|mora\b|morador|vizinh[oa]|ligar|telefone|celular|whatsapp|zap|n[aã]o\s+(mora|atende|quer|visitar|bater)|recusou|hostil|bravo|agressiv[oa]|dnc|estrangeir[oa]|idioma|cachorro|hor[aá]rio)\b/i;

const STRUCTURAL_COMPLEMENT_REGEX =
  /^(casa|apto?\.?|apartamento|bloco|bl\.?|torre|sala|sl\.?|loja|lj\.?|fundos|frente|sobrado|lote|lt\.?|quadra|qd\.?|andar|piso|km|cond\.?|vila|jardim|jd\.?|parque|pq\.?|bairro|centro|ed\.?|n[º°]?\.?\s*\d)/i;

export function sanitizeLine2Lgpd(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (OBSERVATIONAL_LINE2_REGEX.test(trimmed)) return '';
  if (/\b\d{4,5}[-\s]?\d{4}\b/.test(trimmed) || /@/.test(trimmed)) return '';
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  if (trimmed.length > 40 && words >= 5 && !STRUCTURAL_COMPLEMENT_REGEX.test(trimmed)) return '';
  return trimmed;
}

const HUB_KEYWORDS = ['ponto', 'hub', 'saida', 'saída', 'base'];

function parseRouteOrderInParens(segment, requireDegreeSymbol) {
  let pos = 0;
  while (pos < segment.length) {
    const open = segment.indexOf('(', pos);
    if (open === -1) return undefined;
    const close = segment.indexOf(')', open + 1);
    if (close === -1) return undefined;
    const inner = segment.slice(open + 1, close).trim();
    if (inner.length > 0 && inner.length <= 10) {
      const last = inner[inner.length - 1];
      const hasDegree = last === '°' || last === 'º' || last === 'o' || last === 'O';
      const numPart = (hasDegree ? inner.slice(0, -1) : inner).trim();
      if ((!requireDegreeSymbol || hasDegree) && /^\d+$/.test(numPart)) {
        return Number(numPart);
      }
    }
    pos = open + 1;
  }
  return undefined;
}

function findHubMarkerColonIndex(text) {
  const lower = text.toLowerCase();
  let bestColon = -1;
  for (const kw of HUB_KEYWORDS) {
    let from = 0;
    while (from < lower.length) {
      const idx = lower.indexOf(kw, from);
      if (idx === -1) break;
      let cursor = idx + kw.length;
      while (cursor < lower.length && (lower[cursor] === ' ' || lower[cursor] === '\t')) {
        cursor++;
      }
      if (lower[cursor] === ':') {
        if (bestColon === -1 || cursor < bestColon) {
          bestColon = cursor;
        }
        break;
      }
      from = idx + kw.length;
    }
  }
  return bestColon;
}

export function extractDispatchHubFromLocality(locality) {
  const text = String(locality || '').trim();
  if (!text) return { dispatchHub: undefined, routeOrder: undefined };
  const colonIdx = findHubMarkerColonIndex(text);
  if (colonIdx !== -1) {
    const afterColon = text.slice(colonIdx + 1).trimStart();
    let stopIdx = afterColon.length;
    for (let i = 0; i < afterColon.length; i++) {
      const ch = afterColon[i];
      if (ch === '(' || ch === '-' || ch === '–' || ch === '—' || ch === '|') {
        stopIdx = i;
        break;
      }
    }
    const dispatchHub = afterColon.slice(0, stopIdx).trim();
    if (dispatchHub) {
      const tail = afterColon.slice(stopIdx).trimStart();
      const routeOrder = tail.startsWith('(')
        ? parseRouteOrderInParens(tail.slice(0, tail.indexOf(')') + 1), false)
        : undefined;
      return { dispatchHub, routeOrder };
    }
  }
  return {
    dispatchHub: undefined,
    routeOrder: parseRouteOrderInParens(text, true),
  };
}

function normalizeTerritoryCode(raw) {
  const t = String(raw || '').trim();
  if (!t) return 'T01.01.01';
  if (/^T\d{2}\.\d{2}\.\d{2}$/i.test(t)) return t.toUpperCase();
  if (/^\d{2}[.\-]\d{2}[.\-]\d{2}$/.test(t)) return 'T' + t.replace(/-/g, '.');
  return t;
}

const XML_NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function xmlDecode(str) {
  return String(str || '').replace(/&(amp|lt|gt|quot|apos|#(\d+));/g, (full, name, dec) => {
    if (dec !== undefined) return String.fromCharCode(Number(dec));
    return XML_NAMED_ENTITIES[name] ?? full;
  });
}

function colRefToIndex(ref) {
  const letters = String(ref || '').replace(/[^A-Z]/gi, '').toUpperCase();
  let n = 0;
  for (let i = 0; i < letters.length; i++) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, n - 1);
}

const MAX_XLSX_ENTRIES = 128;
const MAX_XLSX_ENTRY_BYTES = 10 * 1024 * 1024;
const MAX_XLSX_TOTAL_BYTES = 25 * 1024 * 1024;

/**
 * Zero-dependency OpenXML `.xlsx` ZIP reader supporting method=0 (stored) and method=8 (DEFLATE)
 * with strict ZIP-bomb decompression bounds (HIGH-03).
 */
export function parseXlsxBufferToGrid(buf) {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const entries = new Map();
  let offset = 0;
  let entryCount = 0;
  let totalDecompressedBytes = 0;
  while (offset + 30 <= bytes.length) {
    const sig = bytes.readUInt32LE(offset);
    if (sig !== 0x04034b50) {
      offset++;
      continue;
    }
    if (++entryCount > MAX_XLSX_ENTRIES) {
      throw new Error('XLSX Guard: archive exceeds maximum allowed entry count (128).');
    }
    const method = bytes.readUInt16LE(offset + 8);
    const compSize = bytes.readUInt32LE(offset + 18);
    const nameLen = bytes.readUInt16LE(offset + 26);
    const extraLen = bytes.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    if (dataStart > bytes.length || compSize > bytes.length - dataStart) break;
    const entryName = bytes.subarray(nameStart, nameStart + nameLen).toString('utf8');
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);
    if (entryName.endsWith('.xml')) {
      try {
        const xmlBuf =
          method === 8
            ? zlib.inflateRawSync(rawSlice, { maxOutputLength: MAX_XLSX_ENTRY_BYTES })
            : rawSlice;
        if (xmlBuf.length > MAX_XLSX_ENTRY_BYTES) {
          throw new Error('XLSX Guard: entry exceeds maximum decompressed size.');
        }
        totalDecompressedBytes += xmlBuf.length;
        if (totalDecompressedBytes > MAX_XLSX_TOTAL_BYTES) {
          throw new Error('XLSX Guard: archive exceeds cumulative decompressed size cap (25 MB).');
        }
        entries.set(entryName, xmlBuf.toString('utf8'));
      } catch (err) {
        if (String(err?.message || '').includes('XLSX Guard') || err?.code === 'ERR_BUFFER_TOO_LARGE') {
          throw err;
        }
        // skip corrupted XML slice
      }
    }
    offset = dataStart + Math.max(compSize, 1);
  }

  // Parse shared strings
  const sharedStrings = [];
  const ssXml = entries.get('xl/sharedStrings.xml');
  if (ssXml) {
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRe.exec(ssXml)) !== null) {
      const parts = [];
      const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      let tm;
      while ((tm = tRe.exec(m[1])) !== null) parts.push(xmlDecode(tm[1]));
      sharedStrings.push(parts.join(''));
    }
  }

  const sheetXml =
    entries.get('xl/worksheets/sheet1.xml') ||
    Array.from(entries.entries()).find(([k]) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))?.[1];
  if (!sheetXml) return [];

  const grid = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(sheetXml)) !== null) {
    const rowArr = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cm;
    let fallbackIdx = 0;
    while ((cm = cellRe.exec(rm[1])) !== null) {
      const attrs = cm[1];
      const inner = cm[2];
      const rMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
      const tMatch = attrs.match(/\bt="([^"]+)"/i);
      const colIdx = rMatch ? colRefToIndex(rMatch[1]) : fallbackIdx;
      fallbackIdx = colIdx + 1;
      const cellType = tMatch ? tMatch[1] : '';

      let val = '';
      if (cellType === 'inlineStr') {
        const tm = inner.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
        val = tm ? xmlDecode(tm[1]) : '';
      } else {
        const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
        const rawV = vm ? xmlDecode(vm[1]) : '';
        if (cellType === 's') {
          val = sharedStrings[Number(rawV)] ?? '';
        } else {
          val = rawV;
        }
      }
      while (rowArr.length <= colIdx) rowArr.push('');
      rowArr[colIdx] = val.trim();
    }
    if (rowArr.some((c) => c !== '')) grid.push(rowArr);
  }
  return grid;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseBrOrIsoDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (br) return new Date(`${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}T00:00:00Z`);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(`${iso[1]}-${iso[2]}-${iso[3]}T00:00:00Z`);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Runs deterministic GIS & operational quality preflight over imported territories/addresses.
 */
export function runGisQualityPreflightOffline(addresses, territories, historyByTerritory = {}, referenceDateStr) {
  const refDate = parseBrOrIsoDate(referenceDateStr) || new Date();
  const missingGps = [];
  const missingStreetLine = [];
  const coordMap = new Map();
  const duplicateCoordinates = [];
  const hiddenCount = addresses.filter((a) => a.hideOnMap).length;

  const byTerritoryPts = new Map();
  for (const a of addresses) {
    if (!a.line || a.line === 'Logradouro não informado') {
      missingStreetLine.push({ territoryNumber: a.territoryNumber, id: a.id });
    }
    if (!Number.isFinite(a.lat) || !Number.isFinite(a.lng) || (a.lat === 0 && a.lng === 0)) {
      missingGps.push({ territoryNumber: a.territoryNumber, id: a.id, line: a.line || '' });
    } else {
      const key = `${a.lat.toFixed(5)},${a.lng.toFixed(5)}`;
      if (coordMap.has(key)) {
        duplicateCoordinates.push({ coord: key, first: coordMap.get(key), duplicate: { territoryNumber: a.territoryNumber, id: a.id } });
      } else {
        coordMap.set(key, { territoryNumber: a.territoryNumber, id: a.id });
      }
      if (!byTerritoryPts.has(a.territoryNumber)) byTerritoryPts.set(a.territoryNumber, []);
      byTerritoryPts.get(a.territoryNumber).push(a);
    }
  }

  // Outlier detection: distance from sector medoid > max(1.5 km, 3.5 * IQR)
  const coordinateOutliers = [];
  for (const [tNum, pts] of byTerritoryPts.entries()) {
    if (pts.length < 4) continue;
    const sortedLat = [...pts].map((p) => p.lat).sort((a, b) => a - b);
    const sortedLng = [...pts].map((p) => p.lng).sort((a, b) => a - b);
    const medLat = sortedLat[Math.floor(sortedLat.length / 2)];
    const medLng = sortedLng[Math.floor(sortedLng.length / 2)];
    const dists = pts.map((p) => ({ pt: p, km: haversineKm(medLat, medLng, p.lat, p.lng) }));
    const sortedD = dists.map((d) => d.km).sort((a, b) => a - b);
    const q1 = sortedD[Math.floor(sortedD.length * 0.25)];
    const q3 = sortedD[Math.floor(sortedD.length * 0.75)];
    const thresholdKm = Math.max(1.5, (q3 - q1) * 3.5 + q3);
    for (const d of dists) {
      if (d.km > thresholdKm) {
        coordinateOutliers.push({
          territoryNumber: tNum,
          id: d.pt.id,
          line: d.pt.line,
          distanceFromMedoidKm: Number(d.km.toFixed(2)),
          thresholdKm: Number(thresholdKm.toFixed(2)),
        });
      }
    }
  }

  // Overdue open territories & operator load concentration
  const overdueOpen60d = [];
  const overdueOpen90d = [];
  const openCountByOperator = Object.create(null);
  for (const t of territories) {
    const hist = historyByTerritory[t.territoryNumber];
    const cycles = Array.isArray(hist?.cycles) ? hist.cycles : Array.isArray(hist) ? hist : [];
    const openCycle = cycles.find((c) => c.assignedAt && !c.completedAt);
    if (openCycle) {
      const op = String(openCycle.assignedTo || 'Operador').trim();
      openCountByOperator[op] = (openCountByOperator[op] || 0) + 1;
      const startDate = parseBrOrIsoDate(openCycle.assignedAt);
      if (startDate) {
        const days = Math.floor((refDate.getTime() - startDate.getTime()) / 86400000);
        if (days > 90) overdueOpen90d.push({ territoryNumber: t.territoryNumber, assignedTo: op, assignedAt: openCycle.assignedAt, daysOpen: days });
        else if (days > 60) overdueOpen60d.push({ territoryNumber: t.territoryNumber, assignedTo: op, assignedAt: openCycle.assignedAt, daysOpen: days });
      }
    }
  }

  const overloadedOperators = Object.entries(openCountByOperator)
    .filter(([, cnt]) => cnt > 3)
    .map(([operator, openTerritories]) => ({ operator, openTerritories }));

  return {
    missingGpsCount: missingGps.length,
    missingGps,
    missingStreetLineCount: missingStreetLine.length,
    missingStreetLine,
    duplicateCoordinatesCount: duplicateCoordinates.length,
    duplicateCoordinates,
    coordinateOutliersCount: coordinateOutliers.length,
    coordinateOutliers,
    hiddenOnMapCount: hiddenCount,
    overdueOpen60dCount: overdueOpen60d.length,
    overdueOpen60d,
    overdueOpen90dCount: overdueOpen90d.length,
    overdueOpen90d,
    overloadedOperators,
  };
}

/**
 * Tool #21: Offline multi-format territory importer (.xlsx, .csv, .geojson, .json) with LGPD privacySafeMode=true default.
 */
export function importTerritoriesOffline(input = {}) {
  const privacySafeMode = input.privacySafeMode !== false;
  const format = String(input.format || '').toLowerCase() || (input.fileName?.toLowerCase().endsWith('.xlsx') ? 'xlsx' : input.fileName?.toLowerCase().endsWith('.geojson') ? 'geojson' : input.fileName?.toLowerCase().endsWith('.json') ? 'json' : 'csv');

  let rawRecords = [];
  let scrubbedNotesCount = 0;
  let scrubbedLine2Count = 0;

  if (format === 'xlsx') {
    const grid = parseXlsxBufferToGrid(input.buffer);
    if (grid.length >= 2) {
      const hdrs = grid[0].map((h) => String(h || '').trim().toLowerCase());
      for (let r = 1; r < grid.length; r++) {
        const obj = {};
        for (let c = 0; c < hdrs.length; c++) obj[hdrs[c]] = grid[r][c] ?? '';
        rawRecords.push(obj);
      }
    }
  } else if (format === 'csv') {
    const { headers, rows } = parseCsvMatrix(input.text || '');
    const hdrs = headers.map((h) => String(h || '').trim().toLowerCase());
    for (const row of rows) {
      const obj = {};
      for (let c = 0; c < hdrs.length; c++) obj[hdrs[c]] = row[c] ?? '';
      rawRecords.push(obj);
    }
  } else if (format === 'geojson') {
    const parsed = typeof input.text === 'string' ? JSON.parse(input.text) : input.json;
    const features = Array.isArray(parsed?.features) ? parsed.features : [];
    for (const f of features) {
      const props = f.properties || {};
      const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
      rawRecords.push({
        territory_number: props.territory_number || props.territoryNumber || props.name || 'T01.01.01',
        territory_locality: props.locality || props.territory_locality || props.name || '',
        line: props.line || props.street || props.address || '',
        line2: props.line2 || '',
        city: props.city || '',
        state: props.state || '',
        latitude: coords ? coords[1] : props.lat ?? '',
        longitude: coords ? coords[0] : props.lng ?? '',
        notes: props.notes || '',
      });
    }
  } else {
    const parsed = typeof input.text === 'string' ? JSON.parse(input.text) : input.json;
    rawRecords = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.addresses) ? parsed.addresses : [];
  }

  const territoriesMap = new Map();
  const addresses = [];

  for (let i = 0; i < rawRecords.length; i++) {
    const r = rawRecords[i];
    const tNum = normalizeTerritoryCode(r.territory_number || r.territorio || r.territorynumber || r.codigo || 'T01.01.01');
    const locality = String(r.territory_locality || r.nome_territorio || r.locality || '').trim();
    const { dispatchHub, routeOrder } = extractDispatchHubFromLocality(locality);
    const explicitHub = String(r.dispatch_hub || r.ponto_saida || '').trim() || dispatchHub;
    const explicitOrder = r.route_order ? Number(r.route_order) : routeOrder;

    const rawNotes = String(r.notes || r.observacoes || '').trim();
    if (privacySafeMode && rawNotes) scrubbedNotesCount++;
    const rawLine2 = String(r.line2 || r.complemento || '').trim();
    const cleanLine2 = privacySafeMode ? sanitizeLine2Lgpd(rawLine2) : rawLine2;
    if (privacySafeMode && rawLine2 && !cleanLine2) scrubbedLine2Count++;

    const latNum = Number(String(r.latitude ?? r.lat ?? '').replace(',', '.'));
    const lngNum = Number(String(r.longitude ?? r.lng ?? '').replace(',', '.'));
    const hasCoords = String(r.latitude ?? r.lat ?? '').trim() !== '' && String(r.longitude ?? r.lng ?? '').trim() !== '' && Number.isFinite(latNum) && Number.isFinite(lngNum);

    if (!territoriesMap.has(tNum)) {
      territoriesMap.set(tNum, {
        territoryNumber: tNum,
        locality,
        dispatchHub: explicitHub,
        routeOrder: explicitOrder,
        city: String(r.city || r.cidade || '').trim(),
        state: String(r.state || r.uf || '').trim(),
        addressCount: 0,
        workedCount: 0,
      });
    }
    const terr = territoriesMap.get(tNum);
    terr.addressCount++;
    const worked = String(r.status || '').toLowerCase() === 'worked' || Number(r.worked) === 1 ? 1 : 0;
    if (worked) terr.workedCount++;

    addresses.push({
      id: `addr-${String(i + 1).padStart(4, '0')}`,
      territoryNumber: tNum,
      locality,
      dispatchHub: explicitHub,
      routeOrder: explicitOrder,
      line: String(r.line || r.logradouro || '').trim(),
      line2: cleanLine2,
      city: String(r.city || r.cidade || '').trim(),
      state: String(r.state || r.uf || '').trim(),
      lat: hasCoords ? latNum : null,
      lng: hasCoords ? lngNum : null,
      worked,
      hideOnMap: String(r.hideonmap || r.hideOnMap || '').toLowerCase() === 'true',
      notes: privacySafeMode ? '' : rawNotes,
    });
  }

  const territories = Array.from(territoriesMap.values()).sort((a, b) => a.territoryNumber.localeCompare(b.territoryNumber));
  const preflight = runGisQualityPreflightOffline(addresses, territories);

  // Build LGPD-safe GeoJSON FeatureCollection
  const geojson = {
    type: 'FeatureCollection',
    features: addresses
      .filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lng))
      .map((a) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [a.lng, a.lat] },
        properties: {
          territoryNumber: a.territoryNumber,
          locality: a.locality,
          dispatchHub: a.dispatchHub || null,
          routeOrder: a.routeOrder ?? null,
          line: a.line || 'Logradouro não informado',
          line2: a.line2 || '',
          worked: a.worked,
        },
      })),
  };

  return {
    format,
    privacySafeMode,
    territoriesCount: territories.length,
    addressesCount: addresses.length,
    georeferencedCount: geojson.features.length,
    scrubbedNotesCount,
    scrubbedLine2Count,
    preflight,
    territories,
    addresses,
    geojson,
  };
}

/**
 * Tool #22: Territory recency ranking, overdue alerts & balanced assignment proposals.
 */
export function computeTerritoryRecencyAndAssignOffline(input = {}) {
  const territories = Array.isArray(input.territories) ? input.territories : [];
  const historyByTerritory = input.historyByTerritory || {};
  const refDate = parseBrOrIsoDate(input.referenceDate) || new Date();
  const maxOpenPerOperator = Math.max(1, Number(input.maxOpenPerOperator ?? 2));
  const topN = Math.max(1, Number(input.topN ?? 15));
  const targetYear = String(input.serviceYear || refDate.getUTCFullYear());

  const openList = [];
  const availableList = [];
  const operatorOpenLoad = {};

  for (const t of territories) {
    const tNum = normalizeTerritoryCode(t.territoryNumber || t.code || t);
    const locality = String(t.locality || '').trim();
    const h = historyByTerritory[tNum] || {};
    const cycles = Array.isArray(h.cycles) ? h.cycles : Array.isArray(h) ? h : [];

    const openCycle = cycles.find((c) => c.assignedAt && !c.completedAt);
    const completedCycles = cycles
      .filter((c) => c.completedAt)
      .map((c) => ({ ...c, _d: parseBrOrIsoDate(c.completedAt) }))
      .filter((c) => c._d)
      .sort((a, b) => b._d.getTime() - a._d.getTime());

    const lastCompleted = completedCycles[0];
    const workedInTargetYear = cycles.some((c) => String(c.serviceYear || '') === targetYear || (c.assignedAt && c.assignedAt.includes(targetYear)));

    if (openCycle) {
      const op = String(openCycle.assignedTo || 'Operador').trim();
      operatorOpenLoad[op] = (operatorOpenLoad[op] || 0) + 1;
      const startD = parseBrOrIsoDate(openCycle.assignedAt);
      const daysOpen = startD ? Math.max(0, Math.floor((refDate.getTime() - startD.getTime()) / 86400000)) : 0;
      openList.push({
        territoryNumber: tNum,
        locality,
        dispatchHub: t.dispatchHub,
        assignedTo: op,
        assignedAt: openCycle.assignedAt,
        daysOpen,
        severity: daysOpen > 90 ? 'critical_90d' : daysOpen > 60 ? 'warning_60d' : 'active',
      });
    } else {
      const daysSinceCompleted = lastCompleted
        ? Math.max(0, Math.floor((refDate.getTime() - lastCompleted._d.getTime()) / 86400000))
        : 9999;
      availableList.push({
        territoryNumber: tNum,
        locality,
        dispatchHub: t.dispatchHub,
        lastCompletedAt: lastCompleted?.completedAt || 'Nunca',
        daysSinceCompleted,
        neverWorkedInTargetYear: !workedInTargetYear,
      });
    }
  }

  openList.sort((a, b) => b.daysOpen - a.daysOpen);
  availableList.sort((a, b) => {
    if (a.neverWorkedInTargetYear !== b.neverWorkedInTargetYear) return a.neverWorkedInTargetYear ? -1 : 1;
    return b.daysSinceCompleted - a.daysSinceCompleted;
  });

  // Balanced assignment proposals
  const operators = (Array.isArray(input.operators) ? input.operators : []).map((o) =>
    typeof o === 'string' ? { name: o } : { name: String(o.name || 'Operador') }
  );
  const proposedAssignments = [];
  const simulatedLoad = { ...operatorOpenLoad };

  for (const cand of availableList.slice(0, topN)) {
    const eligible = operators
      .filter((op) => (simulatedLoad[op.name] || 0) < maxOpenPerOperator)
      .sort((a, b) => (simulatedLoad[a.name] || 0) - (simulatedLoad[b.name] || 0) || a.name.localeCompare(b.name));
    const chosen = eligible[0] || null;
    if (chosen) {
      simulatedLoad[chosen.name] = (simulatedLoad[chosen.name] || 0) + 1;
    }
    proposedAssignments.push({
      territoryNumber: cand.territoryNumber,
      locality: cand.locality,
      dispatchHub: cand.dispatchHub,
      lastCompletedAt: cand.lastCompletedAt,
      daysSinceCompleted: cand.daysSinceCompleted,
      suggestedOperator: chosen ? chosen.name : 'Sem operador abaixo do limite',
    });
  }

  return {
    referenceDate: refDate.toISOString().slice(0, 10),
    summary: {
      totalTerritories: territories.length,
      openCount: openList.length,
      overdue60dCount: openList.filter((o) => o.daysOpen > 60).length,
      overdue90dCount: openList.filter((o) => o.daysOpen > 90).length,
      availableCount: availableList.length,
      neverWorkedInTargetYearCount: availableList.filter((a) => a.neverWorkedInTargetYear).length,
    },
    openTerritories: openList,
    priorityAvailable: availableList.slice(0, topN),
    proposedAssignments,
  };
}

function pdfEsc(str) {
  const safe = String(str ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\r?\n/g, ' ');
  let out = '';
  for (let i = 0; i < safe.length; i++) {
    const ch = safe[i];
    const code = safe.charCodeAt(i);
    if (ch === '\\' || ch === '(' || ch === ')') out += '\\' + ch;
    else if (code >= 32 && code <= 126) out += ch;
    else if (code >= 160 && code <= 255) out += '\\' + code.toString(8).padStart(3, '0');
  }
  return out;
}

function buildMultiPagePdf14(pageStreams, pageW = 595.28, pageH = 841.89) {
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, then pairs of (PageObj, StreamObj)
  const objects = ['', '', '', ''];
  objects[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  const pageIds = [];

  for (let idx = 0; idx < pageStreams.length; idx++) {
    const pageNumFooter = `BT 0.39 0.45 0.55 rg /F1 7.5 Tf 1 0 0 1 540 22 Tm (${idx + 1}/${pageStreams.length}) Tj ET\n`;
    const streamStr = pageStreams[idx] + '\n' + pageNumFooter;
    const streamBytes = Buffer.from(streamStr, 'latin1');
    const pageId = objects.length + 1;
    const contentId = objects.length + 2;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    objects.push(`<< /Length ${streamBytes.length} >>\nstream\n${streamStr}endstream`);
    pageIds.push(pageId);
  }

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const offsets = [0];
  let pos = chunks[0].length;
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pos);
    const entry = Buffer.from(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`, 'latin1');
    chunks.push(entry);
    pos += entry.length;
  }
  const xrefPos = pos;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  chunks.push(Buffer.from(`${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(chunks);
}

/**
 * Tool #23: Offline Territory PDF Renderer (`priority_board` | `multi_cycle` | `quadra_cards`).
 */
export function renderTerritoryPdfOffline(input = {}) {
  const mode = String(input.mode || 'priority_board');
  const territories = Array.isArray(input.territories) ? input.territories : [];
  const addresses = Array.isArray(input.addresses) ? input.addresses : [];
  const historyByTerritory = input.historyByTerritory || {};

  if (mode === 'priority_board') {
    const recency = input.recencyReport || computeTerritoryRecencyAndAssignOffline(input);
    const assignments = [
      ...recency.openTerritories.slice(0, 15).map((o, idx) => ({
        id: `open_${idx + 1}`,
        sessionLabel: 'SETORES EM ABERTO / ATRASO',
        partTitle: `${o.territoryNumber} ${o.locality ? `- ${o.locality}` : ''}`.trim(),
        assignee: `${o.assignedTo} (${o.daysOpen}d)`,
        date: o.assignedAt,
        room: o.severity === 'critical_90d' ? 'CRITICO >90d' : o.severity === 'warning_60d' ? 'ALERTA >60d' : 'Ativo',
      })),
      ...recency.proposedAssignments.map((p, idx) => ({
        id: `prop_${idx + 1}`,
        sessionLabel: 'PROXIMA DESIGNACAO SUGERIDA',
        partTitle: `${p.territoryNumber} ${p.locality ? `- ${p.locality}` : ''}`.trim(),
        assignee: p.suggestedOperator,
        date: p.lastCompletedAt,
        room: p.dispatchHub || 'Disponivel',
      })),
    ];
    const rendered = renderBoardToPdfBuffer(
      {
        title: input.title || 'QUADRO DE TERRITORIOS — RECENCIA E PREVISAO',
        subtitle: input.subtitle || 'Sekundo MCP v3.2 — Relatorio Offline de Cobertura',
        periodLabel: recency.referenceDate,
        orientation: input.orientation || 'portrait',
        assignments,
      },
      { editable: input.editable === true }
    );
    return { mode, ...rendered };
  }

  if (mode === 'quadra_cards') {
    const byTerr = new Map();
    for (const t of territories) {
      byTerr.set(t.territoryNumber, { ...t, streets: new Map() });
    }
    for (const a of addresses) {
      if (!byTerr.has(a.territoryNumber)) {
        byTerr.set(a.territoryNumber, { territoryNumber: a.territoryNumber, locality: a.locality || '', streets: new Map() });
      }
      const grp = byTerr.get(a.territoryNumber);
      const rawLine = a.line || 'Logradouro nao informado';
      const [street, num] = rawLine.includes(',') ? [rawLine.split(',')[0].trim(), rawLine.split(',').slice(1).join(',').trim()] : [rawLine, 'S/N'];
      if (!grp.streets.has(street)) grp.streets.set(street, []);
      grp.streets.get(street).push(num || 'S/N');
    }

    const pages = [];
    let ops = ['BT 0.06 0.09 0.16 rg /F2 11 Tf 1 0 0 1 36 802 Tm (SEKUNDO — CARTOES TATICOS DE QUADRAS) Tj ET'];
    let y = 782;

    for (const grp of byTerr.values()) {
      const streetsArr = Array.from(grp.streets.entries());
      let cursor = 0;
      let cont = false;
      do {
        const headerH = 26;
        const maxRowsHere = Math.max(1, Math.floor((y - 54 - headerH) / 12));
        if (y - 54 < headerH + 18) {
          pages.push(ops.join('\n'));
          ops = ['BT 0.06 0.09 0.16 rg /F2 11 Tf 1 0 0 1 36 802 Tm (SEKUNDO — CARTOES TATICOS DE QUADRAS) Tj ET'];
          y = 782;
          continue;
        }
        const slice = streetsArr.slice(cursor, cursor + maxRowsHere);
        const cardH = headerH + Math.max(1, slice.length) * 12 + 8;
        ops.push(`q 0.98 0.99 1 rg 0.75 0.78 0.84 RG 0.8 w 36 ${(y - cardH).toFixed(1)} 523 ${cardH} re B Q`);
        const rawTitle = `[${grp.territoryNumber}] ${grp.locality || 'Setor'}${cont ? ' (cont.)' : ''}`;
        const fTitle = fitTextToBoxWidthPt(rawTitle, 9.2, true, 505);
        ops.push(`BT 0.06 0.09 0.16 rg /F2 ${fTitle.fontSize} Tf 1 0 0 1 44 ${(y - 15).toFixed(1)} Tm (${pdfEsc(fTitle.text)}) Tj ET`);
        let sy = y - 29;
        for (const [stName, nums] of slice) {
          const lineTxt = `${stName}: ${nums.map((n) => `[ ] ${n}`).join('  ')}`;
          const fLine = fitTextToBoxWidthPt(lineTxt, 7.6, false, 500);
          ops.push(`BT 0.18 0.22 0.30 rg /F1 ${fLine.fontSize} Tf 1 0 0 1 48 ${sy.toFixed(1)} Tm (${pdfEsc(fLine.text)}) Tj ET`);
          sy -= 12;
        }
        y -= cardH + 10;
        cursor += slice.length;
        cont = true;
      } while (cursor < streetsArr.length);
    }
    pages.push(ops.join('\n'));
    const pdfBuffer = buildMultiPagePdf14(pages);
    return { mode, pdfBuffer, pageCount: pages.length, territoryCount: byTerr.size, editable: false };
  }

  // Default: `multi_cycle` 4-column flat zebra ledger
  const serviceYears = Array.isArray(input.serviceYears) && input.serviceYears.length > 0 ? input.serviceYears.map(String) : ['2027'];
  const pages = [];
  const tableX = 34;
  const tableW = 527;
  const colTerrW = 90;
  const colLastW = 62;
  const colCycleW = (tableW - colTerrW - colLastW) / 4;

  for (const year of serviceYears) {
    const flatRows = [];
    for (const t of territories) {
      const h = historyByTerritory[t.territoryNumber] || {};
      const cycles = (Array.isArray(h.cycles) ? h.cycles : Array.isArray(h) ? h : []).filter(
        (c) => !c.serviceYear || String(c.serviceYear) === year
      );
      const chunks = [];
      for (let i = 0; i < Math.max(1, cycles.length); i += 4) chunks.push(cycles.slice(i, i + 4));
      for (const ch of chunks) {
        flatRows.push({ territoryNumber: t.territoryNumber, locality: t.locality || '', lastDate: h.lastCompleted || '', cycles: ch });
      }
    }

    for (let p = 0; p < Math.max(1, flatRows.length); p += 20) {
      const slice = flatRows.slice(p, p + 20);
      const ops = [
        `q 0.06 0.09 0.16 rg ${tableX} 774 ${tableW} 40 re f Q`,
        `BT 0.97 0.98 0.99 rg /F2 11 Tf 1 0 0 1 ${tableX + 10} 796 Tm (CONTROLE OPERACIONAL DE SETORES E CICLOS) Tj ET`,
        `BT 0.22 0.74 0.97 rg /F2 9.5 Tf 1 0 0 1 ${tableX + tableW - 76} 792 Tm (CICLO ${pdfEsc(year)}) Tj ET`,
        `q 0.12 0.16 0.23 rg ${tableX} 742 ${tableW} 24 re f Q`,
        `BT 0.97 0.98 0.99 rg /F2 6.8 Tf 1 0 0 1 ${tableX + 5} 751 Tm (SETOR / LOCAL) Tj ET`,
        `BT 0.97 0.98 0.99 rg /F2 6.8 Tf 1 0 0 1 ${tableX + colTerrW + 5} 751 Tm (ULT. CICLO) Tj ET`,
      ];
      for (let c = 0; c < 4; c++) {
        const cx = tableX + colTerrW + colLastW + c * colCycleW;
        const fh = fitTextToBoxWidthPt(`CICLO 0${c + 1} (RESP. / DATAS)`, 6.0, true, colCycleW - 6);
        ops.push(`BT 0.89 0.91 0.94 rg /F2 ${fh.fontSize} Tf 1 0 0 1 ${(cx + 4).toFixed(1)} 751 Tm (${pdfEsc(fh.text)}) Tj ET`);
      }

      let curY = 742;
      for (let r = 0; r < 20; r++) {
        const rowBot = curY - 33;
        const fill = r % 2 === 0 ? '0.97 0.98 0.99' : '1 1 1';
        ops.push(`q ${fill} rg 0.80 0.84 0.88 RG 0.5 w ${tableX} ${rowBot} ${tableW} 33 re B Q`);
        const rd = slice[r];
        if (rd) {
          const fc = fitTextToBoxWidthPt(rd.territoryNumber, 7.2, true, colTerrW - 8);
          const fl = fitTextToBoxWidthPt(rd.locality, 6.0, false, colTerrW - 8);
          ops.push(`BT 0.06 0.09 0.16 rg /F2 ${fc.fontSize} Tf 1 0 0 1 ${tableX + 4} ${rowBot + 19} Tm (${pdfEsc(fc.text)}) Tj ET`);
          if (fl.text) ops.push(`BT 0.28 0.33 0.41 rg /F1 ${fl.fontSize} Tf 1 0 0 1 ${tableX + 4} ${rowBot + 8} Tm (${pdfEsc(fl.text)}) Tj ET`);
          if (rd.lastDate) ops.push(`BT 0.20 0.25 0.33 rg /F1 6.4 Tf 1 0 0 1 ${tableX + colTerrW + 4} ${rowBot + 13} Tm (${pdfEsc(rd.lastDate.slice(0, 10))}) Tj ET`);
          for (let c = 0; c < 4; c++) {
            const cyc = rd.cycles[c];
            if (!cyc) continue;
            const cx = tableX + colTerrW + colLastW + c * colCycleW;
            const fa = fitTextToBoxWidthPt(cyc.assignedTo || '', 6.5, true, colCycleW - 6);
            const dt = cyc.completedAt ? `${cyc.assignedAt} -> ${cyc.completedAt}` : String(cyc.assignedAt || '');
            const fd = fitTextToBoxWidthPt(dt, 5.8, false, colCycleW - 6);
            ops.push(`BT 0.06 0.09 0.16 rg /F2 ${fa.fontSize} Tf 1 0 0 1 ${(cx + 4).toFixed(1)} ${rowBot + 19} Tm (${pdfEsc(fa.text)}) Tj ET`);
            ops.push(`BT 0.39 0.45 0.55 rg /F1 ${fd.fontSize} Tf 1 0 0 1 ${(cx + 4).toFixed(1)} ${rowBot + 8} Tm (${pdfEsc(fd.text)}) Tj ET`);
          }
        }
        curY = rowBot;
      }
      pages.push(ops.join('\n'));
    }
  }

  const pdfBuffer = buildMultiPagePdf14(pages);
  return { mode: 'multi_cycle', pdfBuffer, pageCount: pages.length, territoryCount: territories.length, editable: false };
}
