/**
 * Sekundo — Folder Sandbox Spreadsheet Diagnostics Engine (`driveFolderDiagnostics.ts`)
 *
 * Pure, offline-capable diagnostic engine for ANY file placed inside the user's
 * configured `Sekundo/` Google Drive folder hierarchy:
 * - Never crashes the app when a malformed, empty, shifted-header, unsupported, or
 *   oversized file is dropped into a `Sekundo/` subfolder.
 * - Produces actionable PT-BR diagnostics with exact tab name, 1-based row number,
 *   column name, root cause code, and one-click repair suggestions (header auto-shift,
 *   manual engine selection, Picker per-file unlock, or Trust-On-First-Host approval).
 */

import type { EngineId } from '../engines/types';
import {
  classifySpreadsheetTab,
  detectEnginesFromGrid,
  type TabEngineClassification,
} from '../csv/engineDetection';
import { calculateDaysDifference } from '../engines/territoryEngine';
import {
  SHEET_TAB_NAMES,
  decodeSheetsToWorkspaceState,
  type DecodedWorkspaceSpreadsheet,
} from './sheetTableCodec';
import type { SekundoFolderCompartmentId } from './workspaceSpaces';

export const DRIVE_DIAG_MAX_VISIBLE_TABS = 16;
export const DRIVE_DIAG_MAX_ROWS_PER_TAB = 25_000;
export const DRIVE_DIAG_MAX_ESTIMATED_BYTES = 10 * 1024 * 1024; // 10 MB

export const SUPPORTED_DRIVE_MIME_TYPES = new Set<string>([
  'application/vnd.google-apps.spreadsheet',
  'text/csv',
  'application/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.google-earth.kml+xml',
  'application/geo+json',
  'application/json',
]);

export type DriveDiagnosticCode =
  | 'OK_ENGINE_DETECTED'
  | 'WARN_PARTIAL_ROWS_INVALID'
  | 'WARN_EMPTY_TABS_SKIPPED'
  | 'ERR_UNSUPPORTED_FILE_TYPE'
  | 'ERR_DRIVE_FILE_SCOPE_NEEDED'
  | 'ERR_EMPTY_SPREADSHEET'
  | 'ERR_UNKNOWN_ENGINE_SCHEMA'
  | 'ERR_HEADER_NOT_ON_ROW_1'
  | 'ERR_CORRUPTED_SEKUNDO_META'
  | 'ERR_SECURITY_LIMIT_EXCEEDED'
  | 'ERR_HOST_INHERITANCE_LEAK'
  | 'QUARANTINE_UNTRUSTED_HOST';

export type DriveDiagnosticSeverity = 'ok' | 'warning' | 'error' | 'critical' | 'quarantined';

export interface DriveDiagnosticIssue {
  code: DriveDiagnosticCode;
  severity: DriveDiagnosticSeverity;
  titlePtBr: string;
  messagePtBr: string;
  howToFixPtBr: string;
  tabName?: string;
  rowNumber?: number;
  columnName?: string;
  rawValue?: string;
}

export interface ShiftedHeaderDetection {
  tabTitle: string;
  /** 0-based index of the true header row inside the raw grid (>= 1) */
  headerRowIndex: number;
  /** 1-based row number as shown in Google Sheets (>= 2) */
  sheetRowNumber: number;
  detectedHeaders: string[];
  detectedEngine: EngineId;
  confidence: number;
}

export interface DiagnoseDriveFolderFileInput {
  fileId: string;
  name: string;
  mimeType?: string;
  compartmentId?: SekundoFolderCompartmentId | null;
  ownerEmail?: string;
  ownedByMe?: boolean;
  canEdit?: boolean;
  sizeBytes?: number;
  totalVisibleTabCount?: number;
  /** Allowlist of owner emails already confirmed by the signed-in user (Trust-On-First-Host) */
  trustedHostEmails?: readonly string[];
  /** Allowlist of anonymous one-way host digests (`computeDriveHostDigest`) — preferred zero-PII storage format */
  trustedHostDigests?: readonly string[];
  /** Set when Google Drive API returned 404/403 under `drive.file` for a manually-created file */
  accessDeniedUnderDriveFileScope?: boolean;
  /** Raw spreadsheet tabs (`tabTitle -> string[][]`) when readable */
  tabsByName?: Record<string, string[][]>;
  /** Optional already-decoded workspace payload (reused if provided) */
  decoded?: DecodedWorkspaceSpreadsheet | null;
  /** Optional manual engine override selected by the user for custom schemas */
  forcedEngineId?: EngineId | null;
}

