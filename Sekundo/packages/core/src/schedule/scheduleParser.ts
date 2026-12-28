/**
 * Sekundo — Agnostic Structural Schedule Parser
 *
 * Parses raw text extracted from tabular/sectioned schedule documents (PDF OCR,
 * copied text, or structured notes) into a canonical Sekundo `FlatSkeletonEntry[]`
 * AST without embedding religious or domain-specific assumptions.
 *
 * Recognizes universal structural patterns:
 * 1. Session Date + Theme headers (e.g., "9 de outubro de 2026 | MÓDULO 40, 41")
 * 2. Session-level cues & roles (Chairperson/Presidente, Opening/Closing cues & roles)
 * 3. Thematic section banners (uppercase headers) mapped to data-driven accent colors
 * 4. Numbered timed slots ("1. Title (10 mins.)") with single or paired ("A / B") assignees
 *
 * Skills: agency-universal-document-compiler, agency-pdf-engine-architect
 */

import type { FlatSkeletonEntry } from '../skeleton/types';
import type { ParticipantProfile } from '../roster/participantDirectory';
import { enrichRegistryWithDirectory } from '../roster/participantDirectory';

export interface ScheduleParseOptions {
  unitName?: string;
  directory?: ParticipantProfile[];
  sectionColorPalette?: string[];
  /** Starting session key index (default 1 -> '01', '02', ...). Useful when appending new sessions. */
  startIndex?: number;
}

export interface GenerateWeeklySessionsOptions {
  track: 'midweek' | 'weekend';
  /** ISO date YYYY-MM-DD of the first session */
  startIsoDate: string;
  /** Number of consecutive weeks to generate (1..12, default 4) */
  weeksCount?: number;
  /** Default time label (e.g. '20:00' midweek, '10:00' weekend) */
  startTime?: string;
  unitName?: string;
  /** Next root numeric session key (default 1) */
  startIndex?: number;
  /** Include Public Talk / Watchtower Conductor slots in weekend template (default true for speaker, false for fixed conductor) */
  includePublicTalkSlot?: boolean;
  includeConductorSlot?: boolean;
}

const DEFAULT_SECTION_PALETTE = [
  '#3D5B65', // Slate Teal (Block 1 default)
  '#9A7420', // Warm Ochre Gold (Block 2 default)
  '#80241E', // Deep Burgundy (Block 3 default)
  '#1E40AF', // Royal Blue (Block 4 fallback)
];

const PT_ES_MONTHS: Record<string, string> = {
  janeiro: '01', enero: '01',
  fevereiro: '02', febrero: '02',
  marco: '03', março: '03', marzo: '03',
  abril: '04',
  maio: '05', mayo: '05',
  junho: '06', junio: '06',
  julho: '07', julio: '07',
  agosto: '08',
  setembro: '09', septiembre: '09',
  outubro: '10', octubre: '10',
  novembro: '11', noviembre: '11',
  dezembro: '12', diciembre: '12',
};

/**
 * Parses a localized date string like "9 de outubro de 2026" into ISO "2026-10-09".
 */
export function parseLocalizedDateToISO(dateLabel: string): string | undefined {
  const m = dateLabel.match(/(\d{1,2})\s+de\s+([a-zA-Zçãõáéíóú]+)\s+de\s+(\d{4})/i);
  if (!m) return undefined;
  const day = m[1].padStart(2, '0');
  const monthKey = m[2].toLowerCase();
  const month = PT_ES_MONTHS[monthKey] || '01';
  const year = m[3];
  return `${year}-${month}-${day}`;
}

/**
 * Splits a raw assignee string ("Participante 01 / Participante 02")
 * into primary (`assignedTo`) and optional partner (`assistantTo`).
 */
export function splitPairedAssignees(rawAssignee: string): {
  assignedTo: string;
  assistantTo?: string;
} {
  const clean = (rawAssignee || '').trim();
  if (!clean.includes('/')) {
    return { assignedTo: clean };
  }
  const [first, ...rest] = clean.split('/').map((s) => s.trim()).filter(Boolean);
  return {
    assignedTo: first || '',
    assistantTo: rest.length > 0 ? rest.join(' / ') : undefined,
  };
}

