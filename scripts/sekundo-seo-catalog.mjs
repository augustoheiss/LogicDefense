// ──────────────────────────────────────────────────────────────────────────────
// scripts/sekundo-seo-catalog.mjs
// Fonte única de verdade (SSOT) para SEO, Open Graph, Twitter Cards, JSON-LD,
// ícones por rota, sitemap.xml e llms.txt / llms-full.txt do Sekundo Standalone
// (https://sekundo.heisslab.com.br) e das sub-rotas em /laboratorio/sekundo/*.
// ──────────────────────────────────────────────────────────────────────────────

export const SEKUNDO_ORIGIN = 'https://sekundo.heisslab.com.br'
export const PORTAL_ORIGIN = 'https://heisslab.com.br'
export const SEKUNDO_SITE_NAME = 'Sekundo · Workspace Soberano & Agentes'

const ROBOTS_INDEX =
  'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
const ROBOTS_NOINDEX = 'noindex, nofollow'

/**
 * Ícones geométricos SVG puros (stroke 1.9, viewBox 0 0 24 24) para renderização
 * nítida nos cards 1200x630 e nos ícones 128x128 — zero dependência de emojis de SO.
 */
export const ROUTE_SVG_ICONS = {
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/><path d="M7.5 3.5L9 5M16.5 3.5L15 5"/></svg>`,
  hoje: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  coin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6"/><path d="M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6"/></svg>`,
  'territory-map': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`,
  'territory-checklist': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/><path d="M6.5 8l.8.8 1.4-1.4M6.5 12l.8.8 1.4-1.4"/></svg>`,
  publisher: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`,
  'schedule-hub': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="M8 14h3M13 14h3M8 18h5"/></svg>`,
  'roster-swap': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3l4 4-4 4"/><path d="M20 7H8a4 4 0 0 0-4 4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h12a4 4 0 0 0 4-4"/></svg>`,
  studio: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 13l-1.5 1.5L9 16M15 13l1.5 1.5L15 16M12.5 12l-1 5"/></svg>`,
  'pdf-forms': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>`,
  'pdf-mapper': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><circle cx="12" cy="12" r="2.2"/></svg>`,
  'skeleton-editor': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="4" rx="1"/><rect x="14" y="9" width="7" height="4" rx="1"/><rect x="14" y="17" width="7" height="4" rx="1"/><path d="M6 7v12h8M6 11h8"/></svg>`,
  'agent-hub': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="10" height="10" rx="2.5"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4"/><circle cx="12" cy="12" r="1.8"/></svg>`,
  'csv-import': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="10" x2="15" y2="20"/></svg>`,
  'create-event': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 12l10 5 10-5"/><path d="M2 17l10 5 10-5"/></svg>`,
  'ics-command': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z"/><path d="M12 8v4M12 15.5h.01"/></svg>`,
  'run-of-show': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2.5"/><polygon points="10 9 16 12 10 15 10 9"/><line x1="6" y1="9" x2="6" y2="15"/></svg>`,
  'tournament-bracket': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h5v5H4M4 14h5v5H4"/><path d="M9 7.5h4v9H9"/><path d="M13 12h7"/><circle cx="20" cy="12" r="1.5"/></svg>`,
  share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/><path d="M12 12v6M9.5 14.5L12 12l2.5 2.5"/></svg>`,
  guia: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><polygon points="10 8 15 11 10 14 10 8"/></svg>`,
  drive: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3L4 17h5l8-14h-5z"/><path d="M4 17l2.5 4h11L20 17H4z"/><path d="M14.5 7.5L20 17"/></svg>`,
  'p2p-sync': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.7 10.7l6.6-3.4M8.7 13.3l6.6 3.4"/></svg>`,
  view: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>`,
  'shared-scope': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/><circle cx="12" cy="16" r="1.4"/></svg>`,
}

/**
 * Catálogo completo das 23 rotas primárias do Sekundo.
 * Cada rota possui seu próprio card 1200x630 (/og/sekundo-<slug>.png)
 * e seu próprio ícone 128x128 (/icons/routes/<slug>.png).
 */
