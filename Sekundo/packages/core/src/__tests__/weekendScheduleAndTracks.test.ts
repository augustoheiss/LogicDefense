import { describe, it, expect } from 'vitest';
import {
  parseProgramScheduleText,
  parseWeekendScheduleText,
  generateWeeklySessionsTemplate,
  extractStructuredSessions,
  filterScheduleRegistryByTrack,
  inferSlotRequiredCapability,
  autoAssignScheduleRegistry,
  formatWeeklyScheduleWhatsApp,
  buildWeeklyWhatsAppDispatchQueue,
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  encodeWorkspaceSpaceToSheets,
  decodeSheetsToWorkspaceState,
} from '../index';

describe('Weekend Meeting Track (Plenária: Presidente + Leitor + Orador)', () => {
  const SYNTHETIC_WEEKEND_TEXT = `
Unidade Operacional Demo Reunião do fim de semana
26/12/2026, 14:16:23
6 de dezembro de 2026 | 10:00
Presidente Participante 01
Leitor de A Sentinela Participante 02
13 de dezembro de 2026 | 10:00
"Tema Especial de Palestra Plenária" Presidente Participante 03
Orador Convidado — Superintendente de circuito
"Discurso Final de Encerramento"
Orador Convidado — Superintendente de circuito
Cântico 120: Tema Musical de Exemplo
20 de dezembro de 2026
Assembleia de Circuito
`;

  it('auto-detects and parses weekend schedule text with Presidente, Leitor, Visita SC and Assembleia', () => {
    const parsed = parseProgramScheduleText(SYNTHETIC_WEEKEND_TEXT, { startIndex: 13 });
    const sessions = extractStructuredSessions(parsed);
    expect(sessions).toHaveLength(3);
    expect(sessions[0].key).toBe('13');
    expect(sessions[0].sessionTrack).toBe('weekend');
    expect(sessions[0].sessionDate).toBe('2026-12-06');
    expect(sessions[0].chairPerson).toBe('Participante 01');

    const firstSlots = sessions[0].sections[0].slots;
    expect(firstSlots.map((s) => s.label)).toEqual([
      'Presidente da Reunião',
      'Leitor de A Sentinela',
    ]);
    expect(firstSlots[0].meta?.assignedTo).toBe('Participante 01');
    expect(firstSlots[1].meta?.assignedTo).toBe('Participante 02');

    // Circuit Overseer visit week
    expect(sessions[1].sessionDate).toBe('2026-12-13');
    expect(sessions[1].closingCue).toContain('Cântico 120');
    expect(sessions[1].sections[0].slots.some((s) => s.label.includes('Discurso Público'))).toBe(true);
    expect(sessions[1].sections[0].slots.some((s) => s.label.includes('Discurso Final (SC)'))).toBe(true);

    // Assembly week
    expect(sessions[2].sessionDate).toBe('2026-12-20');
    expect(sessions[2].isAssembly).toBe(true);
  });

  it('infers weekend plenary capabilities and auto-assigns Presidente & Leitor with zero same-day collision', () => {
    expect(inferSlotRequiredCapability('Presidente da Reunião', 0, 0, 'weekend').primaryCapability).toBe(
      'cap_plenaria_presidente'
    );
    expect(inferSlotRequiredCapability('Leitor de A Sentinela', 0, 1, 'weekend').primaryCapability).toBe(
      'cap_plenaria_leitor'
    );
    expect(inferSlotRequiredCapability('Discurso Público', 0, 1, 'weekend').primaryCapability).toBe(
      'cap_plenaria_orador'
    );
    expect(inferSlotRequiredCapability('Condutor de A Sentinela', 0, 2, 'weekend').primaryCapability).toBe(
      'cap_plenaria_condutor'
    );

    const template = generateWeeklySessionsTemplate({
      track: 'weekend',
      startIsoDate: '2027-02-07',
      weeksCount: 4,
      startTime: '10:00',
      startIndex: 13,
      includePublicTalkSlot: false,
    });

    const { updatedRegistry, summary } = autoAssignScheduleRegistry(
      template,
      DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS
    );

    expect(summary.sessionsAssigned).toBe(4);
    expect(summary.sameDayCollisions).toBe(0);
    expect(summary.privilegeViolations).toBe(0);

    const sessions = extractStructuredSessions(updatedRegistry);
    expect(sessions).toHaveLength(4);
    for (const s of sessions) {
      expect(s.sessionTrack).toBe('weekend');
      const pres = s.sections[0].slots[0].meta?.assignedTo;
      const reader = s.sections[0].slots[1].meta?.assignedTo;
      expect(pres).toBeTruthy();
      expect(reader).toBeTruthy();
      expect(pres).not.toBe(reader);
      expect(s.chairPerson).toBe(pres);
      // Weekend auto-assign should not inject midweek opening/closing prayers
      expect(s.openingPrayer).toBeFalsy();
      expect(s.closingPrayer).toBeFalsy();
    }
  });

  it('deduplicates Presidente in WhatsApp dispatch and round-trips Trilha through Google Sheets codec', () => {
    const weekendReg = parseWeekendScheduleText(SYNTHETIC_WEEKEND_TEXT, { startIndex: 20 });
    const midweekReg = generateWeeklySessionsTemplate({
      track: 'midweek',
      startIsoDate: '2026-12-04',
      weeksCount: 1,
      startIndex: 1,
    });
    const combined = [...midweekReg, ...weekendReg];

    const onlyWeekend = filterScheduleRegistryByTrack(combined, 'weekend');
    const onlyMidweek = filterScheduleRegistryByTrack(combined, 'midweek');
    expect(extractStructuredSessions(onlyWeekend)).toHaveLength(3);
    expect(extractStructuredSessions(onlyMidweek)).toHaveLength(1);

    const firstWeekend = extractStructuredSessions(onlyWeekend)[0];
    const msg = formatWeeklyScheduleWhatsApp(firstWeekend);
    expect(msg).toContain('REUNIÃO DE FIM DE SEMANA');

    const queue = buildWeeklyWhatsAppDispatchQueue(firstWeekend, DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS);
    const p1Item = queue.find((q) => q.recipientName === 'Participante 01');
    expect(p1Item).toBeDefined();
    // Must not duplicate Presidente from header + Presidente slot
    expect(p1Item!.assignments).toHaveLength(1);

    // Round-trip via Google Sheets codec preserves sessionTrack === 'weekend'
    const encoded = encodeWorkspaceSpaceToSheets({
      spaceId: 'unit_operations',
      modules: ['schedules'],
      spreadsheetTitle: 'Test Unit',
      scheduleRegistry: combined,
    });
    const tabsByName: Record<string, string[][]> = {};
    for (const t of encoded.tabs) tabsByName[t.title] = t.rows;
    const decoded = decodeSheetsToWorkspaceState(tabsByName);
    const decodedWeekend = extractStructuredSessions(
      filterScheduleRegistryByTrack(decoded.scheduleRegistry, 'weekend')
    );
    expect(decodedWeekend).toHaveLength(3);
    expect(decodedWeekend[0].sessionTrack).toBe('weekend');
  });
});
