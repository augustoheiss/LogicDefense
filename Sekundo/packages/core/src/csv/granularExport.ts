/**
 * Sekundo — Granular CSV Export Engine (Export by Parts / Subtrees)
 *
 * Inspired by Assistente Moeda's sliced export pipeline.
 * Allows modular, non-destructive export of specific branches (e.g. only '01-01'),
 * specific scopes (leaves only, worked units only), and human-friendly vs canonical formats.
 */

import type { FlatRegistry, FlatSkeletonEntry, SkeletonNode } from '../skeleton/types';
import type { EngineId, TransformerConfig } from '../engines/types';
import * as pathKey from '../skeleton/pathKey';
import { flattenTree } from '../skeleton/skeletonTree';
import { serializeCSV } from './serializer';
import type { CSVRow } from './types';

export type GranularScope =
  | 'all'
  | 'leaves_only'
  | 'branches_only'
  | 'worked_only'
  | 'pending_only';

export interface GranularExportOptions {
  /**
   * If provided, exports only nodes that equal or are descendants of this key.
   * e.g., '01-01' will export '01-01', '01-01-01', '01-01-02', etc.
   */
  branchPrefix?: string;

  /** Slicing filter */
  scope?: GranularScope;

  /**
   * 'canonical': Standard _key,_type,label,value,email,_meta_json
   * 'clean_human': Clean columns without raw JSON, easy for humans or external spreadsheets
   */
  format?: 'canonical' | 'clean_human';

  /** Engine ID to determine the best human-readable column layout */
  engineId?: EngineId;

  /** Transformer configuration for dynamic custom column export */
  transformerConfig?: TransformerConfig;

  /** CSV delimiter: ',' (default) or ';' */
  delimiter?: ',' | ';';
}

