/**
 * Sculpted Stylized 3D Entities & Architectural Props (Concept-Art Faithful & Ultra-Instanced!)
 * - SculptedBraziersInstanced: renders ALL braziers in 4 InstancedMesh draw calls (down from 36!)
 * - Shared geometries & cached materials across Hero, Monsters, Boss, Relics & Gates (0 duplicate compiles!)
 * - Soft Hades-style Ground Contact Shadows so every sculpted character feels grounded even at 60 FPS LOW/MED!
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CitadelBiome } from '../biomes';
import type { GraphicsTier } from '../core/graphicsQuality';
import {
  createBossSanctumTSLMaterial,
  createBrazierFlameMaterial,
  createSubstrateCrystalMaterial,
  createSubstrateHeroCloakMaterial,
  getCachedMonsterArmorMaterial,
  getSharedHitFlashMaterial,
} from '../materials/tslMaterialFunctions';

// ── Shared Soft Ground Contact Shadow Texture & Material (0 Shadow Map Cost!) ─
let cachedContactShadowMat: THREE.MeshBasicMaterial | null = null;
let cachedContactShadowGeo: THREE.PlaneGeometry | null = null;

function getContactShadowResources(): {
  geometry: THREE.PlaneGeometry;
  material: THREE.MeshBasicMaterial;
} {
  if (!cachedContactShadowGeo) {
    cachedContactShadowGeo = new THREE.PlaneGeometry(1, 1);
    cachedContactShadowGeo.rotateX(-Math.PI / 2);
  }
  if (!cachedContactShadowMat) {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.62)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    cachedContactShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
  }
  return { geometry: cachedContactShadowGeo, material: cachedContactShadowMat };
}

export function ContactShadowDisc({ radius = 1.25 }: { radius?: number }) {
  const { geometry, material } = useMemo(() => getContactShadowResources(), []);
  return (
    <mesh
      position={[0, 0.024, 0]}
      scale={[radius * 2, 1, radius * 2]}
      geometry={geometry}
      material={material}
      renderOrder={1}
    />
  );
}

// ── Shared Material Cache for Obsidian Stone & Gold Trim Props ───────────────
const simpleStdMatCache = new Map<string, THREE.MeshStandardMaterial>();

function getSharedPropMaterial(
  color: string,
  roughness: number,
  metalness: number,
  emissive = '#000000',
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  const key = `${color}_${roughness}_${metalness}_${emissive}_${emissiveIntensity}`;
  const hit = simpleStdMatCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
  simpleStdMatCache.set(key, mat);
  return mat;
}

/**
 * Safely merges indexed & non-indexed Three.js geometries (e.g. Octahedron/Dodecahedron + Cone/Cylinder)
 * by normalizing every part with `.toNonIndexed()` before `mergeGeometries`.
 */
function safeMergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((g) => {
    const out = g.index ? g.toNonIndexed() : g;
    if (out !== g) g.dispose();
    return out;
  });
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('[StylizedEntities3D] Failed to merge normalized geometries');
  }
  return merged;
}

// ── Merged Brazier Base Geometry (Pedestal + Fluted Cauldron = 1 Mesh!) ──────
let cachedBrazierBaseGeo: THREE.BufferGeometry | null = null;
function getMergedBrazierBaseGeo(): THREE.BufferGeometry {
  if (cachedBrazierBaseGeo) return cachedBrazierBaseGeo;
  const ped = new THREE.CylinderGeometry(0.3, 0.36, 0.12, 8);
  ped.translate(0, 0.06, 0);
  const cup = new THREE.CylinderGeometry(0.34, 0.2, 0.28, 8);
  cup.translate(0, 0.24, 0);
  cachedBrazierBaseGeo = safeMergeGeometries([ped, cup]);
  return cachedBrazierBaseGeo;
}

let cachedGlowHaloTex: THREE.CanvasTexture | null = null;
function getSoftGlowHaloTex(): THREE.CanvasTexture {
  if (cachedGlowHaloTex) return cachedGlowHaloTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,250,235,0.92)');
  grad.addColorStop(0.32, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.10)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedGlowHaloTex = tex;
  return tex;
}

