import type { TableRow, TableGoals, DynamicTableSchema, InvestorProfileConfig } from '../core/types';
import { detectSectorsFromRows } from './sectorTagDetector';
import { parseDynamicCSV } from '../core/dynamicCsvParser';
import { neutralizeCsvFormula } from './securitySanitizer';

// Delimiter detection helper
export function detectDelimiter(line: string): string {
  const semicolons = (line.match(/;/g) || []).length;
  const commas = (line.match(/,/g) || []).length;
  const tabs = (line.match(/\t/g) || []).length;

  if (tabs > semicolons && tabs > commas) return '\t';
  if (semicolons >= commas) return ';';
  return ',';
}

// Cell cleaner — strips outer double quotes and unescapes inner quotes
export function cleanCell(cell: string): string {
  if (!cell) return '';
  let s = String(cell).trim();
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    s = s.slice(1, -1);
  }
  return s.replace(/""/g, '"').trim();
}

// Quote-aware CSV line splitter
export function splitCSVLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '""';
        i++; // skip escaped quote pair
      } else {
        inQuotes = !inQuotes;
        current += '"';
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(cleanCell(current));
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(cleanCell(current));
  return result;
}

// Date parser & normalizer
export function parseAndNormalizeDate(input: string): string | null {
  if (!input) return null;
  let s = cleanCell(input);
  if (!s) return null;

  s = s.split(/[\sT]/)[0];
  if (!s) return null;

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // YYYY/MM/DD or YYYY.MM.DD
  const ymdMatch = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmyMatch = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // MM/DD/YYYY (US format)
  const usMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (usMatch) {
    const [, m, d, y] = usMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }

  return null;
}

