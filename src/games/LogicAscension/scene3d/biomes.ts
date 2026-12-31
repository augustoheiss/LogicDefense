import * as THREE from 'three';

export type BiomePCGStyle = 'crypt' | 'observatory' | 'forge' | 'emerald' | 'void142857';

export interface CitadelBiome {
  id: number;
  name: string;
  subtitle: string;
  pcgStyle: BiomePCGStyle;
  voidBg: string;
  fogColor: string;
  floorBase: string;
  floorAccent: string;
  buffWingTint: string;
  sacWingTint: string;
  wallColor: string;
  wallTrim: string;
  runeColor: string;
  torchColor: string;
  ambientColor: string;
  directionalColor: string;
  fogMistPrimary: string;
  fogMistSecondary: string;
  dustColor: string;
  // Next-Gen UE5-Grade Lighting, IBL & Volumetric Tuning
  envZenith: string;
  envHorizon: string;
  envGround: string;
  godrayColor: string;
  nebulaCore: string;
  nebulaAccent: string;
  rimLightColor: string;
  cliffColor: string;
  emissiveBoost: number;
}

export const CITADEL_BIOMES: readonly CitadelBiome[] = [
  {
    id: 0,
    name: 'Cripta de Obsidiana & Ouro',
    subtitle: 'Santuário Primordial do Oráculo',
    pcgStyle: 'crypt',
    voidBg: '#060714',
    fogColor: '#0c1026',
    floorBase: '#23283d',
    floorAccent: '#363f5e',
    buffWingTint: '#3e392a',
    sacWingTint: '#3a222d',
    wallColor: '#1a1f31',
    wallTrim: '#d9a441',
    runeColor: '#38bdf8',
    torchColor: '#ff9d3b',
    ambientColor: '#7c8db8',
    directionalColor: '#ffe4b5',
    fogMistPrimary: '#1d1f48',
    fogMistSecondary: '#4c3a8a',
    dustColor: '#fbbf24',
    envZenith: '#1e2756',
    envHorizon: '#56396b',
    envGround: '#1a1528',
    godrayColor: '#fde68a',
    nebulaCore: '#312e81',
    nebulaAccent: '#7e22ce',
    rimLightColor: '#38bdf8',
    cliffColor: '#151929',
    emissiveBoost: 1.35,
  },
  {
    id: 1,
    name: 'Observatório Astral',
    subtitle: 'Cúpula das Constelações Racionais',
    pcgStyle: 'observatory',
    voidBg: '#05081a',
    fogColor: '#0b1438',
    floorBase: '#1e2b4a',
    floorAccent: '#2f4573',
    buffWingTint: '#24455d',
    sacWingTint: '#3a2356',
    wallColor: '#16203b',
    wallTrim: '#38bdf8',
    runeColor: '#a78bfa',
    torchColor: '#67e8f9',
    ambientColor: '#7aa2e3',
    directionalColor: '#c7d2fe',
    fogMistPrimary: '#151c45',
    fogMistSecondary: '#3b82f6',
    dustColor: '#67e8f9',
    envZenith: '#172554',
    envHorizon: '#1d4ed8',
    envGround: '#0f172a',
    godrayColor: '#93c5fd',
    nebulaCore: '#1e3a8a',
    nebulaAccent: '#6366f1',
    rimLightColor: '#67e8f9',
    cliffColor: '#121c33',
    emissiveBoost: 1.45,
  },
  {
    id: 2,
    name: 'Forja do Cálculo',
    subtitle: 'Fornalha das Potências & Frações',
    pcgStyle: 'forge',
    voidBg: '#100709',
    fogColor: '#210e12',
    floorBase: '#2c2224',
    floorAccent: '#4a3235',
    buffWingTint: '#4f3822',
    sacWingTint: '#4a1d1f',
    wallColor: '#21181a',
    wallTrim: '#f59e0b',
    runeColor: '#fb923c',
    torchColor: '#ff6b2b',
    ambientColor: '#b07b6e',
    directionalColor: '#fed7aa',
    fogMistPrimary: '#2b1318',
    fogMistSecondary: '#9a3412',
    dustColor: '#fb923c',
    envZenith: '#3b1518',
    envHorizon: '#9a3412',
    envGround: '#240c0a',
    godrayColor: '#fdba74',
    nebulaCore: '#7c2d12',
    nebulaAccent: '#dc2626',
    rimLightColor: '#fb923c',
    cliffColor: '#1f1416',
    emissiveBoost: 1.5,
  },
  {
    id: 3,
    name: 'Labirinto Esmeralda',
    subtitle: 'Ruínas Bioluminescentes do MDC',
    pcgStyle: 'emerald',
    voidBg: '#04100d',
    fogColor: '#09221b',
    floorBase: '#1c302b',
    floorAccent: '#2c4c43',
    buffWingTint: '#264734',
    sacWingTint: '#323a22',
    wallColor: '#142420',
    wallTrim: '#34d399',
    runeColor: '#2dd4bf',
    torchColor: '#a3e635',
    ambientColor: '#6eb59f',
    directionalColor: '#d1fae5',
    fogMistPrimary: '#0d2922',
    fogMistSecondary: '#0d9488',
    dustColor: '#34d399',
    envZenith: '#064e3b',
    envHorizon: '#0f766e',
    envGround: '#071c16',
    godrayColor: '#6ee7b7',
    nebulaCore: '#115e59',
    nebulaAccent: '#10b981',
    rimLightColor: '#34d399',
    cliffColor: '#101f1b',
    emissiveBoost: 1.42,
  },
  {
    id: 4,
    name: 'Santuário do Vazio 142857',
    subtitle: 'Cidadela Cíclica Infinita',
    pcgStyle: 'void142857',
    voidBg: '#0b0517',
    fogColor: '#180b32',
    floorBase: '#281d3d',
    floorAccent: '#432f66',
    buffWingTint: '#4b3754',
    sacWingTint: '#4c1d45',
    wallColor: '#1b122c',
    wallTrim: '#f472b6',
    runeColor: '#facc15',
    torchColor: '#e879f9',
    ambientColor: '#a78bfa',
    directionalColor: '#fbcfe8',
    fogMistPrimary: '#220f42',
    fogMistSecondary: '#db2777',
    dustColor: '#f472b6',
    envZenith: '#3b0764',
    envHorizon: '#9d174d',
    envGround: '#160926',
    godrayColor: '#f9a8d4',
    nebulaCore: '#581c87',
    nebulaAccent: '#ec4899',
    rimLightColor: '#f472b6',
    cliffColor: '#160e26',
    emissiveBoost: 1.55,
  },
];