export const SEKUNDO_PRIMARY_ROUTES = [
  {
    path: '/',
    slug: 'home',
    htmlFile: 'index.html',
    title: 'Sekundo · Workspace Soberano Local-First & Agentes A2A',
    headline: 'Workspace Soberano para Humanos e Agentes',
    badge: 'SEKUNDO · OS LOCAL-FIRST',
    microTag: '10 ENGINES · A2A v1.0',
    cardSubtitle:
      'Finanças, Mapas CAD/GIS, Escalas, Estúdio PDF e Protocolo A2A/MCP rodando 100% offline no navegador.',
    description:
      'Workspace soberano Local-First com 10 engines determinísticas: Finanças Coin-Engine, Mapas CAD/GIS, Escalas, Estúdio YAML-PDF e protocolo A2A v1.0 / MCP.',
    keywords:
      'sekundo, workspace local-first, agentes ia, protocolo a2a, mcp server, financas pessoais dre, mapa territorios cad gis, estudio pdf yaml, pwa offline',
    highlights: [
      '10 Engines Determinísticas · 0 tokens de IA na rotina diária',
      '100% Local-First (IndexedDB) + Sincronização E2EE & Google Drive',
      'Nativo para Agentes: A2A v1.0, MCP, CLI e Passaporte did:key',
    ],
    accentColor: '#3B82F6',
    secondaryColor: '#F59E0B',
    ogImagePath: '/og/sekundo-home.png',
    iconPath: '/icons/routes/home.png',
    useBrandIconShowcase: true,
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 1.0,
    changefreq: 'weekly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Sekundo Home',
  },
  {
    path: '/hoje',
    slug: 'hoje',
    htmlFile: 'hoje.html',
    title: 'Cockpit Hoje & Rituais · Sekundo',
    headline: 'Cockpit Hoje & Rituais Diários',
    badge: 'ROTINA & FOCO',
    microTag: 'HITL · RESUMO DO DIA',
    cardSubtitle:
      'Central matinal com agenda viva, alertas financeiros, territórios ativos e fila de aprovação para agentes.',
    description:
      'Painel operacional diário do Sekundo: visualize rituais, pendências de escala, indicadores do Coin-Engine e propostas de agentes em um só lugar.',
    keywords:
      'cockpit diario, rituais produtividade, painel operacional local-first, agenda offline, hitl agentes ia, sekundo hoje',
    highlights: [
      'Visão executiva do dia cruzando Finanças, Escalas e Campo',
      'Fila de aprovação humana (HITL) para ações propostas por agentes',
      'Acesso instantâneo em 1 clique sem login obrigatório',
    ],
    accentColor: '#F59E0B',
    secondaryColor: '#3B82F6',
    ogImagePath: '/og/sekundo-hoje.png',
    iconPath: '/icons/routes/hoje.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Cockpit Hoje',
  },
  {
    path: '/coin',
    slug: 'coin',
    htmlFile: 'coin/index.html',
    title: 'Coin-Engine · Finanças Pessoais, DRE & Fluxo · Sekundo',
    headline: 'Coin-Engine · Finanças & DRE Soberano',
    badge: 'FINANÇAS · COIN-ENGINE',
    microTag: 'DRE · BYOK · OPENRIDE',
    cardSubtitle:
      'Controle financeiro determinístico com fluxo de caixa, gráficos, metas anuais, importação CSV e ponte OpenRide.',
    description:
      'Motor financeiro Local-First do Sekundo (Coin-Engine): lançamentos, DRE mensal, projeção anual, gráficos interativos, API por chave e modo BYOK.',
    keywords:
      'coin engine, financas pessoais offline, dre pessoal, fluxo de caixa local-first, planilha financeira inteligente, api financas byok, sekundo',
    highlights: [
      'DRE mensal, projeção Year-End e métricas financeiras determinísticas',
      'Privacidade absoluta: dados ficam no seu dispositivo ou planilha',
      'Integração nativa com agentes via X-Spreadsheet-Key e A2A/MCP',
    ],
    accentColor: '#10B981',
    secondaryColor: '#06B6D4',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.95,
    changefreq: 'weekly',
    schemaCategory: 'FinanceApplication',
    breadcrumbName: 'Coin-Engine Finanças',
  },
  {
    path: '/territory-map',
    slug: 'territory-map',
    htmlFile: 'territory-map.html',
    title: 'Mapa de Territórios CAD 2D & GIS · Sekundo',
    headline: 'Mapa de Territórios CAD 2D & GIS',
    badge: 'CARTOGRAFIA · GIS / CAD',
    microTag: 'KML · GEOJSON · CAD 2D',
    cardSubtitle:
      'Desenhe polígonos, importe KML/GeoJSON, audite cobertura por ciclos e gere mapas vetoriais prontos para campo.',
    description:
      'Editor cartográfico CAD 2D e GIS offline do Sekundo: crie zonas e polígonos, importe KML/GeoJSON, acompanhe histórico de cobertura e imprima cartões.',
    keywords:
      'mapa territorios cad 2d, editor gis navegador, importar kml geojson, mapeamento poligonos offline, cartografia operacional, sekundo',
    highlights: [
      'Edição vetorial de polígonos, rótulos de quadras e camadas GIS',
      'Importação e exportação KML, KMZ, GeoJSON e pacotes locais',
      'Integração direta com Registro Multi-Ciclo e Operação de Campo GPS',
    ],
    accentColor: '#06B6D4',
    secondaryColor: '#10B981',
    ogImagePath: '/og/sekundo-territory-map.png',
    iconPath: '/icons/routes/territory-map.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.95,
    changefreq: 'weekly',
    schemaCategory: 'UtilitiesApplication',
    breadcrumbName: 'Mapa CAD 2D & GIS',
  },
  {
    path: '/territory-checklist',
    slug: 'territory-checklist',
    htmlFile: 'territory-checklist.html',
    title: 'Prancheta & Registro de Territórios · Sekundo',
    headline: 'Prancheta & Registro Multi-Ciclo',
    badge: 'GESTÃO DE TERRITÓRIOS',
    microTag: 'CICLOS · AUDITORIA PDF',
    cardSubtitle:
      'Controle designações, datas de retirada e devolução, cobertura por ciclo e exporte relatórios oficiais em PDF.',
    description:
      'Sistema de controle e registro multi-ciclo de territórios no Sekundo: acompanhe designações, status por região, prazos e gere relatórios PDF.',
    keywords:
      'registro territorios, controle designacoes, prancheta territorios offline, gestao ciclos cobertura, relatorio pdf territorios, sekundo',
    highlights: [
      'Linha do tempo completa de retiradas, conclusões e ciclos',
      'Filtros rápidos por região, status de cobertura e responsável',
      'Exportação imediata para PDF estruturado e Google Drive privado',
    ],
    accentColor: '#14B8A6',
    secondaryColor: '#3B82F6',
    ogImagePath: '/og/sekundo-territory-checklist.png',
    iconPath: '/icons/routes/territory-checklist.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Prancheta de Territórios',
  },
  {
    path: '/publisher',
    slug: 'publisher',
    htmlFile: 'publisher.html',
    title: 'Operação de Campo & GPS Offline · Sekundo',
    headline: 'Operação de Campo & GPS Offline',
    badge: 'CAMPO · MOBILE FIRST',
    microTag: 'GPS · ALTO CONTRASTE',
    cardSubtitle:
      'Navegue pelo território no celular com GPS local, marcação de quadras concluídas e modo Alto Contraste sob o sol.',
    description:
      'Modo de operação de campo mobile-first do Sekundo: localização GPS no mapa, acompanhamento de quadras offline e tema Alto Contraste para uso externo.',
    keywords:
      'operacao de campo gps, mapa offline celular, navegacao territorios, modo alto contraste campo, pwa geolocalizacao, sekundo',
    highlights: [
      'Geolocalização nativa no PWA com atualização em tempo real',
      'Modo Alto Contraste projetado para leitura perfeita sob luz solar',
      'Link direto para rotas no Google Maps e registro de conclusão',
    ],
    accentColor: '#22C55E',
    secondaryColor: '#0EA5E9',
    ogImagePath: '/og/sekundo-publisher.png',
    iconPath: '/icons/routes/publisher.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.85,
    changefreq: 'weekly',
    schemaCategory: 'UtilitiesApplication',
    breadcrumbName: 'Operação de Campo',
  },
  {
    path: '/schedule-hub',
    slug: 'schedule-hub',
    htmlFile: 'schedule-hub.html',
    title: 'Programação, Escalas & WhatsApp · Sekundo',
    headline: 'Programação, Escalas & Disparo WhatsApp',
    badge: 'ESCALAS & AGENDA',
    microTag: 'ROTAÇÃO JUSTA · PDF 4-UP',
    cardSubtitle:
      'Monte escalas sem conflitos de horário, gere fichas 4-Up em PDF e envie lembretes formatados direto no WhatsApp.',
    description:
      'Engine de programação e escalas do Sekundo: algoritmo de rotação justa, detecção de conflitos, geração de fichas 4-Up em PDF e envio rápido para WhatsApp.',
    keywords:
      'gestao de escalas, programacao semanal, rotacao justa participantes, lembrete whatsapp escalas, fichas 4-up pdf, sekundo',
    highlights: [
      'Motor determinístico de rotação justa e prevenção de choques',
      'Mensagens prontas e formatadas para disparo individual no WhatsApp',
      'Impressão em lote de Fichas 4-Up e sincronização com Google Drive',
    ],
    accentColor: '#6366F1',
    secondaryColor: '#3B82F6',
    ogImagePath: '/og/sekundo-schedule-hub.png',
    iconPath: '/icons/routes/schedule-hub.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Escalas & Agenda',
  },
  {
    path: '/roster-swap',
    slug: 'roster-swap',
    htmlFile: 'roster-swap.html',
    title: 'Banco de Reservas & Trocas de Escala · Sekundo',
    headline: 'Banco de Reservas & Trocas Rápidas',
    badge: 'CONTINGÊNCIA & TROCAS',
    microTag: 'MATCH DETERMINÍSTICO',
    cardSubtitle:
      'Encontre substitutos elegíveis em segundos respeitando qualificações, descansos e histórico recente de designações.',
    description:
      'Engine de trocas e banco de reservas do Sekundo: sugere substitutos disponíveis sem quebrar regras de qualificação ou sobrecarga na escala.',
    keywords:
      'banco de reservas escala, troca de plantao, substituto escala automatico, matriz qualificacoes, gestao voluntarios, sekundo',
    highlights: [
      'Ranking automático de substitutos qualificados e descansados',
      'Validação instantânea de conflitos na mesma data ou função',
      'Atualização imediata da escala e notificação via WhatsApp',
    ],
    accentColor: '#8B5CF6',
    secondaryColor: '#06B6D4',
    ogImagePath: '/og/sekundo-roster-swap.png',
    iconPath: '/icons/routes/roster-swap.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.8,
    changefreq: 'monthly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Banco de Reservas',
  },
  {
    path: '/studio',
    slug: 'studio',
    htmlFile: 'studio.html',
    title: 'Estúdio Documental YAML ⇄ PDF · Sekundo',
    headline: 'Estúdio Documental YAML ⇄ PDF',
    badge: 'DOCUMENTOS · SDOC',
    microTag: 'YAML · PDF VETORIAL',
    cardSubtitle:
      'Compile documentos estruturados em .sdoc.yaml para PDFs vetoriais nítidos direto no navegador, sem depender de servidor.',
    description:
      'Estúdio documental Local-First do Sekundo: edite modelos .sdoc.yaml com pré-visualização instantânea e exporte PDFs vetoriais de alta precisão.',
    keywords:
      'estudio documental pdf, yaml para pdf navegador, compilador pdf offline, documentos estruturados sdoc, gerador pdf vetorial, sekundo',
    highlights: [
      'Edição bidirecional de documentos estruturados (.sdoc.yaml)',
      'Renderização vetorial A4/Letter 100% client-side sem filas',
      'Pronto para automação por agentes de IA via MCP e A2A',
    ],
    accentColor: '#A855F7',
    secondaryColor: '#EC4899',
    ogImagePath: '/og/sekundo-studio.png',
    iconPath: '/icons/routes/studio.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    schemaCategory: 'DesignApplication',
    breadcrumbName: 'Estúdio YAML ⇄ PDF',
  },
  {
    path: '/pdf-forms',
    slug: 'pdf-forms',
    htmlFile: 'pdf-forms.html',
    title: 'Formulários Oficiais & Fichas PDF · Sekundo',
    headline: 'Formulários Oficiais & Fichas 4-Up',
    badge: 'PDF · PREENCHIMENTO EM LOTE',
    microTag: 'ACROFORM · 4-UP',
    cardSubtitle:
      'Preencha formulários PDF e lotes de fichas 4-Up automaticamente a partir das escalas e registros do seu workspace.',
    description:
      'Gerador automático de formulários PDF e fichas 4-Up no Sekundo: preenche campos padronizados em lote diretamente no navegador com zero vazamento de dados.',
    keywords:
      'formularios pdf automatico, fichas 4-up pdf, preencher pdf em lote, acroform navegador, impressao escalas pdf, sekundo',
    highlights: [
      'Preenchimento automático em lote a partir de Escalas e Territórios',
      'Suporte nativo a folhas 4-Up e registros multi-ciclo padronizados',
      'Processamento 100% local no navegador preservando privacidade',
    ],
    accentColor: '#D946EF',
    secondaryColor: '#6366F1',
    ogImagePath: '/og/sekundo-pdf-forms.png',
    iconPath: '/icons/routes/pdf-forms.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Formulários PDF',
  },
  {
    path: '/pdf-mapper',
    slug: 'pdf-mapper',
    htmlFile: 'pdf-mapper.html',
    title: 'Mapeador Visual de Campos PDF · Sekundo',
    headline: 'Mapeador Visual de Coordenadas PDF',
    badge: 'CALIBRAÇÃO · PDF.JS',
    microTag: 'X/Y PRECISO · TEMPLATES',
    cardSubtitle:
      'Posicione campos dinâmicos sobre qualquer PDF base com régua visual exata e salve templates reutilizáveis.',
    description:
      'Ferramenta visual de mapeamento de coordenadas X/Y sobre arquivos PDF no Sekundo: crie templates customizados para preenchimento automático.',
    keywords:
      'mapeador campos pdf, coordenadas xy pdf, criar template pdf preenchivel, calibracao pdf visual, pdfjs editor, sekundo',
    highlights: [
      'Renderização fiel via PDF.js com clique-e-arraste de alta precisão',
      'Vinculação direta entre campos do PDF e variáveis do workspace',
      'Exportação de gabaritos reutilizáveis para toda a equipe',
    ],
    accentColor: '#EC4899',
    secondaryColor: '#8B5CF6',
    ogImagePath: '/og/sekundo-pdf-mapper.png',
    iconPath: '/icons/routes/pdf-mapper.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.8,
    changefreq: 'monthly',
    schemaCategory: 'DesignApplication',
    breadcrumbName: 'Mapeador PDF',
  },
  {
    path: '/skeleton-editor',
    slug: 'skeleton-editor',
    htmlFile: 'skeleton-editor.html',
    title: 'Editor Estrutural de Eventos & Árvore · Sekundo',
    headline: 'Editor Estrutural & Árvore Universal',
    badge: 'ESTRUTURA · CRDT',
    microTag: 'ÁRVORE HIERÁRQUICA',
    cardSubtitle:
      'Organize qualquer evento, pauta, departamento ou checklist em uma árvore hierárquica com histórico determinístico.',
    description:
      'Editor estrutural em árvore do Sekundo: modele projetos, eventos, responsabilidades e checklists com sincronização HLC CRDT sem conflitos.',
    keywords:
      'editor arvore hierarquica, estrutura de eventos, outliner local-first, crdt sincronizacao, gestao projetos offline, sekundo',
    highlights: [
      'Modelagem flexível em árvore para pautas, setores e tarefas',
      'Motor HLC CRDT que resolve edições simultâneas sem perda de dados',
      'Base unificada conectada a todas as 10 engines do Sekundo',
    ],
    accentColor: '#0EA5E9',
    secondaryColor: '#6366F1',
    ogImagePath: '/og/sekundo-skeleton-editor.png',
    iconPath: '/icons/routes/skeleton-editor.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.8,
    changefreq: 'monthly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Editor Estrutural',
  },
  {
    path: '/agent-hub',
    slug: 'agent-hub',
    htmlFile: 'agent-hub.html',
    title: 'Agent Hub · A2A v1.0, MCP & Passaporte did:key · Sekundo',
    headline: 'Agent Hub · A2A v1.0, MCP & did:key',
    badge: 'AGENT-NATIVE · A2A & MCP',
    microTag: 'DID:KEY · JSON-RPC · HITL',
    cardSubtitle:
      'Conecte agentes de IA (OpenRide, Claude, Antigravity, Cursor) com Passaporte criptográfico did:key e governança HITL.',
    description:
      'Central Agent-Native do Sekundo: descubra o Agent Card A2A v1.0, conecte via MCP (@heisslab/sekundo-mcp), gere Passaporte did:key e aprove tarefas HITL.',
    keywords:
      'agent hub, protocolo a2a v1.0, model context protocol mcp, passaporte did key, interoperabilidade openride, agentes ia soberanos, sekundo',
    highlights: [
      'Descoberta oficial /.well-known/agent-card.json & JSON-RPC 2.0',
      'Servidor MCP pronto: npx -y @heisslab/sekundo-mcp (23 tools)',
      'Identidade criptográfica did:key + portão de aprovação humana HITL',
    ],
    accentColor: '#3B82F6',
    secondaryColor: '#06B6D4',
    ogImagePath: '/og/sekundo-agent-hub.png',
    iconPath: '/icons/routes/agent-hub.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.95,
    changefreq: 'weekly',
    schemaCategory: 'DeveloperApplication',
    breadcrumbName: 'Agent Hub A2A & MCP',
  },
  {
    path: '/csv-import',
    slug: 'csv-import',
    htmlFile: 'csv-import.html',
    title: 'Central Omni-CSV, Excel & GIS · Sekundo',
    headline: 'Central Omni-CSV, Excel & GIS',
    badge: 'INGESTÃO DE DADOS',
    microTag: 'CSV · XLSX · KML · JSON',
    cardSubtitle:
      'Importe planilhas CSV/Excel e mapas KML/GeoJSON com detecção automática de colunas, sanitização e pré-validação.',
    description:
      'Importador universal Omni-CSV e GIS do Sekundo: converta planilhas CSV, XLSX e arquivos KML/GeoJSON em escalas, finanças e territórios validados.',
    keywords:
      'importar csv excel, converter planilha territorio, ingestao dados kml geojson, sanitizacao dados local-first, omni csv, sekundo',
    highlights: [
      'Auto-detecção inteligente de colunas para Finanças, Escalas e Mapas',
      'Validação determinística local antes de gravar no workspace',
      'Zero upload para servidores externos: parsing 100% no navegador',
    ],
    accentColor: '#10B981',
    secondaryColor: '#3B82F6',
    ogImagePath: '/og/sekundo-csv-import.png',
    iconPath: '/icons/routes/csv-import.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.8,
    changefreq: 'monthly',
    schemaCategory: 'UtilitiesApplication',
    breadcrumbName: 'Central Omni-CSV',
  },
  {
    path: '/create-event',
    slug: 'create-event',
    htmlFile: 'create-event.html',
    title: 'Nova Base Multi-Engine · Sekundo',
    headline: 'Criar Nova Base Multi-Engine',
    badge: 'TEMPLATES & BLUEPRINTS',
    microTag: '10 ENGINES EM 1 CLIQUE',
    cardSubtitle:
      'Inicialize um workspace completo escolhendo templates prontos para Escalas, Territórios, Eventos, Torneios ou Incidentes.',
    description:
      'Assistente de criação de novos workspaces multi-engine no Sekundo: comece em segundos com modelos prontos e estrutura configurada.',
    keywords:
      'criar workspace sekundo, templates eventos escalas, nova base multi-engine, inicializar projeto local-first, sekundo',
    highlights: [
      'Blueprints prontos para Escalas, Territórios, Régie, ICS e Torneios',
      'Ative apenas as engines necessárias para cada operação',
      'Estrutura pronta para sincronização Drive ou P2P desde o minuto zero',
    ],
    accentColor: '#38BDF8',
    secondaryColor: '#8B5CF6',
    ogImagePath: '/og/sekundo-create-event.png',
    iconPath: '/icons/routes/create-event.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.75,
    changefreq: 'monthly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Nova Base',
  },
  {
    path: '/ics-command',
    slug: 'ics-command',
    htmlFile: 'ics-command.html',
    title: 'Comando de Incidentes ICS & NIMS · Sekundo',
    headline: 'Comando de Incidentes (ICS / NIMS)',
    badge: 'CRISE & RESPOSTA RÁPIDA',
    microTag: 'ICS · CADEIA DE COMANDO',
    cardSubtitle:
      'Coordene equipes de resposta, recursos críticos, cadeia de comando e log de ocorrências mesmo sem conexão à internet.',
    description:
      'Módulo de Sistema de Comando de Incidentes (ICS/NIMS) do Sekundo: organograma operacional, alocação de recursos e registro cronológico 100% offline.',
    keywords:
      'sistema comando incidentes ics, nims gestao crise, sala situacao offline, log ocorrencias emergencia, resposta rapida, sekundo',
    highlights: [
      'Estrutura padronizada ICS/NIMS: Comando, Operações e Logística',
      'Diário de bordo cronológico imutável com timestamps locais',
      'Resiliência total offline para operações críticas em campo',
    ],
    accentColor: '#F97316',
    secondaryColor: '#EF4444',
    ogImagePath: '/og/sekundo-ics-command.png',
    iconPath: '/icons/routes/ics-command.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    schemaCategory: 'UtilitiesApplication',
    breadcrumbName: 'Comando ICS / NIMS',
  },
  {
    path: '/run-of-show',
    slug: 'run-of-show',
    htmlFile: 'run-of-show.html',
    title: 'Mesa de Corte & Régie ao Vivo · Sekundo',
    headline: 'Mesa de Corte & Régie (Run of Show)',
    badge: 'PRODUÇÃO AO VIVO · RÉGIE',
    microTag: 'CUES · CRONÔMETRO LIVE',
    cardSubtitle:
      'Sincronize roteiro minuto a minuto, deixas de áudio/vídeo, cronômetro regressivo e status de palco em tempo real.',
    description:
      'Engine de Run of Show e Régie ao vivo do Sekundo: controle roteiros de eventos, cronômetros de blocos, cues técnicos e atrasos acumulados.',
    keywords:
      'run of show app, regie ao vivo, mesa de corte roteiro, cronometro eventos palco, escaleta producao audiovisual, sekundo',
    highlights: [
      'Escaleta minuto a minuto com recálculo automático de atrasos',
      'Marcação clara de cues de som, luz, vídeo e apresentadores',
      'Visualização de alto contraste para cabines de áudio e vídeo',
    ],
    accentColor: '#F43F5E',
    secondaryColor: '#F59E0B',
    ogImagePath: '/og/sekundo-run-of-show.png',
    iconPath: '/icons/routes/run-of-show.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    schemaCategory: 'MultimediaApplication',
    breadcrumbName: 'Mesa de Corte & Régie',
  },
  {
    path: '/tournament-bracket',
    slug: 'tournament-bracket',
    htmlFile: 'tournament-bracket.html',
    title: 'Chaves & Emparceiramento Suíço · Sekundo',
    headline: 'Chaves & Sistema Suíço de Torneios',
    badge: 'COMPETIÇÕES · CHAVEAMENTO',
    microTag: 'SUÍÇO · MATA-MATA · BUCHHOLZ',
    cardSubtitle:
      'Gerencie campeonatos com emparceiramento Suíço, eliminatórias simples/duplas e critérios automáticos de desempate.',
    description:
      'Motor determinístico de torneios do Sekundo: gera rodadas no Sistema Suíço, chaves mata-mata, tabela de classificação e desempates Buchholz offline.',
    keywords:
      'gerador chaves torneio, emparceiramento suico, tabela campeonato offline, criterio desempate buchholz, chaveamento mata-mata, sekundo',
    highlights: [
      'Emparceiramento Suíço determinístico e chaves eliminatórias',
      'Cálculo instantâneo de pontuação, saldo e desempate Buchholz',
      'Ideal para xadrez, e-sports, esportes escolares e ligas locais',
    ],
    accentColor: '#EAB308',
    secondaryColor: '#F97316',
    ogImagePath: '/og/sekundo-tournament-bracket.png',
    iconPath: '/icons/routes/tournament-bracket.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    schemaCategory: 'GameApplication',
    breadcrumbName: 'Chaves & Torneios',
  },
  {
    path: '/share',
    slug: 'share',
    htmlFile: 'share.html',
    title: 'Sincronização Google Drive Privado · Sekundo',
    headline: 'Sincronização Google Drive Privado',
    badge: 'NUVEM SOBERANA · DRIVE',
    microTag: 'OAUTH PRIVADO · SHEETS',
    cardSubtitle:
      'Conecte sua própria conta Google Drive para sincronizar planilhas e workspaces sem depender de banco de terceiros.',
    description:
      'Central de sincronização soberana com Google Drive no Sekundo: publique e sincronize workspaces na sua própria planilha Google com controle total de acesso.',
    keywords:
      'sincronizar google drive privado, google sheets backend soberano, compartilhamento seguro workspace, sem servidor terceiros, sekundo',
    highlights: [
      'Os dados vivem na SUA planilha Google Drive — zero vendor lock-in',
      'Controle fino de leitura e edição pelas permissões nativas do Google',
      'Ideal para equipes pequenas sem custo de infraestrutura cloud',
    ],
    accentColor: '#2563EB',
    secondaryColor: '#10B981',
    ogImagePath: '/og/sekundo-share.png',
    iconPath: '/icons/routes/share.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.8,
    changefreq: 'monthly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Google Drive Privado',
  },
  {
    path: '/guia',
    slug: 'guia',
    htmlFile: 'guia.html',
    title: 'Central de Guias & Vídeos Passo a Passo · Sekundo',
    headline: 'Central de Guias & Vídeos Interativos',
    badge: 'TUTORIAIS · VÍDEOS EM 1080P',
    microTag: 'DRIVE · IMPORT/EXPORT · AGENTES IA',
    cardSubtitle:
      'Passo a passos interativos com checklists, snippets copiáveis e 3 vídeos tutoriais embutidos (Google Drive, Multi-Formato e Agentes IA).',
    description:
      'Guias passo a passo dentro do Sekundo v3: configure Google Drive Privado, importe/exporte planilhas (CSV, XLSX, KML, GeoJSON, PDF) e conecte seu Agente de IA (MCP 23 Tools & A2A v1.0).',
    keywords:
      'guia sekundo, tutorial google drive privado, importar exportar csv xlsx kml, conectar agente ia mcp a2a, did key, hitl, passo a passo sekundo',
    highlights: [
      'Trilha 1: Google Drive Privado, Papéis do Host (RBAC) e Google Picker',
      'Trilha 2: Importação & Exportação Multi-Formato (CSV, XLSX, KML, GeoJSON, PDF)',
      'Trilha 3: Automação com seu Agente de IA (MCP 23 Tools, A2A v1.0 e did:key)',
    ],
    accentColor: '#38BDF8',
    secondaryColor: '#10B981',
    ogImagePath: '/og/sekundo-guia.png',
    iconPath: '/icons/routes/guia.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    schemaCategory: 'EducationalApplication',
    breadcrumbName: 'Central de Guias',
  },
  {
    path: '/drive',
    slug: 'drive',
    htmlFile: 'drive.html',
    title: 'Espaço Privado Google Drive · Sekundo',
    headline: 'Espaço Privado Google Drive',
    badge: 'ACESSO RESTRITO · OAUTH',
    microTag: 'LEITOR & ADMIN · ZERO LINK PÚBLICO',
    cardSubtitle:
      'Visualize ou administre escalas e territórios direto da sua planilha privada com autenticação Google obrigatória.',
    description:
      'Leitor e painel administrativo privado do Google Drive no Sekundo: exige login Google autorizado e adapta automaticamente a interface para Leitor ou Admin.',
    keywords:
      'espaco privado google drive, leitor escalas google sheets, autenticacao google oauth, acesso restrito territorios, sekundo drive',
    highlights: [
      'Zero links públicos abertos: validação real de permissão Google Drive',
      'Detecção automática de perfil Leitor (somente consulta) ou Admin',
      'Importação em 1 clique para o workspace local offline do Sekundo',
    ],
    accentColor: '#0284C7',
    secondaryColor: '#22C55E',
    ogImagePath: '/og/sekundo-drive.png',
    iconPath: '/icons/routes/drive.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.8,
    changefreq: 'monthly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Espaço Drive',
  },
  {
    path: '/p2p-sync',
    slug: 'p2p-sync',
    htmlFile: 'p2p-sync.html',
    title: 'Sincronização P2P WebRTC E2EE · Sekundo',
    headline: 'Sincronização P2P WebRTC E2EE',
    badge: 'CRIPTOGRAFIA PONTA A PONTA',
    microTag: 'WEBRTC · ZERO-KNOWLEDGE',
    cardSubtitle:
      'Pareie dispositivos diretamente via QR Code e WebRTC com criptografia ponta a ponta e relay zero-knowledge.',
    description:
      'Sincronização P2P criptografada do Sekundo: conecte celular e computador em tempo real via WebRTC e CRDT sem armazenar dados legíveis em servidores.',
    keywords:
      'sincronizacao p2p webrtc, criptografia ponta a ponta e2ee, zero knowledge sync, pareamento qr code offline, crdt multi dispositivo, sekundo',
    highlights: [
      'Túnel direto WebRTC entre dispositivos com criptografia E2EE',
      'Relay de sinalização Zero-Knowledge (o servidor nunca lê seus dados)',
      'Convergência automática de edições via HLC CRDT sem sobrescrita',
    ],
    accentColor: '#06B6D4',
    secondaryColor: '#8B5CF6',
    ogImagePath: '/og/sekundo-p2p-sync.png',
    iconPath: '/icons/routes/p2p-sync.png',
    robots: ROBOTS_INDEX,
    includeInSitemap: true,
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    schemaCategory: 'UtilitiesApplication',
    breadcrumbName: 'Sync P2P WebRTC',
  },
  {
    path: '/view',
    slug: 'view',
    htmlFile: 'view.html',
    title: 'Visualizador Colaborativo E2EE · Sekundo',
    headline: 'Visualizador Colaborativo E2EE',
    badge: 'VISUALIZAÇÃO SEGURA',
    microTag: 'LINK CIFRADO · LEITURA',
    cardSubtitle:
      'Abra um recorte de agenda, território ou documento compartilhado com decifragem local direta no seu navegador.',
    description:
      'Visualizador colaborativo criptografado do Sekundo: decifra pacotes compartilhados localmente no navegador sem expor chaves ao servidor.',
    keywords: 'visualizador colaborativo, link cifrado e2ee, abrir pacote sekundo',
    highlights: [
      'Decifragem realizada 100% no dispositivo do destinatário',
      'Leitura limpa em celular ou desktop sem precisar criar conta',
      'Acesso restrito exclusivamente ao escopo autorizado no link',
    ],
    accentColor: '#64748B',
    secondaryColor: '#3B82F6',
    ogImagePath: '/og/sekundo-view.png',
    iconPath: '/icons/routes/view.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    sitemapPriority: 0.3,
    changefreq: 'monthly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Visualizador',
  },
  {
    path: '/s/[id]',
    slug: 'shared-scope',
    htmlFile: 's/[id].html',
    title: 'Escopo Compartilhado Protegido · Sekundo',
    headline: 'Escopo Compartilhado · Sekundo',
    badge: 'LINK CURTO PROTEGIDO · E2EE',
    microTag: 'ABRA NO SEKUNDO PWA',
    cardSubtitle:
      'Você recebeu um recorte seguro (escala, mapa de território ou documento). Abra para visualizar no Sekundo.',
    description:
      'Link compartilhado protegido do Sekundo: visualize o território, escala ou documento enviado com segurança e privacidade direto no navegador.',
    keywords: 'escopo compartilhado sekundo, link protegido, visualizar escala territorio',
    highlights: [
      'Carregamento instantâneo no celular — não exige cadastro',
      'Escopo isolado com proteção criptográfica ponta a ponta',
      'Compatível com GPS de campo, leitura offline e impressão PDF',
    ],
    accentColor: '#3B82F6',
    secondaryColor: '#10B981',
    ogImagePath: '/og/sekundo-shared-scope.png',
    iconPath: '/icons/routes/shared-scope.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    sitemapPriority: 0.2,
    changefreq: 'monthly',
    schemaCategory: 'ProductivityApplication',
    breadcrumbName: 'Escopo Compartilhado',
  },
]