// Value parser & normalizer
export function parseValue(input: string, isCentsColumn: boolean = false): number | null {
  if (input === null || input === undefined) return null;
  let s = cleanCell(input).replace(/['"R$\s]/g, '').trim();
  if (!s) return null;

  if (s.includes('.') && s.includes(',')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }

  const num = parseFloat(s);
  if (isNaN(num)) return null;

  if (isCentsColumn) {
    return num / 100;
  }
  return num;
}

// Extensible Entry Type normalizer — preserves exact string values!
export function normalizeEntryType(input: string): TableRow['entryType'] {
  if (!input) return 'revenue';
  const s = cleanCell(input).toLowerCase();
  if (!s) return 'revenue';

  if (s === 'receita') return 'revenue';
  if (s === 'despesa' || s === 'custo') return 'expense';
  if (s === 'depósito' || s === 'deposito' || s === 'aporte' || s === 'investimento') return 'deposit';
  if (s === 'abono' || s === 'justificativa') return 'waiver';
  if (s === 'neutro' || s === 'unresolved' || s === 'pendente' || s === 'quarentena') return 'unresolved';

  // Return s unchanged (partner_in, partner_out, waiver, expense, revenue, deposit, custom string)
  return s as TableRow['entryType'];
}

export interface CSVParseOutput {
  rows: (TableRow | Omit<TableRow, 'id'>)[];
  errors: string[];
  skippedCount: number;
  detectedSectors: string[];
  isAmbiguous?: boolean;
  metadata?: {
    tableId?: string;
    apiKey?: string;
    lastEventSeq?: number;
    name?: string;
    description?: string;
    goals?: Record<string, number | string>;
    tableGoals?: TableGoals;
    schema?: DynamicTableSchema;
    investorProfile?: InvestorProfileConfig;
    activeSectors?: string[];
    dashboardConfig?: import('../core/types').DashboardConfig;
    sectorParams?: import('../core/types').SectorSimulationParams;
  };
}

function findHeaderIdx(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const idx = headers.indexOf(alias);
    if (idx !== -1) return idx;
  }
  for (const alias of aliases) {
    const normalizedAlias = alias.replace(/[^a-z0-9_]/gi, '').toLowerCase();
    const idx = headers.findIndex((h) => h.replace(/[^a-z0-9_]/gi, '').toLowerCase() === normalizedAlias);
    if (idx !== -1) return idx;
  }
  return -1;
}

export function parseCSVText(
  csvText: string,
  options?: {
    fallbackEntryType?: TableRow['entryType'];
    forceEntryType?: TableRow['entryType'];
  }
): CSVParseOutput {
  const errors: string[] = [];
  let skippedCount = 0;
  const rows: (TableRow | Omit<TableRow, 'id'>)[] = [];

  const cleaned = csvText.startsWith('\uFEFF') ? csvText.slice(1) : csvText;
  
  // Split all lines safely
  const allLines = cleaned
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (allLines.length === 0) {
    return {
      rows,
      errors: ['O CSV está vazio.'],
      skippedCount: 0,
      detectedSectors: ['personal_finance'],
      metadata: {
        name: 'Minha Planilha',
        description: '',
        goals: {},
        tableGoals: { dailyGoals: {}, weeklyGoals: {}, annualCosts: {}, yearlyGoals: {} },
      },
    };
  }

  const dateAliases = ['date', 'data', 'data_movimento', 'created_at'];
  const amountAliases = ['amount', 'valor', 'value', 'valor_cents', 'amount_in_cents', 'preco'];

  // Check if ## SCHEMA_COLUMNS ##, ## INVESTOR_PROFILE ##, and ## ROWS ## markers exist
  const schemaMarkerRegex = /##\s*SCHEMA_COLUMNS\s*##/i;
  const investorMarkerRegex = /##\s*INVESTOR_PROFILE\s*##/i;
  const rowsMarkerRegex = /##\s*ROWS\s*##/i;
  let schemaMarkerLineIdx = -1;
  let investorMarkerLineIdx = -1;
  let rowsMarkerLineIdx = -1;

  for (let i = 0; i < allLines.length; i++) {
    if (schemaMarkerRegex.test(allLines[i])) {
      schemaMarkerLineIdx = i;
    } else if (investorMarkerRegex.test(allLines[i])) {
      investorMarkerLineIdx = i;
    } else if (rowsMarkerRegex.test(allLines[i])) {
      rowsMarkerLineIdx = i;
    }
  }

  let metadataLines: string[] = [];
  let transactionLines: string[] = [];

  const earliestBlockIdx = [schemaMarkerLineIdx, investorMarkerLineIdx, rowsMarkerLineIdx]
    .filter((idx) => idx !== -1)
    .reduce((min, idx) => Math.min(min, idx), Infinity);

  if (earliestBlockIdx !== Infinity) {
    metadataLines = allLines.slice(0, earliestBlockIdx);
    if (rowsMarkerLineIdx !== -1) {
      transactionLines = allLines.slice(rowsMarkerLineIdx + 1);
    }
  } else {
    // Dynamic Header Search: scan lines to find the actual transaction header row containing date and amount columns
    let transactionHeaderIdx = -1;
    for (let i = 0; i < allLines.length; i++) {
      const lineDelim = detectDelimiter(allLines[i]);
      const cols = splitCSVLine(allLines[i], lineDelim).map((h) => cleanCell(h).toLowerCase());
      const hasDate = findHeaderIdx(cols, dateAliases) !== -1;
      const hasAmount = findHeaderIdx(cols, amountAliases) !== -1;
      if (hasDate && hasAmount) {
        transactionHeaderIdx = i;
        break;
      }
    }

    if (transactionHeaderIdx !== -1) {
      metadataLines = allLines.slice(0, transactionHeaderIdx);
      transactionLines = allLines.slice(transactionHeaderIdx);
    } else {
      // Fallback: line 0 as header
      transactionLines = allLines;
    }
  }

  // Parse metadata from metadataLines (flexible delimiter per line)
  const metaObj: {
    tableId?: string;
    apiKey?: string;
    lastEventSeq?: number;
    name?: string;
    description?: string;
    goals: Record<string, number | string>;
    tableGoals: TableGoals;
    schema?: DynamicTableSchema;
    investorProfile?: InvestorProfileConfig;
    activeSectors?: string[];
    dashboardConfig?: import('../core/types').DashboardConfig;
    sectorParams?: import('../core/types').SectorSimulationParams;
  } = {
    name: 'Minha Planilha',
    description: '',
    goals: {},
    tableGoals: {
      dailyGoals: {},
      weeklyGoals: {},
      annualCosts: {},
      yearlyGoals: {},
    },
  };

  // Parse ## INVESTOR_PROFILE ## block even when ## SCHEMA_COLUMNS ## is not present
  if (investorMarkerLineIdx !== -1 && (rowsMarkerLineIdx === -1 || investorMarkerLineIdx < rowsMarkerLineIdx)) {
    const invEndIdx = rowsMarkerLineIdx !== -1 ? rowsMarkerLineIdx : allLines.length;
    const invLines = allLines.slice(investorMarkerLineIdx + 1, invEndIdx);
    let pType: import('../core/types').InvestorProfileType = 'safety';
    let emGoal = 6;
    let fireMult = 25;
    let moGoal: number | undefined = undefined;
    let custAlloc: any = undefined;

    invLines.forEach((line) => {
      if (line.startsWith('##')) return;
      const parts = splitCSVLine(line, detectDelimiter(line));
      if (parts.length >= 2) {
        const k = parts[0].toLowerCase();
        const v = parts[1];
        if (k === 'profile_type') pType = v as import('../core/types').InvestorProfileType;
        if (k === 'emergency_fund_goal_months') emGoal = parseInt(v, 10) || 6;
        if (k === 'fire_annual_multiplier') fireMult = parseInt(v, 10) || 25;
        if (k === 'monthly_contribution_goal') moGoal = parseFloat(v) || undefined;
        if (k === 'custom_allocations') {
          try {
            custAlloc = JSON.parse(decodeURIComponent(v));
          } catch {}
        }
      }
    });

    metaObj.investorProfile = {
      profileType: pType,
      emergencyFundMonthsGoal: emGoal,
      fireTargetAnnualExpensesMultiplier: fireMult,
      monthlyContributionGoal: moGoal,
      customAllocations: custAlloc,
    };
  }

  metadataLines.forEach((line) => {
    if (line.startsWith('##')) return;
    const lineDelim = detectDelimiter(line);
    const parts = splitCSVLine(line, lineDelim).map((p) => cleanCell(p));
    if (parts.length >= 2) {
      const rawKey = parts[0];
      const keyLower = rawKey.toLowerCase();
      const valStr = parts[1];
      const numVal = parseFloat(valStr.replace(',', '.'));

      if (keyLower === 'table_id' || keyLower === 'tableid' || keyLower === 'id_planilha') {
        metaObj.tableId = valStr;
      } else if (keyLower === 'api_key' || keyLower === 'apikey' || keyLower === 'chave_api') {
        metaObj.apiKey = valStr;
      } else if (keyLower === 'last_event_seq' || keyLower === 'lasteventseq' || keyLower === 'seq') {
        const parsedSeq = parseInt(valStr, 10);
        if (!isNaN(parsedSeq)) {
          metaObj.lastEventSeq = parsedSeq;
        }
      } else if (keyLower === 'name' || keyLower === 'nome') {
        metaObj.name = valStr;
      } else if (keyLower === 'description' || keyLower === 'descricao') {
        metaObj.description = valStr;
      } else if (keyLower === 'active_sectors') {
        try {
          const parsed = JSON.parse(decodeURIComponent(valStr));
          if (Array.isArray(parsed)) metaObj.activeSectors = parsed;
        } catch {}
      } else if (keyLower === 'dashboard_config') {
        try {
          const parsed = JSON.parse(decodeURIComponent(valStr));
          if (parsed && typeof parsed === 'object') metaObj.dashboardConfig = parsed;
        } catch {}
      } else if (keyLower === 'sector_params') {
        try {
          const parsed = JSON.parse(decodeURIComponent(valStr));
          if (parsed && typeof parsed === 'object') metaObj.sectorParams = parsed;
        } catch {}
      } else if (keyLower === 'exported_at') {
        // Ignore timestamp metadata key from polluting goals
      } else {
        const finalVal = !isNaN(numVal) ? numVal : valStr;
        metaObj.goals[rawKey] = finalVal;

        if (!isNaN(numVal)) {
          applyGoalKeyToTableGoals(metaObj.tableGoals, keyLower, numVal);
        }
      }
    }
  });

  finalizeDerivedGoalProfiles(metaObj.tableGoals);

  const metadata = metaObj;

  // If Backup v3 explicit schema marker is detected, delegate to dynamic CSV parser
  if (schemaMarkerLineIdx !== -1) {
    const dynamicResult = parseDynamicCSV(cleaned, metaObj.tableId || 'default');
    metaObj.schema = dynamicResult.schema;
    if (dynamicResult.investorProfile) {
      metaObj.investorProfile = dynamicResult.investorProfile;
    }
    const rowSectors = detectSectorsFromRows(dynamicResult.rows);
    const detectedSectors = Array.from(new Set([
      'personal_finance',
      ...(metaObj.activeSectors || []),
      ...rowSectors,
    ]));

    return {
      rows: dynamicResult.rows,
      errors: dynamicResult.errors,
      skippedCount: dynamicResult.skippedLines,
      detectedSectors,
      metadata: metaObj,
    };
  }
  
  if (transactionLines.length === 0) {
    return {
      rows,
      errors: ['Nenhuma linha de transação foi encontrada.'],
      skippedCount: 0,
      detectedSectors: ['personal_finance'],
      metadata,
    };
  }

  const delimiter = detectDelimiter(transactionLines[0]);
  const headers = splitCSVLine(transactionLines[0], delimiter).map((h) => cleanCell(h).toLowerCase());

  const idAliases = ['id', 'uuid', 'transaction_id', 'id_transacao', 'external_id'];
  const descriptionAliases = ['description', 'descricao', 'descrição', 'historico', 'memo', 'title'];
  const categoryAliases = ['category', 'categoria'];
  const tagsAliases = ['tags', 'sector_tags', 'etiquetas'];
  const metadataAliases = ['metadata_json', 'metadatajson', 'metadata', 'metadados'];
  const typeAliases = ['entrytype', 'entry_type', 'tipo', 'type'];
  const monthlyValueAliases = ['monthlyvalue', 'valor_mensal', 'monthly_value', 'valor mensal'];
  const monthCountAliases = ['monthcount', 'qtd_meses', 'month_count', 'months', 'meses'];
  const periodStartAliases = ['period_start', 'periodstart', 'inicio_periodo', 'period_inicio', 'período início'];
  const periodEndAliases = ['period_end', 'periodend', 'fim_periodo', 'period_fim', 'período fim'];
  const tickerAliases = ['ticker', 'ativo', 'codigo_ativo'];
  const quantityAliases = ['quantity', 'quantidade', 'qtd'];
  const unitPriceAliases = ['unitprice', 'unit_price', 'preco_unitario', 'preço unitário'];
  const generatedByAliases = ['generatedby', 'generated_by', 'gerado_por', 'gerado por'];
  const clonedFromAliases = ['clonedfrom', 'cloned_from', 'clonado_de', 'clonado de'];

  const idIdx = findHeaderIdx(headers, idAliases);
  const dateIdx = findHeaderIdx(headers, dateAliases);
  const descriptionIdx = findHeaderIdx(headers, descriptionAliases);
  const amountIdx = findHeaderIdx(headers, amountAliases);
  const categoryIdx = findHeaderIdx(headers, categoryAliases);
  const tagsIdx = findHeaderIdx(headers, tagsAliases);
  const metadataIdx = findHeaderIdx(headers, metadataAliases);
  const typeIdx = findHeaderIdx(headers, typeAliases);
  const monthlyValueIdx = findHeaderIdx(headers, monthlyValueAliases);
  const monthCountIdx = findHeaderIdx(headers, monthCountAliases);
  const periodStartIdx = findHeaderIdx(headers, periodStartAliases);
  const periodEndIdx = findHeaderIdx(headers, periodEndAliases);
  const tickerIdx = findHeaderIdx(headers, tickerAliases);
  const quantityIdx = findHeaderIdx(headers, quantityAliases);
  const unitPriceIdx = findHeaderIdx(headers, unitPriceAliases);
  const generatedByIdx = findHeaderIdx(headers, generatedByAliases);
  const clonedFromIdx = findHeaderIdx(headers, clonedFromAliases);

  if (dateIdx === -1 || amountIdx === -1) {
    return {
      rows,
      errors: ['Cabeçalhos inválidos. O CSV precisa conter ao menos as colunas de data ("data", "date") e valor ("valor", "amount").'],
      skippedCount: 0,
      detectedSectors: ['personal_finance'],
      metadata,
    };
  }

  const matchedAmountHeader = headers[amountIdx] || '';
  const isCentsColumn = matchedAmountHeader === 'valor_cents' || matchedAmountHeader === 'amount_in_cents';

  // Scan headers for sector keywords
  const headerSectors = new Set<string>();
  const headerSectorsMap: Record<string, string[]> = {
    smb_accounting: ['ncg', 'fap_rat', 'lucro_real', 'cfar', 'massa_salarial_12', 'receita_bruta_12'],
    legal_taxes: ['fator_r', 'taxa_legal', 'irpf_2026', 'simples_nacional', 'tipo_debito', 'data_ajuizamento'],
    real_estate: ['tabela_price', 'sistema_sac', 'cap_rate', 'rental_income'],
    vehicles: ['cpk', 'weibull', 'ubi', 'tco_vehicle', 'milhas_km', 'receita_bruta', 'tipo_viagem'],
  };

  headers.forEach((h) => {
    for (const [sec, keywords] of Object.entries(headerSectorsMap)) {
      if (keywords.some((kw) => h.includes(kw))) {
        headerSectors.add(sec);
      }
    }
  });

  const todayStr = new Date().toISOString().slice(0, 10);

  for (let i = 1; i < transactionLines.length; i++) {
    const lineNum = i + 1;
    const cols = splitCSVLine(transactionLines[i], delimiter);
    if (cols.length === 0 || (cols.length === 1 && cols[0] === '')) {
      skippedCount++;
      continue;
    }

    try {
      let rowId: string | undefined = undefined;
      if (idIdx !== -1 && cols[idIdx] !== undefined && cols[idIdx] !== null) {
        const cleanedId = cleanCell(cols[idIdx]);
        if (cleanedId.length > 0) {
          rowId = cleanedId;
        }
      }

      const rawDate = cols[dateIdx] || '';
      const normalizedDate = parseAndNormalizeDate(rawDate) || todayStr;

      const rawAmount = cols[amountIdx] || '0';
      let parsedVal = parseValue(rawAmount, isCentsColumn);
      if (parsedVal === null || isNaN(parsedVal)) {
        parsedVal = 0;
      }

      let entryType: TableRow['entryType'] = options?.forceEntryType || options?.fallbackEntryType || 'revenue';
      if (!options?.forceEntryType) {
        if (typeIdx !== -1 && cols[typeIdx]) {
          entryType = normalizeEntryType(cols[typeIdx]);
        } else if (categoryIdx !== -1 && cols[categoryIdx] && cols[categoryIdx].trim()) {
          const inferredFromCat = normalizeEntryType(cols[categoryIdx]);
          if (inferredFromCat && ['revenue', 'expense', 'deposit', 'waiver', 'partner_in', 'partner_out', 'unresolved'].includes(inferredFromCat)) {
            entryType = inferredFromCat;
          }
        }
      }

      let description = '';
      if (descriptionIdx !== -1 && cols[descriptionIdx] !== undefined && cols[descriptionIdx] !== null) {
        description = cleanCell(cols[descriptionIdx]);
      }
      if (description === '' && descriptionIdx === -1) {
        description = 'IMPORTADO VIA PLANILHA';
      }

      const category = categoryIdx !== -1 && cols[categoryIdx]
        ? cleanCell(cols[categoryIdx])
        : 'Geral';

      const tags = tagsIdx !== -1 && cols[tagsIdx]
        ? cleanCell(cols[tagsIdx])
        : '';

      let metadataJson = '{}';
      const customValues: Record<string, string | number | boolean> = {};
      if (metadataIdx !== -1 && cols[metadataIdx] !== undefined && cols[metadataIdx] !== null) {
        const rawMeta = cleanCell(cols[metadataIdx]);
        if (rawMeta.length > 0) {
          try {
            const parsedObj = JSON.parse(rawMeta);
            if (typeof parsedObj === 'object' && parsedObj !== null) {
              metadataJson = JSON.stringify(parsedObj);
              Object.entries(parsedObj).forEach(([k, v]) => {
                if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
                  customValues[k] = v;
                }
              });
            } else {
              metadataJson = '{}';
            }
          } catch {
            metadataJson = '{}';
          }
        }
      }

      // Recurrence and period fields
      let monthlyValue: number | undefined = undefined;
      if (monthlyValueIdx !== -1 && cols[monthlyValueIdx]) {
        const parsedMv = parseValue(cols[monthlyValueIdx]);
        if (parsedMv !== null && !isNaN(parsedMv)) monthlyValue = parsedMv;
      }

      let monthCount: number | undefined = undefined;
      if (monthCountIdx !== -1 && cols[monthCountIdx]) {
        const parsedMc = parseInt(cleanCell(cols[monthCountIdx]), 10);
        if (!isNaN(parsedMc)) monthCount = parsedMc;
      }

      let periodStart: string | undefined = undefined;
      if (periodStartIdx !== -1 && cols[periodStartIdx]) {
        const parsedPs = parseAndNormalizeDate(cols[periodStartIdx]);
        if (parsedPs) periodStart = parsedPs;
      }

      let periodEnd: string | undefined = undefined;
      if (periodEndIdx !== -1 && cols[periodEndIdx]) {
        const parsedPe = parseAndNormalizeDate(cols[periodEndIdx]);
        if (parsedPe) periodEnd = parsedPe;
      }

      // Investment and lineage fields
      let ticker: string | undefined = undefined;
      if (tickerIdx !== -1 && cols[tickerIdx]) {
        const t = cleanCell(cols[tickerIdx]).toUpperCase();
        if (t) ticker = t;
      }

      let quantity: number | undefined = undefined;
      if (quantityIdx !== -1 && cols[quantityIdx]) {
        const q = parseFloat(cleanCell(cols[quantityIdx]));
        if (!isNaN(q)) quantity = q;
      }

      let unitPrice: number | undefined = undefined;
      if (unitPriceIdx !== -1 && cols[unitPriceIdx]) {
        const p = parseValue(cols[unitPriceIdx]);
        if (p !== null && !isNaN(p)) unitPrice = p;
      }

      let generatedBy: string | undefined = undefined;
      if (generatedByIdx !== -1 && cols[generatedByIdx]) {
        const g = cleanCell(cols[generatedByIdx]);
        if (g) generatedBy = g;
      }

      let clonedFrom: string | undefined = undefined;
      if (clonedFromIdx !== -1 && cols[clonedFromIdx]) {
        const c = cleanCell(cols[clonedFromIdx]);
        if (c) clonedFrom = c;
      }

      rows.push({
        ...(rowId ? { id: rowId } : {}),
        date: normalizedDate,
        value: parsedVal,
        description,
        entryType,
        category: category || 'Geral',
        tags: tags || '',
        metadataJson,
        monthlyValue,
        monthCount,
        periodStart,
        periodEnd,
        ...(ticker ? { ticker } : {}),
        ...(quantity !== undefined ? { quantity } : {}),
        ...(unitPrice !== undefined ? { unitPrice } : {}),
        ...(generatedBy ? { generatedBy } : {}),
        ...(clonedFrom ? { clonedFrom } : {}),
        ...(Object.keys(customValues).length > 0 ? { customValues } : {}),
      } as TableRow | Omit<TableRow, 'id'>);
    } catch (err: any) {
      errors.push(`Linha ${lineNum}: ${err.message}`);
      skippedCount++;
    }
  }

  // Detect sectors from parsed rows
  const rowSectors = detectSectorsFromRows(rows);
  const detectedSectors = Array.from(new Set([
    'personal_finance',
    ...(metaObj.activeSectors || []),
    ...headerSectors,
    ...rowSectors,
  ]));

  console.log('[CSV Parser]: Total rows extracted from section ## ROWS ##:', rows.length);

  const isAmbiguous = typeIdx === -1 && !options?.forceEntryType;

  return {
    rows,
    errors,
    skippedCount,
    detectedSectors,
    isAmbiguous,
    metadata,
  };
}

