// ──────────────────────────────────────────────────────────────────────────────
// scripts/seo-routes-loader.mjs — Carregador ESM Node Nativo (Zero Dependências)
// Lê as rotas estáticas e extrai automaticamente todas as aulas de src/data/content.ts
// ──────────────────────────────────────────────────────────────────────────────
import fs from 'fs'
import path from 'path'

export const SITE_ORIGIN = 'https://heisslab.com.br'
export const SITE_NAME = 'Heiss-Lab · Matemática Soberana & IA'

export const STATIC_ROUTES_META = [
  {
    path: '/',
    title: 'Heiss-Lab & Logic Defense · Matemática Soberana, IA e Jogos de Lógica',
    description:
      'Portal educacional de Matemática Soberana e IA: 6 jogos cognitivos no navegador, ferramentas local-first (CV Maker, Sekundo, Moeda) e acervo aberto em LaTeX.',
    keywords:
      'Heiss Lab, Logic Defense, matemática soberana, jogos de matemática, cálculo mental, Hack Japonês, Augusto Heiss, edtech, IA na educação',
    badge: 'PORTAL EDUCACIONAL & LAB DE IA',
    cardSubtitle: 'Onde a Matemática, a Filosofia e a Engenharia de IA se encontram',
    emoji: '🏛️',
    accentColor: '#38bdf8',
    secondaryColor: '#a855f7',
    iconPath: '/favicon.png',
    ogImagePath: '/og/home.png',
    ogType: 'website',
    schemaType: 'WebSite',
    sitemapPriority: 1.0,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      '6 Jogos Matemáticos no Navegador (Zero Game Over)',
      '5 Ferramentas Soberanas de IA & Produtividade Local-First',
      '18 Aulas e Apostilas Abertas em LaTeX + 40 Vídeos',
    ],
  },
  {
    path: '/jogos',
    title: 'Jogos de Matemática e Raciocínio Lógico no Navegador · Heiss-Lab',
    description:
      'Jogue 6 jogos educativos de matemática direto no navegador: Logic Defense, Logic Ascension, Logic Invaders, Logic Friction 3D, Logic Tetris e Logic Battle.',
    keywords:
      'jogos de matemática, raciocínio lógico, cálculo mental, PEMDAS, jogos educativos online, Logic Defense, Logic Tetris, Logic Battle, Heiss Lab',
    badge: 'SUÍTE DE 6 JOGOS COGNITIVOS',
    cardSubtitle: 'Treine cálculo mental, PEMDAS e álgebra em tempo real sem instalação',
    emoji: '🎮',
    accentColor: '#00d4ff',
    secondaryColor: '#7c3aed',
    iconPath: '/icons/icon-jogos.png',
    ogImagePath: '/og/jogos-hub.png',
    ogType: 'website',
    schemaType: 'CollectionPage',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      'Logic Defense (Tower Defense) & Logic Ascension (RPG PEMDAS)',
      'Logic Invaders (Arcade) & Logic Friction (Arena 3D WebGL)',
      'Logic Tetris & Logic Battle (Genesis Edition · Portões & Reino)',
    ],
  },
  {
    path: '/jogos/logic-defense',
    title: 'Logic Defense · Tower Defense de Cálculo Mental | Heiss-Lab',
    description:
      'Defenda o Museu dos Números contra invasores resolvendo contas em tempo real. Construa torres, gerencie energia e gire a Roleta SPIN Esfera no navegador.',
    keywords:
      'Logic Defense, tower defense matemático, jogo de cálculo mental, museu dos números, jogos educativos matemática, Heiss Lab',
    badge: 'JOGO #01 · TOWER DEFENSE MATEMÁTICO',
    cardSubtitle: 'O Museu dos Números — Construa torres com a velocidade do seu cálculo mental',
    emoji: '🏰',
    accentColor: '#f59e0b',
    secondaryColor: '#ef4444',
    iconPath: '/icons/icon-logic-defense.png',
    ogImagePath: '/og/jogo-logic-defense.png',
    ogType: 'website',
    schemaType: 'VideoGame',
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    includeInSitemap: true,
    highlights: [
      'Ondas progressivas de cálculo mental e aritmética rápida',
      'Construção tática de torres e Roleta de Buffs SPIN Esfera',
      'Jogue grátis no navegador (PC e Mobile) sem cadastro',
    ],
  },
  {
    path: '/jogos/logic-ascension',
    title: 'Logic Ascension · Arena 3D, Duelo 1v1 & PvP Guerra da Ascensão | Heiss-Lab',
    description:
      'RPG e Arena 3D WebGL2 de Matemática e PEMDAS com exploração procedural, Duelo 1v1 Tela Dividida N64, Modo Forja (?raid=) e PvP Online Guerra da Ascensão (3v3, 5v5 e 15v15).',
    keywords:
      'Logic Ascension, Guerra da Ascensão, multiplayer matemática PvP, RPG matemático 3D, ordem das operações, PEMDAS, expressões numéricas, jogo educativo online, Heiss Lab',
    badge: 'JOGO #02 · ARENA 3D & PVP GUERRA DA ASCENSÃO',
    cardSubtitle: 'Masmorra 3D, Duelo 1v1 Tela Dividida e PvP Online 5v5 / 15v15 sem pausar o mundo',
    emoji: '🗺️',
    accentColor: '#a855f7',
    secondaryColor: '#ec4899',
    iconPath: '/icons/icon-logic-ascension.png',
    ogImagePath: '/og/jogo-logic-ascension.png',
    ogType: 'website',
    schemaType: 'VideoGame',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      'Guerra da Ascensão: PvP autoritativo em tempo real (3v3, 5v5, Sala de Aula 15v15 e Partida Rápida com Bots)',
      'Motor 3D WebGL2 estilo UE5 + Modo HD 2D + Duelo 1v1 Tela Dividida N64 e Forja de Cidadelas (?raid=)',
      '4 Tiers de cálculo mental, frações e PEMDAS em alta velocidade sem pausar a arena',
    ],
  },
  {
    path: '/jogos/logic-invaders',
    title: 'Logic Invaders · Arcade Shooter de Cálculo Mental Reflexivo | Heiss-Lab',
    description:
      'Naves alienígenas descem carregando equações e sua munição são os números. Atire a resposta certa ou veja o inimigo acelerar com Feedback Elástico (Zero Game Over).',
    keywords:
      'Logic Invaders, space invaders matemático, arcade shooter educativo, cálculo mental rápido, feedback elástico, Heiss Lab',
    badge: 'JOGO #03 · ARCADE SHOOTER REFLEXIVO',
    cardSubtitle: 'Sua munição são os Números — Destrua equações em queda livre sem Game Over',
    emoji: '👾',
    accentColor: '#00d4ff',
    secondaryColor: '#3b82f6',
    iconPath: '/icons/icon-logic-invaders.png',
    ogImagePath: '/og/jogo-logic-invaders.png',
    ogType: 'website',
    schemaType: 'VideoGame',
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    includeInSitemap: true,
    highlights: [
      'Estética Retro-Arcade combinada com neurociência cognitiva',
      'Sistema Elastic Feedback: erros aceleram o desafio sem punição fatal',
      'Treinamento de reflexo aritmético sob pressão controlada',
    ],
  },
  {
    path: '/jogos/logic-friction',
    title: 'Logic Friction · Arena 3D WebGL de Aritmética e Física Real | Heiss-Lab',
    description:
      'Arena 3D com física Rapier e Three.js no navegador. Movimentação WASD, combate corpo-a-corpo, construção de torres e equações 3D para desbloquear buffs divinos.',
    keywords:
      'Logic Friction, jogo 3D matemática, WebGL Three.js educativo, ARPG torre defense 3D, PEMDAS aritmética, Heiss Lab',
    badge: 'JOGO #04 · ARENA 3D WEBGL & FÍSICA REAL',
    cardSubtitle: 'Combate 3D em tempo real onde equações resolvidas concedem poderes divinos',
    emoji: '🏟️',
    accentColor: '#10b981',
    secondaryColor: '#06b6d4',
    iconPath: '/icons/icon-logic-friction.png',
    ogImagePath: '/og/jogo-logic-friction.png',
    ogType: 'website',
    schemaType: 'VideoGame',
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    includeInSitemap: true,
    highlights: [
      'Motor 3D React Three Fiber + Física Rapier direto no navegador',
      'Movimentação livre WASD, construção física e chefes Voxel',
      'Espiral infinita de Aritmética e PEMDAS integrada ao combate',
    ],
  },
  {
    path: '/jogos/logic-tetris',
    title: 'Logic Tetris (Genesis Edition) · Puzzle Base-10 e Protocolo Fênix 142857 | Heiss-Lab',
    description:
      'Onde a Matemática salva sua vida na Matriz 10x20. Use atalhos visuais Heiss-Lab para metamorfosear peças [M], selar buracos [B] e ativar o Protocolo Fênix 142857.',
    keywords:
      'Logic Tetris, tetris matemático, Genesis Edition, protocolo fênix 142857, cálculo mental base 10, códice Heiss Lab',
    badge: 'JOGO #05 · PUZZLE ESPACIAL BASE-10',
    cardSubtitle: 'Metamorfoseie peças, sele buracos com Cristais Dourados e vença o Top-Out com Matemática',
    emoji: '🧱',
    accentColor: '#38bdf8',
    secondaryColor: '#a855f7',
    iconPath: '/icons/icon-logic-tetris.png',
    ogImagePath: '/og/jogo-logic-tetris.png',
    ogType: 'website',
    schemaType: 'VideoGame',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      '3 Milagres Matemáticos ativos: Metamorfose [M], Cristal [B] e Fênix 142857',
      'Códice Heiss-Lab integrado com hacks visuais de cálculo mental',
      'Zero Game Over arbitrário: sua mente é o último escudo na matriz 10×20',
    ],
  },
  {
    path: '/jogos/logic-battle',
    title: 'Logic Battle (Genesis Edition) · A Ponte dos Portões & O Reino | Heiss-Lab',
    description:
      'Guie sua legião por portões aritméticos 100% honestos, funda 10 soldados em Pelotões Posicionais (Vai-Um), dome 20 Pegadinhas com Fichas de Resgate e conquiste o Reino.',
    keywords:
      'Logic Battle, jogo dos portões matemáticos, crowd runner matemática, pegadinhas matemáticas, pelotões posicionais base 10, Heiss Lab',
    badge: 'JOGO #06 · CROWD RUNNER & REINO MATEMÁTICO',
    cardSubtitle: 'A Ponte dos Portões Honestos, Fusão Vai-Um e 20 Pegadinhas da Intuição',
    emoji: '⚔️',
    accentColor: '#facc15',
    secondaryColor: '#38bdf8',
    iconPath: '/icons/icon-logic-battle.png',
    ogImagePath: '/og/jogo-logic-battle.png',
    ogType: 'website',
    schemaType: 'VideoGame',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      'Mundo 1 (Ponte dos Portões 60fps) + Mundo 2 (Reino & Cidadela)',
      '20 Pegadinhas da Intuição com Fichas de Resgate Socráticas',
      'Pelotões Posicionais na Base 10 (Fusão Vai-Um: 1 · 10 · 0,1k · 1k...)',
    ],
  },
  {
    path: '/laboratorio',
    title: 'Laboratório de IA & Ferramentas Soberanas Local-First · Heiss-Lab',
    description:
      'Explore as ferramentas SaaS gratuitas e pesquisas de IA do Heiss-Lab: CV Maker 3.0, Sekundo Event Scheduler, Assistente Moeda, Gerador de Ocorrências e API Port.',
    keywords:
      'Laboratório Heiss Lab, ferramentas IA gratuitas, CV Maker, Sekundo, Assistente Moeda, Gerador de Ocorrências, API Port, local-first',
    badge: 'LABORATÓRIO DE ENGENHARIA & IA',
    cardSubtitle: '5 Ferramentas Soberanas Local-First + 40 Vídeos de Pesquisa em IA e Educação',
    emoji: '🔬',
    accentColor: '#a855f7',
    secondaryColor: '#38bdf8',
    iconPath: '/icons/icon-laboratorio.png',
    ogImagePath: '/og/laboratorio-hub.png',
    ogType: 'website',
    schemaType: 'CollectionPage',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      'CV Maker 3.0 (YAML/PDF) & Sekundo (Planejador Local-First)',
      'Assistente Moeda (Finanças) & Gerador de Ocorrências Escolares PDF',
      'Porta USB Universal (OpenAPI) + Acervo de 40 Vídeos em Co-criação com IA',
    ],
  },
  {
    path: '/laboratorio/cv-maker',
    title: 'CV Maker 3.0 · Compilador Universal de Currículos em YAML e PDF com IA | Heiss-Lab',
    description:
      'Crie currículos de alta densidade com 5 arquétipos em YAML, fórmula X-Y-Z do Google, editor visual Canvas livre, temas executivos e exportação PDF/HTML perfeita.',
    keywords:
      'CV Maker Heiss Lab, gerador de currículo IA, currículo YAML PDF, fórmula XYZ Google, compilador de currículos, currículo executivo grátis',
    badge: 'FERRAMENTA SAAS · IA & CARREIRAS',
    cardSubtitle: 'Engenharia de Currículos em YAML, Estúdio Canvas Livre e PDF de Alta Densidade',
    emoji: '📄',
    accentColor: '#3b82f6',
    secondaryColor: '#8b5cf6',
    iconPath: '/icons/icon-cv-maker.png',
    ogImagePath: '/og/tool-cv-maker.png',
    ogType: 'website',
    schemaType: 'SoftwareApplication',
    sitemapPriority: 0.95,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      '5 Arquétipos em YAML + Fórmula de Impacto X-Y-Z do Google',
      'Motor RealDOMSpatialBudgeter: paginação A4 sem cortes órfãos',
      'Estúdio Visual Canvas Livre + Exportação PDF Vetorial e HTML Offline',
    ],
  },
  {
    path: '/cv-maker',
    canonicalPath: '/laboratorio/cv-maker',
    title: 'CV Maker 3.0 · Compilador Universal de Currículos em YAML e PDF com IA | Heiss-Lab',
    description:
      'Crie currículos de alta densidade com 5 arquétipos em YAML, fórmula X-Y-Z do Google, editor visual Canvas livre, temas executivos e exportação PDF/HTML perfeita.',
    keywords:
      'CV Maker Heiss Lab, gerador de currículo IA, currículo YAML PDF, fórmula XYZ Google, compilador de currículos',
    badge: 'FERRAMENTA SAAS · IA & CARREIRAS',
    cardSubtitle: 'Engenharia de Currículos em YAML, Estúdio Canvas Livre e PDF de Alta Densidade',
    emoji: '📄',
    accentColor: '#3b82f6',
    secondaryColor: '#8b5cf6',
    iconPath: '/icons/icon-cv-maker.png',
    ogImagePath: '/og/tool-cv-maker.png',
    ogType: 'website',
    schemaType: 'SoftwareApplication',
    sitemapPriority: 0.8,
    changefreq: 'weekly',
    includeInSitemap: false,
    highlights: [
      '5 Arquétipos em YAML + Fórmula de Impacto X-Y-Z do Google',
      'Motor RealDOMSpatialBudgeter: paginação A4 sem cortes órfãos',
      'Estúdio Visual Canvas Livre + Exportação PDF Vetorial e HTML Offline',
    ],
  },
  {
    path: '/laboratorio/sekundo',
    title: 'Sekundo · Planejador Local-First de Finanças, Rotinas, Mapas e PDFs | Heiss-Lab',
    description:
      'Planejador agnóstico e 100% Local-First com chaves hierárquicas infinitas, sincronização P2P WebRTC efêmera, mapas interativos e preenchimento inteligente de PDFs.',
    keywords:
      'Sekundo, Sekundo Heiss Lab, planejador de eventos local-first, sincronização WebRTC P2P, gestão de rotinas e finanças, mapeador de PDF',
    badge: 'FERRAMENTA SAAS · PRODUTIVIDADE SOBERANA',
    cardSubtitle: 'Planejador de Eventos, Finanças, Territórios e Estúdio PDF 100% Local-First',
    emoji: '📅',
    accentColor: '#f59e0b',
    secondaryColor: '#10b981',
    iconPath: '/icons/icon-sekundo.png',
    ogImagePath: '/og/tool-sekundo.png',
    ogType: 'website',
    schemaType: 'SoftwareApplication',
    sitemapPriority: 0.95,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      'Arquitetura 100% Local-First: privacidade absoluta sem banco em nuvem',
      'Sincronização P2P WebRTC efêmera entre dispositivos via QR/Código',
      'Mapeamento híbrido de PDFs, escalas de eventos, finanças (Coin-Engine) e territórios',
    ],
  },
  {
    path: '/laboratorio/ocorrencias',
    title: 'Gerador de Ocorrências Escolares em PDF com IA (Zero Dados Retidos) | Heiss-Lab',
    description:
      'Faça upload do formulário escolar em PDF, redija ou formalize o relato pedagógico e preencha o documento oficial com precisão milimétrica. Zero dados armazenados.',
    keywords:
      'Gerador de Ocorrências, ocorrências escolares PDF, preenchimento automático PDF escolar, IA para professores, Heiss Lab',
    badge: 'FERRAMENTA SAAS · AUTOMATIZAÇÃO PEDAGÓGICA',
    cardSubtitle: 'Mapeamento e Preenchimento Inteligente de Formulários Escolares em PDF',
    emoji: '📋',
    accentColor: '#06b6d4',
    secondaryColor: '#3b82f6',
    iconPath: '/icons/icon-ocorrencias.png',
    ogImagePath: '/og/tool-ocorrencias.png',
    ogType: 'website',
    schemaType: 'SoftwareApplication',
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    includeInSitemap: true,
    highlights: [
      'Auto-descoberta de campos e solver tipográfico em PDFs oficiais',
      'Assinatura digital integrada e geração em lote via Web Workers',
      'Privacidade escolar blindada: processamento local sem retenção em banco',
    ],
  },
  {
    path: '/laboratorio/api-port',
    title: 'Porta USB Universal (API Port) · Interface Dinâmica OpenAPI | Heiss-Lab',
    description:
      'Conecte sistemas legados sem interface gráfica. Carregue qualquer contrato OpenAPI/Swagger e gere formulários validados, tabelas e exportação HAR automaticamente.',
    keywords:
      'API Port Heiss Lab, Porta USB Universal API, leitor OpenAPI dinâmico, cliente Swagger sem código, integração sistemas legados',
    badge: 'FERRAMENTA SAAS · INTEGRAÇÃO DE SISTEMAS',
    cardSubtitle: 'Transforme qualquer especificação OpenAPI em uma interface gráfica operacional na hora',
    emoji: '🔌',
    accentColor: '#ec4899',
    secondaryColor: '#8b5cf6',
    iconPath: '/icons/icon-api-port.png',
    ogImagePath: '/og/tool-api-port.png',
    ogType: 'website',
    schemaType: 'SoftwareApplication',
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    includeInSitemap: true,
    highlights: [
      'Parser dinâmico de contratos OpenAPI 3.x / JSON Schema',
      'Geração automática de formulários, validação de payload e tabelas',
      'Auditoria e exportação de tráfego HTTP em formato HAR padrão',
    ],
  },
  {
    path: '/diario',
    title: 'Diário de Bordo · Notas entre a Bancada, a Sala e o Código | Heiss-Lab',
    description:
      'Diário de bordo do Heiss-Lab: notas de Augusto Heiss sobre IA, limites humanos, integridade e fé. Pesquise por título, data ou citação.',
    keywords:
      'diário de bordo Heiss Lab, Augusto Heiss, IA e limites, etiqueta no martelo, integridade, fé e matemática',
    badge: 'DIÁRIO DE BORDO · HEISS-LAB',
    cardSubtitle: 'Reflexões honestas sobre IA, Matemática, limites e fé',
    emoji: '📓',
    accentColor: '#ffd700',
    secondaryColor: '#7c3aed',
    iconPath: '/icons/icon-diario.png',
    ogImagePath: '/og/diario.png',
    ogType: 'website',
    schemaType: 'CollectionPage',
    sitemapPriority: 0.8,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      'Busca por título, data de publicação e citação no texto',
      'Notas entre a bancada, a sala de aula e o código',
      'Tese humana, com o papel da IA declarado em cada entrada',
    ],
  },
  {
    path: '/diario/a-etiqueta-no-martelo',
    title: 'A Etiqueta no Martelo: Será que ter controle é a solução? | Heiss-Lab',
    description:
      'Diário #001, 15 de novembro de 2026. IA, CEOs, limites humanos e a integridade: a única coisa que realmente está nas nossas mãos.',
    keywords:
      'etiqueta no martelo, diário de bordo Heiss Lab, controle e IA, Salmo 119, integridade, Augusto Heiss',
    badge: 'DIÁRIO #001 · 15 NOV 2026',
    cardSubtitle: 'Notas sobre IA, limites humanos e a única coisa que está nas nossas mãos',
    emoji: '🔨',
    accentColor: '#ffd700',
    secondaryColor: '#00d4ff',
    iconPath: '/icons/icon-diario-001.png',
    ogImagePath: '/og/diario-001.png',
    ogType: 'article',
    schemaType: 'WebPage',
    sitemapPriority: 0.75,
    changefreq: 'yearly',
    includeInSitemap: true,
    highlights: [
      'Se você escrever sábio num martelo, ele não fica sábio',
      'O que está nas nossas mãos é a integridade',
      'Tese humana, revisão assistida declarada no selo do martelo',
    ],
  },
  {
    path: '/diario/placa-de-igreja-nao-salva-ninguem',
    title: 'Placa de igreja não salva ninguém | Heiss-Lab',
    description:
      'Diário #002, 16 de novembro de 2026. Placa de igreja não salva ninguém. O nome não mede a pessoa, e o contrato não é inteligente.',
    keywords:
      'placa de igreja, contrato por tempo determinado, diário de bordo Heiss Lab, Isaías 44, CNPJ, Augusto Heiss',
    badge: 'DIÁRIO #002 · 16 NOV 2026',
    cardSubtitle: 'Um contrato por tempo determinado.',
    emoji: '🪧',
    accentColor: '#ffd700',
    secondaryColor: '#7c3aed',
    iconPath: '/icons/icon-diario-002.png',
    ogImagePath: '/og/diario-002.png',
    ogType: 'article',
    schemaType: 'WebPage',
    sitemapPriority: 0.75,
    changefreq: 'yearly',
    includeInSitemap: true,
    highlights: [
      'Placa de igreja não salva ninguém',
      'O contrato não é inteligente; quem age é a pessoa',
      'O fruto fica de testemunho. O nome não salva',
    ],
  },
  {
    path: '/diario/automatizar-o-tempo-de-verdade',
    title: 'Automatizar o tempo de verdade | Heiss-Lab',
    description:
      'Diário #003, 28 de novembro de 2026. Dois bois no arado, escala de trabalho e os limites do que entregamos.',
    keywords:
      'automatizar o tempo, dois bois no arado, escala de trabalho, limites na automação, diário de bordo Heiss Lab, Mateus 5:3, Eclesiastes 6:3, Augusto Heiss',
    badge: 'DIÁRIO #003 · 28 NOV 2026',
    cardSubtitle: 'Dois bois no arado, escala de trabalho e os limites do que entregamos.',
    emoji: '⏳',
    accentColor: '#ffd700',
    secondaryColor: '#10b981',
    iconPath: '/icons/icon-diario-003.png',
    ogImagePath: '/og/diario-003.png',
    ogType: 'article',
    schemaType: 'WebPage',
    sitemapPriority: 0.75,
    changefreq: 'yearly',
    includeInSitemap: true,
    highlights: [
      'A fartura gerada pela automação não nos descansou; ela nos ocupou ainda mais',
      'A máquina entrega volume. O limite devolve o tempo',
      'Tese humana, revisão assistida declarada no selo do martelo',
    ],
  },
  {
    path: '/diario/eu-sou-um-viciado',
    title: 'Eu sou um viciado · Brainrot, Wanting e o Piloto Automático | Heiss-Lab',
    description:
      'Diário #004, 8 de dezembro de 2026. Sobre brainrot, Wanting vs. Liking, cassinos de bolso e como recuperar o freio do próprio cérebro.',
    keywords:
      'brainrot, wanting vs liking, dopamina, vício digital, redes sociais, neurociência, Matthew Perry, Henry David Thoreau, diário de bordo Heiss Lab, Augusto Heiss',
    badge: 'DIÁRIO #004 · 08 DEZ 2026',
    cardSubtitle:
      'Sobre brainrot, Wanting vs. Liking, cassinos de bolso e como recuperar o freio do próprio cérebro.',
    emoji: '🧠',
    accentColor: '#ffd700',
    secondaryColor: '#38bdf8',
    iconPath: '/icons/icon-diario-004.png',
    ogImagePath: '/og/diario-004.png',
    ogType: 'article',
    schemaType: 'WebPage',
    sitemapPriority: 0.75,
    changefreq: 'yearly',
    includeInSitemap: true,
    highlights: [
      'Dopamina não é prazer: é Wanting (busca) sem Liking (gostar)',
      'Trabalhar no computador ≠ fritar o cérebro no feed infinito',
      'Toda coisa grave começa pequena: a saída é achar a raiz',
    ],
  },
  {
    path: '/diario/sekundo-arquitetura-agent-native-a2a',
    title: 'Sekundo Sovereign v3 · Arquitetura Agent-Native, A2A v1.0, MCP e Google Drive Privado | Heiss-Lab',
    description:
      'Diário #005, 26 de dezembro de 2026. Como redesenhamos o Sekundo em uma plataforma Local-First preparada para Agentes de IA (A2A v1.0, did:key, MCP 23 Tools) e colaboração privada no Google Drive.',
    keywords:
      'Sekundo, arquitetura agent-native, protocolo A2A v1.0, MCP, Model Context Protocol, did:key, Ed25519, HITL, Local-First, Google Drive privado, Heiss-Lab, Augusto Heiss',
    badge: 'DIÁRIO #005 · ARQUITETURA AGENT-NATIVE & A2A',
    cardSubtitle:
      'Local-First, Passaporte did:key, 23 Tools MCP, Protocolo A2A v1.0 e Google Drive Privado sob controle humano (HITL).',
    emoji: '🤖',
    accentColor: '#38bdf8',
    secondaryColor: '#10b981',
    iconPath: '/icons/icon-diario-005.png',
    ogImagePath: '/og/diario-005.png',
    ogType: 'article',
    schemaType: 'Article',
    sitemapPriority: 0.85,
    changefreq: 'monthly',
    includeInSitemap: true,
    highlights: [
      'Motores determinísticos Local-First + 23 Tools MCP + descoberta A2A v1.0',
      'Google Drive privado por e-mail com papéis definidos pelo Host e Merge 3-Vias',
      '3 vídeos tutoriais embutidos e Central de Guias interativa em /guia',
    ],
  },
  {
    path: '/repositorio',
    title: 'Repositório Didático Aberto · Aulas de Matemática em LaTeX, PDFs e Vídeos | Heiss-Lab',
    description:
      'Acervo gratuito de Matemática e Filosofia: 18 apostilas completas em LaTeX/PDF, listas de desafios, músicas educativas e 40 vídeos organizados por trilhas temáticas.',
    keywords:
      'Repositório Heiss Lab, apostilas matemática PDF grátis, aulas LaTeX matemática, equações, frações, regra de três, números negativos, cálculo mental',
    badge: 'ACERVO DIDÁTICO ABERTO · CC BY-NC-SA 4.0',
    cardSubtitle: '18 Apostilas em LaTeX/PDF + 40 Vídeos em 9 Trilhas de Matemática Soberana',
    emoji: '📚',
    accentColor: '#38bdf8',
    secondaryColor: '#10b981',
    iconPath: '/icons/icon-repositorio.png',
    ogImagePath: '/og/repositorio-hub.png',
    ogType: 'website',
    schemaType: 'CollectionPage',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      'Trilhas completas: Equações, Frações, Porcentagem, Divisores e Regra de Três',
      'Apostilas originais diagramadas em LaTeX com download direto em PDF',
      'Licença aberta Creative Commons para uso livre por professores e alunos',
    ],
  },
  {
    path: '/repositorio/enem',
    title: 'Repositório ENEM de Matemática (803 Questões 2009–2026) · Busca e Dicas | Heiss-Lab',
    description:
      'Explore 803 questões oficiais de Matemática do ENEM (2009–2026) com busca por palavras ou frases, filtro por edição/tema, 3 dicas progressivas e resolução em LaTeX.',
    keywords:
      'questões ENEM matemática, banco de questões ENEM 2009 2026, busca questões ENEM, provas anteriores ENEM matemática comentadas, Heiss Lab',
    badge: 'ACERVO OFICIAL INEP · 803 QUESTÕES',
    cardSubtitle: '18 edições do ENEM (2009–2026) com busca full-text, dicas e figuras WebP',
    emoji: '🎓',
    accentColor: '#38bdf8',
    secondaryColor: '#6366f1',
    iconPath: '/icons/icon-repositorio-enem.png',
    ogImagePath: '/og/repositorio-enem.png',
    ogType: 'website',
    schemaType: 'CollectionPage',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      '803 questões oficiais (Q136–Q180) de 2009 a 2026 com gabarito verificado',
      'Busca por palavras/frases no enunciado ou referência ("pergunta 2 do enem 2023")',
      '3 dicas progressivas sem spoiler, resolução em LaTeX e envio direto ao Logic Battle',
    ],
  },
  {
    path: '/repositorio/senai',
    title: 'Repositório SENAI de Matemática (534 Questões CGE) · Busca e Dicas | Heiss-Lab',
    description:
      'Explore 534 questões oficiais de Matemática do SENAI (28 cadernos CGE de 2012 a 2023) com busca por frases, filtro vertical, 3 dicas e resolução comentada em LaTeX.',
    keywords:
      'questões SENAI matemática, prova SENAI CGE, banco de questões SENAI comentadas, processo seletivo SENAI matemática, Heiss Lab',
    badge: 'ACERVO OFICIAL SENAI · 534 QUESTÕES',
    cardSubtitle: '28 provas CGE do SENAI com filtro inteligente, figuras e resolução passo a passo',
    emoji: '⚙️',
    accentColor: '#f59e0b',
    secondaryColor: '#ef4444',
    iconPath: '/icons/icon-repositorio-senai.png',
    ogImagePath: '/og/repositorio-senai.png',
    ogType: 'website',
    schemaType: 'CollectionPage',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      '534 questões oficiais (Q21–Q40) de 28 processos seletivos CGE (2012–2023)',
      'Filtro instantâneo por número CGE, tema, dificuldade e palavras-chave do texto',
      'Resolução detalhada com rascunho livre, dicas progressivas e progresso local-first',
    ],
  },
  {
    path: '/repositorio/etec',
    title: 'Repositório ETEC de Matemática (115 Questões Vestibulinho) · Busca e Dicas | Heiss-Lab',
    description:
      'Explore 115 questões oficiais de Matemática do Vestibulinho ETEC (2016–2023) com busca por palavras do enunciado, filtro por edição, dicas e resolução comentada.',
    keywords:
      'questões ETEC matemática, vestibulinho ETEC provas anteriores, banco questões ETEC Centro Paula Souza, simulado ETEC, Heiss Lab',
    badge: 'ACERVO OFICIAL ETEC · 115 QUESTÕES',
    cardSubtitle: '11 edições do Vestibulinho ETEC com busca por texto, figuras WebP e dicas',
    emoji: '🏫',
    accentColor: '#10b981',
    secondaryColor: '#06b6d4',
    iconPath: '/icons/icon-repositorio-etec.png',
    ogImagePath: '/og/repositorio-etec.png',
    ogType: 'website',
    schemaType: 'CollectionPage',
    sitemapPriority: 0.9,
    changefreq: 'weekly',
    includeInSitemap: true,
    highlights: [
      '115 questões oficiais de Matemática do Vestibulinho ETEC / Centro Paula Souza',
      'Busca por edição (ex.: ETEC 2022-2), tema ou palavras lembradas do enunciado',
      'Montagem de lista personalizada compartilhável e treino integrado no Logic Battle',
    ],
  },
  {
    path: '/sobre',
    title: 'Sobre o Heiss-Lab · Manifesto da Matemática Soberana e Engenharia com IA',
    description:
      'Conheça a filosofia do Heiss-Lab e do Prof. Augusto Heiss: resgatar a soberania intelectual, combater a decoreba mecânica e unir Matemática, Filosofia e IA.',
    keywords:
      'Augusto Heiss, sobre Heiss Lab, manifesto matemática soberana, filosofia da matemática, educação e inteligência artificial',
    badge: 'MANIFESTO & ARQUITETURA PEDAGÓGICA',
    cardSubtitle: 'Por que unimos Matemática Visual, Jogos Cognitivos e Engenharia Local-First',
    emoji: '✦',
    accentColor: '#a855f7',
    secondaryColor: '#f59e0b',
    iconPath: '/favicon.png',
    ogImagePath: '/og/sobre.png',
    ogType: 'website',
    schemaType: 'AboutPage',
    sitemapPriority: 0.7,
    changefreq: 'monthly',
    includeInSitemap: true,
    highlights: [
      'Combate à atrofia cognitiva e ao medo de errar na Matemática',
      'Software educacional público, gratuito e livre de anúncios predatórios',
      'Criado por Augusto Heiss — Professor, Pesquisador e Arquiteto de IA',
    ],
  },
  {
    path: '/privacidade',
    title: 'Política de Privacidade e Soberania de Dados · Heiss-Lab',
    description:
      'Política de Privacidade do portal Heiss-Lab (heisslab.com.br): arquitetura Local-First, conformidade com a LGPD e respeito integral aos dados do usuário.',
    keywords: 'política de privacidade Heiss Lab, LGPD, privacidade local-first',
    badge: 'GOVERNANÇA & LGPD',
    cardSubtitle: 'Compromisso com Arquitetura Local-First e Privacidade por Design',
    emoji: '🛡️',
    accentColor: '#64748b',
    secondaryColor: '#38bdf8',
    iconPath: '/favicon.png',
    ogImagePath: '/og/home.png',
    ogType: 'website',
    schemaType: 'WebPage',
    sitemapPriority: 0.3,
    changefreq: 'yearly',
    includeInSitemap: true,
    highlights: [
      'Processamento prioritariamente Local-First no navegador do usuário',
      'Conformidade integral com a Lei Geral de Proteção de Dados (LGPD)',
    ],
  },
  {
    path: '/termos',
    title: 'Termos de Uso e Licença Creative Commons · Heiss-Lab',
    description:
      'Termos de Uso e licenciamento Creative Commons CC BY-NC-SA 4.0 dos jogos, ferramentas SaaS e materiais didáticos do portal Heiss-Lab.',
    keywords: 'termos de uso Heiss Lab, licença Creative Commons CC BY-NC-SA 4.0',
    badge: 'TERMOS & LICENCIAMENTO ABERTO',
    cardSubtitle: 'Diretrizes de uso das ferramentas SaaS, jogos e apostilas didáticas',
    emoji: '⚖️',
    accentColor: '#64748b',
    secondaryColor: '#a855f7',
    iconPath: '/favicon.png',
    ogImagePath: '/og/home.png',
    ogType: 'website',
    schemaType: 'WebPage',
    sitemapPriority: 0.3,
    changefreq: 'yearly',
    includeInSitemap: true,
    highlights: [
      'Material didático sob licença aberta CC BY-NC-SA 4.0',
      'Uso gratuito para estudantes, professores e escolas',
    ],
  },
]

