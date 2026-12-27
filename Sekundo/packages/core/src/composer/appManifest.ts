/**
 * Sekundo — App Composer Manifest & Daily Logistics Cockpit (`composer/appManifest.ts`)
 *
 * Implements Phase F5 (§1.6 & §3.4):
 * - Schema and parser for `sekundo.app.yaml` ("O aplicativo que o usuário monta").
 * - Enforces human-in-the-loop governance (`confirmar: true` by default on all `rituais`).
 * - Computes the cross-board daily logistics digest for the `/hoje` screen
 *   (`compromissos_do_dia`, `mensagens_a_enviar`, `documentos_a_imprimir`, `territorios_vencendo`).
 */

import { parse, stringify } from 'yaml';
import type { FlatRegistry } from '../skeleton/types';
import { computeTerritoryRecencyList } from '../engines/territoryEngine';

export interface ComposerOutputSpec {
  kind: 'pdf' | 'whatsapp' | 'csv' | 'yaml';
  template?: string;
  format?: 'canonical' | 'clean_human' | 'tree' | 'flat';
}

export interface ComposerPrancheta {
  id: string;
  nome?: string;
  engine: string;
  leis?: string[];
  lentes?: string[];
  saidas: ComposerOutputSpec[];
}

export interface ComposerRitual {
  id?: string;
  quando: string;
  fazer: string;
  /** Human-in-the-loop governance: always defaults to `true` so nothing executes without consent. */
  confirmar: boolean;
}

export type HojeWidgetId =
  | 'compromissos_do_dia'
  | 'mensagens_a_enviar'
  | 'documentos_a_imprimir'
  | 'territorios_vencendo';

export interface SekundoAppManifest {
  app: string;
  pranchetas: ComposerPrancheta[];
  hoje: {
    mostrar: HojeWidgetId[];
  };
  rituais: ComposerRitual[];
}

export const DEFAULT_SEKUNDO_APP_YAML = `# sekundo.app.yaml — O Aplicativo Montado pelo Usuário
app: Unidade Operacional Demo — Sekundo
pranchetas:
  - id: reuniao
    nome: Programação da Sessão & Designações
    engine: transformer
    leis: [roster_conflicts, run_of_show_timing]
    lentes: [meu_compromisso, por_grupo, cronometro]
    saidas:
      - { kind: pdf,      template: quadro-designacoes.sdoc.yaml }
      - { kind: whatsapp, template: quadro_semanal }
      - { kind: pdf,      template: fichas-4up.sdoc.yaml }
      - { kind: csv,      format: clean_human }
      - { kind: yaml,     format: tree }
  - id: territorios
    nome: Logística de Territórios & Cobertura de Campo
    engine: territory_logistics
    lentes: [mapa, checklist, recencia]
    saidas:
      - { kind: pdf,      template: territorios-multiciclo.sdoc.yaml }
      - { kind: pdf,      template: territorios-prioridade.pdf }
      - { kind: whatsapp, template: territorios }
      - { kind: yaml,     format: tree }
hoje:
  mostrar:
    - compromissos_do_dia
    - mensagens_a_enviar
    - documentos_a_imprimir
    - territorios_vencendo
rituais:
  - { quando: "domingo 18:00", fazer: "whatsapp:quadro_semanal",       confirmar: true }
  - { quando: "rollover",      fazer: "pdf:territorios-multiciclo",    confirmar: true }
`;

export function parseAppManifestYaml(yamlText: string): SekundoAppManifest {
  const raw = parse(yamlText || DEFAULT_SEKUNDO_APP_YAML, {
    maxAliasCount: 100,
    schema: 'core',
  }) as Record<string, any>;

  if (!raw || typeof raw !== 'object') {
    return parseAppManifestYaml(DEFAULT_SEKUNDO_APP_YAML);
  }

  const pranchetas: ComposerPrancheta[] = Array.isArray(raw.pranchetas)
    ? raw.pranchetas.map((p: any, idx: number) => ({
        id: String(p.id || `prancheta_${idx + 1}`),
        nome: p.nome ? String(p.nome) : String(p.id || `Prancheta ${idx + 1}`),
        engine: String(p.engine || 'transformer'),
        leis: Array.isArray(p.leis) ? p.leis.map(String) : [],
        lentes: Array.isArray(p.lentes) ? p.lentes.map(String) : [],
        saidas: Array.isArray(p.saidas)
          ? p.saidas.map((s: any) => ({
              kind: (['pdf', 'whatsapp', 'csv', 'yaml'].includes(s.kind) ? s.kind : 'pdf') as ComposerOutputSpec['kind'],
              template: s.template ? String(s.template) : undefined,
              format: s.format,
            }))
          : [{ kind: 'pdf' }, { kind: 'whatsapp' }, { kind: 'csv' }, { kind: 'yaml' }],
      }))
    : [];

  const rituais: ComposerRitual[] = Array.isArray(raw.rituais)
    ? raw.rituais.map((r: any, idx: number) => ({
        id: String(r.id || `ritual_${idx + 1}`),
        quando: String(r.quando || 'manual'),
        fazer: String(r.fazer || 'whatsapp:quadro_semanal'),
        // Governance by Design: defaults to true even if omitted
        confirmar: r.confirmar !== false,
      }))
    : [];

  const validWidgets = new Set<HojeWidgetId>([
    'compromissos_do_dia',
    'mensagens_a_enviar',
    'documentos_a_imprimir',
    'territorios_vencendo',
  ]);
  const mostrar: HojeWidgetId[] = Array.isArray(raw.hoje?.mostrar)
    ? raw.hoje.mostrar.filter((w: any): w is HojeWidgetId => validWidgets.has(w))
    : [
        'compromissos_do_dia',
        'mensagens_a_enviar',
        'documentos_a_imprimir',
        'territorios_vencendo',
      ];

  return {
    app: String(raw.app || 'Meu Aplicativo Sekundo'),
    pranchetas,
    hoje: { mostrar },
    rituais,
  };
}

