declare function describe(name: string, fn: () => void): void;
declare function it(name: string, fn: () => void): void;
declare function expect(actual: any): any;

import { serializeDynamicCSV } from '../core/dynamicCsvSerializer';
import {
  parseCSVText,
  resolveTableGoalsForImport,
  normalizeImportedTableGoals,
} from '../utils/csvEngine';
import { getWeeklyGoalForDate } from '../core/dateUtils';
import { reduceDB } from '../core/dbReducer';
import type { DB, TableGoals, TableRow } from '../core/types';

describe('Weekly Goals Export/Import Roundtrip Regression Suite', () => {
  const sampleRows: TableRow[] = [
    {
      id: 'row-mar',
      date: '2026-03-15',
      value: 1000,
      description: 'RECEITA MARCO',
      entryType: 'revenue',
      category: 'Geral',
      tags: 'PIX',
    },
    {
      id: 'row-apr',
      date: '2026-04-12',
      value: 1250,
      description: 'RECEITA ABRIL',
      entryType: 'revenue',
      category: 'Geral',
      tags: 'PIX',
    },
    {
      id: 'row-may',
      date: '2026-05-14',
      value: 1150,
      description: 'RECEITA MAIO',
      entryType: 'revenue',
      category: 'Geral',
      tags: 'PIX',
    },
  ];

  it('preserves global weekly goal (1000), monthly override (2026-04 = 1250), and ISO week sprint across full Backup v3 export -> import -> re-export', () => {
    const initialGoals: TableGoals = {
      dailyGoals: {},
      weeklyGoals: { '2026-W20': 1150 },
      annualCosts: {},
      globalGoals: { dailyGoal: 142.86, weeklyGoal: 1000, annualCost: 52000 },
      monthlyGoals: {
        '2026-04': { dailyGoal: 178.57, weeklyGoal: 1250, annualCost: 65000 },
      },
    };

    const csv1 = serializeDynamicCSV(
      sampleRows,
      'Planilha-Sintetica-Alpha',
      'Teste Metas Semanais',
      initialGoals,
      'tbl-weekly-goals'
    );

    expect(csv1).toContain('goal_global_weekly,1000');
    expect(csv1).toContain('goal_monthly_weekly_2026-04,1250');
    expect(csv1).toContain('goal_weekly_2026-W20,1150');

    const parsed1 = parseCSVText(csv1);
    expect(parsed1.errors.length).toBe(0);
    expect(parsed1.rows.length).toBe(3);

    // Simulate importSpreadsheet storing tableGoals (and also test fallback when flat metadata.goals is passed)
    const storedGoalsFromStructured = resolveTableGoalsForImport(
      undefined,
      parsed1.metadata?.tableGoals,
      'replace'
    );
    expect(storedGoalsFromStructured.globalGoals?.weeklyGoal).toBe(1000);
    expect(storedGoalsFromStructured.monthlyGoals?.['2026-04']?.weeklyGoal).toBe(1250);
    expect(storedGoalsFromStructured.weeklyGoals['2026-W20']).toBe(1150);

    // Verify effective weekly goal calculation per date
    expect(getWeeklyGoalForDate('2026-03-15', storedGoalsFromStructured)).toBe(1000);
    expect(getWeeklyGoalForDate('2026-04-12', storedGoalsFromStructured)).toBe(1250);
    expect(getWeeklyGoalForDate('2026-05-14', storedGoalsFromStructured)).toBe(1150);
    expect(getWeeklyGoalForDate('2026-10-18', storedGoalsFromStructured)).toBe(1000);

    // Also verify defense-in-depth if a legacy caller passes flat metadata.goals
    const storedGoalsFromFlat = normalizeImportedTableGoals(parsed1.metadata?.goals);
    expect(storedGoalsFromFlat?.globalGoals?.weeklyGoal).toBe(1000);
    expect(storedGoalsFromFlat?.monthlyGoals?.['2026-04']?.weeklyGoal).toBe(1250);
    expect(storedGoalsFromFlat?.weeklyGoals['2026-W20']).toBe(1150);

    // Re-export and verify goals survive a second roundtrip without phantom yearly overrides
    const csv2 = serializeDynamicCSV(
      parsed1.rows as TableRow[],
      parsed1.metadata?.name,
      parsed1.metadata?.description,
      storedGoalsFromStructured,
      parsed1.metadata?.tableId
    );
    expect(csv2).toContain('goal_global_weekly,1000');
    expect(csv2).toContain('goal_monthly_weekly_2026-04,1250');
    expect(csv2).toContain('goal_weekly_2026-W20,1150');
    expect(csv2).not.toContain('goal_weekly_2026,');
  });

  it('does not wipe existing weekly goals when merging or replacing with a plain bank CSV that has no goals', () => {
    const existingGoals: TableGoals = {
      dailyGoals: {},
      weeklyGoals: {},
      annualCosts: {},
      globalGoals: { dailyGoal: 142.86, weeklyGoal: 1000, annualCost: 52000 },
      monthlyGoals: {
        '2026-04': { dailyGoal: 178.57, weeklyGoal: 1250, annualCost: 65000 },
      },
    };

    const plainBankCsv = `date,value,description,entryType\n2026-10-18,125,"PIX",revenue`;
    const parsed = parseCSVText(plainBankCsv);

    const afterMerge = resolveTableGoalsForImport(existingGoals, parsed.metadata?.tableGoals, 'merge');
    expect(afterMerge.globalGoals?.weeklyGoal).toBe(1000);
    expect(afterMerge.monthlyGoals?.['2026-04']?.weeklyGoal).toBe(1250);

    const afterReplace = resolveTableGoalsForImport(existingGoals, parsed.metadata?.tableGoals, 'replace');
    expect(afterReplace.globalGoals?.weeklyGoal).toBe(1000);
    expect(afterReplace.monthlyGoals?.['2026-04']?.weeklyGoal).toBe(1250);
  });

  it('allows deleting weekly and monthly overrides in reduceDB UPDATE_GOALS without resurrecting removed keys', () => {
    const db: DB = {
      tables: [
        {
          id: 't1',
          name: 'Carteira-Sintetica-01',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          rows: [],
          goals: {
            dailyGoals: {},
            weeklyGoals: { '2026-W20': 1000, '2026-W21': 1150 },
            annualCosts: {},
            globalGoals: { dailyGoal: 142.86, weeklyGoal: 1000, annualCost: 52000 },
            monthlyGoals: {
              '2026-04': { dailyGoal: 178.57, weeklyGoal: 1250, annualCost: 65000 },
              '2026-05': { dailyGoal: 178.57, weeklyGoal: 1250, annualCost: 65000 },
            },
          },
        },
      ],
    };

    const nextWeekly = { '2026-W21': 1150 };
    const nextMonthly = { '2026-04': { dailyGoal: 178.57, weeklyGoal: 1250, annualCost: 65000 } };
    const { nextDB } = reduceDB(db, {
      type: 'UPDATE_GOALS',
      payload: {
        tableId: 't1',
        goals: {
          ...db.tables[0].goals,
          weeklyGoals: nextWeekly,
          monthlyGoals: nextMonthly,
        },
      },
    });

    expect(nextDB.tables[0].goals.weeklyGoals['2026-W20']).toBe(undefined);
    expect(nextDB.tables[0].goals.weeklyGoals['2026-W21']).toBe(1150);
    expect(nextDB.tables[0].goals.monthlyGoals?.['2026-05']).toBe(undefined);
    expect(nextDB.tables[0].goals.monthlyGoals?.['2026-04']?.weeklyGoal).toBe(1250);
  });
});
