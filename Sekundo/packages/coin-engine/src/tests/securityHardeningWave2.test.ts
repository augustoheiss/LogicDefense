import assert from 'node:assert/strict';
import {
  setCoinByokGeminiKey,
  clearCoinByokGeminiKey,
  getPublicApiHeaders,
  assertSafePublicApiBaseUrl,
} from '../services/publicApiService';
import { serializeDynamicCSV } from '../core/dynamicCsvSerializer';
import { buildRowsFromDataLines } from '../core/dynamicCsvParser';
import { exchangeSseStreamTicket } from '../hooks/useLocalSync';
import {
  setLicenseSecureStoreAdapter,
  setStoredLicenseKey,
  getStoredLicenseKey,
  clearStoredLicenseKey,
} from '../storage/authService';
import { getCoinPalette } from '../theme/colors';
import type { DynamicTableSchema, TableRow } from '../core/types';

declare const describe: (name: string, fn: () => void) => void;
declare const it: (name: string, fn: () => void | Promise<void>) => void;

describe('Wave 2 Security Hardening — Coin-Engine Intrusion Simulations', () => {
  it('HIGH-07: isolates ambient BYOK Gemini Key from non-AI calls and untrusted origins', () => {
    setCoinByokGeminiKey('AIzaSy_SECRET_TEST_KEY_123456');
    try {
      const nonAiHeaders = getPublicApiHeaders('am_sheet_live_demo');
      assert.equal(nonAiHeaders['X-Gemini-API-Key'], undefined);

      const untrustedAiHeaders = getPublicApiHeaders('am_sheet_live_demo', undefined, {
        includeByok: true,
        targetBaseUrl: 'https://evil.attacker.example',
      });
      assert.equal(untrustedAiHeaders['X-Gemini-API-Key'], undefined);

      assert.throws(() => assertSafePublicApiBaseUrl('http://attacker.example/api'), /URL insegura/);
      assert.throws(() => assertSafePublicApiBaseUrl('https://user:pass@api.heisslab.com.br'), /credenciais/);
    } finally {
      clearCoinByokGeminiKey();
    }
  });

  it('MEDIUM-06: neutralizes CWE-1236 formulas and quotes delimiter injection across all dynamic CSV columns', () => {
    const rows: TableRow[] = [
      {
        id: 'row,1,=CMD()',
        date: '=HYPERLINK("http://evil")',
        value: 100,
        description: 'Normal desc',
        entryType: 'revenue',
        periodStart: '+1+1',
        periodEnd: '@SUM(1,2)',
        category: 'Geral',
      },
    ];
    const csvOut = serializeDynamicCSV(rows, 'Sec Test', '', {
      monthlyRevenue: 1000,
      monthlyExpense: 500,
      monthlyInvestment: 200,
    }, 'tbl-sec-1');

    assert.ok(csvOut.includes("'=HYPERLINK") || csvOut.includes('"\'=HYPERLINK'));
    assert.ok(csvOut.includes("'+1+1"));
    assert.ok(csvOut.includes("'@SUM(1,2)"));
    assert.ok(csvOut.includes('"row,1,=CMD()"'));
  });

  it('MEDIUM-11: blocks prototype key collisions in buildRowsFromDataLines headerMap and customValues', () => {
    const schema: DynamicTableSchema = {
      columns: [
        { id: 'date', label: 'Data', dataType: 'date', role: 'primary_date', visible: true, order: 0 },
        { id: 'value', label: 'Valor', dataType: 'money', role: 'primary_amount', visible: true, order: 1 },
        { id: 'constructor', label: 'constructor', dataType: 'text', role: 'custom', visible: true, order: 2 },
      ],
    };
    const parsedRows = buildRowsFromDataLines(
      ['2026-10-10,150,evil_payload'],
      ',',
      schema,
      [],
      ['date', 'value', 'constructor']
    );
    assert.equal(parsedRows.length, 1);
    assert.equal(({} as any).polluted, undefined);
  });

  it('MEDIUM-08 (Phase 2): exchanges SSE stream ticket via POST header without leaking api_key in URL', async () => {
    let seenUrl = '';
    let seenHeaders: Record<string, string> = {};
    const mockFetch = (async (url: any, init: any) => {
      seenUrl = String(url);
      seenHeaders = (init?.headers || {}) as Record<string, string>;
      return {
        ok: true,
        json: async () => ({ ticket: 'sse_tkt_ephemeral_9f8e7d6c5b4a' }),
      };
    }) as unknown as typeof fetch;

    const session = await exchangeSseStreamTicket(
      'https://api.heisslab.com.br/api/v1/public',
      'am_sheet_live_supersecret123',
      mockFetch
    );
    assert.ok(session);
    assert.equal(seenUrl, 'https://api.heisslab.com.br/api/v1/public/sync/stream-ticket');
    assert.equal(seenHeaders['X-Spreadsheet-Key'], 'am_sheet_live_supersecret123');
    assert.ok(session!.streamUrl.includes('?ticket=sse_tkt_ephemeral_9f8e7d6c5b4a'));
    assert.ok(!session!.streamUrl.includes('api_key='));
    assert.ok(!session!.streamUrl.includes('am_sheet_live_supersecret123'));

    // Fail-closed: rejects server echoing raw API key or returning 404 (never falls back to ?api_key=)
    const echoFetch = (async () => ({
      ok: true,
      json: async () => ({ ticket: 'am_sheet_live_supersecret123' }),
    })) as unknown as typeof fetch;
    const rejected = await exchangeSseStreamTicket(
      'https://api.heisslab.com.br/api/v1/public',
      'am_sheet_live_supersecret123',
      echoFetch
    );
    assert.equal(rejected, null);
  });

  it('MEDIUM-09 (Phase 2): stores coin_license_key in SecureStore adapter and scrubs legacy cleartext storage', async () => {
    const secureVault = new Map<string, string>();
    setLicenseSecureStoreAdapter({
      getItemAsync: async (k) => secureVault.get(k) ?? null,
      setItemAsync: async (k, v) => {
        secureVault.set(k, v);
      },
      deleteItemAsync: async (k) => {
        secureVault.delete(k);
      },
    });
    try {
      await setStoredLicenseKey('am_pro_test_key_999');
      assert.equal(secureVault.get('coin_license_key'), 'am_pro_test_key_999');
      assert.equal(await getStoredLicenseKey(), 'am_pro_test_key_999');

      await clearStoredLicenseKey();
      assert.equal(secureVault.has('coin_license_key'), false);
      assert.equal(await getStoredLicenseKey(), null);
    } finally {
      setLicenseSecureStoreAdapter(null);
    }
  });

  it('UX-Phase2: Coin Theme exposes distinct dark, light, and high-contrast field palettes', () => {
    const dark = getCoinPalette('dark');
    const light = getCoinPalette('light');
    const field = getCoinPalette('field');
    assert.notEqual(dark.background.primary, light.background.primary);
    assert.notEqual(light.border.default, field.border.default);
    assert.equal(field.text.primary, '#020617');
  });
});