export interface DriveSpreadsheetDiagnosis {
  fileId: string;
  name: string;
  mimeType: string;
  compartmentId: SekundoFolderCompartmentId | null;
  status: 'ok' | 'warning' | 'error' | 'quarantined';
  canRender: boolean;
  needsManualEngineSelection: boolean;
  needsPickerAuthorization: boolean;
  canAutoShiftHeaders: boolean;
  shiftedHeaders: ShiftedHeaderDetection[];
  detectedEngines: EngineId[];
  tabClassifications: TabEngineClassification[];
  rawHeadersByTab: Record<string, string[]>;
  issues: DriveDiagnosticIssue[];
  summaryPtBr: string;
  ownerEmail?: string;
}

function normCell(val: unknown): string {
  return String(val ?? '').trim();
}

function normalizeEmail(email?: string): string {
  return String(email || '').trim().toLowerCase();
}

/**
 * Deterministic one-way 64-bit host digest (`hd_<16-hex>`) so the app can persist
 * Trust-On-First-Host approvals without storing third-party emails in cleartext localStorage.
 */
export function computeDriveHostDigest(ownerEmail?: string): string {
  const clean = normalizeEmail(ownerEmail);
  if (!clean) return '';
  let h1 = 0x811c9dc5;
  let h2 = 0xcbf29ce4;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch;
    h2 = Math.imul(h2, 0x01000193 ^ 0x5bd1e995);
  }
  return `hd_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function isRowNonEmpty(row: unknown): boolean {
  return Array.isArray(row) && row.some((cell) => normCell(cell) !== '');
}

/**
 * Checks whether a tab has a decorative title / merged banner on Row 1 and real
 * structured engine headers on Rows 2..5 (0-based index 1..4).
 */
export function detectShiftedHeaderRow(
  tabTitle: string,
  grid: string[][]
): ShiftedHeaderDetection | null {
  if (!Array.isArray(grid) || grid.length < 3) return null;
  const row0 = Array.isArray(grid[0]) ? grid[0].map(normCell).filter(Boolean) : [];
  const baseEval = detectEnginesFromGrid(grid.slice(0, 25));
  const baseConfidence = baseEval.matches[0]?.confidence ?? 0;

  // Inspect shifted rows whenever row 0 looks like a single merged banner/title or yielded low confidence (< 35)
  const row0LooksLikeBanner = row0.length <= 1 || baseConfidence < 35;
  if (!row0LooksLikeBanner) return null;

  const maxCandidateRow = Math.min(grid.length - 2, 4); // rows 2..5 in Google Sheets
  let best: ShiftedHeaderDetection | null = null;

  for (let idx = 1; idx <= maxCandidateRow; idx++) {
    const candidateRow = Array.isArray(grid[idx]) ? grid[idx].map(normCell) : [];
    const nonEmptyHeaders = candidateRow.filter(Boolean);
    if (nonEmptyHeaders.length < 2) continue;
    const sliced = grid.slice(idx, idx + 25);
    const evalSliced = detectEnginesFromGrid(sliced);
    const slicedConfidence = evalSliced.matches[0]?.confidence ?? 0;
    if (
      slicedConfidence >= 35 &&
      slicedConfidence >= baseConfidence + 15
    ) {
      if (!best || slicedConfidence > best.confidence) {
        best = {
          tabTitle,
          headerRowIndex: idx,
          sheetRowNumber: idx + 1,
          detectedHeaders: nonEmptyHeaders.slice(0, 12),
          detectedEngine: evalSliced.primaryEngine,
          confidence: slicedConfidence,
        };
      }
    }
  }

  return best;
}

/**
 * Produces a shallow-shifted copy of `tabsByName` where any tab with a detected
 * decorative banner on Row 1..4 starts cleanly at its true header row.
 */
export function autoShiftSpreadsheetTabsHeaders(tabsByName: Record<string, string[][]>): {
  shiftedTabs: Record<string, string[][]>;
  shiftedDetails: ShiftedHeaderDetection[];
} {
  const shiftedTabs: Record<string, string[][]> = {};
  const shiftedDetails: ShiftedHeaderDetection[] = [];

  for (const [tabTitle, grid] of Object.entries(tabsByName || {})) {
    if (tabTitle === SHEET_TAB_NAMES.META || !Array.isArray(grid)) {
      shiftedTabs[tabTitle] = grid;
      continue;
    }
    const found = detectShiftedHeaderRow(tabTitle, grid);
    if (found) {
      shiftedTabs[tabTitle] = grid.slice(found.headerRowIndex);
      shiftedDetails.push(found);
    } else {
      shiftedTabs[tabTitle] = grid;
    }
  }

  return { shiftedTabs, shiftedDetails };
}

function validateCellQualityIssues(
  tabsByName: Record<string, string[][]>,
  maxIssues: number = 12
): DriveDiagnosticIssue[] {
  const issues: DriveDiagnosticIssue[] = [];
  const pushIssue = (issue: DriveDiagnosticIssue) => {
    if (issues.length < maxIssues) issues.push(issue);
  };

  for (const [tabTitle, grid] of Object.entries(tabsByName)) {
    if (tabTitle === SHEET_TAB_NAMES.META || !Array.isArray(grid) || grid.length < 2) continue;
    const headers = (grid[0] || []).map(normCell);
    const normHeaders = headers.map((h) =>
      h
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
    );

    const dateCols: number[] = [];
    const amountCols: number[] = [];
    const latCols: number[] = [];
    const lngCols: number[] = [];

    normHeaders.forEach((nh, idx) => {
      if (
        nh === 'data' ||
        nh === 'date' ||
        nh === 'sessao_data' ||
        nh === 'data_designacao' ||
        nh === 'data_conclusao'
      ) {
        dateCols.push(idx);
      } else if (nh === 'valor' || nh === 'valor_brl' || nh === 'amount' || nh === 'amountbrl') {
        amountCols.push(idx);
      } else if (nh === 'lat' || nh === 'latitude') {
        latCols.push(idx);
      } else if (nh === 'lng' || nh === 'longitude' || nh === 'lon') {
        lngCols.push(idx);
      }
    });

    const maxInspectRows = Math.min(grid.length, 500);
    for (let r = 1; r < maxInspectRows && issues.length < maxIssues; r++) {
      const row = grid[r];
      if (!isRowNonEmpty(row)) continue;

      for (const colIdx of dateCols) {
        const raw = normCell(row[colIdx]);
        if (!raw || raw === '-' || raw === '—') continue;
        // Validate strict DD/MM/YYYY or YYYY-MM-DD syntax when it looks date-like
        if (/^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(raw) || /^\d{4}-\d{1,2}-\d{1,2}$/.test(raw)) {
          if (calculateDaysDifference(raw) === null) {
            pushIssue({
              code: 'WARN_PARTIAL_ROWS_INVALID',
              severity: 'warning',
              tabName: tabTitle,
              rowNumber: r + 1,
              columnName: headers[colIdx] || `Col ${colIdx + 1}`,
              rawValue: raw,
              titlePtBr: `Data inválida na aba "${tabTitle}" (linha ${r + 1})`,
              messagePtBr: `A célula "${headers[colIdx]}" contém a data inexistente "${raw}". O item foi carregado sem recência calculada.`,
              howToFixPtBr: `Abra a aba "${tabTitle}" no Google Sheets, vá à linha ${r + 1} e corrija a data para o formato DD/MM/AAAA válido.`,
            });
          }
        }
      }

      for (const colIdx of amountCols) {
        const raw = normCell(row[colIdx]);
        if (!raw) continue;
        const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '');
        const normalized =
          cleaned.includes(',') && cleaned.includes('.')
            ? cleaned.replace(/\./g, '').replace(',', '.')
            : cleaned.replace(',', '.');
        if (!Number.isFinite(Number(normalized))) {
          pushIssue({
            code: 'WARN_PARTIAL_ROWS_INVALID',
            severity: 'warning',
            tabName: tabTitle,
            rowNumber: r + 1,
            columnName: headers[colIdx] || `Col ${colIdx + 1}`,
            rawValue: raw,
            titlePtBr: `Valor financeiro não numérico na aba "${tabTitle}" (linha ${r + 1})`,
            messagePtBr: `A coluna "${headers[colIdx]}" recebeu "${raw}", que não pode ser convertido em número (considerado R$ 0,00).`,
            howToFixPtBr: `Troque "${raw}" por um valor numérico válido (ex.: 150,00) na linha ${r + 1} da aba "${tabTitle}".`,
          });
        }
      }

      for (const colIdx of latCols) {
        const raw = normCell(row[colIdx]);
        if (!raw) continue;
        const num = Number(raw.replace(',', '.'));
        if (!Number.isFinite(num) || num < -90 || num > 90) {
          pushIssue({
            code: 'WARN_PARTIAL_ROWS_INVALID',
            severity: 'warning',
            tabName: tabTitle,
            rowNumber: r + 1,
            columnName: headers[colIdx] || 'Latitude',
            rawValue: raw,
            titlePtBr: `Latitude fora do intervalo na aba "${tabTitle}" (linha ${r + 1})`,
            messagePtBr: `Latitude "${raw}" é inválida (precisa estar entre -90 e +90). O ponto foi mantido na lista, mas omitido do mapa GPS.`,
            howToFixPtBr: `Corrija a coordenada de Latitude na linha ${r + 1} (ex.: -23.5505).`,
          });
        }
      }

      for (const colIdx of lngCols) {
        const raw = normCell(row[colIdx]);
        if (!raw) continue;
        const num = Number(raw.replace(',', '.'));
        if (!Number.isFinite(num) || num < -180 || num > 180) {
          pushIssue({
            code: 'WARN_PARTIAL_ROWS_INVALID',
            severity: 'warning',
            tabName: tabTitle,
            rowNumber: r + 1,
            columnName: headers[colIdx] || 'Longitude',
            rawValue: raw,
            titlePtBr: `Longitude fora do intervalo na aba "${tabTitle}" (linha ${r + 1})`,
            messagePtBr: `Longitude "${raw}" é inválida (precisa estar entre -180 e +180). O ponto foi mantido na lista, mas omitido do mapa GPS.`,
            howToFixPtBr: `Corrija a coordenada de Longitude na linha ${r + 1} (ex.: -46.6333).`,
          });
        }
      }
    }
  }

  return issues;
}

/**
 * Evaluates ANY file discovered inside the `Sekundo/` Google Drive folder hierarchy
 * and returns a complete, human-readable diagnostic report without ever throwing.
 */
export function diagnoseDriveFolderFile(
  input: DiagnoseDriveFolderFileInput
): DriveSpreadsheetDiagnosis {
  const mimeType = String(input.mimeType || 'application/vnd.google-apps.spreadsheet').trim();
  const compartmentId = input.compartmentId ?? null;
  const ownerEmail = normalizeEmail(input.ownerEmail);
  const issues: DriveDiagnosticIssue[] = [];
  const rawHeadersByTab: Record<string, string[]> = {};
  const shiftedHeaders: ShiftedHeaderDetection[] = [];

  // 1. Trust-On-First-Host Gate (Anti-Drive-Phishing — fail-closed even when ownerEmail is hidden/omitted)
  if (input.ownedByMe === false) {
    const ownerDigest = ownerEmail ? computeDriveHostDigest(ownerEmail) : '';
    const allowedDigests = new Set<string>(
      (input.trustedHostDigests || []).map((d) => String(d || '').trim()).filter(Boolean)
    );
    for (const email of input.trustedHostEmails || []) {
      const d = computeDriveHostDigest(email);
      if (d) allowedDigests.add(d);
    }
    if (!ownerDigest || !allowedDigests.has(ownerDigest)) {
      const displayOwner = ownerEmail || 'proprietário oculto / Drive Compartilhado';
      issues.push({
        code: 'QUARANTINE_UNTRUSTED_HOST',
        severity: 'quarantined',
        titlePtBr: 'Anfitrião ainda não confirmado (Quarentena)',
        messagePtBr: ownerEmail
          ? `Planilha/pasta compartilhada por "${ownerEmail}". Por segurança (anti-phishing), o Sekundo não carrega automaticamente dados de remetentes ainda não aprovados.`
          : `Planilha/pasta externa sem e-mail de proprietário visível (${displayOwner}). Por segurança (fail-closed), o carregamento automático foi bloqueado.`,
        howToFixPtBr: ownerEmail
          ? `Confirme se você conhece "${ownerEmail}" e clique em "Confiar neste Anfitrião" (apenas 1 vez).`
          : 'Verifique a origem deste arquivo diretamente no Google Drive antes de abri-lo.',
      });
      return {
        fileId: input.fileId,
        name: input.name,
        mimeType,
        compartmentId,
        status: 'quarantined',
        canRender: false,
        needsManualEngineSelection: false,
        needsPickerAuthorization: false,
        canAutoShiftHeaders: false,
        shiftedHeaders: [],
        detectedEngines: [],
        tabClassifications: [],
        rawHeadersByTab: {},
        issues,
        summaryPtBr: ownerEmail
          ? `Em quarentena: confirme o anfitrião "${ownerEmail}" para liberar a leitura.`
          : 'Em quarentena: proprietário externo não identificado (bloqueio fail-closed).',
        ownerEmail: ownerEmail || undefined,
      };
    }
  }

  // 2. Drive.file per-file authorization missing
  if (input.accessDeniedUnderDriveFileScope) {
    issues.push({
      code: 'ERR_DRIVE_FILE_SCOPE_NEEDED',
      severity: 'error',
      titlePtBr: 'Autorização única no Google Picker necessária',
      messagePtBr: `Esta planilha ("${input.name}") foi criada ou compartilhada fora do Sekundo sob o escopo mínimo drive.file.`,
      howToFixPtBr:
        'Clique em "Autorizar no Picker" (1 única vez) e selecione esta planilha (você pode marcar várias ao mesmo tempo). Isso mantém a blindagem total drive.file sem expor outras pastas do seu Google Drive.',
    });
    return {
      fileId: input.fileId,
      name: input.name,
      mimeType,
      compartmentId,
      status: 'error',
      canRender: false,
      needsManualEngineSelection: false,
      needsPickerAuthorization: true,
      canAutoShiftHeaders: false,
      shiftedHeaders: [],
      detectedEngines: [],
      tabClassifications: [],
      rawHeadersByTab: {},
      issues,
      summaryPtBr: 'Aguardando autorização única via Google Picker (drive.file).',
      ownerEmail: ownerEmail || undefined,
    };
  }

  // 3. MIME type validation
  if (!SUPPORTED_DRIVE_MIME_TYPES.has(mimeType)) {
    issues.push({
      code: 'ERR_UNSUPPORTED_FILE_TYPE',
      severity: 'error',
      titlePtBr: 'Tipo de arquivo não suportado pelo Sekundo',
      messagePtBr: `O arquivo "${input.name}" (${mimeType}) não é uma Planilha Google, CSV, XLSX, KML ou GeoJSON.`,
      howToFixPtBr:
        'Mova arquivos de mídia/documentos para fora do compartimento operacional ou converta a tabela para Planilhas Google.',
    });
    return {
      fileId: input.fileId,
      name: input.name,
      mimeType,
      compartmentId,
      status: 'error',
      canRender: false,
      needsManualEngineSelection: false,
      needsPickerAuthorization: false,
      canAutoShiftHeaders: false,
      shiftedHeaders: [],
      detectedEngines: [],
      tabClassifications: [],
      rawHeadersByTab: {},
      issues,
      summaryPtBr: `Arquivo ignorado: formato "${mimeType}" não suportado.`,
      ownerEmail: ownerEmail || undefined,
    };
  }

  const tabsByName = input.tabsByName || {};
  const allTabEntries = Object.entries(tabsByName);
  const visibleTabs = allTabEntries.filter(([title]) => title !== SHEET_TAB_NAMES.META);

  // 4. Security / Performance Limits check
  const visibleTabCount = Math.max(visibleTabs.length, Number(input.totalVisibleTabCount || 0));
  const oversizedRowTab = visibleTabs.find(([, grid]) => Array.isArray(grid) && grid.length > DRIVE_DIAG_MAX_ROWS_PER_TAB);
  const estimatedBytes =
    typeof input.sizeBytes === 'number' && Number.isFinite(input.sizeBytes)
      ? input.sizeBytes
      : allTabEntries.reduce(
          (acc, [, grid]) =>
            acc +
            (Array.isArray(grid)
              ? grid.reduce(
                  (rAcc, row) =>
                    rAcc + (Array.isArray(row) ? row.reduce((cAcc, cell) => cAcc + String(cell || '').length + 2, 0) : 0),
                  0
                )
              : 0),
          0
        );

  if (
    visibleTabCount > DRIVE_DIAG_MAX_VISIBLE_TABS ||
    oversizedRowTab ||
    estimatedBytes > DRIVE_DIAG_MAX_ESTIMATED_BYTES
  ) {
    issues.push({
      code: 'ERR_SECURITY_LIMIT_EXCEEDED',
      severity: 'error',
      tabName: oversizedRowTab?.[0],
      titlePtBr: 'Planilha excede o limite de segurança offline',
      messagePtBr: oversizedRowTab
        ? `A aba "${oversizedRowTab[0]}" possui ${oversizedRowTab[1].length} linhas (limite máximo: ${DRIVE_DIAG_MAX_ROWS_PER_TAB}).`
        : visibleTabCount > DRIVE_DIAG_MAX_VISIBLE_TABS
          ? `A planilha possui ${visibleTabCount} abas visíveis (limite máximo: ${DRIVE_DIAG_MAX_VISIBLE_TABS}).`
          : `O volume estimado (${(estimatedBytes / (1024 * 1024)).toFixed(1)} MB) excede o teto de 10 MB.`,
      howToFixPtBr:
        'Divida a planilha em dois arquivos anuais ou por unidade dentro da mesma subpasta de Sekundo/.',
    });
    return {
      fileId: input.fileId,
      name: input.name,
      mimeType,
      compartmentId,
      status: 'error',
      canRender: false,
      needsManualEngineSelection: false,
      needsPickerAuthorization: false,
      canAutoShiftHeaders: false,
      shiftedHeaders: [],
      detectedEngines: [],
      tabClassifications: [],
      rawHeadersByTab: {},
      issues,
      summaryPtBr: 'Bloqueada por exceder os limites de segurança (16 abas / 25.000 linhas / 10 MB).',
      ownerEmail: ownerEmail || undefined,
    };
  }

  // 5. Inspect `_Sekundo_Meta` integrity if present
  const metaGrid = tabsByName[SHEET_TAB_NAMES.META];
  if (Array.isArray(metaGrid) && metaGrid.length > 0) {
    const metaKeys = new Set(
      metaGrid
        .slice(1)
        .map((r) => normCell(r?.[0]))
        .filter(Boolean)
    );
    const hasExpectedSchema = metaKeys.has('schemaVersion') && metaKeys.has('spaceId');
    if (!hasExpectedSchema) {
      issues.push({
        code: 'ERR_CORRUPTED_SEKUNDO_META',
        severity: 'warning',
        tabName: SHEET_TAB_NAMES.META,
        titlePtBr: 'Aba oculta _Sekundo_Meta inconsistente',
        messagePtBr:
          'Os metadados internos "_Sekundo_Meta" estão incompletos (faltando schemaVersion ou spaceId), possivelmente por edição manual.',
        howToFixPtBr:
          'Os dados das abas visíveis ainda serão lidos por auto-detecção. Clique em "Sincronizar" como Admin para recriar os metadados sem perder dados.',
      });
    }
  }

  // 6. Inspect visible tabs: empty tabs, headers, and shifted headers
  const nonEmptyVisibleTabs: Array<[string, string[][]]> = [];
  const skippedEmptyTabNames: string[] = [];

  for (const [tabTitle, grid] of visibleTabs) {
    const filledRows = Array.isArray(grid) ? grid.filter(isRowNonEmpty) : [];
    if (filledRows.length === 0) {
      skippedEmptyTabNames.push(tabTitle);
      continue;
    }
    rawHeadersByTab[tabTitle] = (filledRows[0] || []).map(normCell).filter(Boolean).slice(0, 16);
    nonEmptyVisibleTabs.push([tabTitle, filledRows]);

    const shifted = detectShiftedHeaderRow(tabTitle, grid);
    if (shifted) {
      shiftedHeaders.push(shifted);
    }
  }

  if (nonEmptyVisibleTabs.length === 0) {
    issues.push({
      code: 'ERR_EMPTY_SPREADSHEET',
      severity: 'error',
      titlePtBr: 'Planilha vazia (sem cabeçalhos ou dados)',
      messagePtBr: `Nenhuma aba visível de "${input.name}" possui dados preenchidos.`,
      howToFixPtBr:
        'Preencha os nomes das colunas na Linha 1 (ex.: Data, Parte, Titular ou Data, Descricao, Valor) e ao menos 1 registro na Linha 2.',
    });
    return {
      fileId: input.fileId,
      name: input.name,
      mimeType,
      compartmentId,
      status: 'error',
      canRender: false,
      needsManualEngineSelection: false,
      needsPickerAuthorization: false,
      canAutoShiftHeaders: false,
      shiftedHeaders: [],
      detectedEngines: [],
      tabClassifications: [],
      rawHeadersByTab,
      issues,
      summaryPtBr: 'Planilha sem dados: adicione cabeçalhos na Linha 1 e ao menos 1 linha de registro.',
      ownerEmail: ownerEmail || undefined,
    };
  }

  if (skippedEmptyTabNames.length > 0) {
    issues.push({
      code: 'WARN_EMPTY_TABS_SKIPPED',
      severity: 'warning',
      titlePtBr: `${skippedEmptyTabNames.length} aba(s) vazia(s) ignorada(s)`,
      messagePtBr: `As abas ${skippedEmptyTabNames.map((t) => `"${t}"`).join(', ')} estavam vazias e foram ignoradas automaticamente.`,
      howToFixPtBr: 'Nenhuma ação obrigatória; remova as abas extras se não precisar delas.',
    });
  }

  // 7. Shifted Header Detection takes precedence BEFORE trying to decode a banner row as column headers!
  if (!input.forcedEngineId && shiftedHeaders.length > 0) {
    const first = shiftedHeaders[0];
    const tabClassificationsPreview = nonEmptyVisibleTabs.map(([title, grid]) =>
      classifySpreadsheetTab(title, grid)
    );
    issues.push({
      code: 'ERR_HEADER_NOT_ON_ROW_1',
      severity: 'error',
      tabName: first.tabTitle,
      rowNumber: first.sheetRowNumber,
      titlePtBr: `Cabeçalhos fora da Linha 1 na aba "${first.tabTitle}"`,
      messagePtBr: `Detectamos um título decorativo ou células mescladas no topo da aba "${first.tabTitle}". Os cabeçalhos reais (${first.detectedHeaders.slice(0, 5).join(', ')}) começam na Linha ${first.sheetRowNumber} (engine sugerida: ${first.detectedEngine}).`,
      howToFixPtBr: `Clique em "Auto-ajustar Cabeçalhos" aqui no Sekundo ou remova as linhas decorativas acima da Linha ${first.sheetRowNumber} no Google Sheets.`,
    });
    return {
      fileId: input.fileId,
      name: input.name,
      mimeType,
      compartmentId,
      status: 'error',
      canRender: false,
      needsManualEngineSelection: true,
      needsPickerAuthorization: false,
      canAutoShiftHeaders: true,
      shiftedHeaders,
      detectedEngines: Array.from(new Set(shiftedHeaders.map((s) => s.detectedEngine))),
      tabClassifications: tabClassificationsPreview,
      rawHeadersByTab,
      issues,
      summaryPtBr: `Cabeçalhos detectados na Linha ${first.sheetRowNumber} de "${first.tabTitle}" — clique em Auto-ajustar Cabeçalhos.`,
      ownerEmail: ownerEmail || undefined,
    };
  }

  // 8. Decode & classify tabs
  const decoded =
    input.decoded ||
    decodeSheetsToWorkspaceState(tabsByName, {
      forcedEngineId: input.forcedEngineId || undefined,
    });
  const tabClassifications: TabEngineClassification[] =
    decoded.tabClassifications && decoded.tabClassifications.length > 0
      ? decoded.tabClassifications
      : nonEmptyVisibleTabs.map(([title, grid]) => classifySpreadsheetTab(title, grid));

  const hasRecognizedStructuredTab =
    Boolean(input.forcedEngineId) ||
    decoded.scheduleRegistry.length > 0 ||
    decoded.territoryRegistry.length > 0 ||
    decoded.participants.length > 0 ||
    (decoded.financeRows?.length || 0) > 0 ||
    tabClassifications.some((tc) => tc.confidence >= 25);

  // 9. Unknown Schema (couldn't match any of the 10 engines with confidence >= 25)
  if (!hasRecognizedStructuredTab) {
    const firstTab = nonEmptyVisibleTabs[0][0];
    const sampleHeaders = rawHeadersByTab[firstTab] || [];
    issues.push({
      code: 'ERR_UNKNOWN_ENGINE_SCHEMA',
      severity: 'error',
      tabName: firstTab,
      titlePtBr: 'Tipo de planilha não reconhecido automaticamente',
      messagePtBr: `Os cabeçalhos lidos na aba "${firstTab}" (${sampleHeaders.length > 0 ? sampleHeaders.slice(0, 8).join(', ') : 'sem cabeçalhos claros'}) não correspondem ao padrão de nenhuma das 10 engines do Sekundo.`,
      howToFixPtBr:
        'Escolha manualmente a engine desejada no seletor abaixo (ex.: Escalas, Territórios, Financeiro, Torneios ou WBS) ou renomeie as colunas da Linha 1 no Google Sheets.',
    });
    return {
      fileId: input.fileId,
      name: input.name,
      mimeType,
      compartmentId,
      status: 'error',
      canRender: false,
      needsManualEngineSelection: true,
      needsPickerAuthorization: false,
      canAutoShiftHeaders: false,
      shiftedHeaders: [],
      detectedEngines: [],
      tabClassifications,
      rawHeadersByTab,
      issues,
      summaryPtBr: `Esquema desconhecido na aba "${firstTab}": selecione a engine manualmente ou ajuste os cabeçalhos.`,
      ownerEmail: ownerEmail || undefined,
    };
  }

  // 10. Row-level cell quality warnings (non-blocking)
  const cellIssues = validateCellQualityIssues(tabsByName);
  issues.push(...cellIssues);

  const detectedEngines: EngineId[] = input.forcedEngineId
    ? Array.from(new Set([input.forcedEngineId, ...(decoded.detectedEngines || [])]))
    : decoded.detectedEngines && decoded.detectedEngines.length > 0
      ? decoded.detectedEngines
      : Array.from(new Set(tabClassifications.map((t) => t.primaryEngine)));

  const hasWarnings = issues.some((i) => i.severity === 'warning');
  if (!hasWarnings) {
    issues.unshift({
      code: 'OK_ENGINE_DETECTED',
      severity: 'ok',
      titlePtBr: 'Planilha reconhecida e pronta para renderizar',
      messagePtBr: `Engines detectadas: ${detectedEngines.join(', ')} (${nonEmptyVisibleTabs.length} aba(s) válida(s)).`,
      howToFixPtBr: 'Nenhuma correção necessária.',
    });
  }

  return {
    fileId: input.fileId,
    name: input.name,
    mimeType,
    compartmentId,
    status: hasWarnings ? 'warning' : 'ok',
    canRender: true,
    needsManualEngineSelection: false,
    needsPickerAuthorization: false,
    canAutoShiftHeaders: shiftedHeaders.length > 0,
    shiftedHeaders,
    detectedEngines,
    tabClassifications,
    rawHeadersByTab,
    issues,
    summaryPtBr: hasWarnings
      ? `Pronta com ${issues.filter((i) => i.severity === 'warning').length} aviso(s) · Engines: ${detectedEngines.join(', ')}`
      : `Pronta para uso · Engines: ${detectedEngines.join(', ')}`,
    ownerEmail: ownerEmail || undefined,
  };
}