const glowHaloMatCache = new Map<string, THREE.MeshBasicMaterial>();
function getGlowHaloMat(colorHex: string, opacity = 0.72): THREE.MeshBasicMaterial {
  const key = `${colorHex}_${opacity.toFixed(2)}`;
  const hit = glowHaloMatCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshBasicMaterial({
    map: getSoftGlowHaloTex(),
    color: colorHex,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  glowHaloMatCache.set(key, mat);
  return mat;
}

/**
 * Instanced Sculpted Braziers (ALL braziers in 5 Draw Calls including zero-FBO bloom halos!)
 */
export const SculptedBraziersInstanced = React.memo(function SculptedBraziersInstanced({
  positions,
  baseY,
  torchColor,
  trimColor,
}: {
  positions: readonly [number, number][];
  baseY: number;
  torchColor: string;
  trimColor: string;
}) {
  const count = positions.length;
  const baseGeo = useMemo(() => getMergedBrazierBaseGeo(), []);
  const baseMat = useMemo(() => getSharedPropMaterial('#242228', 0.45, 0.7), []);
  const rimMat = useMemo(() => getSharedPropMaterial(trimColor, 0.22, 0.92, trimColor, 0.3), [trimColor]);
  const coalMat = useMemo(() => getSharedPropMaterial(torchColor, 0.3, 0.1, torchColor, 2.2), [torchColor]);
  const flameMat = useMemo(() => createBrazierFlameMaterial(torchColor), [torchColor]);
  const haloMat = useMemo(() => getGlowHaloMat(torchColor, 0.76), [torchColor]);

  const baseRef = useRef<THREE.InstancedMesh>(null);
  const rimRef = useRef<THREE.InstancedMesh>(null);
  const coalRef = useRef<THREE.InstancedMesh>(null);
  const flameRef = useRef<THREE.InstancedMesh>(null);
  const haloRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const [x, z] = positions[i];
      if (baseRef.current) {
        dummy.position.set(x, baseY, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        baseRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (rimRef.current) {
        dummy.position.set(x, baseY + 0.37, z);
        dummy.rotation.set(Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rimRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (coalRef.current) {
        dummy.position.set(x, baseY + 0.36, z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        coalRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (flameRef.current) {
        dummy.position.set(x, baseY + 0.62, z);
        dummy.rotation.set(0, i * 0.8, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        flameRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (haloRef.current) {
        dummy.position.set(x, baseY + 0.56, z);
        // Angled toward the isometric camera for a lush zero-cost bloom glow around every flame!
        dummy.rotation.set(-0.78, -0.35, 0);
        dummy.scale.set(1.65, 1.65, 1);
        dummy.updateMatrix();
        haloRef.current.setMatrixAt(i, dummy.matrix);
      }
    }
    if (baseRef.current) baseRef.current.instanceMatrix.needsUpdate = true;
    if (rimRef.current) rimRef.current.instanceMatrix.needsUpdate = true;
    if (coalRef.current) coalRef.current.instanceMatrix.needsUpdate = true;
    if (flameRef.current) flameRef.current.instanceMatrix.needsUpdate = true;
    if (haloRef.current) haloRef.current.instanceMatrix.needsUpdate = true;
  }, [positions, baseY, count]);

  const instArgs = useMemo<[undefined, undefined, number]>(() => [undefined, undefined, Math.max(1, count)], [count]);
  if (count === 0) return null;

  return (
    <group>
      <instancedMesh ref={baseRef} args={instArgs} geometry={baseGeo} material={baseMat} frustumCulled={false} />
      <instancedMesh ref={rimRef} args={instArgs} material={rimMat} frustumCulled={false}>
        <torusGeometry args={[0.32, 0.045, 6, 14]} />
      </instancedMesh>
      <instancedMesh ref={coalRef} args={instArgs} material={coalMat} frustumCulled={false}>
        <circleGeometry args={[0.26, 10]} />
      </instancedMesh>
      <instancedMesh ref={flameRef} args={instArgs} material={flameMat} frustumCulled={false}>
        <coneGeometry args={[0.23, 0.58, 7, 3, true]} />
      </instancedMesh>
      <instancedMesh ref={haloRef} args={instArgs} material={haloMat} frustumCulled={false} renderOrder={6}>
        <planeGeometry args={[1, 1]} />
      </instancedMesh>
    </group>
  );
});

/**
 * Legacy single-brazier wrapper (kept for compatibility).
 */
export const SculptedBrazierProp = React.memo(function SculptedBrazierProp({
  position,
  torchColor,
  trimColor,
}: {
  position: [number, number, number];
  torchColor: string;
  trimColor: string;
}) {
  const singlePos = useMemo<readonly [number, number][]>(() => [[position[0], position[2]]], [position]);
  return (
    <SculptedBraziersInstanced
      positions={singlePos}
      baseY={position[1]}
      torchColor={torchColor}
      trimColor={trimColor}
    />
  );
});

// ── Merged Archway Stone Geometry (Plinths + Twin Columns + Curved Arch = 1 Draw Call!) ──
let cachedArchStoneGeo: THREE.BufferGeometry | null = null;
function getMergedArchStoneGeo(): THREE.BufferGeometry {
  if (cachedArchStoneGeo) return cachedArchStoneGeo;
  const parts: THREE.BufferGeometry[] = [];
  for (const px of [-0.74, 0.74]) {
    const plinth = new THREE.BoxGeometry(0.46, 0.24, 0.46);
    plinth.translate(px, 0.12, 0);
    parts.push(plinth);
    const col = new THREE.CylinderGeometry(0.16, 0.2, 1.36, 8);
    col.translate(px, 0.88, 0);
    parts.push(col);
  }
  const arch = new THREE.TorusGeometry(0.74, 0.13, 8, 16, Math.PI);
  arch.translate(0, 1.62, 0);
  parts.push(arch);
  cachedArchStoneGeo = safeMergeGeometries(parts);
  return cachedArchStoneGeo;
}

let cachedArchGoldCapsGeo: THREE.BufferGeometry | null = null;
function getMergedArchGoldCapsGeo(): THREE.BufferGeometry {
  if (cachedArchGoldCapsGeo) return cachedArchGoldCapsGeo;
  const left = new THREE.BoxGeometry(0.42, 0.16, 0.42);
  left.translate(-0.74, 1.56, 0);
  const right = new THREE.BoxGeometry(0.42, 0.16, 0.42);
  right.translate(0.74, 1.56, 0);
  cachedArchGoldCapsGeo = safeMergeGeometries([left, right]);
  return cachedArchGoldCapsGeo;
}

/**
 * Sculpted Wing Archway Gate (Merged to 4 Draw Calls instead of 10!)
 */
export const SculptedArchGateProp = React.memo(function SculptedArchGateProp({
  accentColor,
  activated,
  trimColor,
}: {
  accentColor: string;
  activated: boolean;
  trimColor: string;
}) {
  const stoneGeo = useMemo(() => getMergedArchStoneGeo(), []);
  const capsGeo = useMemo(() => getMergedArchGoldCapsGeo(), []);
  const stoneMat = useMemo(
    () => getSharedPropMaterial(activated ? '#2b3447' : '#181e30', 0.54, 0.36),
    [activated],
  );
  const trimMat = useMemo(
    () => getSharedPropMaterial(trimColor, 0.24, 0.88, trimColor, 0.22),
    [trimColor],
  );
  const runeRingMat = useMemo(
    () => getSharedPropMaterial(accentColor, 0.2, 0.82, accentColor, activated ? 0.12 : 1.35),
    [accentColor, activated],
  );
  const runeCrystalMat = useMemo(
    () => createSubstrateCrystalMaterial(accentColor, activated ? 0.2 : 1.4),
    [accentColor, activated],
  );

  return (
    <group>
      <ContactShadowDisc radius={1.05} />
      <mesh geometry={stoneGeo} material={stoneMat} castShadow receiveShadow />
      <mesh geometry={capsGeo} material={trimMat} castShadow />
      <mesh position={[0, 1.62, 0]} material={runeRingMat}>
        <torusGeometry args={[0.64, 0.045, 6, 16, Math.PI]} />
      </mesh>
      <mesh position={[0, 2.38, 0]} material={runeCrystalMat}>
        <octahedronGeometry args={[0.2, 0]} />
      </mesh>
    </group>
  );
});

/**
 * Sculpted Arcane Relic Crystal on an Octagonal Stepped Pedestal (Shared Cached Materials!).
 */
export const SculptedRelicPedestal = React.memo(function SculptedRelicPedestal({
  colorHex,
  trimColor,
}: {
  colorHex: string;
  trimColor: string;
}) {
  const crystalRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const baseMat = useMemo(() => getSharedPropMaterial('#1a2033', 0.58, 0.36), []);
  const trimMat = useMemo(() => getSharedPropMaterial(trimColor, 0.26, 0.88), [trimColor]);
  const crystalMat = useMemo(() => createSubstrateCrystalMaterial(colorHex, 1.3), [colorHex]);
  const ringMat = useMemo(() => getSharedPropMaterial(colorHex, 0.2, 0.7, colorHex, 1.5), [colorHex]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (crystalRef.current) {
      crystalRef.current.rotation.y = t * 1.4;
      crystalRef.current.position.y = 0.88 + Math.sin(t * 3.1) * 0.1;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = -t * 1.8;
    }
  });

  return (
    <group>
      <ContactShadowDisc radius={0.68} />
      <mesh position={[0, 0.09, 0]} material={baseMat} receiveShadow>
        <cylinderGeometry args={[0.48, 0.56, 0.18, 8]} />
      </mesh>
      <mesh position={[0, 0.24, 0]} material={trimMat}>
        <cylinderGeometry args={[0.34, 0.42, 0.16, 8]} />
      </mesh>
      <mesh ref={crystalRef} position={[0, 0.88, 0]} material={crystalMat} castShadow>
        <octahedronGeometry args={[0.34, 0]} />
      </mesh>
      <mesh ref={ringRef} position={[0, 0.4, 0]} rotation={[Math.PI / 2, 0, 0]} material={ringMat}>
        <torusGeometry args={[0.42, 0.028, 6, 20]} />
      </mesh>
    </group>
  );
});

/**
 * Sculpted Arcane Archer Hero Silhouette (Concept-Art Inspired!)
 * Layered velvet cloak with GLSL wind hem + tactical rim, gold mantle pauldrons, hood,
 * glowing visor, back quiver, and radiant recurve golden bow with glowing energy arrow.
 */
export function SculptedHeroArcherVisual({
  biome,
  tier,
  auraActive,
  hurtUntilRef,
  baseCloakColor = '#1d3557',
  accentColor,
}: {
  biome: CitadelBiome;
  tier: GraphicsTier;
  auraActive: boolean;
  hurtUntilRef?: React.MutableRefObject<number>;
  baseCloakColor?: string;
  accentColor?: string;
}) {
  const rimHex = accentColor ?? biome.rimLightColor;
  const cloakBundle = useMemo(
    () => createSubstrateHeroCloakMaterial(baseCloakColor, rimHex, tier),
    [baseCloakColor, rimHex, tier],
  );
  useEffect(() => () => cloakBundle.material.dispose(), [cloakBundle]);

  const goldMantleMat = useMemo(
    () => getSharedPropMaterial('#fbbf24', 0.22, 0.92, '#d97706', auraActive ? 1.0 : 0.35),
    [auraActive],
  );
  const pauldronMat = useMemo(() => getSharedPropMaterial('#f59e0b', 0.22, 0.9), []);
  const hoodMat = useMemo(() => getSharedPropMaterial('#172038', 0.48, 0.32), []);
  const leatherMat = useMemo(() => getSharedPropMaterial('#451a03', 0.65, 0.25), []);
  const bowGoldMat = useMemo(
    () => getSharedPropMaterial('#fde047', 0.18, 0.88, '#f59e0b', auraActive ? 2.2 : 1.15),
    [auraActive],
  );
  const visorMat = useMemo(
    () => getSharedPropMaterial('#e0f2fe', 0.1, 0.1, auraActive ? '#fde047' : '#38bdf8', 2.6),
    [auraActive],
  );

  const bowRef = useRef<THREE.Group>(null);
  const auraRingRef = useRef<THREE.Mesh>(null);
  const auraRing2Ref = useRef<THREE.Mesh>(null);
  const domeRef = useRef<THREE.Mesh>(null);

  const hurtColor = useMemo(() => new THREE.Color('#ef4444'), []);
  const auraGoldColor = useMemo(() => new THREE.Color('#fde047'), []);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const isHurt = hurtUntilRef ? performance.now() < hurtUntilRef.current : false;
    cloakBundle.uHurtMix.value += ((isHurt ? 1 : 0) - cloakBundle.uHurtMix.value) * 0.35;
    cloakBundle.uAuraMix.value += ((auraActive ? 1 : 0) - cloakBundle.uAuraMix.value) * 0.2;

    // Drive hurt tint & golden Overdrive rim glow directly on standard PBR (0 custom shader compile!)
    cloakBundle.material.color.copy(cloakBundle.baseColor).lerp(hurtColor, cloakBundle.uHurtMix.value);
    cloakBundle.material.emissive.copy(cloakBundle.rimColor).lerp(auraGoldColor, cloakBundle.uAuraMix.value);
    if (cloakBundle.uHurtMix.value > 0.1) {
      cloakBundle.material.emissive.lerp(hurtColor, cloakBundle.uHurtMix.value);
    }
    cloakBundle.material.emissiveIntensity =
      0.34 + cloakBundle.uAuraMix.value * 0.95 + cloakBundle.uHurtMix.value * 1.4;

    if (bowRef.current) {
      bowRef.current.position.y = 0.78 + Math.sin(t * 3.8) * 0.035;
    }
    if (auraRingRef.current) {
      auraRingRef.current.rotation.z = t * 2.5;
      auraRingRef.current.rotation.x = Math.PI / 2 + Math.sin(t * 2.8) * 0.14;
    }
    if (auraRing2Ref.current) {
      auraRing2Ref.current.rotation.z = -t * 1.9;
      auraRing2Ref.current.rotation.y = t * 1.1;
    }
    if (domeRef.current) {
      domeRef.current.rotation.y = t * 0.85;
      domeRef.current.scale.setScalar(1 + Math.sin(t * 5.8) * 0.035);
    }
  });

  return (
    <group>
      <ContactShadowDisc radius={0.78} />

      {/* Flowing Velvet Arcane Cloak + Swept Trailing Cape */}
      <mesh position={[0, 0.54, 0]} material={cloakBundle.material} castShadow>
        <cylinderGeometry args={[0.17, 0.42, 1.04, 10, 3]} />
      </mesh>
      <mesh position={[0, 0.56, -0.22]} rotation={[0.26, 0, 0]} material={cloakBundle.material} castShadow>
        <boxGeometry args={[0.42, 0.82, 0.07]} />
      </mesh>

      {/* Ornate Gold Shoulder Mantle & Pauldrons */}
      <mesh position={[0, 0.94, 0]} material={goldMantleMat} castShadow>
        <torusGeometry args={[0.24, 0.06, 6, 14]} />
      </mesh>
      {([-0.26, 0.26] as const).map((sx, idx) => (
        <mesh
          key={idx}
          position={[sx, 0.92, 0]}
          rotation={[0, 0, sx > 0 ? -0.35 : 0.35]}
          material={pauldronMat}
          castShadow
        >
          <octahedronGeometry args={[0.13, 0]} />
        </mesh>
      ))}

      {/* Back Quiver + Fletched Arcane Arrow */}
      <group position={[-0.14, 0.82, -0.22]} rotation={[0.15, 0, 0.28]}>
        <mesh material={leatherMat}>
          <cylinderGeometry args={[0.07, 0.055, 0.46, 6]} />
        </mesh>
        <mesh position={[0, 0.26, 0]} material={visorMat}>
          <coneGeometry args={[0.06, 0.12, 6]} />
        </mesh>
      </group>

      {/* Sculpted Hood + Peak + Radiant Cyan Arcane Visor */}
      <mesh position={[0, 1.18, -0.02]} material={hoodMat} castShadow>
        <dodecahedronGeometry args={[0.24, 1]} />
      </mesh>
      <mesh position={[0, 1.32, -0.14]} rotation={[-0.65, 0, 0]} material={hoodMat}>
        <coneGeometry args={[0.16, 0.26, 6]} />
      </mesh>
      <mesh position={[0, 1.18, 0.2]} material={visorMat}>
        <boxGeometry args={[0.19, 0.055, 0.05]} />
      </mesh>

      {/* Radiant Golden Recurve Bow + Glowing Nocked Arrow */}
      <group ref={bowRef} position={[0.36, 0.78, 0.2]} rotation={[0, 0.22, 0]}>
        <mesh rotation={[0, Math.PI / 2, 0]} material={bowGoldMat} castShadow>
          <torusGeometry args={[0.38, 0.036, 6, 16, Math.PI * 1.18]} />
        </mesh>
        <mesh position={[0, 0.04, -0.06]} material={bowGoldMat}>
          <cylinderGeometry args={[0.008, 0.008, 0.68, 4]} />
        </mesh>
        <mesh position={[0, 0.02, 0.22]} rotation={[Math.PI / 2, 0, 0]} material={visorMat}>
          <cylinderGeometry args={[0.018, 0.018, 0.72, 6]} />
        </mesh>
        <mesh position={[0, 0.02, 0.6]} rotation={[Math.PI / 2, 0, 0]} material={visorMat}>
          <coneGeometry args={[0.065, 0.16, 6]} />
        </mesh>
      </group>

      {/* Radiant Golden-Cyan Invincibility Shield during Math Overdrive */}
      {auraActive && (
        <group>
          <mesh ref={auraRingRef} position={[0, 0.56, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.94, 0.052, 6, 24]} />
            <meshBasicMaterial color="#fde047" transparent opacity={0.92} toneMapped={false} />
          </mesh>
          <mesh ref={auraRing2Ref} position={[0, 0.82, 0]}>
            <torusGeometry args={[0.76, 0.028, 6, 20]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.78} toneMapped={false} />
          </mesh>
          <mesh ref={domeRef} position={[0, 0.72, 0]} renderOrder={8}>
            <icosahedronGeometry args={[0.98, 1]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.16} wireframe depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

// ── Merged Monster Geometries (Cuts 6 draw calls per monster down to 2!) ────
let cachedNormalMonsterGeo: THREE.BufferGeometry | null = null;
let cachedStrongMonsterGeo: THREE.BufferGeometry | null = null;
let cachedBossTorsoGeo: THREE.BufferGeometry | null = null;

function getMonsterBodyGeo(spiked: boolean): THREE.BufferGeometry {
  if (spiked && cachedStrongMonsterGeo) return cachedStrongMonsterGeo;
  if (!spiked && cachedNormalMonsterGeo) return cachedNormalMonsterGeo;

  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.DodecahedronGeometry(spiked ? 0.46 : 0.38, 0));
  const tail = new THREE.ConeGeometry(0.22, 0.32, 5);
  tail.rotateX(Math.PI);
  tail.translate(0, -0.4, 0);
  parts.push(tail);

  if (spiked) {
    const leftHorn = new THREE.ConeGeometry(0.14, 0.44, 4);
    leftHorn.rotateZ(0.55);
    leftHorn.translate(-0.44, 0.2, 0);
    parts.push(leftHorn);
    const rightHorn = new THREE.ConeGeometry(0.14, 0.44, 4);
    rightHorn.rotateZ(-0.55);
    rightHorn.translate(0.44, 0.2, 0);
    parts.push(rightHorn);
  }

  const merged = safeMergeGeometries(parts);
  if (spiked) cachedStrongMonsterGeo = merged;
  else cachedNormalMonsterGeo = merged;
  return merged;
}

function getBossBodyGeo(): THREE.BufferGeometry {
  if (cachedBossTorsoGeo) return cachedBossTorsoGeo;
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.OctahedronGeometry(0.76, 0));
  const tail = new THREE.ConeGeometry(0.38, 0.68, 6);
  tail.rotateX(Math.PI);
  tail.translate(0, -0.72, 0);
  parts.push(tail);
  const crown = new THREE.OctahedronGeometry(0.34, 0);
  crown.translate(0, 0.72, 0);
  parts.push(crown);
  cachedBossTorsoGeo = safeMergeGeometries(parts);
  return cachedBossTorsoGeo;
}

/**
 * Sculpted Monster & Concept-Art Oracle Warden Boss Visuals
 * Uses merged body geometry + shared cached materials (zero shader recompile on spawn!)
 */
export function SculptedMonsterVisual({
  isBoss,
  shielded,
  isStronger,
  baseTint,
  accentColor,
  hitFlashRef,
}: {
  isBoss: boolean;
  shielded: boolean;
  isStronger: boolean;
  baseTint: string;
  accentColor: string;
  hitFlashRef: React.MutableRefObject<number>;
}) {
  const armorMat = useMemo(
    () => getCachedMonsterArmorMaterial(baseTint, accentColor, isBoss ? 0.95 : 0.66),
    [baseTint, accentColor, isBoss],
  );
  const flashMat = useMemo(() => getSharedHitFlashMaterial(), []);
  const eyeMat = useMemo(
    () => getSharedPropMaterial('#ffffff', 0.1, 0.1, accentColor, isBoss ? 3.2 : 2.6),
    [accentColor, isBoss],
  );
  const goldHaloMat = useMemo(
    () => getSharedPropMaterial('#fde047', 0.18, 0.92, '#f59e0b', 2.1),
    [],
  );
  const bossPinkRingMat = useMemo(
    () => getSharedPropMaterial('#f472b6', 0.2, 0.5, '#ec4899', 2.4),
    [],
  );
  const bossSanctumMat = useMemo(
    () => (isBoss ? createBossSanctumTSLMaterial(false) : null),
    [isBoss],
  );

  const bodyGeo = useMemo(
    () => (isBoss ? getBossBodyGeo() : getMonsterBodyGeo(shielded || isStronger)),
    [isBoss, shielded, isStronger],
  );

  const coreRef = useRef<THREE.Group>(null);
  const bodyMeshRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const wingsRef = useRef<THREE.Group>(null);
  const wasFlashingRef = useRef(false);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const flashing = performance.now() < hitFlashRef.current;

    if (flashing !== wasFlashingRef.current) {
      wasFlashingRef.current = flashing;
      const targetMat = flashing ? flashMat : armorMat;
      if (bodyMeshRef.current) bodyMeshRef.current.material = targetMat;
      if (wingsRef.current) {
        wingsRef.current.children.forEach((child) => {
          (child as THREE.Mesh).material = targetMat;
        });
      }
    }

    if (coreRef.current) {
      coreRef.current.scale.setScalar(flashing ? 1.16 : 1.0);
      if (isBoss) coreRef.current.rotation.y = Math.sin(t * 0.85) * 0.35;
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = t * (isBoss ? 0.95 : 1.85);
      if (!isBoss) haloRef.current.rotation.x = Math.PI / 2 + Math.sin(t * 2.2) * 0.22;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z = -t * 1.4;
      ring2Ref.current.rotation.y = t * 0.9;
    }
    if (wingsRef.current) {
      wingsRef.current.children.forEach((child, idx) => {
        const side = idx % 2 === 0 ? 1 : -1;
        child.position.y = Math.sin(t * 2.6 + idx * 0.9) * 0.08;
        child.rotation.z = side * (0.35 + Math.sin(t * 2.0 + idx) * 0.12);
      });
    }
  });

  if (isBoss) {
    return (
      <group>
        <ContactShadowDisc radius={1.4} />
        {bossSanctumMat && (
          <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} material={bossSanctumMat} renderOrder={2}>
            <planeGeometry args={[4.4, 4.4]} />
          </mesh>
        )}

        <group ref={coreRef} position={[0, 1.38, 0]}>
          <mesh ref={bodyMeshRef} geometry={bodyGeo} material={armorMat} castShadow />
          <mesh position={[0, 0.05, 0.42]} material={eyeMat}>
            <octahedronGeometry args={[0.24, 0]} />
          </mesh>
          <group ref={wingsRef}>
            {([-1, 1] as const).map((side) =>
              [0, 1, 2].map((tierIdx) => (
                <mesh
                  key={`${side}-${tierIdx}`}
                  position={[side * (0.95 + tierIdx * 0.22), 0.35 - tierIdx * 0.36, -0.18]}
                  material={armorMat}
                  castShadow
                >
                  <boxGeometry args={[0.52 - tierIdx * 0.08, 0.16, 0.12]} />
                </mesh>
              )),
            )}
          </group>
        </group>

        <mesh ref={haloRef} position={[0, 1.55, -0.35]} material={goldHaloMat}>
          <torusGeometry args={[1.42, 0.075, 6, 8]} />
        </mesh>
        <mesh ref={ring2Ref} position={[0, 1.55, -0.32]} material={bossPinkRingMat}>
          <torusGeometry args={[1.05, 0.048, 6, 20]} />
        </mesh>
      </group>
    );
  }

  return (
    <group>
      <ContactShadowDisc radius={shielded || isStronger ? 0.72 : 0.58} />
      <group ref={coreRef} position={[0, 0.68, 0]}>
        <mesh ref={bodyMeshRef} geometry={bodyGeo} material={armorMat} castShadow />
        <mesh position={[0, 0.06, 0.35]} material={eyeMat}>
          <octahedronGeometry args={[0.13, 0]} />
        </mesh>
      </group>

      {shielded && (
        <mesh ref={haloRef} position={[0, 0.68, 0]} rotation={[Math.PI / 2, 0, 0]} material={goldHaloMat}>
          <torusGeometry args={[0.72, 0.055, 6, 20]} />
        </mesh>
      )}
    </group>
  );
}
