import type { CVData, CVVersions, CoverLetter } from '../types/cv'

// Ephemeral in-memory BYOK key store (never persisted in clear text to localStorage/sessionStorage)
let _ephemeralByokGeminiKey = ''

export function getByokGeminiKey(): string {
  return _ephemeralByokGeminiKey
}

export function setByokGeminiKey(key: string): void {
  _ephemeralByokGeminiKey = key.trim()
  try {
    localStorage.removeItem('cv_byok_gemini_key')
    localStorage.removeItem('gemini_api_key')
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export function clearByokGeminiKey(): void {
  setByokGeminiKey('')
}

/**
 * Returns candidate backend URLs in priority order.
 * Ensures the app works on localhost, via Vercel proxy (/api/v1/cv/*), and directly on Render.
 */
export function getCandidateBackendUrls(): string[] {
  const envUrl = import.meta.env.VITE_BACKEND_URL
  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')

  const urls: string[] = []
  if (envUrl) urls.push(envUrl.replace(/\/$/, ''))
  if (isLocal) {
    urls.push('http://localhost:8000')
    urls.push('http://localhost:8001')
  } else {
    // Same-origin proxy (/api/v1/cv/* -> logicdefense-api) first
    urls.push('')
  }
  urls.push('https://api.heisslab.com.br')
  return Array.from(new Set(urls))
}

export interface GenerateCVRequest {
  raw_text: string
  job_description?: string
  api_key?: string
}

/**
 * Sends raw resume text (and optional job description) to the backend for parallel archetype generation.
 * Iterates through candidate backends with automatic failover to eliminate 404/405/502 errors.
 */
export async function generateCVFromText(req: GenerateCVRequest): Promise<CVVersions> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  const geminiKey =
    (req.api_key && req.api_key.startsWith('AIzaSy') ? req.api_key : null) ||
    getByokGeminiKey()
  if (!geminiKey) {
    throw new Error(
      'As rotas de IA do CV Maker operam exclusivamente em modo BYOK. Configure sua própria chave Google Gemini (X-Gemini-API-Key) nesta sessão ou use o modo Agent-Native (MCP/API).'
    )
  }
  headers['X-Gemini-API-Key'] = geminiKey

  const candidateUrls = getCandidateBackendUrls()
  let lastError: Error = new Error('Nenhum servidor de IA disponível no momento.')

  for (const baseUrl of candidateUrls) {
    try {
      const response = await fetch(`${baseUrl}/api/v1/cv/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          raw_text: req.raw_text,
          job_description: req.job_description,
        }),
      })

      if (response.ok) {
        const data = await response.json()
        return {
          official_master: data.official_master || undefined,
          professional: data.professional || '',
          architect: data.architect || data.professional || '',
          historian: data.historian || '',
          didactic: data.didactic || '',
          alien: data.alien || '',
        }
      }

      const errData = await response.json().catch(() => ({}))
      const errorDetail = errData.detail || `Erro no servidor (${response.status})`
      lastError = new Error(errorDetail)

      // Se foi erro de autenticação/BYOK (401 / 402 / 403), não adianta tentar outros backends
      if (response.status === 401 || response.status === 402 || response.status === 403) {
        throw lastError
      }
    } catch (netErr) {
      if ((netErr as Error).message && ((netErr as Error).message.includes('401') || (netErr as Error).message.includes('402') || (netErr as Error).message.includes('403') || (netErr as Error).message.toLowerCase().includes('byok'))) {
        throw netErr
      }
      lastError = netErr as Error
    }
  }

  throw lastError
}

/**
 * Validates an API key against the backend SQLite/Turso database.
 */
export async function validateApiKey(apiKey: string): Promise<{ valid: boolean; tableId?: string; expiresAt?: string; error?: string }> {
  const candidateUrls = getCandidateBackendUrls()
  for (const baseUrl of candidateUrls) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/api-keys/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey }),
      })

      if (res.ok) {
        const data = await res.json()
        return {
          valid: Boolean(data.valid),
          tableId: data.tableId,
          expiresAt: data.expiresAt,
        }
      }
    } catch {
      // Continue to next candidate
    }
  }
  return { valid: false, error: 'Não foi possível validar a chave no servidor.' }
}

/**
 * Generates a new temporary API key (1, 7, or 30 days) via the shared API Keys router.
 */
export async function generateNewApiKey(ttlDays: number = 1): Promise<{ apiKey: string; keyHint: string; expiresAt: string; tableId: string }> {
  const candidateUrls = getCandidateBackendUrls()
  let lastErr = new Error('Falha ao conectar com o servidor de chaves.')

  for (const baseUrl of candidateUrls) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/api-keys/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          table_id: `cv-maker-${Date.now()}`,
          ttlDays,
          permissions: 'read:write',
        }),
      })

      if (res.ok) {
        return await res.json()
      }
      const err = await res.json().catch(() => ({}))
      lastErr = new Error(err.detail || 'Falha ao gerar nova chave de API.')
    } catch (e) {
      lastErr = e as Error
    }
  }

  throw lastErr
}

/**
 * Instantly revokes an API key in the backend and clears client state.
 */
export async function revokeApiKey(tableId: string, apiKey?: string): Promise<boolean> {
  const candidateUrls = getCandidateBackendUrls()
  for (const baseUrl of candidateUrls) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/api-keys/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableId, apiKey }),
      })
      if (res.ok) return true
    } catch {
      // Continue to next candidate
    }
  }
  return false
}

/**
 * Validates a Pro license key with Turso SQLite backend.
 */
export async function validateLicenseKey(licenseKey: string): Promise<{
  valid: boolean
  tier: string
  token_balance?: number
  token_cap?: number
  tokenBalance?: number
  tokenCap?: number
  expires_at?: string | null
  message?: string
}> {
  const candidateUrls = getCandidateBackendUrls()
  for (const baseUrl of candidateUrls) {
    try {
      const res = await fetch(`${baseUrl}/api/license/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_key: licenseKey.trim() }),
      })

      if (res.ok) {
        return await res.json()
      }
    } catch {
      // Continue to next candidate
    }
  }
  return { valid: false, tier: 'free', message: 'Servidor de validação indisponível.' }
}

