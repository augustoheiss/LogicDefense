/**
 * Sekundo — Unified Multi-Engine & Omni-CSV Storage Bridge
 *
 * Centralizes bidirectional persistence between the browser's saved workspace
 * (`sekundo_events_list`, `sekundo_skeleton_*`, `sekundo:privilege_directory_v1`,
 * `sekundo:schedule_hub_registry_v1`, `sekundo:territory_hub_registry_v1`, `sekundo_app_manifest_v1`)
 * and the Unified Master CSV (`sekundo_omni_geral.csv`).
 *
 * Solves:
 * 1. SIT-01: Persists exact CSV participant capabilities & dynamic custom privileges across all screens.
 * 2. SIT-02: Loads the real `FlatSkeletonEntry[]` of EVERY saved event in the browser when exporting
 *    the CSV Geral (`collectFullSiteOmniBundleFromStorage`), never passing `registry: []`.
 * 3. SIT-03: Saves a partitioned Multi-Engine skeleton (`buildCombinedMultiEngineSkeleton`) so that
 *    importing a single CSV Geral opens and powers Territory Engine + Schedule Engine + Privilege Matrix
 *    + all other Engines present in the CSV simultaneously.
 */

import { Platform, Share, Linking } from 'react-native';
import {
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  DEFAULT_COIN_LEDGER_ROWS,
  PROGRAMACAO_UNIT_NAME,
  FICHAS_4UP_SDOC_YAML,
  TERRITORIOS_MULTICYCLE_SDOC_YAML,
  DEFAULT_SEKUNDO_APP_YAML,
  buildProgramacaoReuniaoRegistry,
  buildTerritoriosS13HistoricalRegistry,
  isSampleTerritorySeedRegistry,
  ensureParticipantPrivilegeMatrix,
  exportOmniCsvBundle,
  exportSingleEngineSampleCsv,
  getSheetsForEngineId,
  importOmniCsvBundle,
  importOmniCsvBundleAsync,
  groupCoinLedgerRowsByTable,
  buildCombinedMultiEngineSkeleton,
  selectEnginePartitionNodes,
  deriveActiveEnginesFromOmniBundle,
  getActiveEngines,
  eventContainer,
  mergeTerritoryPartitionIntoRawRegistry,
  compactTerritoryRegistryForStorage,
  buildTerritoryModelCsvText,
  IMPORT_STAGE_LABELS_PT,
  throwIfImportAborted,
  yieldToEventLoop,
  type AsyncImportControllerOptions,
  type SekundoOmniStateBundle,
  type OmniEventBundleItem,
  type OmniCoinLedgerRowItem,
  type ParticipantProfile,
  type FlatSkeletonEntry,
  type EngineId,
  type ShareFormattedPayload,
} from '@sekundo/core';
import { loadDB, saveDB, saveDBOrThrow, type CoinTable, type TableRow } from '@sekundo/coin-engine';
import * as localStore from './localStorage';

export const PRIVILEGE_DIRECTORY_STORAGE_KEY = 'sekundo:privilege_directory_v1';
export const SCHEDULE_HUB_REGISTRY_STORAGE_KEY = 'sekundo:schedule_hub_registry_v1';
export const TERRITORY_HUB_REGISTRY_STORAGE_KEY = 'sekundo:territory_hub_registry_v1';
export const TERRITORY_HUB_REGISTRY_BACKUP_KEY = 'sekundo:territory_hub_registry_backup_v1';
export const LOADED_OMNI_BUNDLE_STORAGE_KEY = 'sekundo:loaded_schedule_bundle_v1';
export const HOJE_MANIFEST_STORAGE_KEY = 'sekundo_app_manifest_yaml';
const LEGACY_HOJE_MANIFEST_STORAGE_KEY = 'sekundo_app_manifest_v1';

function readWebLocalStorage(key: string): string | null {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return null;
}

function writeWebLocalStorage(key: string, value: string): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore quota
    }
  }
}

const SEKUNDO_IDB_NAME = 'sekundo_idb_v1';
const SEKUNDO_IDB_STORE = 'territory_registry_store';