export function exportRowsToCSV(rows: TableRow[]): string {
  const headers = ['id', 'date', 'value', 'description', 'entryType', 'category', 'tags', 'metadata_json'];
  const lines = [headers.join(',')];

  rows.forEach((row) => {
    const safeId = neutralizeCsvFormula(row.id || '');
    const safeDate = neutralizeCsvFormula(row.date || '');
    const safeDesc = neutralizeCsvFormula(row.description || '').replace(/"/g, '""');
    const safeType = neutralizeCsvFormula(row.entryType || 'revenue');
    const rawCat = row.category && row.category.trim() ? row.category : 'Geral';
    const safeCat = neutralizeCsvFormula(rawCat).replace(/"/g, '""');
    const safeTags = row.tags ? neutralizeCsvFormula(row.tags).replace(/"/g, '""') : '';
    const rawMeta = row.metadataJson && row.metadataJson.trim() ? row.metadataJson : '{}';
    const safeMeta = neutralizeCsvFormula(rawMeta).replace(/"/g, '""');

    const cols = [
      safeId,
      safeDate,
      row.value.toFixed(2),
      `"${safeDesc}"`,
      safeType,
      `"${safeCat}"`,
      `"${safeTags}"`,
      `"${safeMeta}"`,
    ];
    lines.push(cols.join(','));
  });

  return lines.join('\n');
}

// ── UUID v4 Generator ─────────────────────────────────────────────────────────
export function generateUUIDv4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ── Merge & Frequency Fingerprint Engine ──────────────────────────────────────

function getRowFingerprintKey(row: { date: string; value: number; description?: string }): string {
  const d = row.date || '';
  const v = Number(row.value || 0).toFixed(2);
  const desc = (row.description || '').trim().toLowerCase();
  return `${d}|${v}|${desc}`;
}

export function isBankRowAlreadyPresent(
  existingRows: TableRow[],
  incoming: TableRow | Omit<TableRow, 'id'>
): boolean {
  const key = getRowFingerprintKey(incoming);
  return existingRows.some((r) => getRowFingerprintKey(r) === key);
}

/**
 * Merges incoming spreadsheet rows into existing rows.
 * Rules:
 * CASE 1: Incoming row has ID and exists in current table -> UPDATE
 * CASE 2: Incoming row has ID and does NOT exist in current table -> INSERT
 * CASE 3: Incoming row has NO ID (e.g. bank CSV) -> Frequency-based fingerprinting.
 */
export function mergeRows(
  existingRows: TableRow[],
  incomingRows: (TableRow | Omit<TableRow, 'id'>)[]
): TableRow[] {
  const existingMap = new Map<string, TableRow>();
  existingRows.forEach((row) => {
    if (row.id) {
      existingMap.set(row.id, row);
    }
  });

  // Track frequency counts in existingRows for rows without ID
  const existingFreqCounts = new Map<string, number>();
  existingRows.forEach((row) => {
    const key = getRowFingerprintKey(row);
    existingFreqCounts.set(key, (existingFreqCounts.get(key) || 0) + 1);
  });

  // Track how many frequency matches we have consumed from existingRows
  const matchedFreqCounts = new Map<string, number>();
  const newRowsToAdd: TableRow[] = [];

  incomingRows.forEach((rawIncoming) => {
    const incomingId = 'id' in rawIncoming ? rawIncoming.id : undefined;

    // CASO 1 & CASO 2: A linha possui ID
    if (incomingId) {
      if (existingMap.has(incomingId)) {
        // CASO 1: UPDATE
        const existing = existingMap.get(incomingId)!;
        existingMap.set(incomingId, {
          ...existing,
          ...rawIncoming,
          id: incomingId,
        });
      } else {
        // CASO 2: INSERT com o ID fornecido
        const newRow: TableRow = {
          ...(rawIncoming as TableRow),
          id: incomingId,
        };
        existingMap.set(incomingId, newRow);
      }
      return;
    }

    // CASO 3: A linha NÃO POSSUI ID (ex: CSV de Banco) -> Fingerprint por Frequência
    const key = getRowFingerprintKey(rawIncoming);
    const totalInExisting = existingFreqCounts.get(key) || 0;
    const consumedSoFar = matchedFreqCounts.get(key) || 0;

    if (consumedSoFar < totalInExisting) {
      // Frequency match: this row is already present in existing rows -> skip as duplicate
      matchedFreqCounts.set(key, consumedSoFar + 1);
    } else {
      // New distinct entry or exceeds existing frequency -> insert with new UUID v4
      const newRow: TableRow = {
        ...(rawIncoming as TableRow),
        id: generateUUIDv4(),
      };
      newRowsToAdd.push(newRow);
    }
  });

  const merged = [...Array.from(existingMap.values()), ...newRowsToAdd];
  return merged.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}

function roundGoal2(v: number): number {
  return Math.round(v * 100) / 100;
}

function fillDerivedGoalProfile(profile: { dailyGoal: number; weeklyGoal: number; annualCost: number }): void {
  if (profile.weeklyGoal > 0) {
    if (!profile.dailyGoal || profile.dailyGoal <= 0) {
      profile.dailyGoal = roundGoal2(profile.weeklyGoal / 7);
    }
    if (!profile.annualCost || profile.annualCost <= 0) {
      profile.annualCost = roundGoal2(profile.weeklyGoal * 52);
    }
  } else if (profile.dailyGoal > 0) {
    profile.weeklyGoal = roundGoal2(profile.dailyGoal * 7);
    if (!profile.annualCost || profile.annualCost <= 0) {
      profile.annualCost = roundGoal2(profile.weeklyGoal * 52);
    }
  }
}

export function finalizeDerivedGoalProfiles(tableGoals: TableGoals): TableGoals {
  if (tableGoals.globalGoals) {
    fillDerivedGoalProfile(tableGoals.globalGoals);
    const dGoals = tableGoals.dailyGoals as Record<number | string, number>;
    const wGoals = tableGoals.weeklyGoals as Record<number | string, number>;
    const aCosts = tableGoals.annualCosts as Record<number | string, number>;
    if (tableGoals.globalGoals.dailyGoal > 0) dGoals['global'] = tableGoals.globalGoals.dailyGoal;
    if (tableGoals.globalGoals.weeklyGoal > 0) wGoals['global'] = tableGoals.globalGoals.weeklyGoal;
    if (tableGoals.globalGoals.annualCost > 0) aCosts['global'] = tableGoals.globalGoals.annualCost;
  }

  if (tableGoals.yearlyGoals) {
    for (const [yStr, yg] of Object.entries(tableGoals.yearlyGoals)) {
      fillDerivedGoalProfile(yg);
      const yNum = Number(yStr);
      if (!isNaN(yNum)) {
        if (tableGoals.dailyGoals[yNum] === undefined && yg.dailyGoal > 0) tableGoals.dailyGoals[yNum] = yg.dailyGoal;
        if (tableGoals.weeklyGoals[yNum] === undefined && yg.weeklyGoal > 0) tableGoals.weeklyGoals[yNum] = yg.weeklyGoal;
        if (tableGoals.annualCosts[yNum] === undefined && yg.annualCost > 0) tableGoals.annualCosts[yNum] = yg.annualCost;
      }
    }
  }

  if (tableGoals.monthlyGoals) {
    for (const mg of Object.values(tableGoals.monthlyGoals)) {
      fillDerivedGoalProfile(mg);
    }
  }

  return tableGoals;
}

export function applyGoalKeyToTableGoals(
  tableGoals: TableGoals,
  rawKey: string,
  numVal: number
): boolean {
  const keyLower = rawKey.trim().toLowerCase();
  if (!Number.isFinite(numVal)) return false;

  const dGoals = tableGoals.dailyGoals as Record<number | string, number>;
  const wGoals = tableGoals.weeklyGoals as Record<number | string, number>;
  const aCosts = tableGoals.annualCosts as Record<number | string, number>;

  if (keyLower === 'goal_global_daily' || keyLower === 'meta_global_diaria') {
    if (!tableGoals.globalGoals) tableGoals.globalGoals = { dailyGoal: 0, weeklyGoal: 0, annualCost: 0 };
    tableGoals.globalGoals.dailyGoal = numVal;
    dGoals['global'] = numVal;
    return true;
  }
  if (keyLower === 'goal_global_weekly' || keyLower === 'meta_global_semanal') {
    if (!tableGoals.globalGoals) tableGoals.globalGoals = { dailyGoal: 0, weeklyGoal: 0, annualCost: 0 };
    tableGoals.globalGoals.weeklyGoal = numVal;
    wGoals['global'] = numVal;
    return true;
  }
  if (keyLower === 'goal_global_annual' || keyLower === 'meta_global_anual') {
    if (!tableGoals.globalGoals) tableGoals.globalGoals = { dailyGoal: 0, weeklyGoal: 0, annualCost: 0 };
    tableGoals.globalGoals.annualCost = numVal;
    aCosts['global'] = numVal;
    return true;
  }

  const weekOverrideMatch = keyLower.match(/^(?:goal_weekly_|meta_semanal_)(\d{4})-w(\d{1,2})$/i);
  if (weekOverrideMatch) {
    const isoKey = `${weekOverrideMatch[1]}-W${weekOverrideMatch[2].padStart(2, '0')}`;
    wGoals[isoKey] = numVal;
    return true;
  }

  const monthlyMatch = keyLower.match(/^goal_monthly_(daily|weekly|annual)_(\d{4}-\d{2})$/i);
  if (monthlyMatch) {
    const [, gType, mKey] = monthlyMatch;
    if (!tableGoals.monthlyGoals) tableGoals.monthlyGoals = {};
    if (!tableGoals.monthlyGoals[mKey]) {
      tableGoals.monthlyGoals[mKey] = { dailyGoal: 0, weeklyGoal: 0, annualCost: 0 };
    }
    if (gType === 'daily') tableGoals.monthlyGoals[mKey].dailyGoal = numVal;
    if (gType === 'weekly') tableGoals.monthlyGoals[mKey].weeklyGoal = numVal;
    if (gType === 'annual') tableGoals.monthlyGoals[mKey].annualCost = numVal;
    return true;
  }

  const annualMatch = keyLower.match(
    /^(?:goal_|meta_|custo_)(daily|weekly|annual|diaria|semanal|anual)_(\d{4})$/i
  );
  if (annualMatch) {
    const [, typeStr, yearStr] = annualMatch;
    const year = parseInt(yearStr, 10);
    let goalType = 'daily';
    if (typeStr === 'weekly' || typeStr === 'semanal') goalType = 'weekly';
    if (typeStr === 'annual' || typeStr === 'anual') goalType = 'annual';

    if (goalType === 'daily') dGoals[year] = numVal;
    if (goalType === 'weekly') wGoals[year] = numVal;
    if (goalType === 'annual') aCosts[year] = numVal;

    if (!tableGoals.yearlyGoals) tableGoals.yearlyGoals = {};
    const currentYg = tableGoals.yearlyGoals[year] || {
      dailyGoal: 0,
      weeklyGoal: 0,
      annualCost: 0,
    };
    if (goalType === 'daily') currentYg.dailyGoal = numVal;
    if (goalType === 'weekly') currentYg.weeklyGoal = numVal;
    if (goalType === 'annual') currentYg.annualCost = numVal;
    tableGoals.yearlyGoals[year] = currentYg;
    return true;
  }

  const globalLegacyMatch = keyLower.match(
    /^(?:goal_|meta_|custo_)?(daily|weekly|annual|diaria|semanal|anual)$/i
  );
  if (globalLegacyMatch) {
    const typeStr = globalLegacyMatch[1];
    let goalType = 'daily';
    if (typeStr === 'weekly' || typeStr === 'semanal') goalType = 'weekly';
    if (typeStr === 'annual' || typeStr === 'anual') goalType = 'annual';

    if (!tableGoals.globalGoals) tableGoals.globalGoals = { dailyGoal: 0, weeklyGoal: 0, annualCost: 0 };
    if (goalType === 'daily') {
      tableGoals.globalGoals.dailyGoal = numVal;
      dGoals['global'] = numVal;
    } else if (goalType === 'weekly') {
      tableGoals.globalGoals.weeklyGoal = numVal;
      wGoals['global'] = numVal;
    } else if (goalType === 'annual') {
      tableGoals.globalGoals.annualCost = numVal;
      aCosts['global'] = numVal;
    }
    return true;
  }

  return false;
}

export function hasExplicitTableGoals(goals?: TableGoals | null): boolean {
  if (!goals || typeof goals !== 'object') return false;
  const g = goals.globalGoals;
  if (g && ((g.dailyGoal ?? 0) > 0 || (g.weeklyGoal ?? 0) > 0 || (g.annualCost ?? 0) > 0)) {
    return true;
  }
  if (goals.yearlyGoals && Object.keys(goals.yearlyGoals).length > 0) return true;
  if (goals.monthlyGoals && Object.keys(goals.monthlyGoals).length > 0) return true;
  if (goals.dailyGoals && Object.keys(goals.dailyGoals).length > 0) return true;
  if (goals.weeklyGoals && Object.keys(goals.weeklyGoals).length > 0) return true;
  if (goals.annualCosts && Object.keys(goals.annualCosts).length > 0) return true;
  return false;
}

export function normalizeImportedTableGoals(rawGoals: unknown): TableGoals | undefined {
  if (!rawGoals || typeof rawGoals !== 'object') return undefined;
  const rec = rawGoals as Record<string, any>;

  const looksStructured =
    'dailyGoals' in rec ||
    'weeklyGoals' in rec ||
    'annualCosts' in rec ||
    'globalGoals' in rec ||
    'yearlyGoals' in rec ||
    'monthlyGoals' in rec;

  if (looksStructured) {
    const structured: TableGoals = {
      dailyGoals: rec.dailyGoals && typeof rec.dailyGoals === 'object' ? { ...rec.dailyGoals } : {},
      weeklyGoals: rec.weeklyGoals && typeof rec.weeklyGoals === 'object' ? { ...rec.weeklyGoals } : {},
      annualCosts: rec.annualCosts && typeof rec.annualCosts === 'object' ? { ...rec.annualCosts } : {},
      ...(rec.yearlyGoals && typeof rec.yearlyGoals === 'object' && Object.keys(rec.yearlyGoals).length > 0
        ? { yearlyGoals: JSON.parse(JSON.stringify(rec.yearlyGoals)) }
        : {}),
      ...(rec.monthlyGoals && typeof rec.monthlyGoals === 'object' && Object.keys(rec.monthlyGoals).length > 0
        ? { monthlyGoals: JSON.parse(JSON.stringify(rec.monthlyGoals)) }
        : {}),
    };
    if (
      rec.globalGoals &&
      typeof rec.globalGoals === 'object' &&
      ((rec.globalGoals.dailyGoal ?? 0) > 0 ||
        (rec.globalGoals.weeklyGoal ?? 0) > 0 ||
        (rec.globalGoals.annualCost ?? 0) > 0)
    ) {
      structured.globalGoals = {
        dailyGoal: Number(rec.globalGoals.dailyGoal) || 0,
        weeklyGoal: Number(rec.globalGoals.weeklyGoal) || 0,
        annualCost: Number(rec.globalGoals.annualCost) || 0,
      };
    }
    finalizeDerivedGoalProfiles(structured);
    return hasExplicitTableGoals(structured) ? structured : undefined;
  }

  const built: TableGoals = {
    dailyGoals: {},
    weeklyGoals: {},
    annualCosts: {},
    yearlyGoals: {},
  };
  let matchedAny = false;
  for (const [k, v] of Object.entries(rec)) {
    const num = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    if (!isNaN(num) && applyGoalKeyToTableGoals(built, k, num)) {
      matchedAny = true;
    }
  }
  if (!matchedAny) return undefined;
  finalizeDerivedGoalProfiles(built);
  return hasExplicitTableGoals(built) ? built : undefined;
}

export function resolveTableGoalsForImport(
  currentGoals: TableGoals | undefined,
  incomingRawGoals: unknown,
  mode: 'replace' | 'merge' | 'new'
): TableGoals {
  const safeCurrent: TableGoals = currentGoals || {
    dailyGoals: {},
    weeklyGoals: {},
    annualCosts: {},
  };
  const incoming = normalizeImportedTableGoals(incomingRawGoals);
  if (!incoming) {
    return mode === 'new' ? { dailyGoals: {}, weeklyGoals: {}, annualCosts: {} } : safeCurrent;
  }
  if (mode === 'new' || mode === 'replace') {
    return incoming;
  }
  return {
    ...safeCurrent,
    dailyGoals: { ...(safeCurrent.dailyGoals || {}), ...(incoming.dailyGoals || {}) },
    weeklyGoals: { ...(safeCurrent.weeklyGoals || {}), ...(incoming.weeklyGoals || {}) },
    annualCosts: { ...(safeCurrent.annualCosts || {}), ...(incoming.annualCosts || {}) },
    ...(safeCurrent.yearlyGoals || incoming.yearlyGoals
      ? { yearlyGoals: { ...(safeCurrent.yearlyGoals || {}), ...(incoming.yearlyGoals || {}) } }
      : {}),
    ...(safeCurrent.monthlyGoals || incoming.monthlyGoals
      ? { monthlyGoals: { ...(safeCurrent.monthlyGoals || {}), ...(incoming.monthlyGoals || {}) } }
      : {}),
    ...(incoming.globalGoals
      ? { globalGoals: incoming.globalGoals }
      : safeCurrent.globalGoals
      ? { globalGoals: safeCurrent.globalGoals }
      : {}),
  };
}