export function extractLessonPlansFromContentTs(rootDir = process.cwd()) {
  const contentPath = path.join(rootDir, 'src', 'data', 'content.ts')
  const raw = fs.readFileSync(contentPath, 'utf-8')
  const startIdx = raw.indexOf('export const lessonPlans')
  const endIdx = raw.indexOf('export const lessonCategories')
  const slice = startIdx !== -1 && endIdx !== -1 ? raw.slice(startIdx, endIdx) : raw

  // Extract full richContent per slug BEFORE stripping it for metadata parsing
  const richContentBySlug = new Map()
  const rawChunks = slice.split(/\{\s*id:\s*'/).slice(1)
  for (const rc of rawChunks) {
    const slugM = rc.match(/slug:\s*'([^']+)'/)
    const richM = rc.match(/richContent:\s*String\.raw`([\s\S]*?)`/)
    if (slugM && richM) {
      const cleaned = richM[1].replace(/\[cite[^\]]*\]|【[^\]]*】/gi, '').trim()
      richContentBySlug.set(slugM[1], cleaned)
    }
  }

  // Remove blocks of String.raw`...` so we only parse the metadata headers cleanly
  const withoutRichContent = slice.replace(/richContent:\s*String\.raw`[\s\S]*?`/g, '')

  const lessons = []
  const chunks = withoutRichContent.split(/\{\s*id:\s*'/).slice(1)
  for (const chunk of chunks) {
    const idMatch = chunk.match(/^([^']+)'/)
    const slugMatch = chunk.match(/slug:\s*'([^']+)'/)
    const titleMatch = chunk.match(/title:\s*'([^']+)'/)
    const subjectMatch = chunk.match(/subject:\s*'([^']+)'/)
    const gradeMatch = chunk.match(/grade:\s*'([^']+)'/)
    const descMatch = chunk.match(/description:\s*(?:'([^']+)'|"([^"]+)"|`([^`]+)`)/)
    const pagesMatch = chunk.match(/pages:\s*(\d+)/)
    const pdfMatch = chunk.match(/pdfPath:\s*'([^']+)'/)
    const availMatch = chunk.match(/available:\s*(true|false)/)

    if (idMatch && slugMatch && titleMatch) {
      lessons.push({
        id: idMatch[1],
        slug: slugMatch[1],
        title: titleMatch[1],
        subject: subjectMatch ? subjectMatch[1] : 'Matemática',
        grade: gradeMatch ? gradeMatch[1] : 'Ensino Fundamental e Médio',
        description: descMatch ? (descMatch[1] || descMatch[2] || descMatch[3]) : '',
        pages: pagesMatch ? Number(pagesMatch[1]) : 2,
        pdfPath: pdfMatch ? pdfMatch[1] : '',
        available: availMatch ? availMatch[1] === 'true' : true,
        richContent: richContentBySlug.get(slugMatch[1]) || '',
      })
    }
  }
  return lessons
}

