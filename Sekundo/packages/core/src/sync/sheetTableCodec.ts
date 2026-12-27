/**
 * Sekundo — Bidirectional Google Sheets / Excel Tabular Codec (Phase D1)
 *
 * Converts Sekundo operational state (`FlatSkeletonEntry[]` schedules, territories,
 * cycle history, and `ParticipantProfile[]` privilege matrices) <-> human-editable
 * 2D spreadsheet grids (`string[][]` per tab) ready for Google Sheets API v4 or `.xlsx`.
 *
 * Features:
 * - Enforces `assertSpaceShareAllowed` before encoding (blocks personal finances / unauthorized modules)
 * - Enforces LGPD `privacySafeMode: true` by default on public territory tabs
 *   (`sanitizeTerritoryNodeForPrivacy` + `sanitizeAddressLine2ForLgpd`)
 * - Preserves full human readability in Google Sheets (Admins can edit cells directly in Google Sheets!)
 * - Deterministic content digest stored in `_Sekundo_Meta` for revision-safe bidirectional sync
 */

import type { FlatSkeletonEntry } from '../skeleton/types';
import {
  normalizeWhatsAppPhone,
  type ParticipantProfile,
} from '../roster/participantDirectory';
import {
  ALL_CAPABILITY_KEYS,
  ensureParticipantPrivilegeMatrix,
} from '../roster/privilegeRotationEngine';
import {
  sanitizeTerritoryNodeForPrivacy,
  sanitizeAddressLine2ForLgpd,
} from '../territory/territoryCrudEngine';
import {
  extractDispatchHubAndOrder,
  compactTerritoryRegistryForStorage,
} from '../geo/territoryQualityPreflight';
import { resolveTerritoryNumber } from '../geo/geoUtils';
import {
  assertSpaceShareAllowed,
  SEKUNDO_WORKSPACE_SPACES,
  type SekundoSpaceId,
  type SekundoSpaceModule,
} from './workspaceSpaces';

export const SEKUNDO_SHEETS_SCHEMA_VERSION = 'sekundo-sheets-v1';

export const SHEET_TAB_NAMES = {
  SCHEDULES: 'Programacao',
  TERRITORIES: 'Territorios',
  CYCLES: 'Ciclos_Territorios',
  PRIVILEGES: 'Matriz_Privilegios',
  META: '_Sekundo_Meta',
} as const;

export interface WorkspaceSheetTab {
  title: string;
  rows: string[][];
  hidden?: boolean;
}

export interface EncodedWorkspaceSpreadsheet {
  schemaVersion: typeof SEKUNDO_SHEETS_SCHEMA_VERSION;
  spaceId: SekundoSpaceId;
  modules: SekundoSpaceModule[];
  spreadsheetTitle: string;
  privacySafeMode: boolean;
  contentHash: string;
  tabs: WorkspaceSheetTab[];
}

export interface EncodeWorkspaceSpaceInput {
  spaceId: SekundoSpaceId;
  modules?: SekundoSpaceModule[];
  spreadsheetTitle?: string;
  privacySafeMode?: boolean;
  updatedByEmail?: string;
  updatedAtIso?: string;
  scheduleRegistry?: FlatSkeletonEntry[];
  territoryRegistry?: FlatSkeletonEntry[];
  participants?: ParticipantProfile[];
}

export interface DecodedWorkspaceSpreadsheet {
  schemaVersion: string;
  spaceId: SekundoSpaceId;
  modules: SekundoSpaceModule[];
  contentHash: string;
  updatedAtIso?: string;
  updatedByEmail?: string;
  scheduleRegistry: FlatSkeletonEntry[];
  territoryRegistry: FlatSkeletonEntry[];
  participants: ParticipantProfile[];
}