export function getBiomeForStage(stage: number, forcedBiome?: number | null): CitadelBiome {
  if (forcedBiome !== undefined && forcedBiome !== null && forcedBiome >= 0) {
    return CITADEL_BIOMES[forcedBiome % CITADEL_BIOMES.length];
  }
  const idx = Math.max(0, stage - 1) % CITADEL_BIOMES.length;
  return CITADEL_BIOMES[idx];
}

export interface BiomeTexturePack {
  floorMap: THREE.CanvasTexture;
  floorEmissiveMap: THREE.CanvasTexture;
  wallMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

const textureCache = new Map<number, BiomeTexturePack>();

/**
 * Legacy-compatible lightweight procedural texture pack (preserved for 2D/fallback consumers).
 * For UE5-grade PBR (_D, _N Sobel, _ORM, _E), use `getBiomePBRPack` in `materials/pbrTextureForge.ts`.
 */
export function getBiomeTextures(biome: CitadelBiome): BiomeTexturePack {
  const cached = textureCache.get(biome.id);
  if (cached) return cached;

  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 256;
  floorCanvas.height = 256;
  const fctx = floorCanvas.getContext('2d')!;

  fctx.fillStyle = biome.floorBase;
  fctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 140; i++) {
    const x = ((i * 73) % 240) + 4;
    const y = ((i * 137) % 240) + 4;
    const w = 8 + (i % 18);
    const h = 6 + ((i * 3) % 14);
    fctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.09)';
    fctx.fillRect(x, y, w, h);
  }

  fctx.strokeStyle = 'rgba(0,0,0,0.72)';
  fctx.lineWidth = 10;
  fctx.strokeRect(5, 5, 246, 246);

  fctx.strokeStyle = biome.floorAccent;
  fctx.lineWidth = 5;
  fctx.strokeRect(14, 14, 228, 228);

  fctx.strokeStyle = biome.wallTrim;
  fctx.globalAlpha = 0.82;
  fctx.lineWidth = 3.5;
  fctx.strokeRect(24, 24, 208, 208);

  fctx.beginPath();
  fctx.moveTo(128, 48);
  fctx.lineTo(208, 128);
  fctx.lineTo(128, 208);
  fctx.lineTo(48, 128);
  fctx.closePath();
  fctx.strokeStyle = biome.runeColor;
  fctx.globalAlpha = 0.52;
  fctx.lineWidth = 3;
  fctx.stroke();

  fctx.globalAlpha = 0.72;
  fctx.fillStyle = biome.runeColor;
  fctx.font = 'bold 54px Georgia, serif';
  fctx.textAlign = 'center';
  fctx.textBaseline = 'middle';
  const glyph = ['+', '×', '÷', '◇', '∑'][biome.id % 5];
  fctx.fillText(glyph, 128, 130);
  fctx.globalAlpha = 1;

  const floorMap = new THREE.CanvasTexture(floorCanvas);
  floorMap.colorSpace = THREE.SRGBColorSpace;
  floorMap.anisotropy = 4;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = 256;
  emCanvas.height = 256;
  const ectx = emCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 256, 256);
  ectx.strokeStyle = biome.wallTrim;
  ectx.globalAlpha = 0.35;
  ectx.lineWidth = 3;
  ectx.strokeRect(24, 24, 208, 208);
  ectx.beginPath();
  ectx.moveTo(128, 48);
  ectx.lineTo(208, 128);
  ectx.lineTo(128, 208);
  ectx.lineTo(48, 128);
  ectx.closePath();
  ectx.strokeStyle = biome.runeColor;
  ectx.globalAlpha = 0.45;
  ectx.lineWidth = 3;
  ectx.stroke();
  ectx.globalAlpha = 0.75;
  ectx.fillStyle = biome.runeColor;
  ectx.font = 'bold 54px Georgia, serif';
  ectx.textAlign = 'center';
  ectx.textBaseline = 'middle';
  ectx.fillText(glyph, 128, 130);
  ectx.globalAlpha = 1;
  const floorEmissiveMap = new THREE.CanvasTexture(emCanvas);
  floorEmissiveMap.colorSpace = THREE.SRGBColorSpace;

  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 256;
  wallCanvas.height = 256;
  const wctx = wallCanvas.getContext('2d')!;

  const grad = wctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, biome.floorAccent);
  grad.addColorStop(0.18, biome.wallColor);
  grad.addColorStop(1, '#090b15');
  wctx.fillStyle = grad;
  wctx.fillRect(0, 0, 256, 256);

  wctx.strokeStyle = 'rgba(0,0,0,0.45)';
  wctx.lineWidth = 3;
  for (let row = 0; row < 4; row++) {
    const y = 36 + row * 56;
    wctx.beginPath();
    wctx.moveTo(0, y);
    wctx.lineTo(256, y);
    wctx.stroke();
    const offset = row % 2 === 0 ? 0 : 64;
    for (let x = offset; x < 256; x += 128) {
      wctx.beginPath();
      wctx.moveTo(x, y);
      wctx.lineTo(x, y + 56);
      wctx.stroke();
    }
  }

  wctx.fillStyle = biome.wallTrim;
  wctx.globalAlpha = 0.72;
  wctx.fillRect(0, 12, 256, 10);
  wctx.globalAlpha = 0.28;
  wctx.fillRect(0, 26, 256, 3);
  wctx.globalAlpha = 1;

  const wallMap = new THREE.CanvasTexture(wallCanvas);
  wallMap.colorSpace = THREE.SRGBColorSpace;
  wallMap.anisotropy = 4;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 128, 128);
  bctx.strokeStyle = '#303030';
  bctx.lineWidth = 6;
  bctx.strokeRect(3, 3, 122, 122);
  bctx.strokeStyle = '#c8c8c8';
  bctx.lineWidth = 2;
  bctx.strokeRect(10, 10, 108, 108);
  for (let i = 0; i < 80; i++) {
    const x = (i * 37) % 120;
    const y = (i * 61) % 120;
    bctx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#656565';
    bctx.fillRect(x, y, 5, 5);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);

  const pack: BiomeTexturePack = { floorMap, floorEmissiveMap, wallMap, bumpMap };
  textureCache.set(biome.id, pack);
  return pack;
}
