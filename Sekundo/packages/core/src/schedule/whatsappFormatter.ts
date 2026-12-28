/**
 * Sekundo — Agnostic Multi-Mode WhatsApp Message & Calendar (.ics) Exporter Engine
 *
 * Transforms any hierarchical program schedule (`FlatSkeletonEntry[]`) and
 * territory assignment registry into clean, motivating, street-ready messages
 * formatted natively for WhatsApp (`*bold*`, `_italic_`, visual dividers) and
 * RFC 5545 `.ics` mobile calendar reminders.
 *
 * Supports 5 specialized WhatsApp modes:
 * 1. `full_week`            — Complete weekly board organized by thematic blocks
 * 2. `group_filter`         — Filtered digest for a specific operational group (e.g. "Grupo 1")
 * 3. `individual_card`      — Personal 1-tap commitment card (Digital Assignment Slip)
 * 4. `live_pocket`          — Compact "Tonight / Live" rundown with calculated clock times
 * 5. `territory_assignment` — Tactical territory assignment card with publisher link
 *
 * Skills: agency-universal-document-compiler, agency-behavioral-nudge-engine
 */

import type { FlatSkeletonEntry } from '../skeleton/types';
import {
  normalizePersonKey,
  normalizeWhatsAppPhone,
  formatWhatsAppPhoneDisplay,
  type ParticipantProfile,
  findParticipantProfile,
} from '../roster/participantDirectory';

export type WhatsAppExportMode =
  | 'full_week'
  | 'group_filter'
  | 'individual_card'
  | 'live_pocket'
  | 'territory_assignment'
  | 'sherlock_dispatch';

export interface WhatsAppAssistantConfig {
  /** When true, prefixes individual and batch dispatches with the assistant greeting */
  enabled: boolean;
  /** Name of the WhatsApp assistant (defaults to neutral "Sekundo"; user-customizable locally) */
  assistantName: string;
  /** Optional organizer/responsible name (empty by default for neutral multi-user messaging) */
  ownerName: string;
  /** Optional custom intro template supporting {{recipient}}, {{assistantName}}, {{ownerName}}, {{date}} */
  introTemplate?: string;
  /** Optional custom closing note supporting {{ownerName}}, {{assistantName}} */
  closingNote?: string;
  /** Default country calling code for local numbers without DDI (default "55") */
  defaultCountryCode?: string;
}

export const DEFAULT_WHATSAPP_ASSISTANT_CONFIG: WhatsAppAssistantConfig = {
  enabled: true,
  assistantName: 'Sekundo',
  ownerName: '',
  introTemplate: '',
  closingNote: '',
  defaultCountryCode: '55',
};

function resolveDefaultAssistantIntro(assistantName: string, ownerName: string): string {
  const cleanAssistant = assistantName.trim() || 'Sekundo';
  const cleanOwner = ownerName.trim();
  const isDefaultSekundo = cleanAssistant.toLowerCase() === 'sekundo';

  if (isDefaultSekundo && !cleanOwner) {
    return 'Olá, *{{recipient}}*! 👋 Eu sou o assistente do *Sekundo*. Você tem designação nesta semana! Seguem as informações:';
  }
  if (isDefaultSekundo && cleanOwner) {
    return 'Olá, *{{recipient}}*! 👋 Eu sou o assistente do *Sekundo* (em nome de *{{ownerName}}*). Você tem designação nesta semana! Seguem as informações:';
  }
  if (!cleanOwner) {
    return 'Olá, *{{recipient}}*! 👋 Eu sou o *{{assistantName}}*, assistente do *Sekundo*. Você tem designação nesta semana! Seguem as informações:';
  }
  return 'Olá, *{{recipient}}*! 👋 Eu sou o *{{assistantName}}*, assistente de IA de *{{ownerName}}*. Você tem designação nesta semana! Seguem as informações:';
}

function resolveDefaultAssistantClosing(ownerName: string): string {
  const cleanOwner = ownerName.trim();
  if (cleanOwner) {
    return 'Qualquer dúvida ou imprevisto, pode responder por aqui mesmo que eu aviso *{{ownerName}}*! ✨';
  }
  return 'Qualquer dúvida ou imprevisto, pode responder por aqui mesmo! ✨';
}

export interface WeeklyDispatchAssignmentDetail {
  slotKey: string;
  role: 'chair' | 'opening' | 'closing' | 'primary' | 'assistant';
  roleLabel: string;
  partTitle: string;
  sectionLabel?: string;
  durationMinutes?: number;
  partnerName?: string;
  room?: string;
  dateLabel: string;
}

export interface WeeklyWhatsAppDispatchItem {
  id: string;
  participantId?: string;
  recipientName: string;
  groupTag?: string;
  phoneRaw: string;
  phoneE164: string;
  phoneDisplay: string;
  hasValidPhone: boolean;
  assignments: WeeklyDispatchAssignmentDetail[];
  message: string;
  whatsappUrl: string;
  sherlockPayload: {
    to: string;
    recipient: string;
    assistantName: string;
    ownerName: string;
    sessionDate: string;
    assignmentCount: number;
    message: string;
  };
}