/**
 * Sends license recovery email to the user.
 */
export async function recoverLicenseKey(email: string): Promise<{ success: boolean; message: string }> {
  const candidateUrls = getCandidateBackendUrls()
  for (const baseUrl of candidateUrls) {
    try {
      const res = await fetch(`${baseUrl}/api/license/recover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })

      if (res.ok) {
        return await res.json()
      }
    } catch {
      // Continue to next candidate
    }
  }
  return { success: false, message: 'Falha ao conectar com o serviço de e-mail.' }
}

export interface GenerateCoverLetterParams {
  cv_data: CVData
  job_description?: string
  target_company?: string
  recipient_name?: string
  tone?: 'professional' | 'enthusiastic' | 'direct'
  language?: string
}

/**
 * Generates a tailored Cover Letter via backend with multi-endpoint failover
 * (fixes relative /api/* 404 on static production hosts).
 */
export async function generateCoverLetterWithAI(params: GenerateCoverLetterParams): Promise<CoverLetter> {
  const geminiKey = getByokGeminiKey()

  if (!geminiKey) {
    throw new Error(
      'A adaptação de Carta com IA opera exclusivamente em modo BYOK. Informe sua própria chave Google Gemini (X-Gemini-API-Key) nesta sessão para prosseguir.'
    )
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Gemini-API-Key': geminiKey,
  }

  const candidateUrls = getCandidateBackendUrls()
  let lastError: Error = new Error('Nenhum servidor de IA disponível no momento.')

  for (const baseUrl of candidateUrls) {
    try {
      const response = await fetch(`${baseUrl}/api/v1/cv/generate-cover-letter`, {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
      })

      const contentType = response.headers.get('content-type') || ''
      if (response.ok && contentType.includes('application/json')) {
        return (await response.json()) as CoverLetter
      }

      if (contentType.includes('application/json')) {
        const errData = await response.json().catch(() => ({}))
        const detail = errData.detail || `Falha ao gerar carta de apresentação com IA (${response.status}).`
        lastError = new Error(detail)
        if (response.status === 401 || response.status === 402 || response.status === 400) {
          throw lastError
        }
      } else {
        lastError = new Error(`Endpoint ${baseUrl || 'same-origin'} retornou resposta não-JSON (${response.status}).`)
      }
    } catch (err) {
      const msg = (err as Error).message || ''
      if (msg.includes('401') || msg.includes('402') || msg.toLowerCase().includes('licença') || msg.toLowerCase().includes('byok')) {
        throw err
      }
      lastError = err as Error
    }
  }

  throw lastError
}