/**
 * Sub-rotas de /coin/* geradas pelo Expo Router.
 * Compartilham o card visual e o ícone do Coin-Engine, com canonical em /coin
 * (evitando canibalização de SEO) e títulos próprios para compartilhamento.
 */
export const SEKUNDO_COIN_SUBROUTES = [
  {
    path: '/coin/charts',
    htmlFile: 'coin/charts.html',
    title: 'Gráficos & Fluxo Financeiro · Coin-Engine · Sekundo',
    description:
      'Análise visual de receitas, despesas e evolução patrimonial no Coin-Engine do Sekundo. 100% Local-First e gratuito no navegador.',
    canonicalPath: '/coin',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    schemaCategory: 'FinanceApplication',
    breadcrumbName: 'Gráficos Coin-Engine',
  },
  {
    path: '/coin/transactions',
    htmlFile: 'coin/transactions.html',
    title: 'Lançamentos & Extrato · Coin-Engine · Sekundo',
    description:
      'Registro, filtros avançados e categorização determinística de lançamentos financeiros no Coin-Engine do Sekundo.',
    canonicalPath: '/coin',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    schemaCategory: 'FinanceApplication',
    breadcrumbName: 'Lançamentos Coin-Engine',
  },
  {
    path: '/coin/metrics',
    htmlFile: 'coin/metrics.html',
    title: 'Indicadores & DRE Anual · Coin-Engine · Sekundo',
    description:
      'Métricas mensais, taxa de poupança, margem operacional e projeção anual no Coin-Engine do Sekundo.',
    canonicalPath: '/coin',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    schemaCategory: 'FinanceApplication',
    breadcrumbName: 'Indicadores Coin-Engine',
  },
  {
    path: '/coin/settings',
    htmlFile: 'coin/settings.html',
    title: 'Configurações, API & BYOK · Coin-Engine · Sekundo',
    description:
      'Configure chaves X-Spreadsheet-Key, integração OpenRide, backups locais e chave BYOK no Coin-Engine do Sekundo.',
    canonicalPath: '/coin',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    schemaCategory: 'FinanceApplication',
    breadcrumbName: 'Configurações Coin-Engine',
  },
  {
    path: '/coin/chat',
    htmlFile: 'coin/chat.html',
    title: 'Consultor Financeiro BYOK · Coin-Engine · Sekundo',
    description:
      'Interface financeira compatível com agentes externos e chave BYOK do próprio usuário no Coin-Engine do Sekundo.',
    canonicalPath: '/coin',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    schemaCategory: 'FinanceApplication',
    breadcrumbName: 'Consultor Coin-Engine',
  },
  {
    path: '/coin/login',
    htmlFile: 'coin/login.html',
    title: 'Conectar Planilha · Coin-Engine · Sekundo',
    description: 'Conecte sua planilha financeira local ou sincronizada no Coin-Engine do Sekundo.',
    canonicalPath: '/coin',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    schemaCategory: 'FinanceApplication',
    breadcrumbName: 'Acesso Coin-Engine',
  },
  {
    path: '/coin/register',
    htmlFile: 'coin/register.html',
    title: 'Nova Planilha · Coin-Engine · Sekundo',
    description: 'Inicialize uma nova base financeira soberana no Coin-Engine do Sekundo.',
    canonicalPath: '/coin',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    schemaCategory: 'FinanceApplication',
    breadcrumbName: 'Registro Coin-Engine',
  },
  {
    path: '/coin/api-test',
    htmlFile: 'coin/api-test.html',
    title: 'Diagnóstico API · Coin-Engine · Sekundo',
    description: 'Console de verificação de endpoints REST e chaves da API do Coin-Engine.',
    canonicalPath: '/coin',
    ogImagePath: '/og/sekundo-coin.png',
    iconPath: '/icons/routes/coin.png',
    robots: ROBOTS_NOINDEX,
    includeInSitemap: false,
    schemaCategory: 'DeveloperApplication',
    breadcrumbName: 'Diagnóstico API',
  },
]

