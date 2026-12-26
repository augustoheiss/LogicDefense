declare function describe(name: string, fn: () => void): void;
declare function it(name: string, fn: () => void): void;
declare function expect(actual: any): {
  toBe(expected: any): void;
  toEqual(expected: any): void;
  toBeGreaterThan(expected: number): void;
  toContain(expected: any): void;
  toBeTruthy(): void;
};

import { parseCSVText } from '../utils/csvEngine';

describe('Relatório de Teste: Fidelidade de Importação Backup v2 Sintético', () => {
  it('Deve importar planilha Backup v2 sintética com 100% de sucesso mantendo tipos customizados intactos', () => {
    const rawBackupV2 = `## COIN ASSISTANT BACKUP v2 ##
name,Planilha-Sintetica-Alpha
description,Lancamentos Sinteticos
## ROWS ##
date,value,description,entryType,monthlyValue,monthCount,period_start,period_end
2026-01-01,3612.6,"SEGURO FROTA ANUAL",expense,301.05,12,2026-01-01,2026-12-31
2026-03-10,500,"ABONO OPERACIONAL",waiver,,,,
2026-04-15,1450.25,"MANUTENCAO PREVENTIVA",partner_out,,,,
2026-04-15,1450.25,"MANUTENCAO PREVENTIVA",partner_in,,,,`;

    const result = parseCSVText(rawBackupV2);

    // 1. Check success and metadata
    expect(result.errors.length).toBe(0);
    expect(result.skippedCount).toBe(0);
    expect(result.rows.length).toBe(4);
    expect(result.metadata?.name).toBe('Planilha-Sintetica-Alpha');
    expect(result.metadata?.description).toBe('Lancamentos Sinteticos');

    // 2. Row 1: expense with recurrence and period fields
    expect(result.rows[0].date).toBe('2026-01-01');
    expect(result.rows[0].value).toBe(3612.6);
    expect(result.rows[0].description).toBe('SEGURO FROTA ANUAL');
    expect(result.rows[0].entryType).toBe('expense');
    expect(result.rows[0].monthlyValue).toBe(301.05);
    expect(result.rows[0].monthCount).toBe(12);
    expect(result.rows[0].periodStart).toBe('2026-01-01');
    expect(result.rows[0].periodEnd).toBe('2026-12-31');

    // 3. Row 2: strictly waiver
    expect(result.rows[1].date).toBe('2026-03-10');
    expect(result.rows[1].value).toBe(500);
    expect(result.rows[1].description).toBe('ABONO OPERACIONAL');
    expect(result.rows[1].entryType).toBe('waiver');

    // 4. Row 3: strictly partner_out
    expect(result.rows[2].date).toBe('2026-04-15');
    expect(result.rows[2].value).toBe(1450.25);
    expect(result.rows[2].description).toBe('MANUTENCAO PREVENTIVA');
    expect(result.rows[2].entryType).toBe('partner_out');

    // 5. Row 4: strictly partner_in
    expect(result.rows[3].date).toBe('2026-04-15');
    expect(result.rows[3].value).toBe(1450.25);
    expect(result.rows[3].description).toBe('MANUTENCAO PREVENTIVA');
    expect(result.rows[3].entryType).toBe('partner_in');

    // 6. Cents accuracy assertion (3612.6 -> 361260 cents)
    const cents = Math.round(result.rows[0].value * 100);
    expect(cents).toBe(361260);
  });
});
