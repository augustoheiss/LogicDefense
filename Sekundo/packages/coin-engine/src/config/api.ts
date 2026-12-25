/**
 * API Configuration — Assistente Moeda / Sekundo Coin-Engine
 *
 * Resolves the production/dev FastAPI Gateway base URL cleanly across Web & Native:
 * 1. Explicit `EXPO_PUBLIC_AI_BACKEND_URL` or `EXPO_PUBLIC_API_URL` env var
 * 2. On Web: same-origin (`window.location.origin`, reverse-proxied by Caddy `/api/*`),
 *    or `http://localhost:8000` when running under local Metro dev servers (8081 / 19006)
 * 3. On Native / SSR fallback: `https://api.heisslab.com.br` (NEVER `api.sekundo.local`)
 */

const PRODUCTION_API_FALLBACK = 'https://api.heisslab.com.br';

export function resolveCoinApiBaseUrl(): string {
  const explicit = (
    process.env.EXPO_PUBLIC_AI_BACKEND_URL ||
    process.env.EXPO_PUBLIC_API_URL ||
    ''
  ).trim();
  if (explicit && !explicit.includes('api.sekundo.local')) {
    return explicit.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    const hostname = window.location.hostname;
    const port = window.location.port;
    if ((hostname === 'localhost' || hostname === '127.0.0.1') && (port === '8081' || port === '19006')) {
      return 'http://localhost:8000';
    }
    return window.location.origin.replace(/\/+$/, '');
  }

  return PRODUCTION_API_FALLBACK;
}

export const API_BASE = resolveCoinApiBaseUrl();

/**
 * AI Analyst endpoint — POST /api/coin/ai-analyst (strictly BYOK via X-Gemini-API-Key)
 */
export const AI_ANALYST_ENDPOINT = `${API_BASE}/api/coin/ai-analyst`;
