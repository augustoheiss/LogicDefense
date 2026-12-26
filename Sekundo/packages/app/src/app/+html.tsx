/**
 * Custom Static HTML Root — Sekundo Web (`+html.tsx`)
 *
 * Links the PWA Web App Manifest (`./manifest.json`) and supports all 3 global themes
 * (`dark` Escuro Studio, `light` Claro Editorial, `field` Alto Contraste Campo) cleanly
 * via `data-sekundo-theme` without trapping light mode in hardcoded `!important` dark CSS.
 */

import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="pt-BR" data-sekundo-theme="dark">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="referrer" content="strict-origin-when-cross-origin" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <link rel="manifest" href="./manifest.json" />
        <link rel="apple-touch-icon" href="./icons/icon-192.png" />
        <meta name="theme-color" content="#0D1117" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Sekundo" />
        <ScrollViewStyleReset />
        <style
          id="sekundo-theme-ssr"
          dangerouslySetInnerHTML={{
            __html: `
              html, body, #root {
                background-color: #0D1117;
                color: #F1F5F9;
                font-family: 'Inter', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              }
              html[data-sekundo-theme="light"],
              html[data-sekundo-theme="light"] body,
              html[data-sekundo-theme="light"] #root {
                background-color: #F6F8FB;
                color: #0F172A;
              }
              html[data-sekundo-theme="field"],
              html[data-sekundo-theme="field"] body,
              html[data-sekundo-theme="field"] #root {
                background-color: #FFFFFF;
                color: #020617;
              }
              div[style*="background-color:rgba(242,242,242"],
              div[style*="background-color: rgb(242, 242, 242)"],
              div[style*="background-color:#f2f2f2"],
              div[style*="background-color: #f2f2f2"] {
                background-color: transparent !important;
              }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
