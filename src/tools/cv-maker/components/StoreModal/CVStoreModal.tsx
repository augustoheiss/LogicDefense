import React, { useState, useEffect } from 'react'

interface CVStoreModalProps {
  isOpen: boolean
  onClose: () => void
  onLicenseActivated?: (key: string, tier: string, tokens: number) => void
}

/**
 * BYOK (Bring-Your-Own-Key) & Agent-Native Configuration Modal — CV Maker
 * Stripe, RevenueCat, and server-hosted Pro AI keys are disabled.
 * All local editing, layouts, ATS auditing, PDF export, and MCP/API routes are 100% free.
 */
export const CVStoreModal: React.FC<CVStoreModalProps> = ({
  isOpen,
  onClose,
  onLicenseActivated,
}) => {
  const [byokKey, setByokKey] = useState<string>(() => {
    return localStorage.getItem('cv_byok_gemini_key') || localStorage.getItem('gemini_api_key') || ''
  })
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const saved = localStorage.getItem('cv_byok_gemini_key') || localStorage.getItem('gemini_api_key') || ''
    setByokKey(saved)
    setFeedback(null)
  }, [isOpen])

  if (!isOpen) return null

  const hasSavedKey = Boolean(
    localStorage.getItem('cv_byok_gemini_key') || localStorage.getItem('gemini_api_key')
  )

  const handleSaveByok = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = byokKey.trim()
    if (!clean) {
      setFeedback({ type: 'error', message: 'Informe sua chave Google Gemini (ex: AIzaSy...) para usar rotas BYOK.' })
      return
    }
    localStorage.setItem('cv_byok_gemini_key', clean)
    localStorage.setItem('gemini_api_key', clean)
    setFeedback({
      type: 'success',
      message: 'Chave Gemini BYOK salva localmente no seu navegador (nunca armazenada no servidor).',
    })
    if (onLicenseActivated) {
      onLicenseActivated(clean, 'byok', 999999999)
    }
  }

  const handleClearByok = () => {
    localStorage.removeItem('cv_byok_gemini_key')
    localStorage.removeItem('gemini_api_key')
    setByokKey('')
    setFeedback({ type: 'info', message: 'Chave BYOK removida deste navegador.' })
  }

  return (
    <div className="cv-modal-overlay" onClick={onClose}>
      <div className="cv-modal-content" onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #1e293b', paddingBottom: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f8fafc' }}>
              🔑 CV Maker — BYOK &amp; Agent-Native
              <span style={{ fontSize: '0.72rem', background: '#10b981', color: '#052e16', padding: '0.15rem 0.55rem', borderRadius: '999px', fontWeight: 800 }}>
                100% GRATUITO
              </span>
            </h2>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
              Sem assinatura, sem paywall e sem chave compartilhada no servidor. Use seu próprio agente via API/MCP ou sua chave Gemini pessoal (BYOK).
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar Modal"
            style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: '1.4rem', cursor: 'pointer', padding: '0.25rem', lineHeight: 1 }}
          >
            ✕
          </button>
        </div>

        {feedback && (
          <div style={{
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            marginBottom: '1rem',
            fontSize: '0.85rem',
            background: feedback.type === 'success' ? '#064e3b' : feedback.type === 'error' ? '#7f1d1d' : '#1e293b',
            color: feedback.type === 'success' ? '#a7f3d0' : feedback.type === 'error' ? '#fecaca' : '#cbd5e1',
            border: `1px solid ${feedback.type === 'success' ? '#059669' : feedback.type === 'error' ? '#dc2626' : '#334155'}`,
          }}>
            {feedback.message}
          </div>
        )}

        <div style={{ background: '#1e293b', borderRadius: '12px', padding: '1.25rem', border: '1px solid #334155', marginBottom: '1rem' }}>
          <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.95rem', fontWeight: 700, color: '#f8fafc' }}>
            Sua Chave Google Gemini (BYOK — Opcional)
          </h4>
          <p style={{ margin: '0 0 0.75rem', fontSize: '0.8rem', color: '#94a3b8', lineHeight: 1.5 }}>
            Necessária apenas se quiser chamar endpoints de IA sob demanda (como geração de Carta de Apresentação ou Tailoring via API). A chave fica salva apenas no <code>localStorage</code> do seu navegador e é enviada no header <code>X-Gemini-API-Key</code>.
          </p>

          <form onSubmit={handleSaveByok} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              type="password"
              placeholder="Cole sua chave Gemini (AIzaSy...)"
              value={byokKey}
              onChange={e => setByokKey(e.target.value)}
              style={{ flex: '1 1 240px', background: '#0f172a', border: '1px solid #475569', borderRadius: '8px', padding: '0.6rem 0.85rem', color: '#f8fafc', fontSize: '0.85rem', fontFamily: 'monospace' }}
            />
            <button
              type="submit"
              disabled={!byokKey.trim()}
              style={{ background: '#38bdf8', color: '#0f172a', border: 'none', borderRadius: '8px', padding: '0.6rem 1.25rem', fontWeight: 700, fontSize: '0.85rem', cursor: !byokKey.trim() ? 'not-allowed' : 'pointer' }}
            >
              Salvar BYOK
            </button>
            {hasSavedKey && (
              <button
                type="button"
                onClick={handleClearByok}
                style={{ background: 'transparent', color: '#fca5a5', border: '1px solid #7f1d1d', borderRadius: '8px', padding: '0.6rem 0.9rem', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' }}
              >
                Remover
              </button>
            )}
          </form>
        </div>

        <div style={{ background: '#0f172a', borderRadius: '10px', padding: '1rem', border: '1px solid #1e293b', fontSize: '0.82rem', color: '#94a3b8', lineHeight: 1.55 }}>
          💡 <strong style={{ color: '#e2e8f0' }}>Modo Agent-Native (0 tokens no servidor):</strong> Edição YAML, 15+ layouts editoriais, auditoria ATS determinística, exportação Smart Hybrid PDF via Playwright (<code>POST /api/v1/cv/pdf</code>), <code>/api/v1/cv/prompts</code> e servidor MCP funcionam 100% grátis com seu próprio agente (Claude, ChatGPT, Gemini CLI, Cursor).
        </div>
      </div>
    </div>
  )
}