function openTerritoryIndexedDb(): Promise<IDBDatabase | null> {
  if (
    Platform.OS !== 'web' ||
    typeof window === 'undefined' ||
    typeof window.indexedDB === 'undefined'
  ) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(SEKUNDO_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SEKUNDO_IDB_STORE)) {
          db.createObjectStore(SEKUNDO_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeTerritoryIndexedDbMirror(
  key: string,
  nodes: FlatSkeletonEntry[]
): Promise<boolean> {
  const db = await openTerritoryIndexedDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SEKUNDO_IDB_STORE, 'readwrite');
      const store = tx.objectStore(SEKUNDO_IDB_STORE);
      store.put(nodes, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function readTerritoryIndexedDbMirror(
  key: string
): Promise<FlatSkeletonEntry[] | null> {
  const db = await openTerritoryIndexedDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SEKUNDO_IDB_STORE, 'readonly');
      const store = tx.objectStore(SEKUNDO_IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        db.close();
        const res = req.result;
        resolve(Array.isArray(res) && res.length > 0 ? (res as FlatSkeletonEntry[]) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/**
 * Loads the persisted Privilege Matrix participant directory from local storage.
 */
export async function loadSavedPrivilegeParticipants(): Promise<ParticipantProfile[]> {
  try {
    const raw =
      readWebLocalStorage(PRIVILEGE_DIRECTORY_STORAGE_KEY) ??
      (await localStore.storage.getItem(PRIVILEGE_DIRECTORY_STORAGE_KEY));
    if (raw) {
      const parsed = JSON.parse(raw) as ParticipantProfile[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((p, idx) =>
          ensureParticipantPrivilegeMatrix(p, idx, { preserveExplicitCapabilities: true })
        );
      }
    }
  } catch {
    // fallback to default
  }
  return DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS;
}

/**
 * Saves the Privilege Matrix participant directory to local storage.
 */
export async function savePrivilegeParticipants(
  participants: ParticipantProfile[]
): Promise<void> {
  const serialized = JSON.stringify(participants);
  writeWebLocalStorage(PRIVILEGE_DIRECTORY_STORAGE_KEY, serialized);
  await localStore.storage.setItem(PRIVILEGE_DIRECTORY_STORAGE_KEY, serialized);
}

/**
 * Loads the persisted Territory Registry (`hub_territory_cycle`) from local storage or IndexedDB
 * so any screen (`/territory-checklist`, `/territory-map`, `/schedule-hub`) can access
 * the latest imported or transferred territory spreadsheet.
 */
export async function loadSavedTerritoryRegistry(): Promise<FlatSkeletonEntry[] | null> {
  try {
    const raw =
      readWebLocalStorage(TERRITORY_HUB_REGISTRY_STORAGE_KEY) ??
      (await localStore.storage.getItem(TERRITORY_HUB_REGISTRY_STORAGE_KEY));
    if (raw) {
      const parsed = JSON.parse(raw) as FlatSkeletonEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return compactTerritoryRegistryForStorage(parsed);
      }
    }
    const idbMirror = await readTerritoryIndexedDbMirror(TERRITORY_HUB_REGISTRY_STORAGE_KEY);
    if (idbMirror && idbMirror.length > 0) {
      return compactTerritoryRegistryForStorage(idbMirror);
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Saves the Territory Registry to BOTH localStorage/AsyncStorage and IndexedDB.
 */
export async function saveTerritoryRegistry(registry: FlatSkeletonEntry[]): Promise<void> {
  const compacted = compactTerritoryRegistryForStorage(registry);
  const serialized = JSON.stringify(compacted);
  writeWebLocalStorage(TERRITORY_HUB_REGISTRY_STORAGE_KEY, serialized);
  await localStore.storage.setItem(TERRITORY_HUB_REGISTRY_STORAGE_KEY, serialized);
  await writeTerritoryIndexedDbMirror(TERRITORY_HUB_REGISTRY_STORAGE_KEY, compacted);
}

/**
 * Loads the previous Territory Registry backup snapshot from localStorage or IndexedDB for instant 1-click undo.
 */
export async function loadTerritoryRegistryBackupSnapshot(): Promise<FlatSkeletonEntry[] | null> {
  try {
    const raw =
      readWebLocalStorage(TERRITORY_HUB_REGISTRY_BACKUP_KEY) ??
      (await localStore.storage.getItem(TERRITORY_HUB_REGISTRY_BACKUP_KEY));
    if (raw) {
      const parsed = JSON.parse(raw) as FlatSkeletonEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
    const idbBackup = await readTerritoryIndexedDbMirror(TERRITORY_HUB_REGISTRY_BACKUP_KEY);
    if (idbBackup && idbBackup.length > 0) {
      return idbBackup;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Atomically persists in-app territory mutations to `sekundo:territory_hub_registry_v1` (localStorage + IndexedDB)
 * and the active event's skeleton (`sekundo_skeleton_${eventId}`), eliminating split-brain storage
 * and ensuring immediate visibility across Checklist, Prancheta, Map, and CSV Export.
 */
export async function persistTerritoryRegistryMutation(params: {
  eventId?: string;
  cleanTerritoryNodes: FlatSkeletonEntry[];
  rawRegistry?: FlatSkeletonEntry[];
  saveSkeletonFn?: (nodes: FlatSkeletonEntry[]) => Promise<void>;
  allowEmpty?: boolean;
  /**
   * When true (used for Google Drive-linked isolated bases), writes ONLY to the active
   * event's skeleton (`sekundo_skeleton_<eventId>`) without overwriting the global
   * local-only PC territory registry.
   */
  skipGlobalHubMirror?: boolean;
}): Promise<{
  cleanTerritoryNodes: FlatSkeletonEntry[];
  mergedRawRegistry: FlatSkeletonEntry[];
}> {
  const {
    eventId,
    cleanTerritoryNodes,
    rawRegistry,
    saveSkeletonFn,
    allowEmpty,
    skipGlobalHubMirror,
  } = params;
  if (!allowEmpty && (!Array.isArray(cleanTerritoryNodes) || cleanTerritoryNodes.length === 0)) {
    return {
      cleanTerritoryNodes: [],
      mergedRawRegistry: rawRegistry || [],
    };
  }

  if (!skipGlobalHubMirror) {
    // 1. Save rollback backup snapshot before mutating (both localStorage and IndexedDB)
    try {
      const previous = await loadSavedTerritoryRegistry();
      if (previous && previous.length > 0) {
        const prevStr = JSON.stringify(previous);
        writeWebLocalStorage(TERRITORY_HUB_REGISTRY_BACKUP_KEY, prevStr);
        await localStore.storage.setItem(TERRITORY_HUB_REGISTRY_BACKUP_KEY, prevStr);
        await writeTerritoryIndexedDbMirror(TERRITORY_HUB_REGISTRY_BACKUP_KEY, previous);
      }
    } catch {
      // ignore backup failure
    }

    // 2. Persist clean territory snapshot to `sekundo:territory_hub_registry_v1`
    await saveTerritoryRegistry(cleanTerritoryNodes);
  }

  // 3. Reconcile into `rawRegistry` and persist to `sekundo_skeleton_${eventId}`
  let baseRaw = rawRegistry || [];
  if (baseRaw.length === 0 && eventId) {
    try {
      const loaded = await localStore.loadSkeleton(eventId);
      if (loaded && loaded.length > 0) baseRaw = loaded;
    } catch {
      // ignore
    }
  }

  const mergedRawRegistry = mergeTerritoryPartitionIntoRawRegistry(
    baseRaw,
    cleanTerritoryNodes
  );

  if (saveSkeletonFn) {
    await saveSkeletonFn(mergedRawRegistry);
  } else if (eventId) {
    await localStore.saveSkeleton(eventId, mergedRawRegistry);
  }

  return {
    cleanTerritoryNodes,
    mergedRawRegistry,
  };
}

/**
 * Exports the updated territory model CSV directly from the latest in-memory or persisted nodes.
 */
export async function exportUpdatedTerritoryModelCsvFromStorage(
  currentCleanNodes?: FlatSkeletonEntry[],
  mode: 'flat_s13' | 'omni_single' | 'omni_full' = 'flat_s13',
  options?: { privacySafeMode?: boolean }
): Promise<{ csvText: string; filename: string }> {
  const savedOrEvent = await (async () => {
    const saved = await loadSavedTerritoryRegistry();
    if (saved && saved.length > 0 && !isSampleTerritorySeedRegistry(saved)) return saved;
    const bundle = await collectFullSiteOmniBundleFromStorage();
    if (bundle.territoryRegistry && bundle.territoryRegistry.length > 0) {
      return bundle.territoryRegistry;
    }
    return saved;
  })();

  const nodes =
    currentCleanNodes && currentCleanNodes.length > 0 && !isSampleTerritorySeedRegistry(currentCleanNodes)
      ? currentCleanNodes
      : savedOrEvent && savedOrEvent.length > 0
      ? savedOrEvent
      : currentCleanNodes && currentCleanNodes.length > 0
      ? currentCleanNodes
      : buildTerritoriosS13HistoricalRegistry();

  if (nodes.length > 0 && !isSampleTerritorySeedRegistry(nodes)) {
    await saveTerritoryRegistry(nodes);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  if (mode === 'flat_s13') {
    return {
      csvText: buildTerritoryModelCsvText(nodes, {
        privacySafeMode: options?.privacySafeMode !== false,
      }),
      filename: `modelo_territorios_${stamp}.csv`,
    };
  }
  if (mode === 'omni_single') {
    const csvText = await exportSingleEngineOmniCsvFromStorage('territory_logistics');
    return {
      csvText,
      filename: `planilha_territory_logistics_${stamp}.csv`,
    };
  }
  const csvText = await exportFullSiteOmniCsvFromStorage({ territoryRegistry: nodes });
  return {
    csvText,
    filename: `sekundo_omni_geral_${stamp}.csv`,
  };
}

/**
 * Triggers an immediate file download in Web browsers or copies to clipboard / shares on Mobile.
 */
export async function triggerCsvFileDownloadOrCopy(
  csvText: string,
  filename: string
): Promise<'downloaded' | 'copied'> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(csvText);
    } catch {
      // ignore
    }
  }

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    try {
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return 'downloaded';
    } catch {
      return 'copied';
    }
  }

  try {
    await Share.share({
      title: filename,
      message: csvText,
    });
    return 'downloaded';
  } catch {
    return 'copied';
  }
}

/**
 * Zero-bureaucracy location sharing for an address, quadra, or territory.
 * Supports opening WhatsApp directly, using the native OS/Web share sheet, or copying to clipboard.
 */
export async function shareLocationPayload(
  payload: ShareFormattedPayload,
  mode: 'whatsapp' | 'native' | 'copy' = 'whatsapp'
): Promise<'shared' | 'copied'> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(payload.text);
    } catch {
      // ignore
    }
  }

  if (mode === 'copy') {
    return 'copied';
  }

  // Try native share sheet first (Web Share API or RN Share) before falling back to wa.me (SEC-07)
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function') {
    try {
      await (navigator as any).share({
        title: payload.title,
        text: payload.text,
      });
      return 'shared';
    } catch {
      if (mode === 'native') return 'copied';
    }
  } else if (Platform.OS !== 'web') {
    try {
      await Share.share({
        title: payload.title,
        message: payload.text,
      });
      return 'shared';
    } catch {
      if (mode === 'native') return 'copied';
    }
  }

  // Fallback: open WhatsApp with the pre-formatted text and Google Maps links
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(payload.whatsappUrl, '_blank', 'noopener,noreferrer');
    return 'shared';
  }

  try {
    await Linking.openURL(payload.whatsappUrl);
    return 'shared';
  } catch {
    return 'copied';
  }
}

/**
 * Loads the persisted Schedule Registry (`hub_schedule_slot`) from local storage.
 */
export async function loadSavedScheduleRegistry(): Promise<FlatSkeletonEntry[] | null> {
  try {
    const raw =
      readWebLocalStorage(SCHEDULE_HUB_REGISTRY_STORAGE_KEY) ??
      (await localStore.storage.getItem(SCHEDULE_HUB_REGISTRY_STORAGE_KEY));
    if (raw) {
      const parsed = JSON.parse(raw) as FlatSkeletonEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Saves the Schedule Registry to local storage.
 */
export async function saveScheduleRegistry(registry: FlatSkeletonEntry[]): Promise<void> {
  const serialized = JSON.stringify(registry);
  writeWebLocalStorage(SCHEDULE_HUB_REGISTRY_STORAGE_KEY, serialized);
  await localStore.storage.setItem(SCHEDULE_HUB_REGISTRY_STORAGE_KEY, serialized);
}

/**
 * Loads the persisted Assistente Moeda (`coin_ledger_row`) rows from `@sekundo/coin-engine` storage.
 * Falls back to `DEFAULT_COIN_LEDGER_ROWS` if no financial rows have been created yet so
 * the Assistente Moeda spreadsheet is always available on export.
 */
export async function loadSavedCoinLedgerRows(): Promise<OmniCoinLedgerRowItem[]> {
  try {
    const db = await loadDB();
    const collected: OmniCoinLedgerRowItem[] = [];
    const validEntryTypes = new Set<string>([
      'revenue',
      'income',
      'deposit',
      'investment',
      'waiver',
      'partner_in',
      'partner_out',
      'unresolved',
      'expense',
    ]);

    for (const table of db?.tables || []) {
      if (table.isDeleted) continue;
      const tableEnvelope: Record<string, any> = {
        tableId: table.id || 'coin-default',
        tableName: table.name || '🪙 Assistente Moeda — Geral',
      };
      if (table.goals) tableEnvelope.goals = table.goals;
      if (table.investorProfile) tableEnvelope.investorProfile = table.investorProfile;
      if (table.schema) tableEnvelope.schema = table.schema;
      if (table.activeSectors) tableEnvelope.activeSectors = table.activeSectors;
      if (table.dashboardConfig) tableEnvelope.dashboardConfig = table.dashboardConfig;
      if (table.sectorParams) tableEnvelope.sectorParams = table.sectorParams;
      if (table.description) tableEnvelope.description = table.description;
      const hasTableEnvelope = Object.keys(tableEnvelope).length > 0;

      const tableRows = table.rows || [];
      if (tableRows.length === 0) {
        collected.push({
          id: `__table_header__${table.id || 'coin-default'}`,
          date: (table.updatedAt || table.createdAt || new Date().toISOString()).slice(0, 10),
          category: table.name || 'Planilha Vazia',
          description: table.description || table.name || 'Cabeçalho de Planilha Vazia',
          amount: 0,
          entryType: 'unresolved',
          paymentMethod: 'PIX',
          status: 'paid',
          recurrence: 'unico',
          tableId: table.id || 'coin-default',
          tableName: table.name || '🪙 Assistente Moeda — Geral',
          isTableHeaderOnly: true,
          tableEnvelope: hasTableEnvelope ? tableEnvelope : undefined,
          metadataJson: hasTableEnvelope
            ? JSON.stringify({ isTableHeaderOnly: true, tableEnvelope })
            : JSON.stringify({ isTableHeaderOnly: true }),
        });
        continue;
      }

      tableRows.forEach((r, rowIdx) => {
        const rawEntry = (r.entryType || 'revenue').toLowerCase().trim();
        const entryType = (
          validEntryTypes.has(rawEntry) ? rawEntry : 'expense'
        ) as OmniCoinLedgerRowItem['entryType'];

        const recurrence =
          r.monthCount && r.monthCount > 1 ? `rateio_${r.monthCount}m` : 'unico';

        const extraPayload: Record<string, any> = {};
        if (r.customValues && Object.keys(r.customValues).length > 0) {
          extraPayload.customValues = r.customValues;
        }
        if (rowIdx === 0 && hasTableEnvelope) {
          extraPayload.tableEnvelope = tableEnvelope;
        }

        collected.push({
          id: r.id,
          date: r.date,
          category: r.category || table.name || 'Operacional',
          description: r.description || table.name || 'Lançamento Assistente Moeda',
          amount: Number(r.value) || 0,
          entryType,
          paymentMethod: r.tags || 'PIX',
          status: 'paid',
          recurrence,
          tableId: table.id || 'coin-default',
          tableName: table.name || '🪙 Assistente Moeda — Geral',
          monthlyValue: typeof r.monthlyValue === 'number' ? r.monthlyValue : undefined,
          monthCount: typeof r.monthCount === 'number' ? r.monthCount : undefined,
          periodStart: r.periodStart,
          periodEnd: r.periodEnd,
          tags: r.tags || 'PIX',
          ticker: r.ticker,
          quantity: typeof r.quantity === 'number' ? r.quantity : undefined,
          unitPrice: typeof r.unitPrice === 'number' ? r.unitPrice : undefined,
          customValues: r.customValues,
          tableEnvelope: rowIdx === 0 && hasTableEnvelope ? tableEnvelope : undefined,
          metadataJson:
            Object.keys(extraPayload).length > 0 ? JSON.stringify(extraPayload) : undefined,
        });
      });
    }
    if (collected.length > 0) {
      return collected;
    }
  } catch {
    // fallback to default coin rows
  }
  return DEFAULT_COIN_LEDGER_ROWS;
}

/**
 * Persists imported `OmniCoinLedgerRowItem[]` into Assistente Moeda's `@sekundo/coin-engine` DB
 * demultiplexed by `tableId` (`_container_id`), ensuring that multiple financial spreadsheets
 * exported in the same CSV are restored as independent `CoinTable` instances without mixing values.
 */
export async function saveCoinLedgerRowsToCoinDB(
  coinRows: OmniCoinLedgerRowItem[],
  options?: { strictPersistence?: boolean }
): Promise<void> {
  if (!Array.isArray(coinRows) || coinRows.length === 0) return;
  try {
    const partitions = groupCoinLedgerRowsByTable(coinRows);
    if (partitions.length === 0) return;

    const db = await loadDB();
    const nowIso = new Date().toISOString();
    const currentYear = new Date().getFullYear();
    const existingTables = Array.isArray(db?.tables) ? [...db.tables] : [];
    const partitionTableIds = new Set(partitions.map((p) => p.tableId));

    for (let partitionIdx = 0; partitionIdx < partitions.length; partitionIdx++) {
      const partition = partitions[partitionIdx];
      let discoveredEnvelope: Record<string, any> | undefined = partition.tableEnvelope;

      if (!discoveredEnvelope) {
        for (const item of partition.rows) {
          if (item.tableEnvelope && typeof item.tableEnvelope === 'object') {
            discoveredEnvelope = item.tableEnvelope;
            break;
          }
          if (item.metadataJson) {
            try {
              const parsedMeta = JSON.parse(item.metadataJson);
              if (parsedMeta?.tableEnvelope && typeof parsedMeta.tableEnvelope === 'object') {
                discoveredEnvelope = parsedMeta.tableEnvelope;
                break;
              }
            } catch {
              // ignore invalid json
            }
          }
        }
      }

      const mappedRows: TableRow[] = partition.rows.map((item, idx) => {
        const rawType = (item.entryType || 'revenue').toLowerCase().trim();
        const normalizedEntryType: TableRow['entryType'] =
          rawType === 'income' || rawType === 'revenue'
            ? 'revenue'
            : rawType === 'investment' || rawType === 'deposit'
            ? 'deposit'
            : rawType === 'waiver'
            ? 'waiver'
            : rawType === 'partner_in'
            ? 'partner_in'
            : rawType === 'partner_out'
            ? 'partner_out'
            : rawType === 'unresolved'
            ? 'unresolved'
            : 'expense';

        let customValues = item.customValues;
        if (!customValues && item.metadataJson) {
          try {
            const parsedMeta = JSON.parse(item.metadataJson);
            if (parsedMeta?.customValues && typeof parsedMeta.customValues === 'object') {
              customValues = parsedMeta.customValues;
            }
          } catch {
            // ignore
          }
        }

        const row: TableRow = {
          id: item.id || `coin-row-${partition.tableId}-${idx + 1}`,
          date: item.date || nowIso.slice(0, 10),
          value: Number(item.amount) || 0,
          description: item.description || item.category || 'Lançamento Importado',
          category: item.category || 'Operacional',
          tags: Array.isArray(item.tags)
            ? item.tags.join(',')
            : item.tags || item.paymentMethod || 'PIX',
          entryType: normalizedEntryType,
          createdAt: nowIso,
        };

        if (typeof item.monthlyValue === 'number') row.monthlyValue = item.monthlyValue;
        if (typeof item.monthCount === 'number') row.monthCount = item.monthCount;
        if (item.periodStart) row.periodStart = item.periodStart;
        if (item.periodEnd) row.periodEnd = item.periodEnd;
        if (item.ticker) row.ticker = item.ticker;
        if (typeof item.quantity === 'number') row.quantity = item.quantity;
        if (typeof item.unitPrice === 'number') row.unitPrice = item.unitPrice;
        if (customValues && Object.keys(customValues).length > 0) row.customValues = customValues;

        return row;
      });

      const targetTableId = partition.tableId || 'coin-default';
      const targetTableName =
        partition.tableName ||
        discoveredEnvelope?.tableName ||
        '🪙 Assistente Moeda — Geral';

      const applyEnvelope = (base: CoinTable): CoinTable => ({
        ...base,
        id: targetTableId,
        name: targetTableName || base.name,
        description:
          discoveredEnvelope?.description ||
          base.description ||
          'Planilha importada via Sekundo Multi-Planilha CSV',
        updatedAt: nowIso,
        rows: mappedRows,
        goals: discoveredEnvelope?.goals || base.goals || {
          dailyGoals: { [currentYear]: 150 },
          weeklyGoals: { [currentYear]: 1050 },
          annualCosts: { [currentYear]: 36000 },
        },
        investorProfile: discoveredEnvelope?.investorProfile || base.investorProfile,
        schema: discoveredEnvelope?.schema || base.schema,
        activeSectors: discoveredEnvelope?.activeSectors || base.activeSectors,
        dashboardConfig: discoveredEnvelope?.dashboardConfig || base.dashboardConfig,
        sectorParams: discoveredEnvelope?.sectorParams || base.sectorParams,
      });

      // 1. Match estrito pelo ID da tabela (`t.id === targetTableId`)
      let targetIdx = existingTables.findIndex(
        (t) => !t.isDeleted && t.id === targetTableId
      );

      // 2. Somente na 1ª partição, se o banco tiver apenas uma tabela inicial vazia (sem lançamentos)
      // e cujo ID não pertence a nenhuma outra partição do lote, substituímos essa tabela vazia inicial.
      if (
        targetIdx === -1 &&
        partitionIdx === 0 &&
        existingTables.length === 1 &&
        !existingTables[0].isDeleted &&
        (existingTables[0].rows || []).length === 0 &&
        !partitionTableIds.has(existingTables[0].id)
      ) {
        targetIdx = 0;
      }

      if (targetIdx >= 0) {
        existingTables[targetIdx] = applyEnvelope(existingTables[targetIdx]);
      } else {
        const newTable: CoinTable = applyEnvelope({
          id: targetTableId,
          name: targetTableName,
          description: 'Planilha importada via Sekundo Multi-Planilha CSV',
          createdAt: nowIso,
          updatedAt: nowIso,
          rows: mappedRows,
          goals: {
            dailyGoals: { [currentYear]: 150 },
            weeklyGoals: { [currentYear]: 1050 },
            annualCosts: { [currentYear]: 36000 },
          },
        });
        existingTables.push(newTable);
      }
    }

    const firstImportedTableId = partitions[0].tableId || 'coin-default';
    const firstActiveIdx = existingTables.findIndex(
      (t) => !t.isDeleted && t.id === firstImportedTableId
    );
    const resolvedActiveIdx = firstActiveIdx >= 0 ? firstActiveIdx : 0;

    const coinDbPayload = {
      ...(db || { tables: [] }),
      activeTableId: existingTables[resolvedActiveIdx]?.id || firstImportedTableId,
      tables: existingTables,
      activeTableIndex: resolvedActiveIdx,
    } as any;

    if (options?.strictPersistence) {
      await saveDBOrThrow(coinDbPayload);
    } else {
      await saveDB(coinDbPayload);
    }

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('coin_db_external_updated'));
      } catch {
        // ignore in non-DOM environments
      }
    }
  } catch (err) {
    if (options?.strictPersistence) {
      throw err;
    }
    // ignore storage errors in lenient callers
  }
}

const HUB_PRIMARY_EVENT_ID = 'evt-sekundo-hub-primary';
const LEGACY_EVENTS_V1_STORAGE_KEY = 'sekundo:events:v1';

/**
 * Collects the COMPLETE saved state of the Sekundo site across all local storage keys,
 * Assistente Moeda DB (`loadDB`), and all saved Event Containers (`loadSkeleton(ev.id)`).
 */
export async function collectFullSiteOmniBundleFromStorage(
  overrides?: Partial<SekundoOmniStateBundle>
): Promise<SekundoOmniStateBundle> {
  const participants = overrides?.participants || (await loadSavedPrivilegeParticipants());

  // 1. Load all saved Event Containers and their real skeletons from storage
  const eventIds = await localStore.getEventIds();
  const hydratedEvents: OmniEventBundleItem[] = [];
  const seenEventIds = new Set<string>();
  let fallbackScheduleFromEvent: FlatSkeletonEntry[] | null = null;
  let fallbackTerritoryFromEvent: FlatSkeletonEntry[] | null = null;

  for (const id of eventIds) {
    const state = await localStore.loadEventState(id);
    if (!state) continue;
    // Preserve strict Local-PC vs Google-Drive isolation: exclude Drive-linked events from local Omni-CSV backups
    if (state.config?.driveSync?.fileId || id.startsWith('drive_')) {
      seenEventIds.add(id);
      continue;
    }
    const rawSkeleton = (await localStore.loadSkeleton(id)) || [];
    const engines = getActiveEngines(state.config);

    // If this event has a partitioned multi-engine skeleton, also extract schedule/territory fallbacks
    const schedNodes = selectEnginePartitionNodes(rawSkeleton, 'roster_assignments');
    const terrNodes = selectEnginePartitionNodes(rawSkeleton, 'territory_logistics');
    if (!fallbackScheduleFromEvent && schedNodes.length > 0 && engines.includes('roster_assignments')) {
      fallbackScheduleFromEvent = schedNodes;
    }
    if (terrNodes.length > 0 && (engines.includes('territory_logistics') || terrNodes.some((n) => n.type === 'territory'))) {
      if (
        !fallbackTerritoryFromEvent ||
        (isSampleTerritorySeedRegistry(fallbackTerritoryFromEvent) && !isSampleTerritorySeedRegistry(terrNodes))
      ) {
        fallbackTerritoryFromEvent = terrNodes;
      }
    }

    // Do not duplicate the synthetic Hub primary event into `event_node`, because its
    // schedule and territory rows are already exported in `hub_schedule_slot` and `hub_territory_cycle`
    if (id === HUB_PRIMARY_EVENT_ID || (state.config as any)?.isHubPrimaryContainer) {
      seenEventIds.add(id);
      continue;
    }

    const effectiveRegistry =
      rawSkeleton.length > 0
        ? rawSkeleton
        : [
            {
              key: '01',
              type: 'header' as const,
              label: state.config.name,
              value: engines.join('|'),
              email: '',
              meta: { createdIso: new Date().toISOString() },
            },
          ];

    seenEventIds.add(state.config.id);
    hydratedEvents.push({
      id: state.config.id,
      name: state.config.name,
      engines,
      registry: effectiveRegistry,
    });
  }

  // Also check `sekundo:events:v1` for any events stored in tree/legacy format
  try {
    const rawLegacyEvents =
      readWebLocalStorage(LEGACY_EVENTS_V1_STORAGE_KEY) ??
      (await localStore.storage.getItem(LEGACY_EVENTS_V1_STORAGE_KEY));
    if (rawLegacyEvents) {
      const parsedLegacy = JSON.parse(rawLegacyEvents);
      if (Array.isArray(parsedLegacy)) {
        for (const item of parsedLegacy) {
          if (!item || !item.id || seenEventIds.has(item.id) || item.id === HUB_PRIMARY_EVENT_ID) {
            continue;
          }
          const itemEngines: string[] = Array.isArray(item.engines) && item.engines.length > 0
            ? item.engines
            : item.engineId
            ? [item.engineId]
            : ['generic_wbs'];
          let registry: FlatSkeletonEntry[] = [];
          if (Array.isArray(item.registry) && item.registry.length > 0) {
            registry = item.registry;
          } else if (item.root) {
            const rootLabel = item.root.label || item.title || item.name || item.id;
            registry.push({
              key: '01',
              type: (item.root.type || 'group') as any,
              label: rootLabel,
              value: item.root.value || '',
              email: '',
              meta: item.root.meta || {},
            });
            const children = Array.isArray(item.root.children) ? item.root.children : [];
            children.forEach((ch: any, idx: number) => {
              registry.push({
                key: ch.key || `01-${String(idx + 1).padStart(2, '0')}`,
                type: (ch.type || 'leaf') as any,
                label: ch.label || ch.title || `Item ${idx + 1}`,
                value: ch.value !== undefined ? String(ch.value) : '',
                email: ch.email || '',
                meta: ch.meta || {},
              });
            });
          }
          seenEventIds.add(item.id);
          hydratedEvents.push({
            id: item.id,
            name: item.title || item.name || item.id,
            engines: itemEngines,
            registry,
          });
        }
      }
    }
  } catch {
    // ignore legacy events parse error
  }

  const savedSchedule = await loadSavedScheduleRegistry();
  const savedTerritory = await loadSavedTerritoryRegistry();
  const coinLedgerRows = overrides?.coinLedgerRows || (await loadSavedCoinLedgerRows());

  const scheduleRegistry =
    overrides?.scheduleRegistry ||
    savedSchedule ||
    fallbackScheduleFromEvent ||
    buildProgramacaoReuniaoRegistry(undefined, participants);

  const nonSampleOverrideTerritory =
    overrides?.territoryRegistry &&
    overrides.territoryRegistry.length > 0 &&
    !isSampleTerritorySeedRegistry(overrides.territoryRegistry)
      ? overrides.territoryRegistry
      : null;
  const nonSampleSavedTerritory =
    savedTerritory &&
    savedTerritory.length > 0 &&
    !isSampleTerritorySeedRegistry(savedTerritory)
      ? savedTerritory
      : null;
  const nonSampleEventTerritory =
    fallbackTerritoryFromEvent &&
    fallbackTerritoryFromEvent.length > 0 &&
    !isSampleTerritorySeedRegistry(fallbackTerritoryFromEvent)
      ? fallbackTerritoryFromEvent
      : null;

  const territoryRegistry =
    nonSampleOverrideTerritory ||
    nonSampleSavedTerritory ||
    nonSampleEventTerritory ||
    overrides?.territoryRegistry ||
    savedTerritory ||
    fallbackTerritoryFromEvent ||
    buildTerritoriosS13HistoricalRegistry();

  const hojeManifestYaml =
    overrides?.hojeManifestYaml ||
    readWebLocalStorage(HOJE_MANIFEST_STORAGE_KEY) ||
    (await localStore.storage.getItem(HOJE_MANIFEST_STORAGE_KEY)) ||
    DEFAULT_SEKUNDO_APP_YAML;

  return {
    unitName: overrides?.unitName || PROGRAMACAO_UNIT_NAME,
    participants,
    scheduleRegistry,
    territoryRegistry,
    coinLedgerRows,
    events: overrides?.events || hydratedEvents,
    studioDocuments: overrides?.studioDocuments || [
      {
        id: 'fichas-4up',
        title: 'Fichas de Designação 4-Up (A4)',
        format: 'A4-Portrait-mm',
        sdocYaml: FICHAS_4UP_SDOC_YAML,
      },
      {
        id: 'territorios-multiciclo',
        title: 'Registro de Territórios Multi-Ciclo (A4)',
        format: 'A4-Portrait-mm',
        sdocYaml: TERRITORIOS_MULTICYCLE_SDOC_YAML,
      },
    ],
    hojeManifestYaml,
    hojeRituals: overrides?.hojeRituals || [
      {
        id: 'ritual-01',
        title: 'Auditoria de Prontidão Semanal & Envio WhatsApp',
        frequency: 'weekly',
        status: 'active',
        notes: 'Verifica confirmações dos Grupos 1–3 e gera fichas 4-Up',
      },
      {
        id: 'ritual-02',
        title: 'Fechamento de Ciclo Territorial & Mapa CAD',
        frequency: 'monthly',
        status: 'active',
        notes: 'Atualiza cobertura de quadras e imprime folha PDF A4',
      },
    ],
  };
}

/**
 * Exports the complete saved site state across ALL engines as a Multi-Planilha CSV Geral string.
 */
export async function exportFullSiteOmniCsvFromStorage(
  overrides?: Partial<SekundoOmniStateBundle>
): Promise<string> {
  const bundle = await collectFullSiteOmniBundleFromStorage(overrides);
  return exportOmniCsvBundle(bundle);
}

/**
 * Exports ONLY the Planilha(s) belonging to a single selected `engineId` from saved storage.
 * Guarantees that downloading a single Engine's spreadsheet never dumps the entire global bundle.
 */
export async function exportSingleEngineOmniCsvFromStorage(
  engineId: string
): Promise<string> {
  const bundle = await collectFullSiteOmniBundleFromStorage();
  const targetSheets = getSheetsForEngineId(engineId);

  // If this engine maps to `event_node`, check if there are saved events for this engine
  if (targetSheets.length === 1 && targetSheets[0] === 'event_node') {
    const matchingEvents = (bundle.events || []).filter((ev) =>
      ev.engines.includes(engineId)
    );
    if (matchingEvents.length === 0) {
      return exportSingleEngineSampleCsv(engineId);
    }
    return exportOmniCsvBundle(
      { ...bundle, events: matchingEvents },
      { onlySheets: targetSheets, onlyEngineId: engineId }
    );
  }

  return exportOmniCsvBundle(bundle, {
    onlySheets: targetSheets,
    onlyEngineId: engineId,
  });
}

/**
 * Commits an imported Multi-Planilha Omni-CSV string or bundle across Sekundo's stores.
 * Respects `bundle.presentSheets`: if the user deleted a Planilha from the CSV before importing,
 * or imported a Single-Engine spreadsheet, only the Planilhas present in the file are updated in storage!
 */
export async function commitOmniCsvBundleToStorage(
  csvTextOrBundle: string | SekundoOmniStateBundle,
  options?: {
    customEventName?: string;
    targetEventId?: string;
    restoreEmbeddedEvents?: boolean;
    onProgress?: AsyncImportControllerOptions['onProgress'];
    signal?: AbortSignal;
  }
): Promise<{
  bundle: SekundoOmniStateBundle;
  primaryEventId: string;
  activeEngines: EngineId[];
  restoredEventIds: string[];
}> {
  throwIfImportAborted(options?.signal);

  const bundle =
    typeof csvTextOrBundle === 'string'
      ? await importOmniCsvBundleAsync(csvTextOrBundle, {
          onProgress: options?.onProgress,
          signal: options?.signal,
        })
      : csvTextOrBundle;

  throwIfImportAborted(options?.signal);
  options?.onProgress?.({
    stage: 'saving_storage',
    stageLabel: IMPORT_STAGE_LABELS_PT.saving_storage,
    detailLabel: 'Preparando serialização e cofres de módulos...',
    percent: 78,
    cancellable: false,
  });
  await yieldToEventLoop();

  const presentSet = new Set(bundle.presentSheets || []);
  const hasAllOrSheet = (kind: NonNullable<SekundoOmniStateBundle['presentSheets']>[number]) =>
    presentSet.size === 0 || presentSet.has(kind);

  const serializedCsv =
    typeof csvTextOrBundle === 'string'
      ? csvTextOrBundle
      : exportOmniCsvBundle(bundle);

  // 1. Persist only the Planilhas that are present in the imported CSV
  if (hasAllOrSheet('participant_privilege') && bundle.participants.length > 0) {
    options?.onProgress?.({
      stage: 'saving_storage',
      stageLabel: IMPORT_STAGE_LABELS_PT.saving_storage,
      detailLabel: `Salvando ${bundle.participants.length} participante(s) e privilégios...`,
      percent: 82,
      cancellable: false,
    });
    await savePrivilegeParticipants(bundle.participants);
    await yieldToEventLoop();
  }
  if (hasAllOrSheet('hub_schedule_slot') && bundle.scheduleRegistry.length > 0) {
    options?.onProgress?.({
      stage: 'saving_storage',
      stageLabel: IMPORT_STAGE_LABELS_PT.saving_storage,
      detailLabel: `Salvando programação (${bundle.scheduleRegistry.length} registro(s))...`,
      percent: 85,
      cancellable: false,
    });
    await saveScheduleRegistry(bundle.scheduleRegistry);
    await yieldToEventLoop();
  }
  if (hasAllOrSheet('hub_territory_cycle') && bundle.territoryRegistry.length > 0) {
    options?.onProgress?.({
      stage: 'saving_storage',
      stageLabel: IMPORT_STAGE_LABELS_PT.saving_storage,
      detailLabel: `Salvando territórios (${bundle.territoryRegistry.length} nó(s))...`,
      percent: 88,
      cancellable: false,
    });
    if (isSampleTerritorySeedRegistry(bundle.territoryRegistry)) {
      const existingSaved = await loadSavedTerritoryRegistry();
      if (existingSaved && existingSaved.length > 0 && !isSampleTerritorySeedRegistry(existingSaved)) {
        bundle.territoryRegistry = existingSaved;
      } else {
        const currentSite = await collectFullSiteOmniBundleFromStorage();
        if (
          currentSite.territoryRegistry &&
          currentSite.territoryRegistry.length > 0 &&
          !isSampleTerritorySeedRegistry(currentSite.territoryRegistry)
        ) {
          bundle.territoryRegistry = currentSite.territoryRegistry;
          await saveTerritoryRegistry(bundle.territoryRegistry);
        } else {
          await saveTerritoryRegistry(bundle.territoryRegistry);
        }
      }
    } else {
      await saveTerritoryRegistry(bundle.territoryRegistry);
    }
    await yieldToEventLoop();
  }
  if (hasAllOrSheet('coin_ledger_row') && bundle.coinLedgerRows && bundle.coinLedgerRows.length > 0) {
    options?.onProgress?.({
      stage: 'saving_storage',
      stageLabel: IMPORT_STAGE_LABELS_PT.saving_storage,
      detailLabel: `Gravando ${bundle.coinLedgerRows.length} lançamento(s) financeiros...`,
      percent: 91,
      cancellable: false,
    });
    await saveCoinLedgerRowsToCoinDB(bundle.coinLedgerRows, { strictPersistence: true });
    await yieldToEventLoop();
  }

  writeWebLocalStorage(LOADED_OMNI_BUNDLE_STORAGE_KEY, serializedCsv);
  await localStore.storage.setItem(LOADED_OMNI_BUNDLE_STORAGE_KEY, serializedCsv);

  if (hasAllOrSheet('cockpit_hoje') && bundle.hojeManifestYaml) {
    writeWebLocalStorage(HOJE_MANIFEST_STORAGE_KEY, bundle.hojeManifestYaml);
    await localStore.storage.setItem(HOJE_MANIFEST_STORAGE_KEY, bundle.hojeManifestYaml);
    writeWebLocalStorage(LEGACY_HOJE_MANIFEST_STORAGE_KEY, bundle.hojeManifestYaml);
  }
  if (hasAllOrSheet('studio_document') && Array.isArray(bundle.studioDocuments) && bundle.studioDocuments.length > 0) {
    for (const sdocItem of bundle.studioDocuments) {
      if (sdocItem?.id && sdocItem?.sdocYaml) {
        await localStore.saveSdocTemplate(sdocItem.id, sdocItem.sdocYaml).catch(() => undefined);
      }
    }
  }

  // 2. Derive all active engines present in this CSV (including all 12 Universal Engines)
  const rawEngines = deriveActiveEnginesFromOmniBundle(bundle);
  const validEngineSet = new Set<string>([
    'territory_logistics',
    'roster_assignments',
    'study_synthesis',
    'generic_wbs',
    'incident_command',
    'live_production_ros',
    'tournament_pairings',
    'canvassing_logistics',
    'financial_ledger',
    'transformer',
    'inventory_assets',
    'action_tracker',
    'custom',
    'CheckInEngine',
    'DocumentEngine',
  ]);
  const activeEngines = rawEngines.filter((e) => validEngineSet.has(e)) as EngineId[];

  const hasScheduleSheet =
    hasAllOrSheet('hub_schedule_slot') || hasAllOrSheet('participant_privilege');
  const hasTerritorySheet = hasAllOrSheet('hub_territory_cycle');

  if (hasScheduleSheet && !activeEngines.includes('roster_assignments')) {
    activeEngines.unshift('roster_assignments');
  }
  if (hasTerritorySheet && !activeEngines.includes('territory_logistics')) {
    activeEngines.push('territory_logistics');
  }
  if (activeEngines.length === 0) {
    activeEngines.push('roster_assignments', 'territory_logistics');
  }

  // 3. Build the combined Multi-Engine Partitioned Skeleton (Schedule + Territory) when applicable
  const shouldCreateHubContainer =
    hasScheduleSheet || hasTerritorySheet || Boolean(options?.targetEventId);
  let primaryEventId = options?.targetEventId || '';

  if (shouldCreateHubContainer) {
    const combinedSkeleton = buildCombinedMultiEngineSkeleton(bundle);
    const eventName =
      options?.customEventName?.trim() || `${bundle.unitName} — Multi-Engine`;
    const targetHubId = primaryEventId || HUB_PRIMARY_EVENT_ID;
    const existingState = await localStore.loadEventState(targetHubId);

    if (existingState) {
      const updatedConfig = {
        ...existingState.config,
        id: targetHubId,
        name: options?.customEventName?.trim() || existingState.config.name,
        engineId: activeEngines[0],
        activeEngines,
        isHubPrimaryContainer: !options?.targetEventId,
      } as any;
      await localStore.saveEventState(targetHubId, {
        ...existingState,
        config: updatedConfig,
      });
      await localStore.saveSkeleton(targetHubId, combinedSkeleton);
      primaryEventId = targetHubId;
    } else {
      const config = eventContainer.createEvent(
        eventName,
        'weekly',
        ['01', '02', '03'],
        activeEngines
      );
      const finalConfig = {
        ...config,
        id: targetHubId,
        isHubPrimaryContainer: !options?.targetEventId,
      } as any;
      const state = eventContainer.createEventState(finalConfig);
      primaryEventId = targetHubId;
      await localStore.saveEventState(primaryEventId, state);
      await localStore.saveSkeleton(primaryEventId, combinedSkeleton);
    }
  }

  // 4. Restore embedded events (`event_node`) if present in the CSV
  const restoredEventIds: string[] = [];
  if (
    hasAllOrSheet('event_node') &&
    options?.restoreEmbeddedEvents !== false &&
    bundle.events.length > 0
  ) {
    const existingIds = await localStore.getEventIds();
    for (const ev of bundle.events) {
      if (ev.id === primaryEventId || ev.id === HUB_PRIMARY_EVENT_ID) continue;

      const evEngines = ev.engines.filter((e) => validEngineSet.has(e)) as EngineId[];
      const normalizedEvEngines: EngineId[] =
        evEngines.length > 0 ? evEngines : (['roster_assignments'] as EngineId[]);
      const finalId = ev.id || `evt-${normalizedEvEngines[0]}`;

      if (!existingIds.includes(finalId)) {
        const cfg = eventContainer.createEvent(
          ev.name,
          'weekly',
          ['01'],
          normalizedEvEngines
        );
        const finalConfig = {
          ...cfg,
          id: finalId,
          engineId: normalizedEvEngines[0],
          activeEngines: normalizedEvEngines,
        };
        const st = eventContainer.createEventState(finalConfig);
        await localStore.saveEventState(finalId, st);
        await localStore.saveSkeleton(finalId, ev.registry);
        restoredEventIds.push(finalId);
      } else {
        const existingEvState = await localStore.loadEventState(finalId);
        if (existingEvState) {
          await localStore.saveEventState(finalId, {
            ...existingEvState,
            config: {
              ...existingEvState.config,
              name: ev.name || existingEvState.config.name,
              engineId: normalizedEvEngines[0],
              activeEngines: normalizedEvEngines,
            },
          });
        }
        await localStore.saveSkeleton(finalId, ev.registry);
        restoredEventIds.push(finalId);
      }
    }
  }

  if (!primaryEventId && restoredEventIds.length > 0) {
    primaryEventId = restoredEventIds[0];
  }

  // 5. Synchronize `sekundo:events:v1` mirror for tree/event consumers & SIT diagnostics
  try {
    const allIds = await localStore.getEventIds();
    const mirrorList: any[] = [];
    for (const id of allIds) {
      const st = await localStore.loadEventState(id);
      if (!st) continue;
      const skel = (await localStore.loadSkeleton(id)) || [];
      const engs = getActiveEngines(st.config);
      const firstType = skel[0]?.type as string | undefined;
      const childNodes =
        skel.length > 1 &&
        (firstType === 'group' || firstType === 'root' || firstType === 'header')
          ? skel.slice(1)
          : skel;
      mirrorList.push({
        id: st.config.id,
        title: st.config.name,
        name: st.config.name,
        engineId: st.config.engineId || engs[0] || 'custom',
        engines: engs,
        registry: skel,
        root: {
          id: `root-${st.config.id}`,
          type: 'group',
          label: skel[0]?.label || st.config.name,
          children: childNodes.map((n) => ({
            id: n.key,
            key: n.key,
            type: n.type,
            label: n.label,
            value: n.value,
            email: n.email || '',
            meta: n.meta || {},
          })),
        },
      });
    }
    const serializedMirror = JSON.stringify(mirrorList);
    writeWebLocalStorage(LEGACY_EVENTS_V1_STORAGE_KEY, serializedMirror);
    await localStore.storage.setItem(LEGACY_EVENTS_V1_STORAGE_KEY, serializedMirror);
  } catch {
    // ignore mirror error
  }

  return {
    bundle,
    primaryEventId,
    activeEngines,
    restoredEventIds,
  };
}

/**
 * Triggers a binary file download (.xlsx, etc.) in Web browsers.
 */
export function triggerBinaryFileDownload(
  bytes: Uint8Array,
  filename: string,
  mimeType: string = 'application/octet-stream'
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    const blob = new Blob([bytes as unknown as BlobPart], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    console.warn('Sekundo: Binary file download fallback error', err);
  }
}

export interface PaperMapOverlayConfig {
  enabled: boolean;
  imageUrl: string;
  opacity: number;
  southWest: [number, number];
  northEast: [number, number];
  label?: string;
}

export const PAPER_MAP_OVERLAY_STORAGE_KEY = 'sekundo:paper_map_overlay:v1';
export const PAPER_MAP_OVERLAY_STORAGE_KEY_ALT = 'sekundo:paper_map_overlay_v1';
export const ROUTING_PRIVACY_MODE_STORAGE_KEY = 'sekundo:routing_privacy_mode:v1';
export const ROUTING_PRIVACY_MODE_STORAGE_KEY_ALT = 'sekundo:routing_privacy_mode_v1';

/**
 * Generates a synthetic vintage scanned paper map SVG data URI for instant 1-click testing
 * of the Paper Map Overlay (`ImageOverlay`) without requiring an external image file.
 */
export function buildDemoPaperMapBlueprintSvgDataUrl(
  territoryLabel: string = 'Mapa de Papel Histórico (Demo)'
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="#fef3c7" fill-opacity="0.88" stroke="#92400e" stroke-width="8"/>
  <rect x="20" y="20" width="760" height="560" fill="none" stroke="#b45309" stroke-width="2" stroke-dasharray="10,6"/>
  <g stroke="#d97706" stroke-width="3" opacity="0.65">
    <line x1="120" y1="40" x2="120" y2="560"/>
    <line x1="280" y1="40" x2="280" y2="560"/>
    <line x1="460" y1="40" x2="460" y2="560"/>
    <line x1="640" y1="40" x2="640" y2="560"/>
    <line x1="40" y1="140" x2="760" y2="140"/>
    <line x1="40" y1="300" x2="760" y2="300"/>
    <line x1="40" y1="450" x2="760" y2="450"/>
  </g>
  <rect x="135" y="155" width="130" height="130" fill="#fde68a" stroke="#92400e" stroke-width="3"/>
  <text x="200" y="225" font-family="monospace" font-size="18" font-weight="bold" fill="#78350f" text-anchor="middle">QUADRA A</text>
  <rect x="295" y="155" width="150" height="130" fill="#fde68a" stroke="#92400e" stroke-width="3"/>
  <text x="370" y="225" font-family="monospace" font-size="18" font-weight="bold" fill="#78350f" text-anchor="middle">QUADRA B</text>
  <rect x="295" y="315" width="150" height="120" fill="#fde68a" stroke="#92400e" stroke-width="3"/>
  <text x="370" y="380" font-family="monospace" font-size="18" font-weight="bold" fill="#78350f" text-anchor="middle">QUADRA C</text>
  <rect x="40" y="40" width="420" height="44" rx="6" fill="#78350f"/>
  <text x="56" y="68" font-family="sans-serif" font-size="16" font-weight="bold" fill="#fef3c7">${territoryLabel.replace(/[<>&"]/g, '')}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function loadPaperMapOverlayConfig(): PaperMapOverlayConfig | null {
  const raw =
    readWebLocalStorage(PAPER_MAP_OVERLAY_STORAGE_KEY) ??
    readWebLocalStorage(PAPER_MAP_OVERLAY_STORAGE_KEY_ALT);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.imageUrl === 'string' &&
      Array.isArray(parsed.southWest) &&
      Array.isArray(parsed.northEast)
    ) {
      return parsed as PaperMapOverlayConfig;
    }
  } catch {
    // ignore
  }
  return null;
}

export function savePaperMapOverlayConfig(config: PaperMapOverlayConfig | null): void {
  if (!config) {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(PAPER_MAP_OVERLAY_STORAGE_KEY);
      window.localStorage.removeItem(PAPER_MAP_OVERLAY_STORAGE_KEY_ALT);
    }
    return;
  }
  const serialized = JSON.stringify(config);
  writeWebLocalStorage(PAPER_MAP_OVERLAY_STORAGE_KEY, serialized);
  writeWebLocalStorage(PAPER_MAP_OVERLAY_STORAGE_KEY_ALT, serialized);
}

export function loadRoutingPrivacyMode(): 'offline_first' | 'osrm_opt_in' {
  const raw =
    readWebLocalStorage(ROUTING_PRIVACY_MODE_STORAGE_KEY) ??
    readWebLocalStorage(ROUTING_PRIVACY_MODE_STORAGE_KEY_ALT);
  if (raw === 'osrm_opt_in') return 'osrm_opt_in';
  return 'offline_first';
}

export function saveRoutingPrivacyMode(mode: 'offline_first' | 'osrm_opt_in'): void {
  writeWebLocalStorage(ROUTING_PRIVACY_MODE_STORAGE_KEY, mode);
  writeWebLocalStorage(ROUTING_PRIVACY_MODE_STORAGE_KEY_ALT, mode);
}

/**
 * Unified binary or text file download helper (Master Plan Section 3.4 contract).
 */
export async function triggerBinaryOrTextFileDownload(params: {
  fileName: string;
  mimeType?: string;
  text?: string;
  bytes?: Uint8Array;
}): Promise<'downloaded' | 'copied'> {
  if (params.bytes && params.bytes.length > 0) {
    triggerBinaryFileDownload(
      params.bytes,
      params.fileName,
      params.mimeType || 'application/octet-stream'
    );
    return 'downloaded';
  }
  return triggerCsvFileDownloadOrCopy(params.text || '', params.fileName);
}

/**
 * Master Plan Section 3.4 storage import bridge contract.
 */
export async function importTerritoryFileIntoStorage(params: {
  eventId?: string;
  cleanTerritoryNodes: FlatSkeletonEntry[];
  rawRegistry?: FlatSkeletonEntry[];
  saveSkeletonFn?: (nodes: FlatSkeletonEntry[]) => Promise<void>;
}) {
  return persistTerritoryRegistryMutation(params);
}