function escapeCsvCell(val: unknown, delim: string): string {
  if (val === undefined || val === null) return '';
  const raw = String(val);
  const isSignedNum = /^[-+]\d+(\.\d+)?$/.test(raw.trim());
  const isJson = raw.startsWith('{') || raw.startsWith('[');
  const trimmed = raw.trimStart();
  const str =
    raw && !isSignedNum && !isJson && (/^[=@\t\r]/.test(raw) || /^[=+\-@]/.test(trimmed))
      ? `'${raw}`
      : raw;
  if (str.includes(delim) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Filter a flat registry according to granular branch and scope rules.
 */
export function filterGranularEntries(
  entries: FlatSkeletonEntry[],
  options?: GranularExportOptions
): FlatSkeletonEntry[] {
  let filtered = [...entries];

  // 1. Branch prefix filter
  if (options?.branchPrefix && options.branchPrefix.trim() !== '') {
    const prefix = pathKey.normalize(options.branchPrefix.trim());
    filtered = filtered.filter((item) => {
      return pathKey.equals(item.key, prefix) || pathKey.isDescendant(item.key, prefix);
    });
  }

  // 2. Scope filter
  if (options?.scope && options.scope !== 'all') {
    switch (options.scope) {
      case 'leaves_only': {
        // O(n) ancestor set construction: walk parent chain for every entry
        const ancestorSet = new Set<string>();
        for (const entry of entries) {
          let curr = pathKey.parent(entry.key);
          while (curr !== null) {
            const norm = pathKey.normalize(curr);
            if (ancestorSet.has(norm)) break;
            ancestorSet.add(norm);
            curr = pathKey.parent(curr);
          }
        }
        filtered = filtered.filter((item) => !ancestorSet.has(pathKey.normalize(item.key)));
        break;
      }
      case 'branches_only': {
        const ancestorSet = new Set<string>();
        for (const entry of entries) {
          let curr = pathKey.parent(entry.key);
          while (curr !== null) {
            const norm = pathKey.normalize(curr);
            if (ancestorSet.has(norm)) break;
            ancestorSet.add(norm);
            curr = pathKey.parent(curr);
          }
        }
        filtered = filtered.filter((item) => ancestorSet.has(pathKey.normalize(item.key)));
        break;
      }
      case 'worked_only':
        filtered = filtered.filter((item) => {
          const worked = (item.meta as any)?.worked;
          return worked === 1 || item.value === '1' || item.value.toLowerCase() === 'trabalhado';
        });
        break;
      case 'pending_only':
        filtered = filtered.filter((item) => {
          const worked = (item.meta as any)?.worked;
          return worked !== 1 && item.value !== '1' && item.value.toLowerCase() !== 'trabalhado';
        });
        break;
    }
  }

  return filtered;
}

/**
 * Serializes a registry or tree into a sliced/granular CSV string.
 */
export function exportGranularCSV(
  data: FlatRegistry | SkeletonNode[],
  options: GranularExportOptions = {}
): string {
  // Convert tree to flat if necessary
  const rawFlat: FlatSkeletonEntry[] =
    data.length > 0 && 'children' in data[0]
      ? flattenTree(data as SkeletonNode[])
      : (data as FlatSkeletonEntry[]);

  const filtered = filterGranularEntries(rawFlat, options);
  const delim = options.delimiter || ',';
  const format = options.format || 'canonical';

  // Format 1: Canonical
  if (format === 'canonical') {
    const csvRows: CSVRow[] = filtered.map((item) => ({
      _key: item.key,
      _type: item.type,
      label: item.label,
      value: item.value,
      email: item.email,
      _meta_json: Object.keys(item.meta).length > 0 ? JSON.stringify(item.meta) : '',
    }));

    if (delim === ',') {
      return serializeCSV(csvRows);
    }

    // If semicolon delimiter requested for canonical
    const headers = ['_key', '_type', 'label', 'value', 'email', '_meta_json'];
    const lines = [headers.join(delim)];
    for (const r of csvRows) {
      lines.push(
        headers.map((h) => escapeCsvCell((r as any)[h], delim)).join(delim)
      );
    }
    return lines.join('\n') + '\n';
  }

  // Format 2: Clean Human (Agent-Friendly / User-Friendly)
  const engineId = options.engineId || 'territory_logistics';

  if (engineId === 'territory_logistics') {
    const headers = [
      'key',
      'tipo',
      'nome',
      'trabalhado',
      'endereco',
      'latitude',
      'longitude',
      'responsavel',
      'data_designacao',
      'data_conclusao',
      'dias_concluido',
      'observacoes',
    ];
    const lines = [headers.join(delim)];
    const today = new Date();
    for (const item of filtered) {
      const m = item.meta as Record<string, any>;
      const assigned = m.assignedAt || m.assigned_date || m.data_designacao || '';
      const completed = m.completedAt || m.completed_date || m.data_conclusao || '';
      let daysDone: string | number = '';
      if (completed) {
        const d = new Date(completed.includes('T') ? completed : `${completed}T00:00:00`);
        if (!isNaN(d.getTime())) {
          const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
          const ref = new Date(d.getFullYear(), d.getMonth(), d.getDate());
          daysDone = Math.floor((t0.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
        }
      }

      const row = [
        escapeCsvCell(item.key, delim),
        escapeCsvCell(item.type, delim),
        escapeCsvCell(item.label, delim),
        escapeCsvCell(m.worked !== undefined ? m.worked : item.value, delim),
        escapeCsvCell(m.address || m.line || '', delim),
        escapeCsvCell(m.lat !== undefined ? m.lat : '', delim),
        escapeCsvCell(m.lng !== undefined ? m.lng : '', delim),
        escapeCsvCell(m.workerName || '', delim),
        escapeCsvCell(assigned, delim),
        escapeCsvCell(completed, delim),
        escapeCsvCell(daysDone, delim),
        escapeCsvCell(m.notes || '', delim),
      ];
      lines.push(row.join(delim));
    }
    return lines.join('\n') + '\n';
  }

  if (engineId === 'roster_assignments') {
    const headers = ['key', 'tipo', 'parte', 'designado', 'email', 'assistente', 'sala', 'duracao_min', 'confirmado'];
    const lines = [headers.join(delim)];
    for (const item of filtered) {
      const m = item.meta as Record<string, any>;
      const row = [
        escapeCsvCell(item.key, delim),
        escapeCsvCell(item.type, delim),
        escapeCsvCell(item.label, delim),
        escapeCsvCell(m.assignedTo || item.value || '', delim),
        escapeCsvCell(item.email || '', delim),
        escapeCsvCell(m.assistantTo || '', delim),
        escapeCsvCell(m.room || '', delim),
        escapeCsvCell(m.durationMinutes !== undefined ? m.durationMinutes : '', delim),
        escapeCsvCell(m.confirmed ? 'sim' : 'nao', delim),
      ];
      lines.push(row.join(delim));
    }
    return lines.join('\n') + '\n';
  }

  // Format: Transformer (Custom Dynamic Schema Selected by User)
  if (engineId === 'transformer') {
    const customFields =
      options.transformerConfig?.customFields && options.transformerConfig.customFields.length > 0
        ? options.transformerConfig.customFields
        : ['responsavel', 'duracao_min', 'trabalhado', 'endereco', 'estimativa_horas', 'progresso_pct', 'observacoes'];

    const headers = ['key', 'tipo', 'nome', ...customFields];
    const lines = [headers.join(delim)];

    for (const item of filtered) {
      const m = (item.meta || {}) as Record<string, any>;
      const row = [
        escapeCsvCell(item.key, delim),
        escapeCsvCell(item.type, delim),
        escapeCsvCell(item.label, delim),
        ...customFields.map((field) => {
          let val = m[field];
          if (val === undefined || val === null) {
            if (field === 'trabalhado') val = m.worked !== undefined ? m.worked : item.value;
            else if (field === 'endereco') val = m.address || '';
            else if (field === 'responsavel') val = m.assignedTo || m.workerName || '';
            else if (field === 'duracao_min') val = m.durationMinutes !== undefined ? m.durationMinutes : '';
            else if (field === 'observacoes') val = m.notes || '';
            else val = '';
          }
          return escapeCsvCell(val, delim);
        }),
      ];
      lines.push(row.join(delim));
    }
    return lines.join('\n') + '\n';
  }

  // Default clean human fallback: key, tipo, titulo, valor, email, notas
  const headers = ['key', 'tipo', 'titulo', 'valor', 'email', 'notas'];
  const lines = [headers.join(delim)];
  for (const item of filtered) {
    const m = item.meta as Record<string, any>;
    const row = [
      escapeCsvCell(item.key, delim),
      escapeCsvCell(item.type, delim),
      escapeCsvCell(item.label, delim),
      escapeCsvCell(item.value, delim),
      escapeCsvCell(item.email || '', delim),
      escapeCsvCell(m.notes || m.description || '', delim),
    ];
    lines.push(row.join(delim));
  }
  return lines.join('\n') + '\n';
}