export type SessionTrack = 'midweek' | 'weekend';

export interface StructuredSessionSection {
  key: string;
  label: string;
  accentColor?: string;
  slots: FlatSkeletonEntry[];
}

export interface StructuredProgramSession {
  key: string;
  label: string;
  sessionTrack?: SessionTrack;
  sessionDate?: string;
  sessionTheme?: string;
  unitName?: string;
  chairPerson?: string;
  openingCue?: string;
  openingPrayer?: string;
  middleCue?: string;
  closingCue?: string;
  closingPrayer?: string;
  isAssembly?: boolean;
  sections: StructuredSessionSection[];
}

/**
 * Deterministically infers whether a schedule session belongs to the
 * `midweek` or `weekend` (plenary) weekly track.
 * Remains 100% backwards-compatible with legacy registries without `sessionTrack`.
 */
export function inferSessionTrack(input: {
  label?: string;
  meta?: Record<string, any>;
  sessionDate?: string;
  sessionTrack?: SessionTrack;
  sections?: StructuredSessionSection[];
}): SessionTrack {
  const explicit = input.sessionTrack || input.meta?.sessionTrack;
  if (explicit === 'weekend' || explicit === 'midweek') return explicit;

  const norm = normalizePersonKey(
    `${input.label || ''} ${input.meta?.sessionTheme || ''} ${(input.sections || [])
      .map((s) => `${s.label} ${s.slots.map((sl) => sl.label).join(' ')}`)
      .join(' ')}`
  );

  if (
    norm.includes('fim de semana') ||
    norm.includes('fin de semana') ||
    norm.includes('weekend') ||
    norm.includes('reuniao publica') ||
    norm.includes('reunion publica') ||
    norm.includes('discurso publico') ||
    norm.includes('sentinela') ||
    norm.includes('atalaya') ||
    norm.includes('watchtower') ||
    norm.includes('plenaria')
  ) {
    return 'weekend';
  }

  const hasMidweekMarkers =
    norm.includes('tesouros') ||
    norm.includes('tesoros') ||
    norm.includes('faca seu melhor') ||
    norm.includes('nossa vida') ||
    norm.includes('bloco 1') ||
    norm.includes('bloco 2');

  const rawDate = String(input.sessionDate || input.meta?.sessionDate || '').trim();
  if (!hasMidweekMarkers && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    const dt = new Date(`${rawDate}T12:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      const day = dt.getUTCDay();
      if (day === 0 || day === 6) return 'weekend';
    }
  }

  return 'midweek';
}

/**
 * Filters a flat schedule registry (`FlatSkeletonEntry[]`) strictly to sessions
 * matching `track` (`'all' | 'midweek' | 'weekend'`), preserving parent-child hierarchy.
 */
export function filterScheduleRegistryByTrack(
  flatRegistry: FlatSkeletonEntry[],
  track: 'all' | SessionTrack
): FlatSkeletonEntry[] {
  if (track === 'all') return flatRegistry;
  const sessions = extractStructuredSessions(flatRegistry);
  const allowedKeys = new Set(
    sessions.filter((s) => (s.sessionTrack || 'midweek') === track).map((s) => s.key)
  );
  return flatRegistry.filter((entry) => {
    const rootKey = String(entry.key || '').split('-')[0];
    return allowedKeys.has(rootKey);
  });
}

/**
 * Groups a flat registry into structured sessions -> sections -> slots for
 * deterministic rendering in the UI and WhatsApp exporter.
 */
export function extractStructuredSessions(
  flatRegistry: FlatSkeletonEntry[]
): StructuredProgramSession[] {
  const sessionsMap = new Map<string, StructuredProgramSession>();
  const sectionsMap = new Map<string, StructuredSessionSection>();

  for (const entry of flatRegistry) {
    const parts = entry.key.split('-');
    const meta = (entry.meta || {}) as Record<string, any>;

    if (parts.length === 1 && entry.type === 'header') {
      const session: StructuredProgramSession = {
        key: entry.key,
        label: entry.label,
        sessionTrack: meta.sessionTrack === 'weekend' || meta.sessionTrack === 'midweek' ? meta.sessionTrack : undefined,
        sessionDate: meta.sessionDate,
        sessionTheme: meta.sessionTheme,
        unitName: meta.unitName,
        chairPerson: meta.chairPerson || entry.value || undefined,
        openingCue: meta.openingCue,
        openingPrayer: meta.openingPrayer,
        middleCue: meta.middleCue,
        closingCue: meta.closingCue,
        closingPrayer: meta.closingPrayer,
        isAssembly: Boolean(meta.isAssembly),
        sections: [],
      };
      sessionsMap.set(entry.key, session);
    } else if (parts.length === 2 && entry.type === 'header') {
      const sessionKey = parts[0];
      const parent = sessionsMap.get(sessionKey);
      const section: StructuredSessionSection = {
        key: entry.key,
        label: entry.label,
        accentColor: meta.accentColor,
        slots: [],
      };
      sectionsMap.set(entry.key, section);
      if (parent) parent.sections.push(section);
    } else if (parts.length >= 3 && entry.type === 'slot') {
      const sectionKey = `${parts[0]}-${parts[1]}`;
      const section = sectionsMap.get(sectionKey);
      if (section) {
        section.slots.push(entry);
      }
    }
  }

  const list = Array.from(sessionsMap.values());
  for (const s of list) {
    if (!s.sessionTrack) {
      s.sessionTrack = inferSessionTrack({
        label: s.label,
        sessionDate: s.sessionDate,
        sections: s.sections,
        meta: { sessionTheme: s.sessionTheme },
      });
    }
  }
  return list;
}

function getSectionEmoji(index: number, accentColor?: string): string {
  const color = (accentColor || '').toUpperCase();
  if (color === '#3D5B65') return '🟦';
  if (color === '#9A7420') return '🟨';
  if (color === '#80241E') return '🟥';
  const fallback = ['🟦', '🟨', '🟥', '🟩'];
  return fallback[index % fallback.length];
}

function getReadinessBadge(state?: string, confirmed?: boolean): string {
  if (state === 'ready' || confirmed === true) return ' ✅';
  if (state === 'preparing') return ' 📖';
  return '';
}

/**
 * Mode 1: Formats a complete weekly session for the main WhatsApp group board.
 */
export function formatWeeklyScheduleWhatsApp(session: StructuredProgramSession): string {
  const lines: string[] = [];
  const headerParts = session.label.split('|').map((s) => s.trim());
  const dateTitle = headerParts[0] || session.label;
  const themeTitle = session.sessionTheme || headerParts[1] || '';

  const isWeekend = session.sessionTrack === 'weekend';
  lines.push(
    isWeekend
      ? `🏛️ *REUNIÃO DE FIM DE SEMANA — ${dateTitle.toUpperCase()}*`
      : `📅 *PROGRAMAÇÃO DA SEMANA — ${dateTitle.toUpperCase()}*`
  );
  if (themeTitle) lines.push(`📖 *Tema:* ${themeTitle}`);
  if (session.unitName) lines.push(`🏛️ *Unidade:* ${session.unitName}`);
  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');

  if (session.chairPerson) lines.push(`👤 *Presidente:* ${session.chairPerson}`);
  if (session.openingCue) lines.push(`🎵 *${session.openingCue}*`);
  if (session.openingPrayer) lines.push(`🎙️ *Abertura / Credenciamento:* ${session.openingPrayer}`);

  session.sections.forEach((sec, idx) => {
    lines.push('');
    const badge = getSectionEmoji(idx, sec.accentColor);
    lines.push(`${badge} *${sec.label.toUpperCase()}*`);

    if (idx === 2 && session.middleCue) {
      lines.push(`🎵 _${session.middleCue}_`);
    }

    for (const slot of sec.slots) {
      const meta = (slot.meta || {}) as Record<string, any>;
      const dur = meta.durationMinutes ? ` (${meta.durationMinutes} min)` : '';
      const primary = meta.assignedTo || slot.value || 'A definir';
      const assistant = meta.assistantTo ? `  🤝 _${meta.assistantTo}_` : '';
      const ready = getReadinessBadge(meta.readinessState, meta.confirmed);

      lines.push(`• *${slot.label}*${dur}${ready}`);
      lines.push(`  └ 👤 ${primary}${assistant}`);
    }
  });

  if (session.closingCue || session.closingPrayer) {
    lines.push('');
    if (session.closingCue) lines.push(`🎵 *${session.closingCue}*`);
    if (session.closingPrayer) lines.push(`🎙️ *Encerramento / Síntese:* ${session.closingPrayer}`);
  }

  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');
  lines.push('⚡ _Organizado via Sekundo — Confirme seu preparo no app!_');

  return lines.join('\n');
}

/**
 * Mode 2: Formats a filtered WhatsApp digest for a specific operational group
 * (e.g. "Grupo 1", "Grupo 2", "Grupo 3"), highlighting only members of that group
 * and any territories currently held by that group.
 */
export function formatGroupFilterWhatsApp(
  session: StructuredProgramSession,
  groupTag: string,
  directory: ParticipantProfile[] = [],
  territoryEntries: FlatSkeletonEntry[] = []
): string {
  const lines: string[] = [];
  const headerParts = session.label.split('|').map((s) => s.trim());
  const dateTitle = headerParts[0] || session.label;

  lines.push(`👥 *DESTAQUES DO ${groupTag.toUpperCase()} — ${dateTitle.toUpperCase()}*`);
  if (session.sessionTheme) lines.push(`📖 *Módulo:* ${session.sessionTheme}`);
  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');

  const isInGroup = (personName?: string, explicitGroup?: string): boolean => {
    if (!personName) return false;
    if (explicitGroup && explicitGroup.toLowerCase() === groupTag.toLowerCase()) return true;
    const prof = findParticipantProfile(personName, directory);
    return Boolean(prof && prof.groupTag.toLowerCase() === groupTag.toLowerCase());
  };

  let matchCount = 0;

  // Check session-level roles
  if (isInGroup(session.chairPerson)) {
    matchCount++;
    lines.push(`🎙️ *Presidente da Sessão:* ${session.chairPerson}`);
  }
  if (isInGroup(session.openingPrayer)) {
    matchCount++;
    lines.push(`🎙️ *Abertura / Credenciamento:* ${session.openingPrayer}`);
  }

  for (const sec of session.sections) {
    for (const slot of sec.slots) {
      const meta = (slot.meta || {}) as Record<string, any>;
      const primary = meta.assignedTo || slot.value || '';
      const assistant = meta.assistantTo || '';
      const primaryMatch = isInGroup(primary, meta.groupTag);
      const assistantMatch = isInGroup(assistant, meta.assistantGroupTag);

      if (primaryMatch || assistantMatch) {
        matchCount++;
        const dur = meta.durationMinutes ? ` (${meta.durationMinutes} min)` : '';
        lines.push(`✅ *${slot.label}*${dur}`);
        if (primaryMatch && assistantMatch) {
          lines.push(`   👤 *${primary}* & 🤝 *${assistant}*`);
        } else if (primaryMatch) {
          const partnerNote = assistant ? ` (Com: ${assistant})` : '';
          lines.push(`   👤 *${primary}* — Titular${partnerNote}`);
        } else {
          lines.push(`   🤝 *${assistant}* — Ajudante (Titular: ${primary})`);
        }
      }
    }
  }

  if (isInGroup(session.closingPrayer)) {
    matchCount++;
    lines.push(`🎙️ *Encerramento / Síntese:* ${session.closingPrayer}`);
  }

  if (matchCount === 0) {
    lines.push(`ℹ️ _Nenhuma parte listada para membros do ${groupTag} nesta semana._`);
  }

  // Check active territories held by members of this group
  const activeGroupTerritories: { code: string; locality: string; holder: string; since: string }[] = [];
  for (const t of territoryEntries) {
    const tMeta = (t.meta || {}) as Record<string, any>;
    const history = (tMeta.assignmentHistory || []) as Array<{
      assignedTo: string;
      assignedAt: string;
      completedAt?: string;
    }>;
    // Active = last cycle without completedAt, or workerName with worked === 0
    const openCycle = history.find((c) => c.assignedTo && !c.completedAt);
    const holder = openCycle?.assignedTo || (tMeta.worked === 0 ? tMeta.workerName : undefined);
    if (holder && isInGroup(holder)) {
      activeGroupTerritories.push({
        code: tMeta.territoryNumber || tMeta.territory_number || t.key,
        locality: tMeta.locality || t.label,
        holder,
        since: openCycle?.assignedAt || tMeta.assignedAt || '-',
      });
    }
  }

  if (activeGroupTerritories.length > 0) {
    lines.push('');
    lines.push(`🗺️ *Territórios em Campo (${groupTag}):*`);
    for (const gt of activeGroupTerritories) {
      lines.push(`• *${gt.code}* (${gt.locality}) — 👤 ${gt.holder} _[desde ${gt.since}]_`);
    }
  }

  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');
  lines.push(`💪 _Bom preparo a todos do ${groupTag}!_`);

  return lines.join('\n');
}

function renderAssistantTemplate(
  tpl: string,
  vars: Record<string, string>
): string {
  return String(tpl || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k) => vars[k] ?? '');
}

/**
 * Mode 3: Formats a personalized 1-tap commitment card
 * for an individual participant. When `assistantConfig?.enabled` is true,
 * greets the recipient with the neutral Sekundo assistant greeting (or user-customized persona).
 */
export function formatIndividualCommitmentWhatsApp(
  slot: FlatSkeletonEntry,
  session?: StructuredProgramSession,
  targetRole: 'primary' | 'assistant' = 'primary',
  assistantConfig?: Partial<WhatsAppAssistantConfig>
): string {
  const meta = (slot.meta || {}) as Record<string, any>;
  const primary = meta.assignedTo || slot.value || 'Participante';
  const assistant = meta.assistantTo || '';
  const recipient = targetRole === 'assistant' && assistant ? assistant : primary;
  const partner = targetRole === 'assistant' ? primary : assistant;
  const dateStr =
    session?.label.split('|')[0]?.trim() ||
    meta.sessionDate ||
    'Próxima Sessão';
  const dur = meta.durationMinutes ? `${meta.durationMinutes} mins.` : 'Conforme programação';
  const room = meta.room || 'Auditório Principal';

  if (assistantConfig?.enabled) {
    const assistantName = (assistantConfig.assistantName ?? DEFAULT_WHATSAPP_ASSISTANT_CONFIG.assistantName).trim() || 'Sekundo';
    const ownerName = (assistantConfig.ownerName ?? DEFAULT_WHATSAPP_ASSISTANT_CONFIG.ownerName).trim();
    const introTpl =
      assistantConfig.introTemplate?.trim() ||
      resolveDefaultAssistantIntro(assistantName, ownerName);
    const closingTpl =
      assistantConfig.closingNote?.trim() ||
      resolveDefaultAssistantClosing(ownerName);
    const vars = {
      recipient,
      assistantName,
      ownerName,
      date: dateStr,
    };
    const introLine = renderAssistantTemplate(introTpl, vars);
    const closingLine = closingTpl ? renderAssistantTemplate(closingTpl, vars) : '';
    const roleTag = targetRole === 'assistant' ? 'Par / Ajudante' : 'Titular';

    const lines = [
      introLine,
      '',
      `📅 *Semana / Data:* ${dateStr}`,
      `📌 *Designação:* ${slot.label}`,
      `🎯 *Papel:* ${roleTag}`,
      `⏱️ *Tempo:* ${dur}`,
    ];
    if (partner) {
      lines.push(`🤝 *Parceiro(a):* ${partner}`);
    }
    lines.push(`🏛️ *Local:* ${room}`);
    if (session?.unitName) {
      lines.push(`📍 *Unidade:* ${session.unitName}`);
    }
    if (closingLine) {
      lines.push('', closingLine);
    }
    return lines.join('\n');
  }

  const lines = [
    '🎯 *LEMBRETE DE COMPROMISSO — SEKUNDO*',
    '━━━━━━━━━━━━━━━━━━━━━━━━',
    `Olá, *${recipient}*! 👋`,
    '',
    `Aqui está o resumo da sua designação para a semana de *${dateStr}*:`,
    '',
    `📌 *Parte:* ${slot.label}`,
    `⏱️ *Tempo:* ${dur}`,
  ];

  if (partner) {
    lines.push(`🤝 *Parceiro(a):* ${partner}`);
  }
  lines.push(`🏛️ *Local:* ${room}`);
  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');
  if (partner) {
    lines.push(`💡 _Dica: Que tal mandar uma mensagem para ${partner} hoje para combinarem o cenário?_`);
  } else {
    lines.push('✨ _Bom preparo! Você pode usar o cronômetro de ensaio no app Sekundo._');
  }

  return lines.join('\n');
}

/**
 * Formats a consolidated assistant-persona WhatsApp message for a recipient
 * containing one or multiple assignments in the same week.
 */
export function formatSherlockAssignmentWhatsApp(params: {
  recipientName: string;
  dateLabel: string;
  unitName?: string;
  assignments: WeeklyDispatchAssignmentDetail[];
  assistantConfig?: Partial<WhatsAppAssistantConfig>;
}): string {
  const cfg: WhatsAppAssistantConfig = {
    ...DEFAULT_WHATSAPP_ASSISTANT_CONFIG,
    ...(params.assistantConfig || {}),
  };
  const assistantName = cfg.assistantName.trim() || 'Sekundo';
  const ownerName = cfg.ownerName.trim();
  const vars = {
    recipient: params.recipientName,
    assistantName,
    ownerName,
    date: params.dateLabel,
  };
  const introLine = cfg.enabled
    ? renderAssistantTemplate(
        cfg.introTemplate?.trim() || resolveDefaultAssistantIntro(assistantName, ownerName),
        vars
      )
    : `Olá, *${params.recipientName}*! 👋 Segue sua designação para a semana de *${params.dateLabel}*:`;

  const lines: string[] = [introLine, '', `📅 *Semana:* ${params.dateLabel}`];
  if (params.unitName) {
    lines.push(`🏛️ *Unidade:* ${params.unitName}`);
  }
  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');

  params.assignments.forEach((a, idx) => {
    const prefix = params.assignments.length > 1 ? `${idx + 1}. ` : '';
    const dur = a.durationMinutes ? ` (${a.durationMinutes} min)` : '';
    lines.push(`📌 ${prefix}*${a.partTitle}*${dur}`);
    lines.push(`   🎯 *Função:* ${a.roleLabel}`);
    if (a.partnerName) {
      lines.push(`   🤝 *Parceiro(a):* ${a.partnerName}`);
    }
    if (a.room) {
      lines.push(`   📍 *Local:* ${a.room}`);
    }
    if (idx < params.assignments.length - 1) {
      lines.push('');
    }
  });

  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');
  const closingTpl =
    cfg.closingNote?.trim() || resolveDefaultAssistantClosing(ownerName);
  const closing = closingTpl ? renderAssistantTemplate(closingTpl, vars) : '';
  if (closing) {
    lines.push(closing);
  }
  return lines.join('\n');
}

/**
 * Builds the complete weekly WhatsApp dispatch queue for a session, automatically
 * matching every scheduled participant against `directory` to resolve their saved
 * WhatsApp number (`phone`), consolidating multiple roles per person, and generating
 * direct 1-click `https://wa.me/<phone>?text=...` URLs + structured Sherlock payloads.
 */
export function buildWeeklyWhatsAppDispatchQueue(
  session: StructuredProgramSession,
  directory: ParticipantProfile[] = [],
  assistantConfig?: Partial<WhatsAppAssistantConfig>
): WeeklyWhatsAppDispatchItem[] {
  const cfg: WhatsAppAssistantConfig = {
    ...DEFAULT_WHATSAPP_ASSISTANT_CONFIG,
    ...(assistantConfig || {}),
  };
  const cc = cfg.defaultCountryCode || '55';
  const dateLabel = session.label.split('|')[0]?.trim() || session.sessionDate || session.label;

  const grouped = new Map<
    string,
    {
      recipientName: string;
      profile?: ParticipantProfile;
      assignments: WeeklyDispatchAssignmentDetail[];
    }
  >();

  const pushRole = (rawName: string | undefined, detail: WeeklyDispatchAssignmentDetail) => {
    const cleanName = String(rawName || '').trim();
    if (!cleanName || /^a\s*(designar|definir)$/i.test(cleanName) || cleanName === '—' || cleanName === '-') {
      return;
    }
    const norm = normalizePersonKey(cleanName);
    if (!norm) return;
    const profile = findParticipantProfile(cleanName, directory);
    const key = profile?.id || norm;
    let bucket = grouped.get(key);
    if (!bucket) {
      bucket = {
        recipientName: profile?.name || cleanName,
        profile,
        assignments: [],
      };
      grouped.set(key, bucket);
    }
    bucket.assignments.push(detail);
  };

  // Avoid duplicating Presidente when weekend sessions already model Presidente as an explicit slot
  const hasExplicitChairSlot = session.sections.some((sec) =>
    sec.slots.some((sl) => {
      const normTitle = normalizePersonKey(sl.label);
      const assignee = String((sl.meta as Record<string, any> | undefined)?.assignedTo || sl.value || '').trim();
      return (
        (normTitle.includes('presidente') || normTitle.includes('chairman')) &&
        Boolean(session.chairPerson) &&
        normalizePersonKey(assignee) === normalizePersonKey(session.chairPerson)
      );
    })
  );

  if (session.chairPerson && !hasExplicitChairSlot) {
    pushRole(session.chairPerson, {
      slotKey: `${session.key}-chair`,
      role: 'chair',
      roleLabel:
        session.sessionTrack === 'weekend'
          ? 'Presidente da Reunião (Fim de Semana)'
          : 'Presidente / Coordenação da Sessão',
      partTitle:
        session.sessionTrack === 'weekend'
          ? 'Presidente da Reunião (Fim de Semana)'
          : 'Presidência da Sessão',
      room: 'Auditório Principal',
      dateLabel,
    });
  }
  if (session.openingPrayer) {
    pushRole(session.openingPrayer, {
      slotKey: `${session.key}-open`,
      role: 'opening',
      roleLabel: 'Abertura',
      partTitle: 'Abertura da Sessão',
      room: 'Auditório Principal',
      dateLabel,
    });
  }

  for (const sec of session.sections) {
    for (const slot of sec.slots) {
      const meta = (slot.meta || {}) as Record<string, any>;
      const primary = String(meta.assignedTo || slot.value || '').trim();
      const assistant = String(meta.assistantTo || '').trim();
      const dur = typeof meta.durationMinutes === 'number' ? meta.durationMinutes : undefined;
      const room = String(meta.room || 'Auditório Principal').trim();

      if (primary) {
        pushRole(primary, {
          slotKey: slot.key,
          role: 'primary',
          roleLabel: 'Titular',
          partTitle: slot.label,
          sectionLabel: sec.label,
          durationMinutes: dur,
          partnerName: assistant || undefined,
          room,
          dateLabel,
        });
      }
      if (assistant) {
        pushRole(assistant, {
          slotKey: `${slot.key}-assistant`,
          role: 'assistant',
          roleLabel: 'Par / Ajudante',
          partTitle: slot.label,
          sectionLabel: sec.label,
          durationMinutes: dur,
          partnerName: primary || undefined,
          room,
          dateLabel,
        });
      }
    }
  }

  if (session.closingPrayer) {
    pushRole(session.closingPrayer, {
      slotKey: `${session.key}-close`,
      role: 'closing',
      roleLabel: 'Encerramento',
      partTitle: 'Encerramento / Síntese Final',
      room: 'Auditório Principal',
      dateLabel,
    });
  }

  const queue: WeeklyWhatsAppDispatchItem[] = [];
  let idx = 0;
  for (const bucket of grouped.values()) {
    idx++;
    const phoneRaw = bucket.profile?.phone || '';
    const phoneE164 = normalizeWhatsAppPhone(phoneRaw, cc);
    const phoneDisplay = formatWhatsAppPhoneDisplay(phoneRaw, cc);
    const message = formatSherlockAssignmentWhatsApp({
      recipientName: bucket.recipientName,
      dateLabel,
      unitName: session.unitName,
      assignments: bucket.assignments,
      assistantConfig: cfg,
    });
    const whatsappUrl = buildWhatsAppUrl(message, phoneE164 || undefined);

    queue.push({
      id: `dispatch_${idx}_${bucket.profile?.id || idx}`,
      participantId: bucket.profile?.id,
      recipientName: bucket.recipientName,
      groupTag: bucket.profile?.groupTag,
      phoneRaw,
      phoneE164,
      phoneDisplay,
      hasValidPhone: phoneE164.length >= 10,
      assignments: bucket.assignments,
      message,
      whatsappUrl,
      sherlockPayload: {
        to: phoneE164 ? `+${phoneE164}` : '',
        recipient: bucket.recipientName,
        assistantName: cfg.assistantName,
        ownerName: cfg.ownerName,
        sessionDate: session.sessionDate || dateLabel,
        assignmentCount: bucket.assignments.length,
        message,
      },
    });
  }

  return queue;
}

/**
 * Serializes a weekly dispatch queue into a deterministic JSON batch payload
 * ready to be ingested by external WhatsApp AI assistants such as Sherlock.
 */
export function formatSherlockBatchJson(
  queue: WeeklyWhatsAppDispatchItem[],
  session: StructuredProgramSession,
  assistantConfig?: Partial<WhatsAppAssistantConfig>
): string {
  const cfg = { ...DEFAULT_WHATSAPP_ASSISTANT_CONFIG, ...(assistantConfig || {}) };
  return JSON.stringify(
    {
      schema: 'sekundo-whatsapp-dispatch-v1',
      assistantName: cfg.assistantName,
      ownerName: cfg.ownerName,
      sessionLabel: session.label,
      sessionDate: session.sessionDate || '',
      generatedAt: new Date().toISOString(),
      totalRecipients: queue.length,
      readyWithPhoneCount: queue.filter((q) => q.hasValidPhone).length,
      missingPhoneRecipients: queue.filter((q) => !q.hasValidPhone).map((q) => q.recipientName),
      dispatches: queue.map((q) => ({
        recipient: q.recipientName,
        participantId: q.participantId || null,
        groupTag: q.groupTag || null,
        phoneE164: q.phoneE164 || null,
        phoneInternational: q.phoneE164 ? `+${q.phoneE164}` : null,
        hasValidPhone: q.hasValidPhone,
        whatsappUrl: q.whatsappUrl,
        assignments: q.assignments.map((a) => ({
          partTitle: a.partTitle,
          role: a.roleLabel,
          partner: a.partnerName || null,
          durationMinutes: a.durationMinutes || null,
          room: a.room || null,
        })),
        message: q.message,
      })),
    },
    null,
    2
  );
}

/**
 * Formats a friendly 1-tap peer-to-peer message for an assignee to align with their partner ("Combinar com Meu Par").
 */
export function formatPartnerSyncWhatsAppMessage(
  slot: FlatSkeletonEntry,
  sessionDateLabel: string,
  senderName?: string
): string {
  const meta = (slot.meta || {}) as Record<string, any>;
  const primary = meta.assignedTo || slot.value || '';
  const assistant = meta.assistantTo || '';
  const normSender = normalizePersonKey(senderName);
  const isSenderAssistant =
    normSender && normalizePersonKey(assistant).includes(normSender);

  const partnerName = isSenderAssistant ? primary : assistant || primary;
  const dur = meta.durationMinutes ? ` (${meta.durationMinutes} min)` : '';

  return [
    `Olá, *${partnerName}*! Tudo bem? 👋`,
    '',
    `Temos juntos a designação *${slot.label}*${dur} na semana de *${sessionDateLabel}*.`,
    'Como você prefere que a gente combine o nosso cenário e faça um ensaio rápido no tempo? 🤝⏱️',
  ].join('\n');
}

/**
 * Mode 4: Formats a compact "Hoje / Ao Vivo" timeline with estimated clock times
 * calculated from `startTimeHHMM` (default "19:30").
 */
export function formatLivePocketScheduleWhatsApp(
  session: StructuredProgramSession,
  startTimeHHMM = '19:30'
): string {
  const [startH, startM] = startTimeHHMM.split(':').map((n) => parseInt(n, 10) || 0);
  let cursorMinutes = startH * 60 + startM;

  const fmtTime = (mins: number) => {
    const h = Math.floor((mins / 60) % 24);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const lines: string[] = [
    `⏱️ *CRONOGRAMA AO VIVO — ${session.label.split('|')[0]?.trim()}*`,
    `🚀 *Início:* ${fmtTime(cursorMinutes)}  |  👤 *Pres.:* ${session.chairPerson || '-'}`,
    '━━━━━━━━━━━━━━━━━━━━━━━━',
  ];

  // Opening cue + opening comments (~6 min)
  lines.push(`\`${fmtTime(cursorMinutes)}\` 🎵 ${session.openingCue || 'Abertura'} + 🎙️ ${session.openingPrayer || '-'}`);
  cursorMinutes += 6;

  session.sections.forEach((sec, idx) => {
    if (idx === 2 && session.middleCue) {
      lines.push(`\`${fmtTime(cursorMinutes)}\` 🎵 _${session.middleCue}_`);
      cursorMinutes += 4;
    }
    for (const slot of sec.slots) {
      const meta = (slot.meta || {}) as Record<string, any>;
      const dur = Number(meta.durationMinutes) || 5;
      const primary = meta.assignedTo || slot.value || '-';
      const assistant = meta.assistantTo ? ` / ${meta.assistantTo}` : '';
      lines.push(`\`${fmtTime(cursorMinutes)}\` *${slot.label}* (${dur}m) — ${primary}${assistant}`);
      cursorMinutes += dur + 1; // +1 min transition/counsel buffer
    }
  });

  lines.push(`\`${fmtTime(cursorMinutes)}\` 🎵 ${session.closingCue || 'Encerramento'} + 🎙️ ${session.closingPrayer || '-'}`);
  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');

  return lines.join('\n');
}

/**
 * Mode 5: Formats a Territory Assignment Card for WhatsApp dispatch.
 */
export function formatTerritoryAssignmentWhatsApp(territoryEntry: FlatSkeletonEntry): string {
  const meta = (territoryEntry.meta || {}) as Record<string, any>;
  const code = meta.territoryNumber || meta.territory_number || territoryEntry.key;
  const locality = meta.locality || territoryEntry.label;
  const history = (meta.assignmentHistory || []) as Array<{
    assignedTo: string;
    assignedAt: string;
    completedAt?: string;
  }>;
  const latest = history[history.length - 1];
  const holder = latest?.assignedTo || meta.workerName || territoryEntry.value || 'A designar';
  const assignedDate = latest?.assignedAt || meta.assignedAt || '-';
  const status = latest && !latest.completedAt ? '🟢 Em campo' : '✅ Concluído';

  return [
    `🗺️ *DESIGNAÇÃO DE TERRITÓRIO — ${code}*`,
    '━━━━━━━━━━━━━━━━━━━━━━━━',
    `📍 *Localidade:* ${locality}`,
    `👤 *Designado para:* ${holder}`,
    `📅 *Data da designação:* ${assignedDate}`,
    `📊 *Status atual:* ${status}`,
    meta.lastCompletedBeforeYear ? `🕒 *Última conclusão prévia:* ${meta.lastCompletedBeforeYear}` : '',
    '━━━━━━━━━━━━━━━━━━━━━━━━',
    '📱 _Abra o Modo Operador de Campo no Sekundo para marcar as quadras com 1 toque!_',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Builds an emoji-safe `https://api.whatsapp.com/send` URL for instant WhatsApp sharing.
 * Uses `api.whatsapp.com/send` directly (instead of `wa.me`) because Meta's `wa.me` HTTP 302
 * redirector corrupts 4-byte UTF-8 emojis (e.g. 👋, 📅, 🎙️) into replacement chars (`%EF%BF%BD` / ``).
 * Automatically normalizes Brazilian/international numbers to E.164 digits and Unicode to NFC.
 */
export function buildWhatsAppUrl(
  message: string,
  phone?: string,
  defaultCountryCode: string = '55'
): string {
  const cleanPhone = normalizeWhatsAppPhone(phone, defaultCountryCode);
  const encoded = encodeURIComponent((message || '').normalize('NFC'));
  return cleanPhone
    ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encoded}`
    : `https://api.whatsapp.com/send?text=${encoded}`;
}

/**
 * Generates an RFC 5545 `.ics` calendar file payload with T-48h preparation reminder
 * and T-2h event reminder so participants never forget their commitment.
 */
export function generateCommitmentICS(
  slot: FlatSkeletonEntry,
  session?: StructuredProgramSession
): string {
  const meta = (slot.meta || {}) as Record<string, any>;
  const isoDate = (session?.sessionDate || meta.sessionDate || '2026-10-09').replace(/-/g, '');
  const primary = meta.assignedTo || slot.value || 'Participante';
  const assistant = meta.assistantTo ? ` (Par: ${meta.assistantTo})` : '';
  const durMin = Number(meta.durationMinutes) || 10;

  const dtStart = `${isoDate}T193000`;
  const dtEnd = `${isoDate}T211500`;
  const summary = `Compromisso Sekundo: ${slot.label} (${durMin} min)`;
  const description = `Titular: ${primary}${assistant}\\nUnidade: ${session?.unitName || 'Sekundo'}`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sekundo//Agnostic Temporal Engine//PT',
    'BEGIN:VEVENT',
    `UID:sekundo-${slot.key}-${isoDate}@sekundo.local`,
    `DTSTAMP:${isoDate}T120000Z`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT48H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Preparar e ensaiar seu compromisso no Sekundo (faltam 2 dias)',
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Compromisso hoje às 19:30',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