export function stringifyAppManifestYaml(manifest: SekundoAppManifest): string {
  return stringify(manifest, { indent: 2, lineWidth: 120 });
}

export interface HojeCockpitSummary {
  compromissosDoDia: {
    key: string;
    partTitle: string;
    assignee: string;
    assistant?: string;
    date: string;
    room: string;
    readinessState?: string;
  }[];
  mensagensAEnviar: {
    slotKey?: string;
    recipient: string;
    summary: string;
    channel: 'whatsapp';
  }[];
  documentosAImprimir: {
    pranchetaId: string;
    pranchetaNome: string;
    template: string;
    kind: 'pdf' | 'yaml' | 'csv';
  }[];
  territoriosVencendo: {
    territoryNumber: string;
    label: string;
    daysSinceCompleted: number | null;
    percent: number;
    lastCompletedAt?: string;
  }[];
  totals: {
    compromissos: number;
    mensagens: number;
    documentos: number;
    territorios: number;
  };
}

export interface ComputeHojeCockpitOptions {
  /** Explicit schedule-only partition to avoid cross-engine territory leakage. */
  scheduleRegistry?: FlatRegistry;
  /** Explicit territory-only partition to avoid schedule-as-territory leakage. */
  territoryRegistry?: FlatRegistry;
  /** Optional max preview items (defaults to 24 compromissos / 24 mensagens / 24 territórios). */
  maxItems?: number;
}

