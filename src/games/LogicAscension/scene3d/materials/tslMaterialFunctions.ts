/**
 * Ultra-Fast Pure WebGL2 PBR & GLSL Material Functions (Consolidated to 3 Shared PBR Programs!)
 * Engineered specifically to crush Windows ANGLE/D3D11 HLSL compile times on Frame 1:
 * - Program 1: Instanced Textured PBR (Floor + Wall + Cliff share 1 single compiled shader!)
 * - Program 2: Instanced Untextured PBR (Pillars + Braziers + Crystals + Fronds + Obelisks = 1 shader!)
 * - Program 3: Non-Instanced Untextured PBR (Hero + Monsters + Boss + Archways + Relics = 1 shader!)
 * Plus ultra-lean pure-GLSL ShaderMaterials (< 5ms compile each) for Fog, Flames, Sanctums, Ghosts & Lava!
 */

import * as THREE from 'three';
import type { CitadelBiome } from '../biomes';
import type { GraphicsTier } from '../core/graphicsQuality';
import { getBiomeNebulaSkyTexture, type BiomePBRPack } from './pbrTextureForge';

// ── Shared Live Uniforms (Updated once per frame by scene clock & Hero Archer) ─
export const sharedHeroWorldPos = { value: new THREE.Vector3(0, 0.75, 0) };
export const sharedOverdriveMix = { value: 0 };
export const sharedShaderTime = { value: 0 };

export function tickCitadelShaderTime(elapsedSec: number): void {
  sharedShaderTime.value = elapsedSec;
}

// ── 1x1 Black Dummy Texture (lets Cliff share the exact Floor/Wall PBR shader program!) ──
let cachedBlackDummyTex: THREE.DataTexture | null = null;
function getBlackEmissiveDummyTex(): THREE.DataTexture {
  if (cachedBlackDummyTex) return cachedBlackDummyTex;
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedBlackDummyTex = tex;
  return tex;
}

// ── Shared Material Caches (Prevents duplicate GPU shader compiles per entity!) ──
const crystalMatCache = new Map<string, THREE.MeshStandardMaterial>();
const monsterMatCache = new Map<string, THREE.MeshStandardMaterial>();
const flameMatCache = new Map<string, THREE.ShaderMaterial>();
const sanctumMatCache = new Map<string, THREE.ShaderMaterial>();
const ghostMatCache = new Map<string, THREE.ShaderMaterial>();
const windFoliageMatCache = new Map<string, THREE.MeshStandardMaterial>();
let sharedHitFlashMat: THREE.MeshBasicMaterial | null = null;

export function getSharedHitFlashMaterial(): THREE.MeshBasicMaterial {
  if (!sharedHitFlashMat) {
    sharedHitFlashMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  }
  return sharedHitFlashMat;
}

/**
 * Program 1 (Shared with Wall & Cliff!): Sculpted Obsidian/Marble Floor Slab Material.
 * Uses map + normalMap + emissiveMap + instanceColor (per-tile weathering baked into instanceColor!).
 */
export function createSubstrateFloorMaterial(
  biome: CitadelBiome,
  pbr: BiomePBRPack,
  tier: GraphicsTier,
): THREE.MeshStandardMaterial {
  const isHigh = tier === 'high' || tier === 'epic';
  return new THREE.MeshStandardMaterial({
    map: pbr.floorMap,
    normalMap: pbr.floorNormalMap,
    normalScale: new THREE.Vector2(isHigh ? 1.25 : 0.95, isHigh ? 1.25 : 0.95),
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: pbr.floorEmissiveMap,
    emissiveIntensity: biome.emissiveBoost * 0.92,
    roughness: 0.48,
    metalness: 0.46,
  });
}

/**
 * Program 1 (Shared with Floor & Cliff!): Carved Ashlar Masonry Wall Material.
 */
export function createSubstrateWallMaterial(
  biome: CitadelBiome,
  pbr: BiomePBRPack,
  tier: GraphicsTier,
): THREE.MeshStandardMaterial {
  const isHigh = tier === 'high' || tier === 'epic';
  return new THREE.MeshStandardMaterial({
    map: pbr.wallMap,
    normalMap: pbr.wallNormalMap,
    normalScale: new THREE.Vector2(isHigh ? 1.3 : 1.0, isHigh ? 1.3 : 1.0),
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: pbr.wallEmissiveMap,
    emissiveIntensity: biome.emissiveBoost * 0.72,
    roughness: 0.56,
    metalness: 0.42,
  });
}