function fnv1aHex(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function parseBoolCell(raw?: string): boolean {
  const v = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return v === '1' || v === 'true' || v === 'sim' || v === 's' || v === 'x' || v === 'yes' || v === 'ok';
}

function strCell(v: unknown): string {
  if (v === undefined || v === null) return '';
  return String(v).trim();
}

const SCHEDULE_HEADERS = [
  'Chave',
  'Tipo',
  'Sessao_Data',
  'Titulo_Parte',
  'Titular',
  'Ajudante',
  'Grupo',
  'Sala',
  'Duracao_Min',
  'Status',
  'Presidente',
  'Abertura',
  'Encerramento',
];

const TERRITORY_HEADERS = [
  'Chave',
  'Tipo',
  'Territorio',
  'Localidade',
  'Ponto_Saida',
  'Ordem_Rota',
  'Logradouro',
  'Complemento',
  'Cidade',
  'UF',
  'Latitude',
  'Longitude',
  'Trabalhado',
  'Ocultar_Mapa',
];

const CYCLES_HEADERS = [
  'Territorio',
  'Ano_Servico',
  'Operador',
  'Data_Designacao',
  'Data_Conclusao',
];

/**
 * Encodes a compartmentalized Sekundo Workspace Space into human-readable Google Sheets tabs.
 */
export function encodeWorkspaceSpaceToSheets(
  input: EncodeWorkspaceSpaceInput
): EncodedWorkspaceSpreadsheet {
  const spaceDef = SEKUNDO_WORKSPACE_SPACES[input.spaceId];
  const modules =
    input.modules && input.modules.length > 0
      ? [...input.modules]
      : [...spaceDef.defaultModules];

  assertSpaceShareAllowed(input.spaceId, modules);

  const privacySafeMode = input.privacySafeMode ?? spaceDef.defaultPrivacySafeMode;
  const tabs: WorkspaceSheetTab[] = [];

  // 1. Schedules tab (`Programacao`)
  if (modules.includes('schedules')) {
    const rows: string[][] = [SCHEDULE_HEADERS];
    for (const node of input.scheduleRegistry || []) {
      const m = (node.meta || {}) as Record<string, any>;
      rows.push([
        strCell(node.key),
        strCell(node.type || 'slot'),
        strCell(m.sessionDate || m.date || ''),
        strCell(node.label),
        strCell(m.assignedTo || (node.type === 'slot' ? node.value : '')),
        strCell(m.assistantTo || ''),
        strCell(m.groupTag || m.group || ''),
        strCell(m.room || m.hall || ''),
        m.durationMinutes !== undefined ? String(m.durationMinutes) : '',
        strCell(m.confirmationStatus || m.status || ''),
        strCell(m.chairPerson || m.president || ''),
        strCell(m.openingPrayer || ''),
        strCell(m.closingPrayer || ''),
      ]);
    }
    tabs.push({ title: SHEET_TAB_NAMES.SCHEDULES, rows });
  }

  // 2. Territories tab (`Territorios`) — LGPD sanitized by default
  const compactedTerr = compactTerritoryRegistryForStorage(input.territoryRegistry || []);
  if (modules.includes('territories')) {
    const rows: string[][] = [TERRITORY_HEADERS];
    for (const rawNode of compactedTerr) {
      const node = privacySafeMode
        ? sanitizeTerritoryNodeForPrivacy(rawNode, {
            stripPersonalNames: false, // keep schedule/cycle operators separate; leaf address rows hold no personal worker names
            stripResidentNotes: true,
            stripProfilingFlags: true,
          })
        : rawNode;
      const m = (node.meta || {}) as Record<string, any>;
      const tNum = resolveTerritoryNumber(node) || strCell(m.territory_number || m.territoryNumber);
      const locality = strCell(m.locality || (node.type === 'header' ? node.label : ''));
      const parsedHub = extractDispatchHubAndOrder(locality);
      const dispatchHub = strCell(m.dispatch_hub || m.dispatchHub || parsedHub.dispatchHub || '');
      const routeOrder =
        m.route_order !== undefined
          ? String(m.route_order)
          : parsedHub.routeOrder !== undefined
            ? String(parsedHub.routeOrder)
            : '';
      const rawLine2 = strCell(m.line2 || '');
      const safeLine2 = privacySafeMode ? sanitizeAddressLine2ForLgpd(rawLine2) : rawLine2;

      rows.push([
        strCell(node.key),
        strCell(node.type || 'territory'),
        tNum,
        locality,
        dispatchHub,
        routeOrder,
        strCell(m.line || (node.type !== 'header' ? node.label : '')),
        safeLine2,
        strCell(m.city || m.cidade || ''),
        strCell(m.state || m.uf || ''),
        m.lat !== undefined && m.lat !== null ? String(m.lat) : '',
        m.lng !== undefined && m.lng !== null ? String(m.lng) : '',
        Number(m.worked) === 1 ? '1' : '0',
        m.hideOnMap === true ? '1' : '0',
      ]);
    }
    tabs.push({ title: SHEET_TAB_NAMES.TERRITORIES, rows });
  }

  // 3. Territory Cycles tab (`Ciclos_Territorios`)
  if (modules.includes('territory_cycles')) {
    const rows: string[][] = [CYCLES_HEADERS];
    const seenTerritory = new Set<string>();
    for (const node of compactedTerr) {
      if (node.type !== 'header') continue;
      const tNum = resolveTerritoryNumber(node);
      if (!tNum || seenTerritory.has(tNum)) continue;
      seenTerritory.add(tNum);
      const m = (node.meta || {}) as Record<string, any>;
      const hist = Array.isArray(m.assignmentHistory)
        ? m.assignmentHistory
        : Array.isArray(m.cycles)
          ? m.cycles
          : [];
      for (const cyc of hist) {
        if (!cyc) continue;
        rows.push([
          tNum,
          strCell(cyc.serviceYear || ''),
          strCell(cyc.assignedTo || ''),
          strCell(cyc.assignedAt || ''),
          strCell(cyc.completedAt || ''),
        ]);
      }
    }
    tabs.push({ title: SHEET_TAB_NAMES.CYCLES, rows });
  }

  // 4. Privilege Matrix tab (`Matriz_Privilegios` — ONLY allowed in `admin_governance`)
  if (modules.includes('privilege_matrix')) {
    const capKeys = [...ALL_CAPABILITY_KEYS];
    const headerRow = ['ID', 'Nome', 'Grupo', 'Perfil', 'Escalao', 'Ativo', 'WhatsApp', ...capKeys];
    const rows: string[][] = [headerRow];
    for (const rawP of input.participants || []) {
      const p = ensureParticipantPrivilegeMatrix(rawP, undefined, {
        preserveExplicitCapabilities: true,
      });
      const cleanPhone = normalizeWhatsAppPhone(p.phone) || strCell(p.phone);
      rows.push([
        strCell(p.id),
        strCell(p.name),
        strCell(p.groupTag || 'Grupo 1'),
        strCell(p.profileCategory || 'perfil_a'),
        strCell(p.roleTier || 'operador_base'),
        p.active === false ? '0' : '1',
        cleanPhone,
        ...capKeys.map((k) => (p.capabilities?.[k] ? '1' : '0')),
      ]);
    }
    tabs.push({ title: SHEET_TAB_NAMES.PRIVILEGES, rows });
  }

  const contentHash = fnv1aHex(JSON.stringify(tabs));
  const updatedAtIso = input.updatedAtIso || new Date().toISOString();
  const metaRows: string[][] = [
    ['Chave', 'Valor'],
    ['schemaVersion', SEKUNDO_SHEETS_SCHEMA_VERSION],
    ['spaceId', input.spaceId],
    ['modules', modules.join(',')],
    ['privacySafeMode', privacySafeMode ? '1' : '0'],
    ['driveAccessPolicy', 'private_email_only'],
    ['contentHash', contentHash],
    ['updatedAtIso', updatedAtIso],
    ['updatedByEmail', strCell(input.updatedByEmail || '')],
  ];
  tabs.push({ title: SHEET_TAB_NAMES.META, rows: metaRows, hidden: true });

  const spreadsheetTitle =
    strCell(input.spreadsheetTitle) ||
    `${spaceDef.defaultSpreadsheetPrefix}_${updatedAtIso.slice(0, 10)}`;

  return {
    schemaVersion: SEKUNDO_SHEETS_SCHEMA_VERSION,
    spaceId: input.spaceId,
    modules,
    spreadsheetTitle,
    privacySafeMode,
    contentHash,
    tabs,
  };
}

function buildHeaderIndexMap(headerRow: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((h, idx) => {
    const norm = String(h || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
    if (norm && !map.has(norm)) map.set(norm, idx);
  });
  return map;
}

function cellByAliases(row: string[], map: Map<string, number>, aliases: string[]): string {
  for (const a of aliases) {
    const idx = map.get(a);
    if (idx !== undefined && row[idx] !== undefined) {
      return String(row[idx]).trim();
    }
  }
  return '';
}

/**
 * Decodes 2D Google Sheets tabs back into typed Sekundo state, gracefully tolerating
 * manual human edits made directly inside Google Sheets / Excel.
 */
export function decodeSheetsToWorkspaceState(
  tabsByName: Record<string, string[][]>
): DecodedWorkspaceSpreadsheet {
  const metaGrid = tabsByName[SHEET_TAB_NAMES.META] || [];
  const metaMap = new Map<string, string>();
  for (let i = 1; i < metaGrid.length; i++) {
    const k = strCell(metaGrid[i]?.[0]);
    const v = strCell(metaGrid[i]?.[1]);
    if (k) metaMap.set(k, v);
  }

  const schemaVersion = metaMap.get('schemaVersion') || SEKUNDO_SHEETS_SCHEMA_VERSION;
  const rawSpace = metaMap.get('spaceId') as SekundoSpaceId | undefined;
  const spaceId: SekundoSpaceId =
    rawSpace && SEKUNDO_WORKSPACE_SPACES[rawSpace] ? rawSpace : 'unit_operations';
  const modules = (metaMap.get('modules') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean) as SekundoSpaceModule[];

  // 1. Decode `Programacao`
  const scheduleRegistry: FlatSkeletonEntry[] = [];
  const schedGrid = tabsByName[SHEET_TAB_NAMES.SCHEDULES] || [];
  if (schedGrid.length >= 2) {
    const hMap = buildHeaderIndexMap(schedGrid[0]);
    for (let r = 1; r < schedGrid.length; r++) {
      const row = schedGrid[r];
      if (!row || row.every((c) => !String(c || '').trim())) continue;
      const key = cellByAliases(row, hMap, ['chave', 'key']) || String(r).padStart(2, '0');
      const type = (cellByAliases(row, hMap, ['tipo', 'type']) || 'slot') as FlatSkeletonEntry['type'];
      const label = cellByAliases(row, hMap, ['titulo_parte', 'parte', 'label', 'titulo']);
      const assignedTo = cellByAliases(row, hMap, ['titular', 'responsavel', 'assignedto']);
      const assistantTo = cellByAliases(row, hMap, ['ajudante', 'apoio', 'assistantto']);
      const sessionDate = cellByAliases(row, hMap, ['sessao_data', 'data', 'sessiondate']);
      const groupTag = cellByAliases(row, hMap, ['grupo', 'grouptag']);
      const room = cellByAliases(row, hMap, ['sala', 'room', 'ambiente']);
      const durStr = cellByAliases(row, hMap, ['duracao_min', 'duracao', 'durationminutes']);
      const status = cellByAliases(row, hMap, ['status', 'confirmationstatus']);
      const chairPerson = cellByAliases(row, hMap, ['presidente', 'chairperson']);
      const openingPrayer = cellByAliases(row, hMap, ['abertura', 'openingprayer']);
      const closingPrayer = cellByAliases(row, hMap, ['encerramento', 'closingprayer']);

      const meta: Record<string, any> = { engine_id: 'roster_assignments' };
      if (sessionDate) meta.sessionDate = sessionDate;
      if (assignedTo) meta.assignedTo = assignedTo;
      if (assistantTo) meta.assistantTo = assistantTo;
      if (groupTag) meta.groupTag = groupTag;
      if (room) meta.room = room;
      if (durStr && Number.isFinite(Number(durStr))) meta.durationMinutes = Number(durStr);
      if (status) meta.confirmationStatus = status;
      if (chairPerson) meta.chairPerson = chairPerson;
      if (openingPrayer) meta.openingPrayer = openingPrayer;
      if (closingPrayer) meta.closingPrayer = closingPrayer;

      scheduleRegistry.push({
        key,
        type,
        label,
        value: type === 'slot' ? assignedTo : '',
        email: '',
        meta,
      });
    }
  }

  // 2. Decode `Ciclos_Territorios` into map by territoryNumber
  const cyclesByTerritory = new Map<string, any[]>();
  const cycGrid = tabsByName[SHEET_TAB_NAMES.CYCLES] || [];
  if (cycGrid.length >= 2) {
    const hMap = buildHeaderIndexMap(cycGrid[0]);
    for (let r = 1; r < cycGrid.length; r++) {
      const row = cycGrid[r];
      if (!row || row.every((c) => !String(c || '').trim())) continue;
      const tNum = cellByAliases(row, hMap, ['territorio', 'territory', 'codigo']);
      if (!tNum) continue;
      const yrStr = cellByAliases(row, hMap, ['ano_servico', 'ano', 'serviceyear']);
      const assignedTo = cellByAliases(row, hMap, ['operador', 'responsavel', 'assignedto']);
      const assignedAt = cellByAliases(row, hMap, ['data_designacao', 'designado', 'assignedat']);
      const completedAt = cellByAliases(row, hMap, ['data_conclusao', 'concluido', 'completedat']);
      const list = cyclesByTerritory.get(tNum) || [];
      list.push({
        ...(yrStr ? { serviceYear: Number(yrStr) || yrStr } : {}),
        assignedTo,
        assignedAt,
        ...(completedAt ? { completedAt } : {}),
      });
      cyclesByTerritory.set(tNum, list);
    }
  }

  // 3. Decode `Territorios`
  const territoryRegistry: FlatSkeletonEntry[] = [];
  const terrGrid = tabsByName[SHEET_TAB_NAMES.TERRITORIES] || [];
  if (terrGrid.length >= 2) {
    const hMap = buildHeaderIndexMap(terrGrid[0]);
    for (let r = 1; r < terrGrid.length; r++) {
      const row = terrGrid[r];
      if (!row || row.every((c) => !String(c || '').trim())) continue;
      const key = cellByAliases(row, hMap, ['chave', 'key']) || `01-${String(r).padStart(2, '0')}`;
      const type = (cellByAliases(row, hMap, ['tipo', 'type']) || 'territory') as FlatSkeletonEntry['type'];
      const tNum = cellByAliases(row, hMap, ['territorio', 'territory']);
      const locality = cellByAliases(row, hMap, ['localidade', 'locality']);
      const dispatchHub = cellByAliases(row, hMap, ['ponto_saida', 'dispatch_hub']);
      const routeOrderStr = cellByAliases(row, hMap, ['ordem_rota', 'route_order']);
      const line = cellByAliases(row, hMap, ['logradouro', 'line', 'endereco']);
      const line2 = cellByAliases(row, hMap, ['complemento', 'line2']);
      const city = cellByAliases(row, hMap, ['cidade', 'city']);
      const state = cellByAliases(row, hMap, ['uf', 'state']);
      const latStr = cellByAliases(row, hMap, ['latitude', 'lat']);
      const lngStr = cellByAliases(row, hMap, ['longitude', 'lng']);
      const worked = parseBoolCell(cellByAliases(row, hMap, ['trabalhado', 'worked', 'status'])) ? 1 : 0;
      const hideOnMap = parseBoolCell(cellByAliases(row, hMap, ['ocultar_mapa', 'hideonmap']));

      const meta: Record<string, any> = {
        engine_id: 'territory_logistics',
        worked,
      };
      if (tNum) {
        meta.territory_number = tNum;
        meta.territoryNumber = tNum;
      }
      if (locality) meta.locality = locality;
      if (dispatchHub) meta.dispatch_hub = dispatchHub;
      if (routeOrderStr && Number.isFinite(Number(routeOrderStr))) meta.route_order = Number(routeOrderStr);
      if (line) meta.line = line;
      if (line2) meta.line2 = line2;
      if (city) meta.city = city;
      if (state) meta.state = state;
      if (latStr && Number.isFinite(Number(latStr.replace(',', '.')))) meta.lat = Number(latStr.replace(',', '.'));
      if (lngStr && Number.isFinite(Number(lngStr.replace(',', '.')))) meta.lng = Number(lngStr.replace(',', '.'));
      if (hideOnMap) meta.hideOnMap = true;
      if (type === 'header' && tNum && cyclesByTerritory.has(tNum)) {
        meta.assignmentHistory = cyclesByTerritory.get(tNum);
      }

      territoryRegistry.push({
        key,
        type,
        label: type === 'header' ? (locality.startsWith(tNum) ? locality : `${tNum} — ${locality}`) : line || locality,
        value: worked === 1 ? 'Trabalhado' : '',
        email: '',
        meta,
      });
    }
  }

  // 4. Decode `Matriz_Privilegios`
  const participants: ParticipantProfile[] = [];
  const privGrid = tabsByName[SHEET_TAB_NAMES.PRIVILEGES] || [];
  if (privGrid.length >= 2) {
    const rawHeaders = privGrid[0].map((h) => String(h || '').trim());
    const hMap = buildHeaderIndexMap(rawHeaders);
    const capColEntries = rawHeaders
      .map((h, idx) => ({ key: h, idx }))
      .filter((c) => c.key.startsWith('cap_'));

    for (let r = 1; r < privGrid.length; r++) {
      const row = privGrid[r];
      if (!row || row.every((c) => !String(c || '').trim())) continue;
      const name = cellByAliases(row, hMap, ['nome', 'name']);
      if (!name) continue;
      const id = cellByAliases(row, hMap, ['id']) || `p-${String(r).padStart(3, '0')}`;
      const groupTag = cellByAliases(row, hMap, ['grupo', 'grouptag']) || 'Grupo 1';
      const profileCategory = (cellByAliases(row, hMap, ['perfil', 'profilecategory']) || 'perfil_a') as any;
      const roleTier = (cellByAliases(row, hMap, ['escalao', 'roletier']) || 'operador_base') as any;
      const activeCell = cellByAliases(row, hMap, ['ativo', 'active']);
      const active = activeCell === '' ? true : parseBoolCell(activeCell);
      const rawPhone = cellByAliases(row, hMap, ['whatsapp', 'telefone', 'celular', 'phone', 'contato']);
      const normalizedPhone = normalizeWhatsAppPhone(rawPhone) || rawPhone || undefined;

      const capabilities: Record<string, boolean> = {};
      for (const c of capColEntries) {
        capabilities[c.key] = parseBoolCell(row[c.idx]);
      }
      participants.push(
        ensureParticipantPrivilegeMatrix(
          {
            id,
            name,
            groupTag,
            ...(normalizedPhone ? { phone: normalizedPhone } : {}),
            capabilityTags: [],
            profileCategory,
            roleTier,
            active,
            capabilities,
          },
          r - 1,
          { preserveExplicitCapabilities: true }
        )
      );
    }
  }

  return {
    schemaVersion,
    spaceId,
    modules,
    contentHash: metaMap.get('contentHash') || '',
    updatedAtIso: metaMap.get('updatedAtIso'),
    updatedByEmail: metaMap.get('updatedByEmail'),
    scheduleRegistry,
    territoryRegistry: compactTerritoryRegistryForStorage(territoryRegistry),
    participants,
  };
}
