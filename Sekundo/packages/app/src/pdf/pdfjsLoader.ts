/**
 * Local-First PDF.js Loader (`pdfjsLoader.ts`)
 *
 * Hardening (H-09 / CVE-2024-4367):
 * - Eliminates `new Function('url', 'return import(url)')` (fully compatible with strict CSP without `unsafe-eval`).
 * - Eliminates the unverified third-party CDN fallback to vulnerable PDF.js `3.4.120` (CVE-2024-4367).
 * - Loads the bundled same-origin PDF.js `5.4.296` via a same-origin `<script type="module" src=".../pdfjs/loader-bridge.mjs">`.
 */

let cachedPdfJs: any = null;
let inflightLoad: Promise<any> | null = null;

function loadSameOriginModuleBridge(bridgeUrl: string, timeoutMs = 12000): Promise<any> {
  return new Promise((resolve, reject) => {
    if ((window as any).pdfjsLib?.getDocument) {
      resolve((window as any).pdfjsLib);
      return;
    }

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('sekundo:pdfjs-ready', onReady);
      clearTimeout(timer);
    };

    const onReady = () => {
      if (settled) return;
      const lib = (window as any).pdfjsLib;
      if (lib && lib.getDocument) {
        settled = true;
        cleanup();
        resolve(lib);
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Timeout loading local PDF.js bridge (${bridgeUrl})`));
    }, timeoutMs);

    window.addEventListener('sekundo:pdfjs-ready', onReady);

    const script = document.createElement('script');
    script.type = 'module';
    script.src = bridgeUrl;
    script.onload = () => {
      if (!settled && (window as any).pdfjsLib?.getDocument) {
        onReady();
      }
    };
    script.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Failed to load local PDF.js module bridge (${bridgeUrl})`));
    };
    document.head.appendChild(script);
  });
}

export async function loadPdfJsLocalFirst(): Promise<any> {
  if (typeof window === 'undefined') return null;
  if (cachedPdfJs) return cachedPdfJs;
  if ((window as any).pdfjsLib?.getDocument) {
    cachedPdfJs = (window as any).pdfjsLib;
    return cachedPdfJs;
  }
  if (inflightLoad) return inflightLoad;

  inflightLoad = (async () => {
    const basePath = window.location.pathname.startsWith('/laboratorio/sekundo')
      ? '/laboratorio/sekundo'
      : '';
    const candidateBridges = [
      `${window.location.origin}${basePath}/pdfjs/loader-bridge.mjs`,
      ...(basePath ? [`${window.location.origin}/pdfjs/loader-bridge.mjs`] : []),
    ];

    let lastError: unknown = null;
    for (const bridgeUrl of candidateBridges) {
      try {
        const mod = await loadSameOriginModuleBridge(bridgeUrl);
        if (mod && mod.getDocument) {
          cachedPdfJs = mod;
          return mod;
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw new Error(
      `PDF.js local bundle unavailable (${lastError instanceof Error ? lastError.message : 'offline'}).`
    );
  })();

  try {
    return await inflightLoad;
  } finally {
    inflightLoad = null;
  }
}