export function extractDiaryEntriesFull(rootDir = process.cwd()) {
  const diaryPath = path.join(rootDir, 'src', 'data', 'diary.ts')
  if (!fs.existsSync(diaryPath)) return []
  const raw = fs.readFileSync(diaryPath, 'utf-8')
  const arrStart = raw.indexOf('export const DIARY_ENTRIES')
  if (arrStart === -1) return []
  const slice = raw.slice(arrStart)
  const blocks = slice.split(/\{\s*\r?\n\s*slug:\s*'/).slice(1)

  const entries = []
  for (const blk of blocks) {
    const slugM = blk.match(/^([^']+)'/)
    const edM = blk.match(/edition:\s*'([^']+)'/)
    const dateM = blk.match(/date:\s*'([^']+)'/)
    const titleM = blk.match(/title:\s*(?:'([^']+)'|"([^"]+)")/)
    const subM = blk.match(/subtitle:\s*(?:\r?\n\s*)?(?:'([^']+)'|"([^"]+)")/)
    const discM = blk.match(/disclosure:\s*(?:\r?\n\s*)?(?:'([^']+)'|"([^"]+)")/)
    const readM = blk.match(/readingMinutes:\s*(\d+)/)
    const axesM = blk.match(/axes:\s*\[([^\]]*)\]/)
    const bodyStart = blk.indexOf('body: `')
    let body = ''
    if (bodyStart !== -1) {
      let i = bodyStart + 'body: `'.length
      let out = ''
      while (i < blk.length) {
        const ch = blk[i]
        if (ch === '\\' && i + 1 < blk.length) {
          const nxt = blk[i + 1]
          if (nxt === '`' || nxt === '$' || nxt === '\\') {
            out += nxt
            i += 2
            continue
          }
        }
        if (ch === '`') break
        out += ch
        i++
      }
      body = out.trim()
    }
    const axes = axesM
      ? Array.from(axesM[1].matchAll(/'([^']+)'|"([^"]+)"/g)).map((m) => m[1] || m[2])
      : []

    if (slugM && titleM) {
      entries.push({
        slug: slugM[1],
        edition: edM ? edM[1] : '',
        date: dateM ? dateM[1] : '',
        title: titleM[1] || titleM[2] || '',
        subtitle: subM ? (subM[1] || subM[2] || '') : '',
        axes,
        disclosure: discM ? (discM[1] || discM[2] || '') : '',
        readingMinutes: readM ? Number(readM[1]) : 5,
        body,
      })
    }
  }
  return entries
}

export function extractYoutubeVideosFromContentTs(rootDir = process.cwd()) {
  const contentPath = path.join(rootDir, 'src', 'data', 'content.ts')
  if (!fs.existsSync(contentPath)) return []
  const raw = fs.readFileSync(contentPath, 'utf-8')
  const startIdx = raw.indexOf('export const youtubeVideos')
  const endIdx = raw.indexOf('export const lessonPlans')
  if (startIdx === -1) return []
  const slice = endIdx !== -1 ? raw.slice(startIdx, endIdx) : raw.slice(startIdx)
  const chunks = slice.split(/\{\s*\r?\n\s*id:\s*'/).slice(1)

  const videos = []
  for (const chunk of chunks) {
    const idM = chunk.match(/^([^']+)'/)
    const titleM = chunk.match(/title:\s*(?:'([^']+)'|"([^"]+)")/)
    const descM = chunk.match(/description:\s*(?:'([^']+)'|"([^"]+)")/)
    const ytM = chunk.match(/youtubeId:\s*'([^']+)'/)
    const tagM = chunk.match(/tag:\s*(?:'([^']+)'|"([^"]+)")/)
    if (idM && titleM && ytM) {
      videos.push({
        id: idM[1],
        title: titleM[1] || titleM[2] || '',
        description: descM ? (descM[1] || descM[2] || '') : '',
        youtubeId: ytM[1],
        url: `https://youtu.be/${ytM[1]}`,
        tag: tagM ? (tagM[1] || tagM[2] || '') : '',
      })
    }
  }
  return videos
}

function stripJsxToPlainText(fragment = '') {
  return String(fragment)
    .replace(/\{\s*' '\s*\}/g, ' ')
    .replace(/\{\s*" "\s*\}/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function extractSobreMarkdown(rootDir = process.cwd()) {
  const p = path.join(rootDir, 'src', 'pages', 'SobrePage.tsx')
  if (!fs.existsSync(p)) return ''
  const raw = fs.readFileSync(p, 'utf-8')
  const out = [
    '# Sobre o Heiss-Lab · Manifesto da Matemática Soberana e Engenharia com IA',
    '',
    `> URL: ${SITE_ORIGIN}/sobre · Autor: Prof. Augusto Heiss · Contato: augustoheiss@gmail.com`,
    '> Um projeto humano, em co-criação com a Inteligência Artificial.',
    '',
  ]
  const sections = raw.match(/<section[\s\S]*?<\/section>/g) || []
  for (const sec of sections) {
    const h2M = sec.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)
    if (h2M) out.push(`## ${stripJsxToPlainText(h2M[1])}`, '')
    const paras = sec.match(/<p[^>]*>([\s\S]*?)<\/p>/g) || []
    for (const para of paras) {
      const txt = stripJsxToPlainText(para)
      if (txt) out.push(txt, '')
    }
  }
  out.push(
    '## Contato',
    '',
    'Quer contribuir como autor, educador, ou somar forças com o nosso projeto de qualquer outra forma? Entre em contato: augustoheiss@gmail.com',
    ''
  )
  return out.join('\n').trim()
}

export function extractLegalPageMarkdown(rootDir = process.cwd(), fileName, title, routePath) {
  const p = path.join(rootDir, 'src', 'pages', fileName)
  if (!fs.existsSync(p)) return `# ${title}\n\n> URL: ${SITE_ORIGIN}${routePath}\n`
  const raw = fs.readFileSync(p, 'utf-8')
  const out = [`# ${title}`, '', `> URL: ${SITE_ORIGIN}${routePath}`, '']
  const sections = raw.match(/<section[\s\S]*?<\/section>/g) || []
  for (const sec of sections) {
    const h2M = sec.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)
    if (h2M) out.push(`## ${stripJsxToPlainText(h2M[1])}`, '')
    const blocks = sec.match(/<(?:p|li)[^>]*>([\s\S]*?)<\/(?:p|li)>/g) || []
    for (const blk of blocks) {
      const txt = stripJsxToPlainText(blk)
      if (!txt) continue
      if (blk.startsWith('<li')) out.push(`- ${txt}`)
      else out.push(txt, '')
    }
    out.push('')
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export function extractHomeMarkdown(rootDir = process.cwd()) {
  const homePath = path.join(rootDir, 'src', 'pages', 'Home.tsx')
  const biasesPath = path.join(rootDir, 'src', 'components', 'landing', 'BiasesInteractiveGrid.tsx')
  const lines = [
    '# Heiss-Lab & Logic Defense — Onde a Matemática e o Pensamento Lógico Voltam a Ser Humanos',
    '',
    `> Portal Educacional de Matemática Soberana, Jogos Cognitivos & Laboratório de IA · ${SITE_ORIGIN}/`,
    '> Criado pelo Prof. Augusto Heiss · Contato: augustoheiss@gmail.com',
    '',
    'Antes dos números e das fórmulas decoradas, existia a razão. A Inteligência Artificial pode resolver qualquer equação instantaneamente, mas o ato de pensar, argumentar e criar é a nossa soberania. Bem-vindo ao laboratório desenhado para libertar sua mente do medo de errar através de jogos de pura lógica e métodos visuais.',
    '',
    '## Pilares da Proposta',
    '- Desligue o seu "Juiz" interno: o erro é o rascunho do pensamento.',
    '- Descubra os atalhos visuais e a simetria dos números que a escola nunca ensinou (Hack Japonês, Diferença de Quadrados, Balança dos Números).',
    '- 6 Jogos interativos 100% no navegador (Zero Game Over) para treinar cálculo mental, PEMDAS e agilidade lógica.',
    '- 1.452 questões oficiais comentadas (ENEM 2009–2026, SENAI CGE e ETEC Vestibulinho) com 3 dicas progressivas e aulas completas em LaTeX.',
    '- Ferramentas SaaS Local-First e Agent-Native (CV Maker 3.0, Sekundo + Coin-Engine, Gerador de Ocorrências PDF e API Port).',
    '',
  ]

  if (fs.existsSync(homePath)) {
    const raw = fs.readFileSync(homePath, 'utf-8')
    const extractBlock = (constName) => {
      const idx = raw.indexOf(`const ${constName}`)
      if (idx === -1) return []
      const end = raw.indexOf(']', idx)
      if (end === -1) return []
      const slice = raw.slice(idx, end)
      const items = []
      for (const m of slice.matchAll(/title:\s*'([^']+)'[\s\S]*?desc:\s*'([^']+)'/g)) {
        items.push({ title: m[1], desc: m[2] })
      }
      return items
    }
    const pains = extractBlock('PAIN_POINTS')
    if (pains.length > 0) {
      lines.push('## O Diagnóstico — O Preço de Ter as Respostas Prontas', '')
      for (const it of pains) lines.push(`### ${it.title}`, it.desc, '')
    }
    const outcomes = extractBlock('OUTCOMES')
    if (outcomes.length > 0) {
      lines.push('## A Visão — O Equilíbrio do Universo Através da Lógica Soberana', '')
      for (const it of outcomes) lines.push(`### ${it.title}`, it.desc, '')
    }
  }

  if (fs.existsSync(biasesPath)) {
    const rawB = fs.readFileSync(biasesPath, 'utf-8')
    const biasItems = []
    for (const m of rawB.matchAll(/number:\s*'([^']+)'[\s\S]*?title:\s*'([^']+)'[\s\S]*?shortSummary:\s*'([^']+)'/g)) {
      biasItems.push({ number: m[1], title: m[2], summary: m[3] })
    }
    if (biasItems.length > 0) {
      lines.push('## Os Vieses dos Números (Atalhos de Cálculo Mental)', '')
      for (const b of biasItems) {
        lines.push(`- **${b.number} — ${b.title}:** ${b.summary}`)
      }
      lines.push('')
    }
  }

  lines.push(
    '## Manifesto do Fundador (Augusto Heiss)',
    '',
    'A publicação de um artigo antigamente envolvia uma teia de experiências: a pesquisa profunda, o debate, o rascunho. A jornada carregava o maior peso. Nós escolhemos usar essa alavanca tecnológica com consciência. Este portal é validado no dia a dia por professores em salas de aula reais, provando que a IA é a melhor ferramenta para mentes que não têm medo de filosofar sobre o código.',
    '',
    '## Mapa Completo do Portal (HTML & Espelhos Markdown)',
    `- **Sobre & Manifesto:** ${SITE_ORIGIN}/sobre ([Markdown](${SITE_ORIGIN}/md/sobre.md))`,
    `- **6 Jogos Cognitivos:** ${SITE_ORIGIN}/jogos ([Markdown](${SITE_ORIGIN}/md/jogos/index.md))`,
    `- **Laboratório de IA & Ferramentas:** ${SITE_ORIGIN}/laboratorio ([Markdown](${SITE_ORIGIN}/md/laboratorio/index.md))`,
    `- **Diário de Bordo (5 ensaios integrais):** ${SITE_ORIGIN}/diario ([Markdown](${SITE_ORIGIN}/md/diario/index.md))`,
    `- **Repositório Didático (18 aulas em LaTeX/PDF):** ${SITE_ORIGIN}/repositorio ([Markdown](${SITE_ORIGIN}/md/repositorio/index.md))`,
    `- **Banco de 1.452 Questões Comentadas (ENEM, SENAI, ETEC):** ${SITE_ORIGIN}/md/questoes/index.md`,
    `- **Knowledge Search API (<15ms, 0 tokens):** \`GET ${SITE_ORIGIN}/api/v1/knowledge/search?q=<termo>&format=markdown\``,
    `- **Agent Card A2A v1.0:** ${SITE_ORIGIN}/.well-known/agent-card.json`,
    ''
  )

  return lines.join('\n').trim()
}

export function getMarkdownMirrorPath(routePath = '/') {
  if (routePath === '/') return '/md/index.md'
  if (routePath === '/sobre') return '/md/sobre.md'
  if (routePath === '/privacidade') return '/md/privacidade.md'
  if (routePath === '/termos') return '/md/termos.md'
  if (routePath === '/diario') return '/md/diario/index.md'
  if (routePath.startsWith('/diario/')) return `/md/diario/${routePath.slice('/diario/'.length)}.md`
  if (routePath === '/jogos') return '/md/jogos/index.md'
  if (routePath.startsWith('/jogos/')) return `/md/jogos/${routePath.slice('/jogos/'.length)}.md`
  if (routePath === '/laboratorio') return '/md/laboratorio/index.md'
  if (routePath === '/cv-maker') return '/md/laboratorio/cv-maker.md'
  if (routePath.startsWith('/laboratorio/')) return `/md/laboratorio/${routePath.slice('/laboratorio/'.length)}.md`
  if (routePath === '/repositorio') return '/md/repositorio/index.md'
  if (routePath === '/repositorio/enem') return '/md/questoes/enem/index.md'
  if (routePath === '/repositorio/senai') return '/md/questoes/senai/index.md'
  if (routePath === '/repositorio/etec') return '/md/questoes/etec/index.md'
  if (routePath.startsWith('/repositorio/')) return `/md/repositorio/${routePath.slice('/repositorio/'.length)}.md`
  return '/llms.txt'
}

export function loadAllRoutesMeta(rootDir = process.cwd()) {
  const lessons = extractLessonPlansFromContentTs(rootDir)
  const palette = [
    { accent: '#38bdf8', secondary: '#6366f1' },
    { accent: '#f59e0b', secondary: '#ec4899' },
    { accent: '#10b981', secondary: '#06b6d4' },
    { accent: '#a855f7', secondary: '#3b82f6' },
    { accent: '#f43f5e', secondary: '#f59e0b' },
  ]

  const lessonRoutes = lessons.map((lesson, idx) => {
    const colors = palette[idx % palette.length]
    const cleanDesc =
      lesson.description.length > 158
        ? `${lesson.description.slice(0, 155).trim()}...`
        : lesson.description

    return {
      path: `/repositorio/${lesson.slug}`,
      title: `${lesson.title} · Aula e PDF | Heiss-Lab`,
      description: cleanDesc,
      keywords: `${lesson.title}, ${lesson.subject}, ${lesson.grade}, apostila PDF matemática, aula LaTeX, Heiss Lab, Augusto Heiss`,
      badge: `AULA & PDF · ${lesson.grade.toUpperCase()}`,
      cardSubtitle: `${lesson.subject} · Apostila de ${lesson.pages} páginas com explicação passo a passo`,
      emoji: '📐',
      accentColor: colors.accent,
      secondaryColor: colors.secondary,
      iconPath: '/icons/icon-repositorio.png',
      ogImagePath: `/og/aula-${lesson.slug}.png`,
      ogType: 'article',
      schemaType: 'LearningResource',
      sitemapPriority: 0.8,
      changefreq: 'monthly',
      includeInSitemap: true,
      highlights: [
        `Público-alvo: ${lesson.grade} · Disciplina: ${lesson.subject}`,
        `Material didático completo (${lesson.pages} páginas) com equações em LaTeX`,
        lesson.available ? 'PDF imprimível disponível para download gratuito' : 'Leitura interativa completa no navegador',
      ],
      lessonMeta: lesson,
    }
  })

  return {
    staticRoutes: STATIC_ROUTES_META,
    lessonRoutes,
    allRoutes: [...STATIC_ROUTES_META, ...lessonRoutes],
    lessons,
  }
}

export function getCanonicalUrl(meta) {
  const targetPath = meta.canonicalPath ?? meta.path
  return targetPath === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${targetPath}`
}

export function getAbsoluteOgImageUrl(meta) {
  return `${SITE_ORIGIN}${meta.ogImagePath}`
}

export function buildRouteJsonLd(meta) {
  const canonicalUrl = getCanonicalUrl(meta)
  const ogImageUrl = getAbsoluteOgImageUrl(meta)

  const breadcrumbItems = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Heiss-Lab',
      item: `${SITE_ORIGIN}/`,
    },
  ]

  if (meta.path !== '/') {
    const segments = meta.path.split('/').filter(Boolean)
    if (segments.length === 1) {
      breadcrumbItems.push({
        '@type': 'ListItem',
        position: 2,
        name: meta.title.split('·')[0].trim(),
        item: canonicalUrl,
      })
    } else if (segments.length >= 2) {
      const parentMap = {
        jogos: { name: 'Jogos Cognitivos', url: `${SITE_ORIGIN}/jogos` },
        laboratorio: { name: 'Laboratório de IA', url: `${SITE_ORIGIN}/laboratorio` },
        repositorio: { name: 'Repositório Didático', url: `${SITE_ORIGIN}/repositorio` },
        diario: { name: 'Diário de bordo', url: `${SITE_ORIGIN}/diario` },
      }
      const parent = parentMap[segments[0]]
      if (parent) {
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: 2,
          name: parent.name,
          item: parent.url,
        })
      }
      breadcrumbItems.push({
        '@type': 'ListItem',
        position: breadcrumbItems.length + 1,
        name: meta.title.split('·')[0].trim(),
        item: canonicalUrl,
      })
    }
  }

  const baseEntity = {
    '@type': meta.schemaType,
    '@id': `${canonicalUrl}#webpage`,
    name: meta.title,
    headline: meta.title,
    description: meta.description,
    url: canonicalUrl,
    image: ogImageUrl,
    inLanguage: 'pt-BR',
    author: {
      '@type': 'Person',
      name: 'Augusto Heiss',
      url: `${SITE_ORIGIN}/sobre`,
    },
    publisher: {
      '@type': 'EducationalOrganization',
      '@id': `${SITE_ORIGIN}/#organization`,
      name: 'Heiss-Lab',
      url: `${SITE_ORIGIN}/`,
      logo: `${SITE_ORIGIN}/logo-heisslab.png`,
    },
  }

  if (meta.schemaType === 'WebSite') {
    baseEntity.potentialAction = {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_ORIGIN}/api/v1/knowledge/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    }
  } else if (meta.schemaType === 'VideoGame') {
    baseEntity.applicationCategory = 'GameApplication, EducationalApplication'
    baseEntity.operatingSystem = 'Web Browser'
    baseEntity.offers = {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'BRL',
      availability: 'https://schema.org/InStock',
    }
  } else if (meta.schemaType === 'SoftwareApplication') {
    baseEntity.applicationCategory = 'BusinessApplication, EducationalApplication'
    baseEntity.operatingSystem = 'Web Browser, Android, iOS'
    baseEntity.offers = {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'BRL',
    }
  } else if (meta.schemaType === 'LearningResource') {
    baseEntity.learningResourceType = 'Lesson Plan, Study Guide'
    baseEntity.license = 'https://creativecommons.org/licenses/by-nc-sa/4.0/'
    baseEntity.isAccessibleForFree = true
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      baseEntity,
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: breadcrumbItems,
      },
    ],
  }
}
