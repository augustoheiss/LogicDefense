/**
 * sw.js — Service Worker do Portal Heiss-Lab & CV Maker (Cache Offline & Fontes Locais)
 * =====================================================================================
 * v5: Expurga caches legados (v4 / Vercel redirects), nunca cacheia respostas redirecionadas,
 * nunca cacheia text/html em pedidos de scripts/assets/JSON e evita travamentos em chunks lazy.
 */

const CACHE_NAME = 'heisslab-offline-v6'

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.png',
  '/logo-heisslab.png',
  // Fontes WOFF2 locais essenciais
  '/fonts/Inter-400.woff2',
  '/fonts/Inter-600.woff2',
  '/fonts/Inter-700.woff2',
  '/fonts/PlusJakartaSans-500.woff2',
  '/fonts/PlusJakartaSans-600.woff2',
  '/fonts/PlusJakartaSans-700.woff2',
  '/fonts/Merriweather-400.woff2',
  '/fonts/Merriweather-700.woff2',
  '/fonts/FiraCode-400.woff2',
  '/fonts/FiraCode-600.woff2',
  '/fonts/Outfit-400.woff2',
  '/fonts/Outfit-600.woff2',
  '/fonts/Outfit-700.woff2',
  '/fonts/Poppins-400.woff2',
  '/fonts/Poppins-600.woff2',
  '/fonts/Caveat-700.woff2',
  '/fonts/Cinzel-700.woff2',
  '/fonts/Roboto-400.woff2',
  '/fonts/Roboto-500.woff2',
  '/fonts/Roboto-700.woff2',
  '/fonts/CourierPrime-400.woff2',
  '/fonts/CourierPrime-700.woff2',
  '/fonts/Lora-400.woff2',
  '/fonts/Lora-600.woff2',
  '/fonts/Lora-700.woff2',
  '/fonts/OpenSans-400.woff2',
  '/fonts/OpenSans-600.woff2',
  '/fonts/OpenSans-700.woff2',
  '/fonts/Montserrat-500.woff2',
  '/fonts/Montserrat-600.woff2',
  '/fonts/Montserrat-700.woff2'
]

function isCodeOrDataRequest(url, request) {
  const p = url.pathname
  return (
    p.startsWith('/assets/') ||
    p.includes('/_expo/') ||
    p.endsWith('.js') ||
    p.endsWith('.mjs') ||
    p.endsWith('.css') ||
    p.endsWith('.json') ||
    request.destination === 'script' ||
    request.destination === 'style' ||
    request.destination === 'worker'
  )
}

// Instalação: pré-carrega fontes e shell essencial
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Aviso ao pré-carregar alguns ativos no cache:', err)
      })
    }).then(() => self.skipWaiting())
  )
})

// Ativação: apaga TODOS os caches antigos (incluindo v4 / redirects legados da Vercel)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    }).then(() => self.clients.claim())
  )
})

// Interceptação: Cache First só para fontes; chunks JS/CSS vão direto na rede sem envenenar cache
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return

  const url = new URL(event.request.url)

  // Ignora origens externas, chamadas de API/Signaling/A2A/Blobs/Capability Links e o próprio sw.js
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/a2a/') ||
    url.pathname.startsWith('/signal/') ||
    url.pathname.startsWith('/share/') ||
    url.pathname.startsWith('/s/') ||
    url.pathname.startsWith('/webhooks/') ||
    url.pathname === '/sw.js' ||
    url.pathname.endsWith('/sw.js') ||
    url.searchParams.has('api_key') ||
    url.searchParams.has('token')
  ) {
    return
  }

  // 1. Fontes WOFF2: Cache First rígido para zero Font Metric Shift
  if (url.pathname.includes('/fonts/') || url.pathname.endsWith('.woff2')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached
        return fetch(event.request).then((response) => {
          if (response && response.status === 200 && !response.redirected) {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
          }
          return response
        })
      })
    )
    return
  }

  // 2. Chunks JS/CSS/JSON com hash: deixar o cache HTTP imutável do navegador/Caddy cuidar
  // (nunca retornar fallback HTML em erro de chunk — permite vite:preloadError recuperar na hora!)
  if (isCodeOrDataRequest(url, event.request)) {
    return
  }

  // 3. Documentos HTML e demais ativos: Network First seguro (sem cachear redirects nem HTML inválido)
  event.respondWith(
    fetch(event.request).then((response) => {
      const contentType = response.headers.get('content-type') || ''
      const cacheControl = (response.headers.get('cache-control') || '').toLowerCase()
      const isSafeToCache =
        response &&
        response.status === 200 &&
        response.type === 'basic' &&
        !response.redirected &&
        !cacheControl.includes('no-store') &&
        !cacheControl.includes('private') &&
        (event.request.destination !== 'document' || contentType.includes('text/html'))

      if (isSafeToCache) {
        const clone = response.clone()
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
      }
      return response
    }).catch(async () => {
      const cached = await caches.match(event.request)
      if (cached) return cached
      if (event.request.destination === 'document') {
        if (url.pathname.startsWith('/laboratorio/sekundo')) {
          return (
            (await caches.match('/laboratorio/sekundo/index.html')) ||
            (await caches.match('/laboratorio/sekundo')) ||
            Response.error()
          )
        }
        const routeShell = await caches.match(`${url.pathname.replace(/\/$/, '')}/index.html`)
        if (routeShell) return routeShell
        return caches.match('/index.html')
      }
      return Response.error()
    })
  )
})