export const ALL_SEKUNDO_ROUTES = [
  ...SEKUNDO_PRIMARY_ROUTES,
  ...SEKUNDO_COIN_SUBROUTES,
]

export function getSekundoCanonicalUrl(meta) {
  const p = meta.canonicalPath ?? meta.path
  if (p === '/') return `${SEKUNDO_ORIGIN}/`
  if (p === '/s/[id]') return `${SEKUNDO_ORIGIN}/s/`
  return `${SEKUNDO_ORIGIN}${p}`
}

export function getSekundoAbsoluteOgImage(meta) {
  return `${SEKUNDO_ORIGIN}${meta.ogImagePath}`
}

export function buildSekundoRouteJsonLd(meta) {
  const canonicalUrl = getSekundoCanonicalUrl(meta)
  const ogImageUrl = getSekundoAbsoluteOgImage(meta)

  const appNode = {
    '@type': meta.path === '/' ? 'SoftwareApplication' : 'WebApplication',
    '@id': `${canonicalUrl}#app`,
    name: meta.title,
    description: meta.description,
    url: canonicalUrl,
    image: ogImageUrl,
    applicationCategory: meta.schemaCategory || 'ProductivityApplication',
    operatingSystem: 'Web, Android, iOS, Windows, macOS, Linux',
    inLanguage: 'pt-BR',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'BRL',
    },
    author: {
      '@type': 'Person',
      name: 'Augusto Heiss',
      url: `${PORTAL_ORIGIN}/sobre`,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Heiss-Lab',
      url: PORTAL_ORIGIN,
      logo: {
        '@type': 'ImageObject',
        url: `${SEKUNDO_ORIGIN}/icons/icon-512.png`,
      },
    },
  }

  const breadcrumbItems = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Sekundo',
      item: `${SEKUNDO_ORIGIN}/`,
    },
  ]
  if (meta.path !== '/') {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 2,
      name: meta.breadcrumbName || meta.title.split('·')[0].trim(),
      item: canonicalUrl,
    })
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      appNode,
      {
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbItems,
      },
    ],
  }
}