function parseSortableDateValue(raw?: string): number {
  const clean = String(raw || '').trim();
  if (!clean) return Number.MAX_SAFE_INTEGER;
  const br = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (br) {
    return Date.UTC(Number(br[3]), Number(br[2]) - 1, Number(br[1]));
  }
  const parsed = Date.parse(clean.includes('T') ? clean : `${clean}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function cleanAssigneeAndAssistant(
  rawValue: string,
  meta: Record<string, any>
): { assignee: string; assistant?: string } {
  const metaAssigned = String(meta.assignedTo || '').trim();
  const metaAssistant = String(meta.assistantTo || '').trim();
  let assignee = metaAssigned || String(rawValue || '').trim();
  let assistant: string | undefined = metaAssistant || undefined;

  if (assistant && assignee) {
    // Linear O(n) suffix strip (zero ReDoS risk on arbitrary whitespace)
    const lowerAssignee = assignee.toLowerCase();
    const lowerAssistant = assistant.toLowerCase();
    if (lowerAssignee.endsWith(lowerAssistant)) {
      let head = assignee.slice(0, assignee.length - assistant.length).trimEnd();
      const lastChar = head.slice(-1);
      if (lastChar === '/' || lastChar === '+' || lastChar === '|') {
        head = head.slice(0, -1).trim();
      } else if (head.toLowerCase().endsWith(' e')) {
        head = head.slice(0, -2).trim();
      }
      if (head) assignee = head;
    }
  } else if (!assistant && assignee.includes('/')) {
    const slashIdx = assignee.indexOf('/');
    const left = assignee.slice(0, slashIdx).trim();
    const right = assignee.slice(slashIdx + 1).trim();
    if (left && right) {
      assignee = left;
      assistant = right;
    }
  }
  return { assignee, assistant };
}

export function computeHojeCockpitSummary(
  manifest: SekundoAppManifest,
  registry: FlatRegistry,
  options?: ComputeHojeCockpitOptions
): HojeCockpitSummary {
  const maxItems = Math.max(1, options?.maxItems ?? 24);

  const scheduleSource =
    options?.scheduleRegistry !== undefined
      ? options.scheduleRegistry
      : registry.filter((e) => {
          const m = (e.meta || {}) as Record<string, any>;
          if (m._enginePartition === 'territory_logistics' || m.engine_id === 'territory_logistics') return false;
          if (e.key.startsWith('90-') || e.key.startsWith('T::') || e.type === 'territory') return false;
          return true;
        });

  const territorySource =
    options?.territoryRegistry !== undefined
      ? options.territoryRegistry
      : registry.filter((e) => {
          const m = (e.meta || {}) as Record<string, any>;
          return (
            e.type === 'territory' ||
            m._enginePartition === 'territory_logistics' ||
            m.engine_id === 'territory_logistics' ||
            Boolean(m.territoryNumber || m.territory_number)
          );
        });

  // Build parent session date lookup so slots inherit their week header's sessionDate when missing
  const sessionDateByPrefix = new Map<string, string>();
  for (const node of scheduleSource) {
    const m = (node.meta || {}) as Record<string, any>;
    const sd = String(m.sessionDate || m.date || '').trim();
    if (sd && (node.type === 'header' || !node.key.includes('-'))) {
      const rootKey = node.key.split('-')[0];
      if (!sessionDateByPrefix.has(node.key)) sessionDateByPrefix.set(node.key, sd);
      if (rootKey && !sessionDateByPrefix.has(rootKey)) sessionDateByPrefix.set(rootKey, sd);
    }
  }

  const allFilledSlots = scheduleSource
    .filter((e) => {
      if (e.type !== 'slot') return false;
      const m = (e.meta || {}) as Record<string, any>;
      if (m._enginePartition === 'territory_logistics' || m.engine_id === 'territory_logistics') {
        return false;
      }
      const val = String(m.assignedTo || e.value || '').trim();
      return val.length > 0 && val.toLowerCase() !== 'trabalhado';
    })
    .map((s) => {
      const m = (s.meta || {}) as Record<string, any>;
      const { assignee, assistant } = cleanAssigneeAndAssistant(s.value, m);
      const rootKey = s.key.split('-')[0];
      const date =
        String(m.sessionDate || m.date || sessionDateByPrefix.get(rootKey) || '').trim() ||
        'Sem data definida';
      return {
        key: s.key,
        partTitle: s.label,
        assignee,
        assistant,
        date,
        room: String(m.room || m.hall || 'Auditório Principal').trim() || 'Auditório Principal',
        readinessState: m.readinessState ? String(m.readinessState) : undefined,
        sortTs: parseSortableDateValue(date),
      };
    })
    .sort((a, b) => a.sortTs - b.sortTs || a.key.localeCompare(b.key));

  const compromissosDoDia = allFilledSlots.slice(0, maxItems).map(({ sortTs: _ts, ...rest }) => rest);

  // Deduplicate WhatsApp recipients while summarizing all their parts
  const recipientBuckets = new Map<string, { slotKey: string; recipient: string; parts: string[]; date: string }>();
  for (const item of allFilledSlots) {
    const norm = item.assignee.toLowerCase();
    const existing = recipientBuckets.get(norm);
    if (existing) {
      if (!existing.parts.includes(item.partTitle)) existing.parts.push(item.partTitle);
    } else {
      recipientBuckets.set(norm, {
        slotKey: item.key,
        recipient: item.assignee,
        parts: [item.partTitle],
        date: item.date,
      });
    }
  }
  const allMensagens = Array.from(recipientBuckets.values()).map((b) => ({
    slotKey: b.slotKey,
    recipient: b.recipient,
    summary:
      b.parts.length > 1
        ? `${b.parts.length} partes (${b.parts.slice(0, 2).join(', ')}${b.parts.length > 2 ? '…' : ''}) · ${b.date}`
        : `Lembrete: ${b.parts[0]} · ${b.date}`,
    channel: 'whatsapp' as const,
  }));
  const mensagensAEnviar = allMensagens.slice(0, maxItems);

  const documentosAImprimir: HojeCockpitSummary['documentosAImprimir'] = [];
  for (const p of manifest.pranchetas) {
    for (const out of p.saidas) {
      if (out.kind === 'pdf' || out.kind === 'yaml' || out.kind === 'csv') {
        documentosAImprimir.push({
          pranchetaId: p.id,
          pranchetaNome: p.nome || p.id,
          template: out.template || `${p.id}.${out.kind}`,
          kind: out.kind,
        });
      }
    }
  }

  const territoryEntries = territorySource.filter((e) => {
    const m = (e.meta || {}) as Record<string, any>;
    return (
      e.type === 'territory' ||
      Boolean(m.territoryNumber || m.territory_number) ||
      m.engine_id === 'territory_logistics' ||
      m._enginePartition === 'territory_logistics'
    );
  });

  const recency =
    territoryEntries.length > 0
      ? computeTerritoryRecencyList(territoryEntries, 'priority_oldest_first')
      : [];

  const territoriosVencendo = recency.slice(0, maxItems).map((t) => ({
    territoryNumber: t.territoryNumber,
    label: t.label,
    daysSinceCompleted: t.daysSinceCompleted ?? null,
    percent: t.percent,
    lastCompletedAt: t.completedAt,
  }));

  return {
    compromissosDoDia,
    mensagensAEnviar,
    documentosAImprimir,
    territoriosVencendo,
    totals: {
      compromissos: allFilledSlots.length,
      mensagens: allMensagens.length,
      documentos: documentosAImprimir.length,
      territorios: recency.length,
    },
  };
}