/**
 * Parses raw schedule text into an agnostic FlatSkeletonEntry[] hierarchy:
 * - Depth 1 (`01`, `02`, ...): Session / Week Header
 * - Depth 2 (`01-01`, `01-02`, ...): Thematic Section Header
 * - Depth 3 (`01-01-01`, ...): Individual or Paired Program Slot
 */
export function parseProgramScheduleText(
  rawText: string,
  options: ScheduleParseOptions = {}
): FlatSkeletonEntry[] {
  const normalizedLines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/[\u00A0\t ]+/g, ' ').trim())
    .filter((l) => l.length > 0);

  // Auto-detect Weekend (Plenary) schedule exports (e.g. "Reunião do fim de semana" / "Leitor de A Sentinela")
  const hasTimedMidweekParts = normalizedLines.some((line) => {
    if (!/^\d+\. /.test(line)) return false;
    const openIdx = line.indexOf('(');
    if (openIdx < 0) return false;
    return /^\(\d{1,3} ?mins?\.?\)/i.test(line.slice(openIdx));
  });
  const hasWeekendMarkers = normalizedLines.some((line) =>
    /reuni[aã]o do fim de semana|reuni[oó]n de fin de semana|leitor de a sentinela|lector de la atalaya|weekend meeting/i.test(
      line
    )
  );
  if (hasWeekendMarkers && !hasTimedMidweekParts) {
    return parseWeekendScheduleText(rawText, options);
  }

  const palette = options.sectionColorPalette || DEFAULT_SECTION_PALETTE;
  const lines = normalizedLines;

  const entries: FlatSkeletonEntry[] = [];
  let detectedUnitName = options.unitName || '';

  let sessionIndex = Math.max(0, (options.startIndex ?? 1) - 1);
  let sectionIndex = 0;
  let slotIndex = 0;
  let currentSessionEntry: FlatSkeletonEntry | null = null;

  const pad2 = (n: number) => String(n).padStart(2, '0');

  // Regex for session header: e.g. "9 de outubro de 2026 | MÓDULO 01"
  const sessionHeaderRegex = /^(\d{1,2}\s+de\s+[a-zA-Zçãõáéíóú]+\s+de\s+\d{4})\s*\|\s*(.+)$/i;
  // Regex for timed part: e.g. "1. Análise de Cenário (10 mins.) Participante 01"
  const numberedPartRegex = /^(\d+)\.\s+(.+?)\s*\((\d+)\s*mins?\.?\)\s*(.*)$/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Skip timestamps like "14/10/2026, 18:31:56"
    if (/^\d{2}\/\d{2}\/\d{4},\s*\d{2}:\d{2}/.test(line)) continue;

    // Detect unit header line if present
    if (!detectedUnitName && line.includes(' - ') && /reuni[aã]o/i.test(line)) {
      detectedUnitName = line.replace(/reuni[aã]o.*$/i, '').trim();
      continue;
    }

    // 1. Check Session Header (note: sometimes theme wraps onto next line if short)
    const sessionMatch = line.match(sessionHeaderRegex);
    if (sessionMatch) {
      sessionIndex++;
      sectionIndex = 0;
      slotIndex = 0;

      const rawDateLabel = sessionMatch[1].trim();
      let restAfterPipe = sessionMatch[2].trim();
      let chairPerson = '';

      // Extract "Presidente <Name>" if on the same line
      const presMatch = restAfterPipe.match(/^(.*?)\s+Presidente\s+(.+)$/i);
      if (presMatch) {
        restAfterPipe = presMatch[1].trim();
        chairPerson = presMatch[2].trim();
      } else if (i + 1 < lines.length && /^[\d,\s-]+$/.test(lines[i + 1])) {
        // Multi-line range
        restAfterPipe = `${restAfterPipe} ${lines[i + 1].trim()}`;
        i++;
        if (i + 1 < lines.length && /^Presidente\s+/i.test(lines[i + 1])) {
          chairPerson = lines[i + 1].replace(/^Presidente\s+/i, '').trim();
          i++;
        }
      }

      const sessionKey = pad2(sessionIndex);
      const isoDate = parseLocalizedDateToISO(rawDateLabel);

      const sessionEntry: FlatSkeletonEntry = {
        key: sessionKey,
        type: 'header',
        label: `${rawDateLabel} | ${restAfterPipe}`,
        value: chairPerson,
        email: '',
        meta: {
          sessionDate: isoDate || rawDateLabel,
          sessionTheme: restAfterPipe,
          unitName: detectedUnitName || undefined,
          chairPerson: chairPerson || undefined,
        },
      };
      currentSessionEntry = sessionEntry;
      entries.push(sessionEntry);
      continue;
    }

    if (!currentSessionEntry) continue;
    const sessionMeta = currentSessionEntry.meta as Record<string, any>;

    // Check standalone "Presidente <Name>"
    if (/^Presidente\s+/i.test(line)) {
      const chair = line.replace(/^Presidente\s+/i, '').trim();
      sessionMeta.chairPerson = chair;
      currentSessionEntry.value = chair;
      continue;
    }

    // Check Opening/Closing Cue + Role line (supports agnostic "Vinheta" / "Intervalo Técnico")
    if (/^(?:Vinheta|Intervalo\s+T[eé]cnico|Tema\s+Musical)\s+\d+/i.test(line)) {
      const pipeSplit = line.match(
        /^((?:Vinheta|Intervalo\s+T[eé]cnico|Tema\s+Musical)\s+\d+[^|]*?)\|\s*(?:Credenciamento|S[ií]ntese\s+Final|Abertura|Encerramento)\s*[:|-]?\s*(.+)$/i
      );
      if (pipeSplit) {
        const cueText = pipeSplit[1].trim();
        const rolePerson = pipeSplit[2].trim();
        if (sectionIndex === 0) {
          sessionMeta.openingCue = cueText;
          sessionMeta.openingPrayer = rolePerson;
        } else {
          sessionMeta.closingCue = cueText;
          sessionMeta.closingPrayer = rolePerson;
        }
      } else {
        // Middle transition cue (inside section 3)
        sessionMeta.middleCue = line.trim();
      }
      continue;
    }

    // Check Uppercase Section Headers
    if (
      line === line.toUpperCase() &&
      line.length >= 8 &&
      !/^\d+\./.test(line) &&
      !line.startsWith('COMENT')
    ) {
      sectionIndex++;
      slotIndex = 0;
      const sectionKey = `${currentSessionEntry.key}-${pad2(sectionIndex)}`;
      const accentColor = palette[(sectionIndex - 1) % palette.length];
      entries.push({
        key: sectionKey,
        type: 'header',
        label: line,
        value: '',
        email: '',
        meta: {
          accentColor,
          sectionIndex,
        },
      });
      continue;
    }

    // Check Numbered Timed Part (handles 1-line or 2-line wrapped mins.)
    let effectiveLine = line;
    if (/^\d+\.\s+/.test(line) && !/\(\d+\s*mins?\.?\)/i.test(line) && i + 1 < lines.length) {
      effectiveLine = `${line} ${lines[i + 1]}`;
      i++;
    }

    const partMatch = effectiveLine.match(numberedPartRegex);
    if (partMatch) {
      if (sectionIndex === 0) {
        sectionIndex = 1;
        entries.push({
          key: `${currentSessionEntry.key}-01`,
          type: 'header',
          label: 'SEÇÃO PRINCIPAL',
          value: '',
          email: '',
          meta: { accentColor: palette[0], sectionIndex: 1 },
        });
      }

      slotIndex++;
      const partNum = parseInt(partMatch[1], 10);
      const partTitle = partMatch[2].trim();
      const durationMinutes = parseInt(partMatch[3], 10);
      let rawAssignee = partMatch[4].trim();

      if (
        !rawAssignee &&
        i + 1 < lines.length &&
        !/^\d+\./.test(lines[i + 1]) &&
        !/^(?:Vinheta|Intervalo)/i.test(lines[i + 1])
      ) {
        rawAssignee = lines[i + 1].trim();
        i++;
      }

      const { assignedTo, assistantTo } = splitPairedAssignees(rawAssignee);
      const slotKey = `${currentSessionEntry.key}-${pad2(sectionIndex)}-${pad2(slotIndex)}`;

      entries.push({
        key: slotKey,
        type: 'slot',
        label: `${partNum}. ${partTitle}`,
        value: assignedTo,
        email: '',
        meta: {
          partNumber: partNum,
          assignedTo,
          assistantTo,
          durationMinutes,
          plannedDurationSec: durationMinutes * 60,
          room: 'Auditório Principal',
          confirmed: false,
          readinessState: 'pending',
          sessionDate: sessionMeta.sessionDate,
          sessionTheme: sessionMeta.sessionTheme,
        },
      });
    }
  }

  if (options.directory && options.directory.length > 0) {
    return enrichRegistryWithDirectory(entries, options.directory);
  }

  return entries;
}

