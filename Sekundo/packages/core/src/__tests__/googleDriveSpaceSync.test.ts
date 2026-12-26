import { describe, it, expect } from 'vitest';
import {
  assertSpaceShareAllowed,
  assertPrivateDrivePermissionOnly,
  SEKUNDO_WORKSPACE_SPACES,
} from '../sync/workspaceSpaces';
import {
  encodeWorkspaceSpaceToSheets,
  decodeSheetsToWorkspaceState,
  SHEET_TAB_NAMES,
} from '../sync/sheetTableCodec';
import {
  mergeFlatEntriesThreeWay,
  mergeParticipantsThreeWay,
} from '../sync/sheetMergeEngine';
import type { FlatSkeletonEntry } from '../skeleton/types';
import type { ParticipantProfile } from '../roster/participantDirectory';

describe('Google Drive Private Spaces, Bidirectional Sheets Codec & 3-Way Merge (Phase D1)', () => {
  it('physically blocks personal finance sharing and cross-space privilege leakage', () => {
    expect(SEKUNDO_WORKSPACE_SPACES.personal_finance.shareable).toBe(false);
    expect(() => assertSpaceShareAllowed('personal_finance', ['personal_finance'])).toThrow(/pessoal/i);
    expect(() => assertSpaceShareAllowed('unit_operations', ['schedules', 'personal_finance'])).toThrow(/pessoais/i);
    expect(() => assertSpaceShareAllowed('unit_operations', ['schedules', 'privilege_matrix'])).toThrow(/não é permitido/i);
    expect(() => assertSpaceShareAllowed('unit_operations', ['schedules', 'unit_finance'])).toThrow(/não é permitido/i);
    expect(() => assertSpaceShareAllowed('unit_operations', ['schedules', 'territories', 'territory_cycles'])).not.toThrow();
    expect(() => assertSpaceShareAllowed('admin_governance', ['privilege_matrix'])).not.toThrow();
  });

  it('hard-blocks public Google Drive permissions (anyone/domain) and accepts only private user emails', () => {
    expect(() =>
      assertPrivateDrivePermissionOnly({ type: 'anyone', role: 'reader' })
    ).toThrow(/Private Drive Guard/i);
    expect(() =>
      assertPrivateDrivePermissionOnly({ type: 'domain', emailAddress: 'example.com', role: 'reader' })
    ).toThrow(/Private Drive Guard/i);
    expect(() =>
      assertPrivateDrivePermissionOnly({ type: 'user', emailAddress: 'not-an-email', role: 'reader' })
    ).toThrow(/e-mail Google válido/i);
    expect(() =>
      assertPrivateDrivePermissionOnly({ type: 'user', emailAddress: 'admin@example.com', role: 'owner' })
    ).toThrow(/papel inválido/i);

    expect(
      assertPrivateDrivePermissionOnly({
        type: 'user',
        emailAddress: '  Admin.One@Example.COM ',
        role: 'writer',
      })
    ).toEqual({
      type: 'user',
      emailAddress: 'admin.one@example.com',
      role: 'writer',
    });
  });

  it('round-trips Schedules + Territories + Cycles bidirectionally through Google Sheets tabs with LGPD scrubbing & human edits', () => {
    const schedules: FlatSkeletonEntry[] = [
      {
        key: '01',
        type: 'header',
        label: 'Semana 05/02/2027',
        value: '',
        email: '',
        meta: { sessionDate: '05/02/2027', chairPerson: 'Participante 01', openingPrayer: 'Participante 02' },
      },
      {
        key: '01-01-01',
        type: 'slot',
        label: '1. Diretrizes Iniciais',
        value: 'Participante 03',
        email: '',
        meta: {
          sessionDate: '05/02/2027',
          assignedTo: 'Participante 03',
          assistantTo: 'Participante 04',
          groupTag: 'Grupo 1',
          room: 'Auditório Principal',
          durationMinutes: 10,
        },
      },
    ];

    const territories: FlatSkeletonEntry[] = [
      {
        key: '01-01-01',
        type: 'header',
        label: 'T01.01.01 — Zona Alpha - Ponto: Hub Central (1°)',
        value: '',
        email: '',
        meta: {
          territory_number: 'T01.01.01',
          locality: 'Zona Alpha - Ponto: Hub Central (1°)',
          assignmentHistory: [
            { serviceYear: 2027, assignedTo: 'Participante 05', assignedAt: '10/01/2027', completedAt: '25/01/2027' },
          ],
        },
      },
      {
        key: '01-01-01-01',
        type: 'territory',
        label: 'Rua Exemplo, 100',
        value: '',
        email: '',
        meta: {
          territory_number: 'T01.01.01',
          locality: 'Zona Alpha - Ponto: Hub Central (1°)',
          line: 'Rua Exemplo, 100',
          line2: 'Apto 12 Bloco A',
          city: 'Cidade Demo',
          state: 'SP',
          lat: -23.5501,
          lng: -46.6331,
          worked: 0,
          notes: 'Observacao confidencial de morador',
        },
      },
      {
        key: '01-01-01-02',
        type: 'territory',
        label: 'Rua Exemplo, 102',
        value: '',
        email: '',
        meta: {
          territory_number: 'T01.01.01',
          locality: 'Zona Alpha - Ponto: Hub Central (1°)',
          line: 'Rua Exemplo, 102',
          line2: 'Se mudou - investigar com vizinho',
          city: 'Cidade Demo',
          state: 'SP',
          lat: -23.5502,
          lng: -46.6332,
          worked: 0,
        },
      },
    ];

    const encoded = encodeWorkspaceSpaceToSheets({
      spaceId: 'unit_operations',
      spreadsheetTitle: 'Unidade Demo 2027',
      updatedByEmail: 'admin@example.com',
      scheduleRegistry: schedules,
      territoryRegistry: territories,
    });

    const tabsMap: Record<string, string[][]> = {};
    for (const tab of encoded.tabs) tabsMap[tab.title] = tab.rows;

    // LGPD verification: notes never exported, observational line2 scrubbed, structural line2 kept
    const terrSerialized = JSON.stringify(tabsMap[SHEET_TAB_NAMES.TERRITORIES]);
    expect(terrSerialized).not.toContain('Observacao confidencial');
    expect(terrSerialized).not.toContain('Se mudou');
    expect(terrSerialized).toContain('Apto 12 Bloco A');
    expect(terrSerialized).toContain('Hub Central');

    // Simulate an Admin editing directly inside Google Sheets!
    // Change Titular of row 2 in Programacao from Participante 03 -> Participante 09
    tabsMap[SHEET_TAB_NAMES.SCHEDULES][2][4] = 'Participante 09';
    // Toggle Trabalhado on row 2 in Territorios from '0' -> 'Sim'
    tabsMap[SHEET_TAB_NAMES.TERRITORIES][2][12] = 'Sim';

    const decoded = decodeSheetsToWorkspaceState(tabsMap);
    expect(decoded.spaceId).toBe('unit_operations');
    expect(decoded.scheduleRegistry[1].meta?.assignedTo).toBe('Participante 09');
    expect(decoded.territoryRegistry[1].meta?.worked).toBe(1);
    expect((decoded.territoryRegistry[0].meta?.assignmentHistory as any[])?.length).toBe(1);
  });

  it('3-way merges concurrent edits from two Admins without losing either edit', () => {
    const base: FlatSkeletonEntry[] = [
      {
        key: '01-01-01',
        type: 'slot',
        label: '1. Parte A',
        value: 'Participante 01',
        email: '',
        meta: { assignedTo: 'Participante 01', assistantTo: 'Participante 02', room: 'Sala 1' },
      },
    ];
    // Admin A changed assistantTo in Sekundo App
    const local: FlatSkeletonEntry[] = [
      {
        key: '01-01-01',
        type: 'slot',
        label: '1. Parte A',
        value: 'Participante 01',
        email: '',
        meta: { assignedTo: 'Participante 01', assistantTo: 'Participante 07', room: 'Sala 1' },
      },
    ];
    // Admin B changed room directly in Google Sheets
    const remote: FlatSkeletonEntry[] = [
      {
        key: '01-01-01',
        type: 'slot',
        label: '1. Parte A',
        value: 'Participante 01',
        email: '',
        meta: { assignedTo: 'Participante 01', assistantTo: 'Participante 02', room: 'Sala 2' },
      },
    ];

    const res = mergeFlatEntriesThreeWay({ base, local, remote });
    expect(res.conflicts).toHaveLength(0);
    expect(res.stats.fieldUnionMerged).toBe(1);
    expect(res.merged[0].meta?.assistantTo).toBe('Participante 07'); // Kept Admin A's edit
    expect(res.merged[0].meta?.room).toBe('Sala 2'); // Preserved Admin B's edit!

    // Also test participant capability 3-way merge
    const pBase: ParticipantProfile[] = [
      { id: 'p-1', name: 'Participante 01', groupTag: 'Grupo 1', capabilityTags: [], capabilities: { cap_leitura_tecnica: false, cap_pratica_ajudante: false } },
    ];
    const pLocal: ParticipantProfile[] = [
      { id: 'p-1', name: 'Participante 01', groupTag: 'Grupo 1', capabilityTags: [], capabilities: { cap_leitura_tecnica: true, cap_pratica_ajudante: false } },
    ];
    const pRemote: ParticipantProfile[] = [
      { id: 'p-1', name: 'Participante 01', groupTag: 'Grupo 1', capabilityTags: [], capabilities: { cap_leitura_tecnica: false, cap_pratica_ajudante: true } },
    ];
    const pRes = mergeParticipantsThreeWay({ base: pBase, local: pLocal, remote: pRemote });
    expect(pRes.conflicts).toHaveLength(0);
    expect(pRes.merged[0].capabilities?.cap_leitura_tecnica).toBe(true);
    expect(pRes.merged[0].capabilities?.cap_pratica_ajudante).toBe(true);
  });
});
