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
import type { EngineId } from '../engines/types';
import {
  classifySpreadsheetTab,
  type TabEngineClassification,
} from '../csv/engineDetection';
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
  UNIT_FINANCE: 'Financeiro_Unidade',
  META: '_Sekundo_Meta',
} as const;

export interface DecodedFinanceLedgerRow {
  id: string;
  date: string;
  description: string;
  category: string;
  entryType: string;
  amount: number;
  paymentMethod?: string;
  status?: string;
  notes?: string;
}

export interface DecodedExtraEngineTab {
  tabTitle: string;
  classification: TabEngineClassification;
  entries: FlatSkeletonEntry[];
  rawHeaders: string[];
  rowCount: number;
}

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
  financeRows?: DecodedFinanceLedgerRow[];
  extraEngineTabs?: Array<{ title: string; rows: string[][] }>;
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
  financeRows?: DecodedFinanceLedgerRow[];
  detectedEngines?: EngineId[];
  tabClassifications?: TabEngineClassification[];
  extraEngineTabs?: DecodedExtraEngineTab[];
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
  'Trilha',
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

const UNIT_FINANCE_HEADERS = [
  'ID',
  'Data',
  'Descricao',
  'Categoria',
  'Tipo_Lancamento',
  'Valor_BRL',
  'Metodo_Pagamento',
  'Status',
  'Observacoes',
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
        m.sessionTrack === 'weekend' ? 'Fim de Semana' : m.sessionTrack === 'midweek' ? 'Meio de Semana' : '',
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

  // 5. Unit Finance tab (`Financeiro_Unidade` — ONLY allowed in `unit_finance`, never `personal_finance`)
  if (modules.includes('unit_finance')) {
    const rows: string[][] = [UNIT_FINANCE_HEADERS];
    for (const fRow of input.financeRows || []) {
      rows.push([
        strCell(fRow.id),
        strCell(fRow.date),
        strCell(fRow.description),
        strCell(fRow.category),
        strCell(fRow.entryType || 'expense'),
        Number.isFinite(Number(fRow.amount)) ? String(fRow.amount) : '0',
        strCell(fRow.paymentMethod || ''),
        strCell(fRow.status || 'paid'),
        strCell(fRow.notes || ''),
      ]);
    }
    tabs.push({ title: SHEET_TAB_NAMES.UNIT_FINANCE, rows });
  }

  // 6. Optional extra engine tabs (generic multi-engine passthrough)
  if (Array.isArray(input.extraEngineTabs)) {
    const existingTitles = new Set(tabs.map((t) => t.title.toLowerCase()));
    for (const extra of input.extraEngineTabs) {
      const cleanTitle = strCell(extra.title);
      if (!cleanTitle || cleanTitle === SHEET_TAB_NAMES.META) continue;
      if (existingTitles.has(cleanTitle.toLowerCase())) continue;
      existingTitles.add(cleanTitle.toLowerCase());
      tabs.push({ title: cleanTitle, rows: extra.rows || [] });
    }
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

function normalizeTabTitleKey(title: string): string {
  return String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_');
}

function findMatchingTabGrid(
  tabsByName: Record<string, string[][]>,
  exactNames: string[],
  normalizedAliases: string[],
  consumedTabNames: Set<string>
): { tabTitle: string; grid: string[][] } | null {
  for (const name of exactNames) {
    if (tabsByName[name] && !consumedTabNames.has(name)) {
      consumedTabNames.add(name);
      return { tabTitle: name, grid: tabsByName[name] };
    }
  }
  const aliasSet = new Set(normalizedAliases.map(normalizeTabTitleKey));
  for (const [title, grid] of Object.entries(tabsByName)) {
    if (consumedTabNames.has(title)) continue;
    if (aliasSet.has(normalizeTabTitleKey(title))) {
      consumedTabNames.add(title);
      return { tabTitle: title, grid };
    }
  }
  return null;
}

function decodeGenericGridToEntries(
  tabTitle: string,
  grid: string[][],
  engineId: EngineId,
  tabIndex: number
): FlatSkeletonEntry[] {
  if (!Array.isArray(grid) || grid.length < 2) return [];
  const rawHeaders = grid[0].map((h, i) => strCell(h) || `col_${i + 1}`);
  const hMap = buildHeaderIndexMap(rawHeaders);
  const safeSlug = normalizeTabTitleKey(tabTitle).replace(/[^a-z0-9_]/g, '').slice(0, 16) || `tab${tabIndex + 1}`;
  const prefix = `E${String(tabIndex + 1).padStart(2, '0')}`;
  const out: FlatSkeletonEntry[] = [
    {
      key: prefix,
      type: 'header',
      label: tabTitle,
      value: '',
      email: '',
      meta: {
        engine_id: engineId,
        _enginePartition: engineId,
        sourceTabTitle: tabTitle,
        sourceTabSlug: safeSlug,
      },
    },
  ];
  const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype']);

  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!row || row.every((c) => !String(c || '').trim())) continue;
    const explicitKey = cellByAliases(row, hMap, ['chave', 'key', '_key', 'id']);
    const key = explicitKey || `${prefix}-${String(r).padStart(2, '0')}`;
    const rawType = cellByAliases(row, hMap, ['tipo', 'type', '_type']).toLowerCase();
    const type: FlatSkeletonEntry['type'] =
      rawType === 'header' || rawType === 'territory' || rawType === 'slot'
        ? (rawType as FlatSkeletonEntry['type'])
        : 'slot';
    const label =
      cellByAliases(row, hMap, [
        'label',
        'titulo',
        'nome',
        'name',
        'descricao',
        'description',
        'elemento',
        'partida',
        'tema',
        'tarefa',
        'endereco',
        'funcao_ics',
      ]) ||
      strCell(row[0]) ||
      `${tabTitle} #${r}`;
    const value =
      cellByAliases(row, hMap, [
        'value',
        'valor',
        'valor_brl',
        'responsavel',
        'titular',
        'oficial',
        'pesquisador',
        'jogador_a',
        'status',
      ]) || strCell(row[1] ?? '');

    const meta: Record<string, any> = {
      engine_id: engineId,
      _enginePartition: engineId,
      sourceTabTitle: tabTitle,
    };
    rawHeaders.forEach((headerName, idx) => {
      const val = strCell(row[idx]);
      if (!val) return;
      const cleanKey = normalizeTabTitleKey(headerName);
      if (!cleanKey || forbiddenKeys.has(cleanKey)) return;
      meta[cleanKey] = val;
    });

    out.push({
      key,
      type,
      label,
      value,
      email: cellByAliases(row, hMap, ['email', 'e_mail']),
      meta,
    });
  }
  return out;
}

