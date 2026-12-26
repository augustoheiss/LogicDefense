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
      id: 'row-jul',
      date: '2026-07-19',
      value: 600,
      description: 'RECEITA JULHO',
      entryType: 'revenue',
      category: 'Geral',
      tags: 'PIX',
    },
    {
      id: 'row-aug',
      date: '2026-08-09',
      value: 720,
      description: 'RECEITA AGOSTO',
      entryType: 'revenue',
      category: 'Geral',
      tags: 'PIX',
    },
    {
      id: 'row-sep',
      date: '2026-09-20',
      value: 600,
      description: 'RECEITA SETEMBRO',
      entryType: 'revenue',
      category: 'Geral',
      tags: 'PIX',
    },
  ];

  it('preserves global weekly goal (600), monthly override (2026-08 = 720), and ISO week sprint across full Backup v3 export -> import -> re-export', () => {
    const initialGoals: TableGoals = {
      dailyGoals: {},
      weeklyGoals: { '2026-W38': 650 },
      annualCosts: {},
      globalGoals: { dailyGoal: 85.71, weeklyGoal: 600, annualCost: 31200 },
      monthlyGoals: {
        '2026-08': { dailyGoal: 102.86, weeklyGoal: 720, annualCost: 37440 },
      },
    };

    const csv1 = serializeDynamicCSV(
      sampleRows,
      'Motorista-Executivo',
      'Teste Metas Semanais',
      initialGoals,
      'tbl-weekly-goals'
    );

    expect(csv1).toContain('goal_global_weekly,600');
    expect(csv1).toContain('goal_monthly_weekly_2026-08,720');
    expect(csv1).toContain('goal_weekly_2026-W38,650');

    const parsed1 = parseCSVText(csv1);
    expect(parsed1.errors.length).toBe(0);
    expect(parsed1.rows.length).toBe(3);

    // Simulate importSpreadsheet storing tableGoals (and also test fallback when flat metadata.goals is passed)
    const storedGoalsFromStructured = resolveTableGoalsForImport(
      undefined,
      parsed1.metadata?.tableGoals,
      'replace'
    );
    expect(storedGoalsFromStructured.globalGoals?.weeklyGoal).toBe(600);
    expect(storedGoalsFromStructured.monthlyGoals?.['2026-08']?.weeklyGoal).toBe(720);
    expect(storedGoalsFromStructured.weeklyGoals['2026-W38']).toBe(650);

    // Verify effective weekly goal calculation per date
    expect(getWeeklyGoalForDate('2026-07-19', storedGoalsFromStructured)).toBe(600);
    expect(getWeeklyGoalForDate('2026-08-09', storedGoalsFromStructured)).toBe(720);
    expect(getWeeklyGoalForDate('2026-09-20', storedGoalsFromStructured)).toBe(650);
    expect(getWeeklyGoalForDate('2026-12-20', storedGoalsFromStructured)).toBe(600);

    // Also verify defense-in-depth if a legacy caller passes flat metadata.goals
    const storedGoalsFromFlat = normalizeImportedTableGoals(parsed1.metadata?.goals);
    expect(storedGoalsFromFlat?.globalGoals?.weeklyGoal).toBe(600);
    expect(storedGoalsFromFlat?.monthlyGoals?.['2026-08']?.weeklyGoal).toBe(720);
    expect(storedGoalsFromFlat?.weeklyGoals['2026-W38']).toBe(650);

    // Re-export and verify goals survive a second roundtrip without phantom yearly overrides
    const csv2 = serializeDynamicCSV(
      parsed1.rows as TableRow[],
      parsed1.metadata?.name,
      parsed1.metadata?.description,
      storedGoalsFromStructured,
      parsed1.metadata?.tableId
    );
    expect(csv2).toContain('goal_global_weekly,600');
    expect(csv2).toContain('goal_monthly_weekly_2026-08,720');
    expect(csv2).toContain('goal_weekly_2026-W38,650');
    expect(csv2).not.toContain('goal_weekly_2026,');
  });

  it('does not wipe existing weekly goals when merging or replacing with a plain bank CSV that has no goals', () => {
    const existingGoals: TableGoals = {
      dailyGoals: {},
      weeklyGoals: {},
      annualCosts: {},
      globalGoals: { dailyGoal: 85.71, weeklyGoal: 600, annualCost: 31200 },
      monthlyGoals: {
        '2026-08': { dailyGoal: 102.86, weeklyGoal: 720, annualCost: 37440 },
      },
    };

    const plainBankCsv = `date,value,description,entryType\n2026-12-20,125,"PIX",revenue`;
    const parsed = parseCSVText(plainBankCsv);

    const afterMerge = resolveTableGoalsForImport(existingGoals, parsed.metadata?.tableGoals, 'merge');
    expect(afterMerge.globalGoals?.weeklyGoal).toBe(600);
    expect(afterMerge.monthlyGoals?.['2026-08']?.weeklyGoal).toBe(720);

    const afterReplace = resolveTableGoalsForImport(existingGoals, parsed.metadata?.tableGoals, 'replace');
    expect(afterReplace.globalGoals?.weeklyGoal).toBe(600);
    expect(afterReplace.monthlyGoals?.['2026-08']?.weeklyGoal).toBe(720);
  });

  it('allows deleting weekly and monthly overrides in reduceDB UPDATE_GOALS without resurrecting removed keys', () => {
    const db: DB = {
      tables: [
        {
          id: 't1',
          name: 'Motorista',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          rows: [],
          goals: {
            dailyGoals: {},
            weeklyGoals: { '2026-W38': 600, '2026-W39': 650 },
            annualCosts: {},
            globalGoals: { dailyGoal: 85.71, weeklyGoal: 600, annualCost: 31200 },
            monthlyGoals: {
              '2026-08': { dailyGoal: 102.86, weeklyGoal: 720, annualCost: 37440 },
              '2026-09': { dailyGoal: 102.86, weeklyGoal: 720, annualCost: 37440 },
            },
          },
        },
      ],
    };

    const nextWeekly = { '2026-W39': 650 };
    const nextMonthly = { '2026-08': { dailyGoal: 102.86, weeklyGoal: 720, annualCost: 37440 } };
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

    expect(nextDB.tables[0].goals.weeklyGoals['2026-W38']).toBe(undefined);
    expect(nextDB.tables[0].goals.weeklyGoals['2026-W39']).toBe(650);
    expect(nextDB.tables[0].goals.monthlyGoals?.['2026-09']).toBe(undefined);
    expect(nextDB.tables[0].goals.monthlyGoals?.['2026-08']?.weeklyGoal).toBe(720);
  });
});
