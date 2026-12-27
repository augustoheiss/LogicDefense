/**
 * Official YouTube Tutorial Video Registry for Sekundo In-App Guides (`/guia`).
 * Populated automatically with live YouTube video IDs from the public Heiss-Lab channel.
 */

export type SekundoGuideTrackId = 'google_drive' | 'import_export' | 'agents_a2a';

export interface SekundoGuideVideoMeta {
  id: SekundoGuideTrackId;
  youtubeVideoId: string;
  title: string;
  durationLabel: string;
  summary: string;
}

export const SEKUNDO_GUIDE_VIDEOS: Record<SekundoGuideTrackId, SekundoGuideVideoMeta> = {
  google_drive: {
    id: 'google_drive',
    youtubeVideoId: '67gnzpLOmzM',
    title: 'Sekundo v3.3 — Pasta Sandbox no Google Drive: 5 Compartimentos Isolados, Zero-Link e Diagnóstico',
    durationLabel: '5m25 · Passo a passo v3.3',
    summary:
      'No site oficial, o Login Google e o Picker já vêm prontos (zero Google Cloud — pule para 1:13 no vídeo!). Crie a Pasta Sandbox Sekundo/ com 5 compartimentos isolados, convide e-mails (Leitor ou Editor), proteja contra vazamento por herança e resolva erros com Diagnóstico Inteligente.',
  },
  import_export: {
    id: 'import_export',
    youtubeVideoId: 'DXz5Uq4u1bE',
    title: 'Sekundo v3 — Importar e Exportar Planilhas de Outros Apps (CSV, XLSX, KML, GeoJSON, PDF)',
    durationLabel: '2m16 · Passo a passo completo',
    summary:
      'Traga dados de Excel, Google Planilhas, Google Earth e outros apps sem aprisionamento e exporte em ZIP GIS, XLSX 18 colunas, Omni-CSV e Quadro PDF A4.',
  },
  agents_a2a: {
    id: 'agents_a2a',
    youtubeVideoId: 'qH_DgKcE_JI',
    title: 'Sekundo v3 — Como Conectar Seu Próprio Agente de IA (MCP 25 Tools, A2A v1.0 e did:key)',
    durationLabel: '2m30 · Passo a passo completo',
    summary:
      'Ative o Passaporte Ed25519 (did:key), conecte Claude, Cursor ou Antigravity ao servidor @heisslab/sekundo-mcp (25 tools) e automatize escalas, Smart PDFs e mapas com aprovação HITL.',
  },
};

export function buildYoutubeEmbedUrl(videoId: string): string {
  if (!videoId) return '';
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0&modestbranding=1`;
}

export function buildYoutubeWatchUrl(videoId: string): string {
  if (!videoId) return '';
  return `https://youtu.be/${encodeURIComponent(videoId)}`;
}
