import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

// Auto-recuperação determinística de chunks lazy após deploys (Provas, LogicBattle, LogicTetris)
// Evita travamento/F5 manual quando a aba estava aberta com HTML anterior a um deploy.
const CHUNK_RELOAD_KEY = 'heisslab_chunk_reload_at'

function triggerSafeChunkRecovery(): void {
  try {
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0')
    // Permite no máximo 1 reload automático a cada 15s (impede loops se estiver offline)
    if (Date.now() - lastReload > 15_000) {
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
      window.location.reload()
    }
  } catch {
    window.location.reload()
  }
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  triggerSafeChunkRecovery()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Registra o Service Worker do PWA (updateViaCache: 'none' força checagem imediata de sw.js)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {})
      })
      .catch((err) => {
        console.warn('[PWA] Falha ao registrar Service Worker:', err)
      })
  })
}