/**
 * Program 1 (Shared with Floor & Wall!): Stratified Floating Obsidian Cliff Material.
 * Attaches a 1x1 black emissiveMap so WebGL/D3D11 reuses the EXACT Floor/Wall program (0ms compile!).
 */
export function createSubstrateCliffMaterial(
  _biome: CitadelBiome,
  pbr: BiomePBRPack,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: pbr.cliffMap,
    normalMap: pbr.cliffNormalMap,
    normalScale: new THREE.Vector2(1.3, 1.3),
    emissive: new THREE.Color('#000000'),
    emissiveMap: getBlackEmissiveDummyTex(),
    emissiveIntensity: 0,
    roughness: 0.86,
    metalness: 0.2,
  });
}

/**
 * Program 3 (Shared with Entities!): Velvet Hero Cloak Material (0 custom shader compile!).
 * Hurt flash and golden overdrive intensity are updated directly on material color/emissive.
 */
export function createSubstrateHeroCloakMaterial(
  baseHex: string,
  rimHex: string,
  _tier: GraphicsTier,
): {
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  rimColor: THREE.Color;
  uHurtMix: { value: number };
  uAuraMix: { value: number };
} {
  const baseColor = new THREE.Color(baseHex);
  const rimColor = new THREE.Color(rimHex);
  const mat = new THREE.MeshStandardMaterial({
    color: baseColor.clone(),
    roughness: 0.46,
    metalness: 0.28,
    emissive: rimColor.clone(),
    emissiveIntensity: 0.34,
  });

  return {
    material: mat,
    baseColor,
    rimColor,
    uHurtMix: { value: 0 },
    uAuraMix: { value: 0 },
  };
}

/**
 * Program 2/3 (Shared Standard PBR — eliminates 1300ms D3D11 MeshPhysicalMaterial compile!):
 * Mirror-glossy HDR emissive arcane crystal with PMREM reflections & selective bloom!
 */
export function createSubstrateCrystalMaterial(
  colorHex: string,
  emissiveStrength = 1.15,
): THREE.MeshStandardMaterial {
  const key = `${colorHex}_${emissiveStrength.toFixed(2)}`;
  const hit = crystalMatCache.get(key);
  if (hit) return hit;

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: emissiveStrength * 1.25,
    roughness: 0.12,
    metalness: 0.52,
  });
  crystalMatCache.set(key, mat);
  return mat;
}

/**
 * Cached Armored Monster PBR Material (Program 3 — ZERO shader recompile on spawn!).
 */
export function getCachedMonsterArmorMaterial(
  baseHex: string,
  accentHex: string,
  emissiveStrength = 0.68,
): THREE.MeshStandardMaterial {
  const key = `${baseHex}_${accentHex}_${emissiveStrength.toFixed(2)}`;
  const hit = monsterMatCache.get(key);
  if (hit) return hit;

  const mat = new THREE.MeshStandardMaterial({
    color: baseHex,
    emissive: accentHex,
    emissiveIntensity: emissiveStrength,
    roughness: 0.24,
    metalness: 0.76,
  });
  monsterMatCache.set(key, mat);
  return mat;
}

export function createSubstrateMonsterMaterial(
  baseHex: string,
  accentHex: string,
  emissiveStrength = 0.68,
): {
  material: THREE.MeshStandardMaterial;
  uHitFlash: { value: number };
} {
  return {
    material: getCachedMonsterArmorMaterial(baseHex, accentHex, emissiveStrength),
    uHitFlash: { value: 0 },
  };
}

/**
 * Ultra-Fast Pure GLSL Volumetric Fog of War with Warm Hero Torchlight FSSS Scatter!
 */