const PT_MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

function formatIsoDateToPtLong(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const day = parseInt(m[3], 10);
  const monthIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
  return `${day} de ${PT_MONTH_NAMES[monthIdx]} de ${m[1]}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Parses raw Weekend (Plenary) schedule text — such as PDF/text exports with
 * date + time headers (`6 de dezembro de 2026 | 10:00`), `Presidente <Name>`,
 * `Leitor de A Sentinela <Name>`, quoted public talks, speakers, song cues,
 * and special events (`Assembleia de Circuito`).
 */
export function parseWeekendScheduleText(
  rawText: string,
  options: ScheduleParseOptions = {}
): FlatSkeletonEntry[] {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/[\u00A0\t ]+/g, ' ').trim())
    .filter((l) => l.length > 0);

  const entries: FlatSkeletonEntry[] = [];
  let detectedUnitName = options.unitName || '';
  let sessionIndex = Math.max(0, (options.startIndex ?? 1) - 1);
  const pad2 = (n: number) => String(n).padStart(2, '0');

  const datePartRegex = /^(\d{1,2} de [a-zA-Zçãõáéíóú]{3,15} de \d{4})$/i;
  const weekendHeaderRegex =
    /(?:reuni[aã]o do fim de semana|reuni[oó]n de fin de semana|weekend meeting)/i;
  const stripRoleSeparator = (raw: string): string => {
    let s = raw.trim();
    while (s.length > 0 && (s[0] === ':' || s[0] === '|' || s[0] === '-' || s[0] === ' ')) {
      s = s.slice(1);
    }
    return s.trim();
  };

  interface WeekendDraft {
    rawDateLabel: string;
    isoDate: string;
    timeLabel: string;
    extraTitle: string;
    chairPerson: string;
    watchtowerReader: string;
    watchtowerConductor: string;
    talks: Array<{ title: string; speaker: string }>;
    songCue: string;
    specialEvent: string;
  }

  const drafts: WeekendDraft[] = [];
  let current: WeekendDraft | null = null;
  let pendingTalkTitle = '';

  const flushPendingTalk = (speaker: string) => {
    if (!current || !pendingTalkTitle) return;
    current.talks.push({ title: pendingTalkTitle, speaker: speaker.trim() });
    pendingTalkTitle = '';
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Skip export timestamps like "26/12/2026, 14:16:23"
    if (/^\d{2}\/\d{2}\/\d{4}, ?\d{2}:\d{2}/.test(line)) continue;

    // Header line with unit name (linear slice — avoids unanchored `.*$` backtracking)
    const headerMatch = weekendHeaderRegex.exec(line);
    if (headerMatch) {
      if (!detectedUnitName) {
        const before = line.slice(0, headerMatch.index).trim();
        const after = line.slice(headerMatch.index + headerMatch[0].length).trim();
        const cleaned = stripRoleSeparator(after || before);
        if (cleaned) detectedUnitName = cleaned;
      }
      continue;
    }

    // Parse date header via pipe split (strictly O(N), zero backtracking)
    const pipeParts = line.split('|').map((p) => p.trim());
    const dm = datePartRegex.exec(pipeParts[0] || '');
    if (dm) {
      if (current && pendingTalkTitle) flushPendingTalk('');
      const rawDateLabel = dm[1];
      const isoDate = parseLocalizedDateToISO(rawDateLabel) || rawDateLabel;
      const hasTime = Boolean(pipeParts[1] && /^\d{1,2}:\d{2}$/.test(pipeParts[1]));
      const timeLabel = hasTime ? pipeParts[1] : '';
      const extraTitle = (hasTime ? pipeParts.slice(2) : pipeParts.slice(1)).join(' | ').trim();
      current = {
        rawDateLabel,
        isoDate,
        timeLabel,
        extraTitle,
        chairPerson: '',
        watchtowerReader: '',
        watchtowerConductor: '',
        talks: [],
        songCue: '',
        specialEvent: '',
      };
      drafts.push(current);
      continue;
    }

    if (!current) continue;

    // Quoted talk title followed inline by "Presidente <Name>" (negated class — strictly O(N))
    const quoteAndPres = line.match(/^[""“]([^""“”]+)[""”] Presidente(?: (.*))?$/i);
    if (quoteAndPres) {
      if (pendingTalkTitle) flushPendingTalk('');
      pendingTalkTitle = quoteAndPres[1].trim();
      const presName = stripRoleSeparator(quoteAndPres[2] || '');
      if (presName) current.chairPerson = presName;
      continue;
    }

    // Standalone "Presidente <Name>"
    const presPrefix = /^Presidente(?: da Reuni[aã]o)?\b/i.exec(line);
    if (presPrefix) {
      if (pendingTalkTitle) flushPendingTalk('');
      const presName = stripRoleSeparator(line.slice(presPrefix[0].length));
      if (presName) current.chairPerson = presName;
      continue;
    }

    // Watchtower Reader (`Leitor de A Sentinela` / `Lector de La Atalaya`)
    const readerPrefix =
      /^(?:Leitor de A Sentinela|Lector de La Atalaya|Watchtower Reader|Leitor Plen[aá]ria)\b/i.exec(
        line
      );
    if (readerPrefix) {
      if (pendingTalkTitle) flushPendingTalk('');
      current.watchtowerReader = stripRoleSeparator(line.slice(readerPrefix[0].length));
      continue;
    }

    // Watchtower Conductor
    const condPrefix =
      /^(?:Condutor de A Sentinela|Conductor de La Atalaya|Estudo de A Sentinela)\b/i.exec(line);
    if (condPrefix) {
      if (pendingTalkTitle) flushPendingTalk('');
      current.watchtowerConductor = stripRoleSeparator(line.slice(condPrefix[0].length));
      continue;
    }

    // Song cue
    if (/^(?:C[aâ]ntico|Canci[oó]n|Song|Vinheta) \d+/i.test(line)) {
      if (pendingTalkTitle) flushPendingTalk('');
      current.songCue = line;
      continue;
    }

    // Assembly / Convention special event
    if (/^(?:Assembleia|Asamblea|Congresso|Congreso|Evento Especial)/i.test(line)) {
      if (pendingTalkTitle) flushPendingTalk('');
      current.specialEvent = line;
      continue;
    }

    // Quoted talk title on its own line
    const quoteOnly = line.match(/^[""“]([^""“”]+)[""”]$/);
    if (quoteOnly) {
      if (pendingTalkTitle) flushPendingTalk('');
      pendingTalkTitle = quoteOnly[1].trim();
      continue;
    }

    // If a talk title is pending, this line is its speaker (and congregation/role)
    if (pendingTalkTitle) {
      flushPendingTalk(line);
      continue;
    }
  }
  if (current && pendingTalkTitle) flushPendingTalk('');

  // Deduplicate by ISO date keeping the richer draft (e.g. if Dec & Jan exports overlap on 31/01)
  const dedupedByDate = new Map<string, WeekendDraft>();
  for (const d of drafts) {
    const existing = dedupedByDate.get(d.isoDate);
    if (!existing) {
      dedupedByDate.set(d.isoDate, d);
    } else {
      const score = (x: WeekendDraft) =>
        (x.chairPerson ? 2 : 0) +
        (x.watchtowerReader ? 2 : 0) +
        (x.specialEvent ? 3 : 0) +
        x.talks.length * 2;
      if (score(d) >= score(existing)) {
        dedupedByDate.set(d.isoDate, {
          ...existing,
          ...d,
          chairPerson: d.chairPerson || existing.chairPerson,
          watchtowerReader: d.watchtowerReader || existing.watchtowerReader,
          watchtowerConductor: d.watchtowerConductor || existing.watchtowerConductor,
          specialEvent: d.specialEvent || existing.specialEvent,
          songCue: d.songCue || existing.songCue,
          talks: d.talks.length > 0 ? d.talks : existing.talks,
          timeLabel: d.timeLabel || existing.timeLabel,
        });
      }
    }
  }

  const orderedDrafts = Array.from(dedupedByDate.values()).sort((a, b) =>
    a.isoDate.localeCompare(b.isoDate)
  );

  for (const d of orderedDrafts) {
    sessionIndex++;
    const sessionKey = pad2(sessionIndex);
    const isAssembly = Boolean(d.specialEvent && /assembleia|asamblea|congresso/i.test(d.specialEvent));
    const isCircuitVisit = d.talks.some((t) => /superintendente/i.test(t.speaker));
    const themeLabel =
      d.specialEvent ||
      (isCircuitVisit ? 'Fim de Semana (Visita SC)' : d.extraTitle || 'Reunião de Fim de Semana');
    const headerLabel = d.timeLabel
      ? `${d.rawDateLabel} | ${d.timeLabel} | ${themeLabel}`
      : `${d.rawDateLabel} | ${themeLabel}`;

    entries.push({
      key: sessionKey,
      type: 'header',
      label: headerLabel,
      value: d.chairPerson,
      email: '',
      meta: {
        _enginePartition: 'roster_assignments',
        sessionTrack: 'weekend',
        sessionDate: d.isoDate,
        sessionTheme: themeLabel,
        unitName: detectedUnitName || undefined,
        chairPerson: d.chairPerson || undefined,
        closingCue: d.songCue || undefined,
        isAssembly,
      },
    });

    const secKey = `${sessionKey}-01`;
    entries.push({
      key: secKey,
      type: 'header',
      label: isAssembly ? 'EVENTO ESPECIAL' : 'REUNIÃO DE FIM DE SEMANA (PLENÁRIA)',
      value: '',
      email: '',
      meta: {
        _enginePartition: 'roster_assignments',
        sessionTrack: 'weekend',
        accentColor: isAssembly ? '#7C3AED' : '#2563EB',
        sectionIndex: 1,
        sessionDate: d.isoDate,
      },
    });

    let slotIdx = 0;
    const pushSlot = (
      label: string,
      assignee: string,
      durationMinutes: number,
      requiredCapability: string,
      extraMeta: Record<string, any> = {}
    ) => {
      slotIdx++;
      entries.push({
        key: `${secKey}-${pad2(slotIdx)}`,
        type: 'slot',
        label,
        value: assignee,
        email: '',
        meta: {
          _enginePartition: 'roster_assignments',
          sessionTrack: 'weekend',
          partNumber: slotIdx,
          assignedTo: assignee,
          durationMinutes,
          plannedDurationSec: durationMinutes * 60,
          room: isAssembly ? 'Salão de Assembleias' : 'Auditório Principal',
          sessionDate: d.isoDate,
          sessionTheme: themeLabel,
          requiredCapability,
          readinessState: assignee ? 'ready' : 'pending',
          confirmed: Boolean(assignee),
          ...extraMeta,
        },
      });
    };

    if (isAssembly) {
      pushSlot(
        `Evento Especial: ${d.specialEvent}`,
        'Congregação (Sem reunião local)',
        0,
        'cap_plenaria_orador',
        { externalSpeaker: true }
      );
      continue;
    }

    pushSlot('Presidente da Reunião', d.chairPerson, 5, 'cap_plenaria_presidente');

    if (d.talks.length > 0) {
      d.talks.forEach((talk, tIdx) => {
        const isFinalSC = tIdx > 0 && /superintendente/i.test(talk.speaker);
        const talkLabel = isFinalSC
          ? `Discurso Final (SC): "${talk.title}"`
          : `Discurso Público: "${talk.title}"`;
        pushSlot(talkLabel, talk.speaker, 30, 'cap_plenaria_orador', {
          externalSpeaker: /superintendente/i.test(talk.speaker) || Boolean(talk.speaker),
        });
      });
    }

    if (d.watchtowerConductor) {
      pushSlot('Condutor de A Sentinela', d.watchtowerConductor, 60, 'cap_plenaria_condutor');
    }

    if (d.watchtowerReader || !isCircuitVisit) {
      pushSlot('Leitor de A Sentinela', d.watchtowerReader, 60, 'cap_plenaria_leitor');
    }
  }

  if (options.directory && options.directory.length > 0) {
    return enrichRegistryWithDirectory(entries, options.directory);
  }

  return entries;
}

/**
 * Generates clean-room weekly session templates (`midweek` or `weekend`) ready for
 * manual editing or 1-click FIFO Auto-Assign inside Schedule Hub.
 */
export function generateWeeklySessionsTemplate(
  options: GenerateWeeklySessionsOptions
): FlatSkeletonEntry[] {
  const weeksCount = Math.max(1, Math.min(12, Math.floor(options.weeksCount ?? 4)));
  const startIdx = Math.max(1, Math.floor(options.startIndex ?? 1));
  const isWeekend = options.track === 'weekend';
  const startTime = options.startTime || (isWeekend ? '10:00' : '20:00');
  const unitName = (options.unitName || '').trim() || undefined;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const entries: FlatSkeletonEntry[] = [];

  for (let w = 0; w < weeksCount; w++) {
    const isoDate = addDaysIso(options.startIsoDate, w * 7);
    const ptDate = formatIsoDateToPtLong(isoDate);
    const sessionKey = pad2(startIdx + w);

    if (isWeekend) {
      const theme = 'Reunião de Fim de Semana';
      entries.push({
        key: sessionKey,
        type: 'header',
        label: `${ptDate} | ${startTime} | ${theme}`,
        value: '',
        email: '',
        meta: {
          _enginePartition: 'roster_assignments',
          sessionTrack: 'weekend',
          sessionDate: isoDate,
          sessionTheme: theme,
          unitName,
          chairPerson: '',
          isAssembly: false,
        },
      });
      const secKey = `${sessionKey}-01`;
      entries.push({
        key: secKey,
        type: 'header',
        label: 'REUNIÃO DE FIM DE SEMANA (PLENÁRIA)',
        value: '',
        email: '',
        meta: {
          _enginePartition: 'roster_assignments',
          sessionTrack: 'weekend',
          accentColor: '#2563EB',
          sectionIndex: 1,
          sessionDate: isoDate,
        },
      });

      let slotNum = 0;
      const addSlot = (label: string, mins: number, cap: string) => {
        slotNum++;
        entries.push({
          key: `${secKey}-${pad2(slotNum)}`,
          type: 'slot',
          label,
          value: '',
          email: '',
          meta: {
            _enginePartition: 'roster_assignments',
            sessionTrack: 'weekend',
            partNumber: slotNum,
            assignedTo: '',
            durationMinutes: mins,
            plannedDurationSec: mins * 60,
            room: 'Auditório Principal',
            sessionDate: isoDate,
            sessionTheme: theme,
            requiredCapability: cap,
            readinessState: 'pending',
            confirmed: false,
          },
        });
      };

      addSlot('Presidente da Reunião', 5, 'cap_plenaria_presidente');
      if (options.includePublicTalkSlot !== false) {
        addSlot('Discurso Público', 30, 'cap_plenaria_orador');
      }
      if (options.includeConductorSlot === true) {
        addSlot('Condutor de A Sentinela', 60, 'cap_plenaria_condutor');
      }
      addSlot('Leitor de A Sentinela', 60, 'cap_plenaria_leitor');
    } else {
      const theme = `Semana ${startIdx + w}`;
      entries.push({
        key: sessionKey,
        type: 'header',
        label: `${ptDate} | ${startTime} | ${theme}`,
        value: '',
        email: '',
        meta: {
          _enginePartition: 'roster_assignments',
          sessionTrack: 'midweek',
          sessionDate: isoDate,
          sessionTheme: theme,
          unitName,
          chairPerson: '',
          openingPrayer: '',
          closingPrayer: '',
          isAssembly: false,
        },
      });

      const sectionsSpec = [
        {
          secIdx: 1,
          title: 'TESOUROS DA PALAVRA DE DEUS',
          color: '#3D5B65',
          slots: [
            { num: 1, label: '1. Tema Central (10 min)', mins: 10, cap: 'cap_tema_central' },
            { num: 2, label: '2. Joias Espirituais (10 min)', mins: 10, cap: 'cap_analise_aprofundada' },
            { num: 3, label: '3. Leitura da Bíblia (4 min)', mins: 4, cap: 'cap_leitura_tecnica' },
          ],
        },
        {
          secIdx: 2,
          title: 'FAÇA SEU MELHOR NO MINISTÉRIO',
          color: '#9A7420',
          slots: [
            { num: 4, label: '4. Iniciando conversas (3 min)', mins: 3, cap: 'cap_pratica_1_titular' },
            { num: 5, label: '5. Cultivando o interesse (4 min)', mins: 4, cap: 'cap_pratica_2_titular' },
            { num: 6, label: '6. Fazendo discípulos (5 min)', mins: 5, cap: 'cap_pratica_3_titular' },
          ],
        },
        {
          secIdx: 3,
          title: 'NOSSA VIDA CRISTÃ',
          color: '#80241E',
          slots: [
            { num: 7, label: '7. Aplicação Operacional (15 min)', mins: 15, cap: 'cap_modulo_operacional_1' },
            { num: 8, label: '8. Estudo Bíblico de Congregação (30 min)', mins: 30, cap: 'cap_estudo_dirigido_condutor' },
          ],
        },
      ];

      for (const sec of sectionsSpec) {
        const secKey = `${sessionKey}-${pad2(sec.secIdx)}`;
        entries.push({
          key: secKey,
          type: 'header',
          label: sec.title,
          value: '',
          email: '',
          meta: {
            _enginePartition: 'roster_assignments',
            sessionTrack: 'midweek',
            accentColor: sec.color,
            sectionIndex: sec.secIdx,
            sessionDate: isoDate,
          },
        });
        sec.slots.forEach((sl, slIdx) => {
          entries.push({
            key: `${secKey}-${pad2(slIdx + 1)}`,
            type: 'slot',
            label: sl.label,
            value: '',
            email: '',
            meta: {
              _enginePartition: 'roster_assignments',
              sessionTrack: 'midweek',
              partNumber: sl.num,
              assignedTo: '',
              durationMinutes: sl.mins,
              plannedDurationSec: sl.mins * 60,
              room: 'Auditório Principal',
              sessionDate: isoDate,
              sessionTheme: theme,
              requiredCapability: sl.cap,
              readinessState: 'pending',
              confirmed: false,
            },
          });
        });
      }
    }
  }

  return entries;
}