export interface DecodeSheetsOptions {
  /** Optional manual engine override chosen by the user for custom/unknown schemas */
  forcedEngineId?: EngineId;
}

/**
 * Decodes 2D Google Sheets tabs back into typed Sekundo state, gracefully tolerating
 * manual human edits, PT-BR accented tab names, and arbitrary auto-detected engine tabs.
 */
export function decodeSheetsToWorkspaceState(
  tabsByName: Record<string, string[][]>,
  options?: DecodeSheetsOptions
): DecodedWorkspaceSpreadsheet {
  const consumedTabs = new Set<string>();
  const metaMatch = findMatchingTabGrid(
    tabsByName,
    [SHEET_TAB_NAMES.META],
    ['_sekundo_meta', 'sekundo_meta'],
    consumedTabs
  );
  const metaGrid = metaMatch?.grid || [];
  const metaMap = new Map<string, string>();
  for (let i = 1; i < metaGrid.length; i++) {
    const k = strCell(metaGrid[i]?.[0]);
    const v = strCell(metaGrid[i]?.[1]);
    if (k) metaMap.set(k, v);
  }

  const schemaVersion = metaMap.get('schemaVersion') || SEKUNDO_SHEETS_SCHEMA_VERSION;
  const rawSpace = metaMap.get('spaceId') as SekundoSpaceId | undefined;
  let spaceId: SekundoSpaceId =
    rawSpace && SEKUNDO_WORKSPACE_SPACES[rawSpace] ? rawSpace : 'unit_operations';
  const modules = (metaMap.get('modules') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean) as SekundoSpaceModule[];

  const tabClassifications: TabEngineClassification[] = [];
  const detectedEnginesSet = new Set<EngineId>();

  // 1. Decode `Programacao` (accent-insensitive)
  const scheduleRegistry: FlatSkeletonEntry[] = [];
  const schedMatch = findMatchingTabGrid(
    tabsByName,
    [SHEET_TAB_NAMES.SCHEDULES],
    ['programacao', 'escalas', 'escala', 'reuniao', 'designacoes', 'agenda'],
    consumedTabs
  );
  const schedGrid = schedMatch?.grid || [];
  if (schedMatch) {
    tabClassifications.push(classifySpreadsheetTab(schedMatch.tabTitle, schedGrid));
  }
  if (schedGrid.length >= 2) {
    detectedEnginesSet.add('roster_assignments');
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
      const rawTrack = cellByAliases(row, hMap, ['trilha', 'sessiontrack', 'track', 'reuniao_tipo']);
      const normTrack = rawTrack
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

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
      if (normTrack.includes('fim') || normTrack.includes('weekend') || normTrack.includes('plenaria')) {
        meta.sessionTrack = 'weekend';
      } else if (normTrack.includes('meio') || normTrack.includes('midweek')) {
        meta.sessionTrack = 'midweek';
      }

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

  // 2. Decode `Ciclos_Territorios` into map by territoryNumber (accent-insensitive)
  const cyclesByTerritory = new Map<string, any[]>();
  const cycMatch = findMatchingTabGrid(
    tabsByName,
    [SHEET_TAB_NAMES.CYCLES],
    ['ciclos_territorios', 'ciclos', 'historico_territorios'],
    consumedTabs
  );
  const cycGrid = cycMatch?.grid || [];
  if (cycMatch) {
    tabClassifications.push(classifySpreadsheetTab(cycMatch.tabTitle, cycGrid));
  }
  if (cycGrid.length >= 2) {
    detectedEnginesSet.add('territory_logistics');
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

  // 3. Decode `Territorios` (accent-insensitive)
  const territoryRegistry: FlatSkeletonEntry[] = [];
  const terrMatch = findMatchingTabGrid(
    tabsByName,
    [SHEET_TAB_NAMES.TERRITORIES],
    ['territorios', 'territorio', 'quadras', 'mapa_campo'],
    consumedTabs
  );
  const terrGrid = terrMatch?.grid || [];
  if (terrMatch) {
    tabClassifications.push(classifySpreadsheetTab(terrMatch.tabTitle, terrGrid));
  }
  if (terrGrid.length >= 2) {
    detectedEnginesSet.add('territory_logistics');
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
        label:
          type === 'header'
            ? tNum
              ? locality.startsWith(tNum)
                ? locality
                : locality
                  ? `${tNum} — ${locality}`
                  : tNum
              : locality
            : line || locality,
        value: worked === 1 ? 'Trabalhado' : '',
        email: '',
        meta,
      });
    }
  }

  // 4. Decode `Matriz_Privilegios` (accent-insensitive)
  const participants: ParticipantProfile[] = [];
  const privMatch = findMatchingTabGrid(
    tabsByName,
    [SHEET_TAB_NAMES.PRIVILEGES],
    ['matriz_privilegios', 'privilegios', 'participantes', 'voluntarios'],
    consumedTabs
  );
  const privGrid = privMatch?.grid || [];
  if (privMatch) {
    tabClassifications.push(classifySpreadsheetTab(privMatch.tabTitle, privGrid));
  }
  if (privGrid.length >= 2) {
    detectedEnginesSet.add('roster_assignments');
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

  // 5. Decode `Financeiro_Unidade` (Unit Finance / Tesouraria — accent-insensitive)
  const financeRows: DecodedFinanceLedgerRow[] = [];
  const finMatch = findMatchingTabGrid(
    tabsByName,
    [SHEET_TAB_NAMES.UNIT_FINANCE],
    ['financeiro_unidade', 'financeiro', 'tesouraria', 'caixa', 'lancamentos', 'moeda'],
    consumedTabs
  );
  const finGrid = finMatch?.grid || [];
  if (finMatch) {
    tabClassifications.push(classifySpreadsheetTab(finMatch.tabTitle, finGrid));
  }
  if (finGrid.length >= 2) {
    detectedEnginesSet.add('financial_ledger');
    if (!rawSpace && scheduleRegistry.length === 0 && territoryRegistry.length === 0 && participants.length === 0) {
      spaceId = 'unit_finance';
    }
    const hMap = buildHeaderIndexMap(finGrid[0]);
    for (let r = 1; r < finGrid.length; r++) {
      const row = finGrid[r];
      if (!row || row.every((c) => !String(c || '').trim())) continue;
      const id = cellByAliases(row, hMap, ['id', 'chave', 'key']) || `fin-${String(r).padStart(3, '0')}`;
      const date = cellByAliases(row, hMap, ['data', 'date']) || new Date().toISOString().slice(0, 10);
      const description = cellByAliases(row, hMap, ['descricao', 'description', 'historico', 'item', 'label']);
      const category = cellByAliases(row, hMap, ['categoria', 'category', 'conta']) || 'Geral';
      const entryType = cellByAliases(row, hMap, ['tipo_lancamento', 'entry_type', 'entrytype', 'tipo']) || 'expense';
      const rawAmount = cellByAliases(row, hMap, ['valor_brl', 'valor', 'amount', 'amountbrl', 'montante'])
        .replace(/R\$/gi, '')
        .replace(/\s+/g, '');
      const normalizedAmount = rawAmount.includes(',') && rawAmount.includes('.')
        ? rawAmount.replace(/\./g, '').replace(',', '.')
        : rawAmount.replace(',', '.');
      const amount = Number.isFinite(Number(normalizedAmount)) ? Number(normalizedAmount) : 0;
      const paymentMethod = cellByAliases(row, hMap, ['metodo_pagamento', 'pagamento', 'paymentmethod']);
      const status = cellByAliases(row, hMap, ['status', 'situacao']) || 'paid';
      const notes = cellByAliases(row, hMap, ['observacoes', 'notas', 'notes']);
      if (!description && amount === 0) continue;
      financeRows.push({
        id,
        date,
        description: description || category,
        category,
        entryType,
        amount,
        ...(paymentMethod ? { paymentMethod } : {}),
        status,
        ...(notes ? { notes } : {}),
      });
    }
  }

  // 6. Universal Auto-Detection for ANY additional/custom tabs (new spreadsheets, Sheet1/Página1, ICS, Torneio, Run-of-Show, Estudo, Canvassing, WBS, etc.)
  const extraEngineTabs: DecodedExtraEngineTab[] = [];
  let extraIdx = 0;
  for (const [tabTitle, grid] of Object.entries(tabsByName)) {
    if (consumedTabs.has(tabTitle)) continue;
    if (!Array.isArray(grid) || grid.length === 0) continue;
    const nonEmpty = grid.filter((r) => Array.isArray(r) && r.some((c) => strCell(c) !== ''));
    if (nonEmpty.length === 0) continue;

    const rawClassification = classifySpreadsheetTab(tabTitle, nonEmpty);
    const effectiveEngine: EngineId = options?.forcedEngineId || rawClassification.primaryEngine;
    const classification: TabEngineClassification = options?.forcedEngineId
      ? {
          ...rawClassification,
          primaryEngine: options.forcedEngineId,
          confidence: Math.max(rawClassification.confidence, 85),
          reasons: [
            `Engine definida manualmente pelo usuário (${options.forcedEngineId})`,
            ...rawClassification.reasons,
          ],
        }
      : rawClassification;
    tabClassifications.push(classification);
    detectedEnginesSet.add(effectiveEngine);

    // If a generic-named sheet (like "Página1" / "Sheet1") clearly matches Schedules, Territories, or Finance by headers (or manual override), route its rows into the canonical domain too!
    if (effectiveEngine === 'roster_assignments' && scheduleRegistry.length === 0 && nonEmpty.length >= 2) {
      const hMap = buildHeaderIndexMap(nonEmpty[0]);
      for (let r = 1; r < nonEmpty.length; r++) {
        const row = nonEmpty[r];
        const key = cellByAliases(row, hMap, ['chave', 'key', '_key']) || String(r).padStart(2, '0');
        const label = cellByAliases(row, hMap, ['titulo_parte', 'parte', 'label', 'titulo', 'nome']) || strCell(row[0]);
        const assignedTo = cellByAliases(row, hMap, ['titular', 'designado', 'responsavel', 'orador', 'assignedto']) || strCell(row[1]);
        const sessionDate = cellByAliases(row, hMap, ['sessao_data', 'data', 'sessiondate']);
        const room = cellByAliases(row, hMap, ['sala', 'room', 'ambiente']);
        const assistantTo = cellByAliases(row, hMap, ['ajudante', 'assistente', 'assistantto']);
        if (!label && !assignedTo) continue;
        scheduleRegistry.push({
          key,
          type: 'slot',
          label: label || `Designação ${r}`,
          value: assignedTo,
          email: '',
          meta: {
            engine_id: 'roster_assignments',
            _enginePartition: 'roster_assignments',
            ...(sessionDate ? { sessionDate } : {}),
            ...(assignedTo ? { assignedTo } : {}),
            ...(assistantTo ? { assistantTo } : {}),
            ...(room ? { room } : {}),
          },
        });
      }
      continue;
    }

    if (effectiveEngine === 'territory_logistics' && territoryRegistry.length === 0 && nonEmpty.length >= 2) {
      const hMap = buildHeaderIndexMap(nonEmpty[0]);
      for (let r = 1; r < nonEmpty.length; r++) {
        const row = nonEmpty[r];
        const key = cellByAliases(row, hMap, ['chave', 'key', '_key']) || `01-${String(r).padStart(2, '0')}`;
        const tNum = cellByAliases(row, hMap, ['territorio', 'territory', 'codigo']);
        const locality = cellByAliases(row, hMap, ['localidade', 'locality', 'bairro']);
        const line = cellByAliases(row, hMap, ['logradouro', 'endereco', 'address', 'rua', 'line']) || strCell(row[0]);
        const latStr = cellByAliases(row, hMap, ['latitude', 'lat']);
        const lngStr = cellByAliases(row, hMap, ['longitude', 'lng']);
        const worked = parseBoolCell(cellByAliases(row, hMap, ['trabalhado', 'worked', 'status'])) ? 1 : 0;
        if (!line && !locality && !tNum) continue;
        territoryRegistry.push({
          key,
          type: 'territory',
          label: line || locality || tNum,
          value: worked === 1 ? 'Trabalhado' : '',
          email: '',
          meta: {
            engine_id: 'territory_logistics',
            _enginePartition: 'territory_logistics',
            worked,
            ...(tNum ? { territory_number: tNum, territoryNumber: tNum } : {}),
            ...(locality ? { locality } : {}),
            ...(line ? { line } : {}),
            ...(latStr && Number.isFinite(Number(latStr.replace(',', '.'))) ? { lat: Number(latStr.replace(',', '.')) } : {}),
            ...(lngStr && Number.isFinite(Number(lngStr.replace(',', '.'))) ? { lng: Number(lngStr.replace(',', '.')) } : {}),
          },
        });
      }
      continue;
    }

    if (effectiveEngine === 'financial_ledger' && financeRows.length === 0 && nonEmpty.length >= 2) {
      const hMap = buildHeaderIndexMap(nonEmpty[0]);
      for (let r = 1; r < nonEmpty.length; r++) {
        const row = nonEmpty[r];
        const desc = cellByAliases(row, hMap, ['descricao', 'description', 'item', 'historico']) || strCell(row[0]);
        const cat = cellByAliases(row, hMap, ['categoria', 'category']) || 'Geral';
        const dt = cellByAliases(row, hMap, ['data', 'date']) || new Date().toISOString().slice(0, 10);
        const et = cellByAliases(row, hMap, ['tipo_lancamento', 'entry_type', 'entrytype', 'tipo']) || 'expense';
        const rawAmt = cellByAliases(row, hMap, ['valor_brl', 'valor', 'amount', 'amountbrl'])
          .replace(/R\$/gi, '')
          .replace(/\s+/g, '');
        const normAmt = rawAmt.includes(',') && rawAmt.includes('.')
          ? rawAmt.replace(/\./g, '').replace(',', '.')
          : rawAmt.replace(',', '.');
        const amt = Number.isFinite(Number(normAmt)) ? Number(normAmt) : 0;
        if (!desc && amt === 0) continue;
        financeRows.push({
          id: `fin-${String(r).padStart(3, '0')}`,
          date: dt,
          description: desc || cat,
          category: cat,
          entryType: et,
          amount: amt,
          status: 'paid',
        });
      }
      if (!rawSpace && scheduleRegistry.length === 0 && territoryRegistry.length === 0) {
        spaceId = 'unit_finance';
      }
      continue;
    }

    const entries = decodeGenericGridToEntries(tabTitle, nonEmpty, effectiveEngine, extraIdx++);
    extraEngineTabs.push({
      tabTitle,
      classification,
      entries,
      rawHeaders: nonEmpty[0].map((h) => strCell(h)),
      rowCount: Math.max(0, nonEmpty.length - 1),
    });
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
    ...(financeRows.length > 0 ? { financeRows } : {}),
    detectedEngines: Array.from(detectedEnginesSet),
    tabClassifications,
    ...(extraEngineTabs.length > 0 ? { extraEngineTabs } : {}),
  };
}
