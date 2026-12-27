/**
 * Sekundo — CSV Universal Engine Auto-Detector
 *
 * Inspects CSV headers, metadata, and cell values to automatically classify
 * and recommend one or multiple matching Universal Engines ("Universal Laws").
 * Supports composite / multi-engine events (e.g., an event combining territory
 * field management with volunteer roster assignments).
 */

import type { EngineId } from '../engines/types';

export interface DetectedEngineMatch {
  engineId: EngineId;
  name: string;
  confidence: number; // 0 to 100
  reasons: string[];
}

export interface EngineDetectionReport {
  primaryEngine: EngineId;
  suggestedEngines: EngineId[];
  isMultiEngineCandidate: boolean;
  matches: DetectedEngineMatch[];
  summary: string;
}

function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/**
 * Detects matching Universal Engines from a raw CSV string.
 */
export function detectEnginesFromCSV(csvText: string): EngineDetectionReport {
  if (!csvText || csvText.trim() === '') {
    return {
      primaryEngine: 'generic_wbs',
      suggestedEngines: ['generic_wbs'],
      isMultiEngineCandidate: false,
      matches: [],
      summary: 'CSV vazio. Padrão: Estrutura Livre (WBS Universal).',
    };
  }

  // Extract first 15 lines for analysis
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim() !== '').slice(0, 20);
  if (lines.length === 0) {
    return {
      primaryEngine: 'generic_wbs',
      suggestedEngines: ['generic_wbs'],
      isMultiEngineCandidate: false,
      matches: [],
      summary: 'Nenhuma linha encontrada. Padrão: Estrutura Livre.',
    };
  }

  // Parse header tokens (RFC-4180 aware split for quoted cells)
  const headerLine = lines[0];
  const delim = headerLine.includes(';') && !headerLine.includes(',') ? ';' : ',';
  const headers = splitCsvHeaderLine(headerLine, delim).map((h) => stripAccents(h));

  return detectEnginesFromParsed(headers, lines.slice(1).join(' '));
}

function splitCsvHeaderLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.replace(/^["']|["']$/g, '').trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.replace(/^["']|["']$/g, '').trim());
  return out;
}

export interface TabEngineClassification {
  tabTitle: string;
  primaryEngine: EngineId;
  suggestedEngines: EngineId[];
  confidence: number;
  source: 'tab_title' | 'headers_and_body' | 'fallback';
  reasons: string[];
}

/**
 * Classifies a 2D spreadsheet grid (`string[][]`, e.g. from Google Sheets or Excel)
 * into matching Sekundo Universal Engines without requiring CSV serialization.
 */
export function detectEnginesFromGrid(grid: string[][]): EngineDetectionReport {
  if (!Array.isArray(grid) || grid.length === 0) {
    return {
      primaryEngine: 'generic_wbs',
      suggestedEngines: ['generic_wbs'],
      isMultiEngineCandidate: false,
      matches: [],
      summary: 'Planilha vazia. Padrão: Estrutura Livre (WBS Universal).',
    };
  }
  const nonEmptyRows = grid.filter((r) => Array.isArray(r) && r.some((c) => String(c || '').trim() !== ''));
  if (nonEmptyRows.length === 0) {
    return {
      primaryEngine: 'generic_wbs',
      suggestedEngines: ['generic_wbs'],
      isMultiEngineCandidate: false,
      matches: [],
      summary: 'Nenhuma linha preenchida. Padrão: Estrutura Livre.',
    };
  }
  const headers = nonEmptyRows[0].map((h) => stripAccents(String(h || '')));
  const bodySample = nonEmptyRows
    .slice(1, 31)
    .map((r) => r.map((c) => String(c || '')).join(' '))
    .join('\n');
  return detectEnginesFromParsed(headers, bodySample);
}

/**
 * Auto-classifies a Google Sheets / Excel tab by combining normalized tab title
 * aliases (accent-insensitive) with column/row heuristic detection.
 */
export function classifySpreadsheetTab(
  tabTitle: string,
  grid: string[][]
): TabEngineClassification {
  const normTitle = stripAccents(tabTitle || '').replace(/[\s\-]+/g, '_');
  const titleAliases: Array<{ pattern: RegExp; engineId: EngineId; reason: string }> = [
    { pattern: /^(programacao|escalas?|reuniao|designacoes|agenda|matriz_privilegios|privilegios)/, engineId: 'roster_assignments', reason: `Nome da aba "${tabTitle}" corresponde a Escalas/Privilégios` },
    { pattern: /^(territorios?|ciclos_territorios?|quadras?|mapa_campo|setores)/, engineId: 'territory_logistics', reason: `Nome da aba "${tabTitle}" corresponde a Territórios/Logística` },
    { pattern: /^(financeiro|financas|tesouraria|caixa|moeda|unit_finance|contabilidade|lancamentos)/, engineId: 'financial_ledger', reason: `Nome da aba "${tabTitle}" corresponde ao Assistente Moeda / Financeiro` },
    { pattern: /^(torneio|chaves?|partidas|emparceiramento|tournament|bracket)/, engineId: 'tournament_pairings', reason: `Nome da aba "${tabTitle}" corresponde a Torneios` },
    { pattern: /^(ics|incident|comando_incidentes|emergencia|defesa_civil)/, engineId: 'incident_command', reason: `Nome da aba "${tabTitle}" corresponde a Comando de Incidentes (ICS)` },
    { pattern: /^(run_of_show|regie|roteiro|producao_ao_vivo|palco|transmissao)/, engineId: 'live_production_ros', reason: `Nome da aba "${tabTitle}" corresponde a Run-of-Show` },
    { pattern: /^(estudos?|sintese|pesquisa|simposio|study_synthesis)/, engineId: 'study_synthesis', reason: `Nome da aba "${tabTitle}" corresponde a Síntese de Estudos` },
    { pattern: /^(canvassing|campanha|visitas_porta|elot)/, engineId: 'canvassing_logistics', reason: `Nome da aba "${tabTitle}" corresponde a Canvassing` },
    { pattern: /^(transformer|metamorfico)/, engineId: 'transformer', reason: `Nome da aba "${tabTitle}" corresponde à Engine Transformer` },
    { pattern: /^(wbs|projetos?|tarefas|plano_acao)/, engineId: 'generic_wbs', reason: `Nome da aba "${tabTitle}" corresponde a WBS Universal` },
  ];

  const report = detectEnginesFromGrid(grid);
  const topScore = report.matches[0]?.confidence ?? 0;

  for (const alias of titleAliases) {
    if (alias.pattern.test(normTitle)) {
      const mergedSuggested = Array.from(new Set<EngineId>([alias.engineId, ...report.suggestedEngines.filter((e) => e !== 'generic_wbs')]));
      return {
        tabTitle,
        primaryEngine: alias.engineId,
        suggestedEngines: mergedSuggested,
        confidence: Math.max(85, topScore),
        source: 'tab_title',
        reasons: [alias.reason, ...(report.matches.find((m) => m.engineId === alias.engineId)?.reasons || [])],
      };
    }
  }

  if (topScore >= 25) {
    return {
      tabTitle,
      primaryEngine: report.primaryEngine,
      suggestedEngines: report.suggestedEngines,
      confidence: topScore,
      source: 'headers_and_body',
      reasons: report.matches[0]?.reasons || [],
    };
  }

  return {
    tabTitle,
    primaryEngine: 'generic_wbs',
    suggestedEngines: ['generic_wbs'],
    confidence: 15,
    source: 'fallback',
    reasons: ['Estrutura genérica tabular detectada (WBS Universal)'],
  };
}

function detectEnginesFromParsed(headers: string[], rawBody: string): EngineDetectionReport {
  const headerSet = new Set(headers);
  const headerTokens = headers.map((h) => h.split(/[^a-z0-9]+/).filter(Boolean));
  const sampleBody = stripAccents(rawBody);
  const normalizedBody = sampleBody.replace(/["'\\]/g, '');

  // Score tracking per engine
  const scores: Record<EngineId, { confidence: number; reasons: string[] }> = {
    territory_logistics: { confidence: 0, reasons: [] },
    roster_assignments: { confidence: 0, reasons: [] },
    study_synthesis: { confidence: 0, reasons: [] },
    incident_command: { confidence: 0, reasons: [] },
    live_production_ros: { confidence: 0, reasons: [] },
    tournament_pairings: { confidence: 0, reasons: [] },
    canvassing_logistics: { confidence: 0, reasons: [] },
    financial_ledger: { confidence: 0, reasons: [] },
    generic_wbs: { confidence: 15, reasons: ['Compatível com qualquer hierarquia tabular'] },
    transformer: { confidence: 0, reasons: [] },
  };

  // Word/token-safe header matcher: avoids false positives like 'lat' matching 'relatorio' or 'sala' matching 'salario'
  const hasHeader = (...candidates: string[]): boolean => {
    return candidates.some((c) => {
      if (headerSet.has(c)) return true;
      if (c.length <= 4) {
        return headerTokens.some((toks) => toks.includes(c));
      }
      return headers.some((h) => h === c || h.startsWith(`${c}_`) || h.endsWith(`_${c}`) || h.includes(c));
    });
  };

  const hasHeaderPrefix = (prefix: string): boolean => headers.some((h) => h.startsWith(prefix));

  const bodyContains = (...terms: string[]): boolean => {
    return terms.some((t) => {
      const cleanTerm = t.replace(/["'\\]/g, '');
      return sampleBody.includes(t) || normalizedBody.includes(cleanTerm);
    });
  };

  const bodyHasStandaloneToken = (tok: string): boolean => {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(normalizedBody);
  };

  // 1. Territory Logistics
  if (hasHeader('latitude', 'lat', 'longitude', 'lng')) {
    scores.territory_logistics.confidence += 45;
    scores.territory_logistics.reasons.push('Contém colunas de coordenadas geográficas (lat/lng)');
  }
  if (hasHeader('trabalhado', 'worked', 'lastworkedat', 'workername', 'ocultar_mapa')) {
    scores.territory_logistics.confidence += 35;
    scores.territory_logistics.reasons.push('Contém status de cobertura de campo (trabalhado/worked)');
  }
  if (hasHeader('endereco', 'address', 'quadra', 'bairro', 'rua', 'logradouro', 'territorio', 'localidade', 'ponto_saida', 'ordem_rota', 'ano_servico', 'data_conclusao')) {
    scores.territory_logistics.confidence += 30;
    scores.territory_logistics.reasons.push('Identificação de territórios, endereços e quadras');
  }
  if (bodyContains('"lat":', '"lng":', '"worked":', 'quadra', 'territorio')) {
    scores.territory_logistics.confidence += 25;
    scores.territory_logistics.reasons.push('Metadados ou rótulos territoriais detectados no corpo');
  }

  // 2. Roster Assignments
  if (hasHeader('designado', 'assignedto', 'orador', 'leitor', 'presidente', 'speaker', 'atribuido', 'titular', 'escalao', 'sessao_data', 'titulo_parte') || hasHeaderPrefix('cap_')) {
    scores.roster_assignments.confidence += 45;
    scores.roster_assignments.reasons.push('Contém designação de pessoas para funções/partes ou matriz de privilégios');
  }
  if (hasHeader('sala', 'room', 'duracao_min', 'durationminutes', 'duracao')) {
    scores.roster_assignments.confidence += 25;
    scores.roster_assignments.reasons.push('Especificação de salas e durações de discursos/tarefas');
  }
  if (hasHeader('confirmado', 'confirmed', 'assistente', 'assistantto', 'ajudante', 'substituto', 'substitute', 'abertura', 'encerramento')) {
    scores.roster_assignments.confidence += 25;
    scores.roster_assignments.reasons.push('Controle de confirmação e assistentes/substitutos');
  }
  if (bodyContains('"assignedto":', '"room":', '"durationminutes":', '"duration":')) {
    scores.roster_assignments.confidence += 35;
    scores.roster_assignments.reasons.push('Metadados JSON de funções, salas ou durações detectados');
  }
  if (bodyContains('discurso', 'orador', 'leitor', 'auditorio', 'presidente')) {
    scores.roster_assignments.confidence += 25;
    scores.roster_assignments.reasons.push('Termos de sessões e escalas de participantes detectados');
  }

  // 3. Study & Synthesis
  if (hasHeader('pesquisador', 'researchername', 'sintese', 'synthesistext')) {
    scores.study_synthesis.confidence += 45;
    scores.study_synthesis.reasons.push('Campos de pesquisador e texto de síntese identificados');
  }
  if (hasHeader('principais_achados', 'keyfindings', 'referencias', 'references')) {
    scores.study_synthesis.confidence += 35;
    scores.study_synthesis.reasons.push('Campos de achados-chave e citações bibliográficas');
  }
  if (bodyContains('"synthesistext":', '"keyfindings":', '"researchername":')) {
    scores.study_synthesis.confidence += 35;
    scores.study_synthesis.reasons.push('Metadados JSON de síntese e achados de pesquisa detectados');
  }
  if (bodyContains('submitted', 'reviewed', 'in_progress', 'simposio')) {
    scores.study_synthesis.confidence += 25;
    scores.study_synthesis.reasons.push('Metadados de status e relatórios de síntese detectados');
  }

  // 4. Incident Command (ICS)
  if (hasHeader('funcao_ics', 'icsrole', 'incident_commander', 'safety_officer', 'operacoes', 'radio')) {
    scores.incident_command.confidence += 45;
    scores.incident_command.reasons.push('Cargos regulamentados FEMA ICS ou canais de rádio táticos');
  }
  if (hasHeader('radiochannel', 'efetivo', 'allocatedpersonnel', 'periodo_operacional')) {
    scores.incident_command.confidence += 35;
    scores.incident_command.reasons.push('Gestão de contingente de emergência e frequências de rádio');
  }
  if (bodyContains('incident_commander', 'safety_officer', 'ics-201', 'span_of_control', 'defesa civil')) {
    scores.incident_command.confidence += 30;
    scores.incident_command.reasons.push('Vocabulário tático de comando de incidentes reconhecido');
  }

  // 5. Live Production Run-of-Show
  if (hasHeader('duracao_seg', 'duracao_planejada_seg', 'planneddurationsec', 'restricao', 'timingconstraint')) {
    scores.live_production_ros.confidence += 45;
    scores.live_production_ros.reasons.push('Temporização em segundos e restrições de tempo (HARD_START/OUT)');
  }
  if (hasHeader('cue_audio', 'audiocue', 'cue_video', 'videocue', 'cue_iluminacao', 'lightingcue', 'pad_buffer')) {
    scores.live_production_ros.confidence += 40;
    scores.live_production_ros.reasons.push('Cues técnicos de áudio, vídeo, iluminação e buffers de régie');
  }
  if (bodyContains('hard_start', 'hard_out', 'padbuffer', 'mic_check', 'green_room', 'vt01')) {
    scores.live_production_ros.confidence += 25;
    scores.live_production_ros.reasons.push('Termos de transmissão e bastidores de palco detectados');
  }

  // 6. Tournament Systems
  if (hasHeader('rodada', 'roundindex', 'mesa', 'boardnumber', 'tabuleiro')) {
    scores.tournament_pairings.confidence += 40;
    scores.tournament_pairings.reasons.push('Identificação de rodadas e mesas de competição');
  }
  if (hasHeader('jogador_a', 'jogador_b', 'contestanta', 'contestantb', 'placar_a', 'placar_b', 'is_bye', 'isbye')) {
    scores.tournament_pairings.confidence += 45;
    scores.tournament_pairings.reasons.push('Confrontos diretos, placares e condição de folga (BYE)');
  }
  if (bodyContains('suico', 'swiss', 'kasparov', 'carlsen', 'emparceiramento', 'torneio') || bodyHasStandaloneToken('bye')) {
    scores.tournament_pairings.confidence += 20;
    scores.tournament_pairings.reasons.push('Padrão de torneios competitivos detectado no conteúdo');
  }

  // 7. Canvassing Logistics (word-boundary safe so 'nh'/'ref' never match 'nenhum'/'referencia')
  if (hasHeader('codigo_contato', 'contactcode', 'ordem_rota_elot', 'elotorder', 'endereco_porta')) {
    scores.canvassing_logistics.confidence += 50;
    scores.canvassing_logistics.reasons.push('Códigos de visitação de campanha (CNT/NH/REF) e ordenação eLOT');
  }
  const canvassingCodesFound = ['cnt', 'nh', 'ref', 'dnc', 'vac', 'ina', 'hos'].filter((code) =>
    bodyHasStandaloneToken(code)
  ).length;
  if (canvassingCodesFound >= 2) {
    scores.canvassing_logistics.confidence += 35;
    scores.canvassing_logistics.reasons.push('Códigos universais de canvassing presentes nas células');
  }

  // 8. Financial Ledger (Assistente Moeda)
  if (
    hasHeader(
      'entrytype',
      'entry_type',
      'tipo_lancamento',
      'metodo_pagamento',
      'amountbrl',
      'valor_brl',
      'ticker',
      'monthlyvalue',
      'receita',
      'despesa',
      'saldo',
      'conta',
      'centro_custo'
    )
  ) {
    scores.financial_ledger.confidence += 55;
    scores.financial_ledger.reasons.push('Colunas financeiras e patrimoniais do Assistente Moeda detectadas');
  } else if (hasHeader('valor', 'amount') && hasHeader('categoria', 'category', 'descricao', 'description', 'data', 'date')) {
    scores.financial_ledger.confidence += 45;
    scores.financial_ledger.reasons.push('Estrutura financeira (valor + categoria/descrição/data) detectada');
  }
  if (bodyContains('revenue', 'expense', 'income', 'deposit', 'partner_in', 'partner_out', 'waiver', 'coin_ledger_row', 'pix', 'boleto', 'r$')) {
    scores.financial_ledger.confidence += 35;
    scores.financial_ledger.reasons.push('Tipos de lançamento financeiro (revenue/expense/deposit/waiver/PIX) detectados');
  }

  // 9. Generic WBS
  if (hasHeader('wbs', 'fase', 'entregavel', 'tarefa', 'projeto', 'milestone')) {
    scores.generic_wbs.confidence += 50;
    scores.generic_wbs.reasons.push('Terminologia formal de pacotes de trabalho e fases de projeto');
  }

  // 10. Transformer Engine Detection (Explicit keyword or multi-attribute composite)
  if (hasHeader('transformer', 'metamorfico', 'personalizado') || bodyContains('transformer', 'metamorfico')) {
    scores.transformer.confidence += 70;
    scores.transformer.reasons.push('Identificador explícito de formato metamórfico Transformer');
  }

  let activeDomainCount = 0;
  if (scores.territory_logistics.confidence >= 25) activeDomainCount++;
  if (scores.roster_assignments.confidence >= 25) activeDomainCount++;
  if (scores.live_production_ros.confidence >= 25) activeDomainCount++;
  if (scores.incident_command.confidence >= 25) activeDomainCount++;
  if (scores.tournament_pairings.confidence >= 25) activeDomainCount++;
  if (scores.study_synthesis.confidence >= 25) activeDomainCount++;
  if (scores.canvassing_logistics.confidence >= 25) activeDomainCount++;
  if (scores.financial_ledger.confidence >= 25) activeDomainCount++;

  if (activeDomainCount >= 2) {
    // Score Transformer as a strong multi-domain candidate without overriding a single dominant primary domain
    scores.transformer.confidence = Math.max(scores.transformer.confidence, 45 + (activeDomainCount - 1) * 10);
    scores.transformer.reasons.push(
      `Esquema híbrido combinando ${activeDomainCount} domínios matemáticos simultâneos`
    );
  }

  // Normalize scores and sort
  const engineNames: Record<EngineId, string> = {
    territory_logistics: 'Logística de Territórios & Visitas',
    roster_assignments: 'Escalas & Designações de Pessoal',
    study_synthesis: 'Síntese de Estudos & Pesquisa',
    generic_wbs: 'Estrutura Livre & WBS Universal',
    incident_command: 'Comando de Incidentes (FEMA ICS)',
    live_production_ros: 'Produção ao Vivo & Run-of-Show',
    tournament_pairings: 'Emparelhamento de Torneios',
    canvassing_logistics: 'Canvassing & Campanhas de Campo',
    financial_ledger: 'Assistente Moeda (Finanças & Setores)',
    transformer: 'Engine Transformer (Metamórfica & Universal)',
  };

  const matches: DetectedEngineMatch[] = (Object.keys(scores) as EngineId[])
    .map((engineId) => {
      const entry = scores[engineId];
      const capped = Math.min(100, Math.max(0, entry.confidence));
      return {
        engineId,
        name: engineNames[engineId],
        confidence: capped,
        reasons: entry.reasons,
      };
    })
    .sort((a, b) => b.confidence - a.confidence);

  // Highest match
  const bestMatch = matches[0];
  const primaryEngine: EngineId = bestMatch.confidence >= 25 ? bestMatch.engineId : 'generic_wbs';

  // Multi-engine candidates: any additional engines with >= 40% confidence
  const highConfidenceMatches = matches.filter((m) => m.confidence >= 40);
  const isMultiEngineCandidate = highConfidenceMatches.length > 1;
  const suggestedEngines = highConfidenceMatches.length > 0
    ? highConfidenceMatches.map((m) => m.engineId)
    : [primaryEngine];

  let summary = `Engine recomendada: ${engineNames[primaryEngine]} (${bestMatch.confidence}% de aderência).`;
  if (isMultiEngineCandidate) {
    const names = suggestedEngines.map((id) => engineNames[id]).join(' + ');
    summary = `Detectado perfil de Múltiplas Engines (${names}). O evento pode ativar essas leis em conjunto.`;
  }

  return {
    primaryEngine,
    suggestedEngines,
    isMultiEngineCandidate,
    matches,
    summary,
  };
}