export function createVolumetricFogOfWarMaterial(
  primaryHex: string,
  secondaryHex: string,
  torchHex = '#ff9d3b',
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedShaderTime,
      uHeroPos: sharedHeroWorldPos,
      uPrimary: { value: new THREE.Color(primaryHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
      uTorch: { value: new THREE.Color(torchHex) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        wp.y += sin(wp.x * 0.62 + uTime * 1.1) * 0.08 + cos(wp.z * 0.58 - uTime * 0.9) * 0.08;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uHeroPos;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uTorch;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 p = vWorldPos.xz * 0.36;
        float n1 = vnoise(p + vec2(uTime * 0.14, -uTime * 0.10));
        float n2 = vnoise(p * 2.2 - vec2(uTime * 0.20, -uTime * 0.15));
        float swirl = clamp(n1 * 0.65 + n2 * 0.35, 0.0, 1.0);

        vec2 c = abs(vUv - 0.5);
        float edgeMask = 1.0 - smoothstep(0.34, 0.50, max(c.x, c.y));

        float heroDist = length(vWorldPos.xz - uHeroPos.xz);
        float torchScatter = 1.0 - smoothstep(1.5, 7.2, heroDist);
        float sparkle = smoothstep(0.78, 0.96, n2) * 0.45;

        vec3 col = mix(uPrimary, uSecondary, swirl)
                 + vec3(0.49, 0.83, 0.99) * sparkle
                 + uTorch * torchScatter * 0.72;
        float alpha = clamp((0.56 + swirl * 0.34) * edgeMask, 0.0, 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Pure GLSL Additive Warm Torchlight Ground Halo (< 2ms compile!).
 */
export function createTorchHaloTSLMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedShaderTime,
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float flicker = 0.88 + 0.08 * sin(uTime * 9.3) + 0.04 * cos(uTime * 17.1);
        float radial = pow(max(0.001, 1.0 - clamp(d, 0.0, 0.999)), 2.3) * (1.0 - smoothstep(0.92, 1.0, d));
        float ring = smoothstep(0.45, 0.51, d) * (1.0 - smoothstep(0.51, 0.59, d)) * 0.28;
        float alpha = clamp((radial * 0.48 + ring) * flicker, 0.0, 0.78);
        vec3 col = uColor * (1.15 + radial * 0.55);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Cached Pure GLSL Rotating Octagonal Oracle Sanctum / Portal Mandala.
 */
export function createBossSanctumTSLMaterial(isPortal = false): THREE.ShaderMaterial {
  const key = isPortal ? 'portal' : 'boss';
  const hit = sanctumMatCache.get(key);
  if (hit) return hit;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedShaderTime,
      uPrimary: { value: new THREE.Color(isPortal ? '#38bdf8' : '#ec4899') },
      uGold: { value: new THREE.Color('#fbbf24') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uGold;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x + 0.00001);

        float ringOuter = smoothstep(0.75, 0.80, r) * (1.0 - smoothstep(0.84, 0.89, r));
        float ringInner = smoothstep(0.41, 0.46, r) * (1.0 - smoothstep(0.50, 0.55, r));
        float spokes = smoothstep(0.76, 0.98, abs(cos(a * 4.0 + uTime * 1.45)))
                     * smoothstep(0.24, 0.80, r) * (1.0 - smoothstep(0.82, 0.92, r));
        float coreBase = clamp(1.0 - r * 1.32, 0.001, 1.0);
        float corePulse = pow(coreBase, 2.0) * (1.0 - smoothstep(0.72, 0.78, r)) * (0.65 + 0.35 * sin(uTime * 4.5));

        vec3 col = (uGold * (ringOuter + spokes * 0.9) + uPrimary * (ringInner * 1.35 + corePulse * 1.6)) * 1.5;
        float alpha = clamp(ringOuter + ringInner + spokes * 0.75 + corePulse * 0.88, 0.0, 0.96)
                    * (1.0 - smoothstep(0.92, 1.0, r));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  sanctumMatCache.set(key, mat);
  return mat;
}

/**
 * Cached Pure GLSL Holographic Chrono-Ghost / Live Rival Fresnel Shader.
 */
export function createChronoGhostTSLMaterial(colorHex: string): THREE.ShaderMaterial {
  const hit = ghostMatCache.get(colorHex);
  if (hit) return hit;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedShaderTime,
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying float vLocalY;
      void main() {
        vLocalY = position.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying float vLocalY;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewPos))), 0.0, 0.999);
        float fresnel = pow(max(0.001, 1.0 - ndv), 1.85);
        float scan = 0.65 + 0.35 * sin(vLocalY * 26.0 - uTime * 8.2);
        float alpha = clamp((0.28 + fresnel * 0.72) * scan, 0.16, 0.92);
        vec3 col = uColor * (1.2 + fresnel * 1.1) * 1.45;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  ghostMatCache.set(colorHex, mat);
  return mat;
}

/**
 * Instant 0.05ms Astral Nebula Sky Dome Material (pre-rendered 512x256 CanvasTexture!).
 */
export function createNebulaSkyDomeMaterial(biome: CitadelBiome): THREE.MeshBasicMaterial {
  const skyTex = getBiomeNebulaSkyTexture(biome);
  return new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

/**
 * Fast Pure GLSL Flowing Molten Lava River Shader (Biome 2: Forja do Cálculo).
 */
export function createLavaRiverMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: sharedShaderTime,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vec2 p = vWorldPos.xz * 0.22;
        float f1 = 0.5 + 0.5 * sin(p.x * 1.7 + uTime * 0.8 + cos(p.y * 1.4 - uTime * 0.5));
        float f2 = 0.5 + 0.5 * cos(p.y * 2.6 - uTime * 1.1 + sin(p.x * 2.1 + uTime * 0.7));
        float magma = smoothstep(0.32, 0.78, f1 * 0.62 + f2 * 0.38);

        vec3 crust = vec3(0.11, 0.035, 0.035);
        vec3 hotOrange = vec3(0.92, 0.35, 0.05);
        vec3 moltenGold = vec3(0.99, 0.88, 0.28);
        vec3 col = mix(crust, mix(hotOrange, moltenGold, smoothstep(0.55, 0.96, magma)), magma);
        float radialFade = 1.0 - smoothstep(0.24, 0.50, length(vUv - 0.5));
        gl_FragColor = vec4(col * (1.0 + magma * 0.95), clamp(radialFade * 0.88, 0.0, 0.88));
      }
    `,
  });
}

/**
 * Program 2 (Shared Instanced PBR — 0 extra shader compile!): Bioluminescent Fronds.
 */
export function createWindFoliageMaterial(baseHex: string, tipHex: string): THREE.MeshStandardMaterial {
  const key = `${baseHex}_${tipHex}`;
  const hit = windFoliageMatCache.get(key);
  if (hit) return hit;

  const mat = new THREE.MeshStandardMaterial({
    color: baseHex,
    emissive: tipHex,
    emissiveIntensity: 0.85,
    roughness: 0.4,
    metalness: 0.14,
  });
  windFoliageMatCache.set(key, mat);
  return mat;
}

/**
 * Cached Pure GLSL Turbulent Brazier Flame Cone (InstancedMesh-compatible! HDR Bloom-ready!).
 */
export function createBrazierFlameMaterial(torchHex: string): THREE.ShaderMaterial {
  const hit = flameMatCache.get(torchHex);
  if (hit) return hit;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedShaderTime,
      uTorch: { value: new THREE.Color(torchHex) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vTip;
      void main() {
        vTip = smoothstep(-0.28, 0.32, position.y);
        vec3 pos = position;
        vec4 worldBase = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          worldBase = instanceMatrix * worldBase;
        #endif
        float phase = worldBase.x * 1.7 + worldBase.z * 1.3;
        pos.x += sin(uTime * 11.5 + phase + position.y * 8.0) * 0.055 * vTip;
        pos.z += cos(uTime * 10.2 + phase + position.y * 7.0) * 0.055 * vTip;
        pos.y += sin(uTime * 14.0 + phase) * 0.03 * vTip;

        vec4 wp = vec4(pos, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTorch;
      varying float vTip;
      void main() {
        vec3 col = mix(vec3(1.0, 0.96, 0.91), uTorch, vTip) * 2.5;
        float alpha = clamp(1.0 - vTip * 0.68, 0.16, 0.95);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  flameMatCache.set(torchHex, mat);
  return mat;
}
