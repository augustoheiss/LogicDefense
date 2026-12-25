/**
 * Local-First PDF.js ESM Bridge (`loader-bridge.mjs`)
 *
 * Loaded via same-origin `<script type="module" src=".../pdfjs/loader-bridge.mjs">`
 * so strict CSP (`script-src 'self'`, zero `unsafe-eval`, zero `unsafe-inline`) works cleanly
 * without `new Function` and without any third-party CDN fallback (H-09 / CVE-2024-4367).
 */
import * as pdfjsLib from './pdf.min.mjs';

const baseUrl = new URL('./', import.meta.url).href;
if (pdfjsLib && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = `${baseUrl}pdf.worker.min.mjs`;
}
globalThis.pdfjsLib = pdfjsLib;
if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
  window.dispatchEvent(new CustomEvent('sekundo:pdfjs-ready'));
}
