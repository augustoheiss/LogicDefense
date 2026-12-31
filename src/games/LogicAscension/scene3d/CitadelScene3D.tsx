/**
 * CitadelScene3D — Unreal Next-Gen 3D Isometric Diorama for Logic Ascension
 * Powered by Three.js r184 WebGPURenderer + TSL RenderPipeline (auto WebGL2 fallback):
 * - UE5.7/5.8 Substrate Multi-Slab PBR 512² (Clearcoat, Sheen, Iridescence, World-Space Anti-Tiling)
 * - UE5.8 MegaLights Pooled Dynamic Lighting (Braziers, Flying Arrows, Orbs, Boss, Portals, Bursts)
 * - UE5.6-5.8 Lumen (SSGI/SSR/GTAO + 0-KB PMREM HDR IBL) & Contact Shadows (SSS)
 * - UE5.7 Nanite-Inspired Beveled Modular Architecture + Seeded Biome PCG + Sculpted Silhouettes
 * - UE5.8 Volumetric Fog (FSSS Torchlight Scatter) + Godrays + Niagara GPU Motes/Ribbons/Decals
 * - UE5 TSR (TRAA) + Selective HDR Bloom (MRT emissive) + AgX Tone Mapping
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type {
  AimPoint,
  EnemyProjectile,
  FloatingText,
  LiveMonster,
  LiveProjectile,
  PlayerPos,
  SuperNovaFX,
  Tile,
  WorldBurstFX,
} from '../types';
import { GRID_COLS, GRID_ROWS } from '../mapData';
import { formatPower } from '../utils';
import type { ChronoGhost, SampledGhostPose } from '../../_shared/ghostEngine';
import { sampleGhostAt } from '../../_shared/ghostEngine';
import type { CitadelBiome } from './biomes';
import {
  GRAPHICS_PRESETS,
  type GraphicsPreference,
  type GraphicsTier,
  type RenderBackendKind,
} from './core/graphicsQuality';
import { WebGPUCanvasBridge } from './core/WebGPUCanvasBridge';
import { MegaLightsRig, type DynamicLightSlotInput } from './core/MegaLightsRig';
import { getBiomePBRPack } from './materials/pbrTextureForge';
import {
  createBossSanctumTSLMaterial,
  createChronoGhostTSLMaterial,
  createSubstrateFloorMaterial,
  createSubstrateWallMaterial,
  createTorchHaloTSLMaterial,
  createVolumetricFogOfWarMaterial,
  sharedHeroWorldPos,
  sharedOverdriveMix,
  tickCitadelShaderTime,
} from './materials/tslMaterialFunctions';
import { createChiseledSlabGeometry } from './architecture/chiseledGeometry';
import { generateCitadelPCG } from './architecture/citadelPCG';
import { BiomePCGEnvironment } from './architecture/BiomePCGEnvironment';
import {
  SculptedArchGateProp,
  SculptedBraziersInstanced,
  SculptedHeroArcherVisual,
  SculptedMonsterVisual,
  SculptedRelicPedestal,
} from './entities/StylizedEntities3D';
import {
  NiagaraAmbientMotes,
  NiagaraImpactDecals,
  NiagaraRibbonTrails,
  type GroundDecalEvent,
  type RibbonEmitterSample,
} from './vfx/CitadelNiagaraVFX';

export interface LiveRivalPose {
  nickname: string;
  row: number;
  col: number;
  power: number;
}

export interface CitadelScene3DProps {
  grid: Tile[][];
  playerPos: PlayerPos;
  heroPosRef: React.MutableRefObject<PlayerPos>;
  heroDamagedUntilRef: React.MutableRefObject<number>;
  playerPower: number;
  biome: CitadelBiome;
  paused: boolean;
  auraActive?: boolean;
  graphicsPref?: GraphicsPreference;
  monsters: LiveMonster[];
  liveMonstersRef: React.MutableRefObject<LiveMonster[]>;
  projectilesRef: React.MutableRefObject<LiveProjectile[]>;
  enemyProjectilesRef: React.MutableRefObject<EnemyProjectile[]>;
  aimPointRef: React.MutableRefObject<AimPoint>;
  worldBursts?: WorldBurstFX[];
  superNovas?: SuperNovaFX[];
  ghosts: ChronoGhost[];
  runStartPerfMs: number;
  liveRival: LiveRivalPose | null;
  floatingTexts: FloatingText[];
  onShootAt: (targetRow: number, targetCol: number) => void;
  onTileClick: (row: number, col: number) => void;
  onWebGLFailed: () => void;
  onSceneReady?: () => void;
}

const TILE_STEP = 1.65;
const FLOOR_H = 0.44;
const WALL_H = 1.2;
const MAX_GRID_INSTANCES = GRID_ROWS * GRID_COLS;
const INSTANCED_GRID_ARGS: [undefined, undefined, number] = [undefined, undefined, MAX_GRID_INSTANCES];
const CANVAS_CAMERA_CONFIG = {
  fov: 42,
  near: 0.5,
  far: 185,
  position: [-14, 12, 10] as [number, number, number],
};

function gridToWorld(row: number, col: number): [number, number] {
  const x = (col - GRID_COLS / 2) * TILE_STEP;
  const z = (row - GRID_ROWS / 2) * TILE_STEP;
  return [x, z];
}

function worldToGridFloat(x: number, z: number): [number, number] {
  const col = x / TILE_STEP + GRID_COLS / 2;
  const row = z / TILE_STEP + GRID_ROWS / 2;
  return [row, col];
}

function shortestAngleLerp(current: number, target: number, alpha: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

// ── Zero-Troika Cached Obsidian-Pill 3D Sprite Badge (Sharp & Unbloomed!) ────
const badgeTextureCache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();

function getBadgeTexture(text: string, colorHex: string): { tex: THREE.CanvasTexture; aspect: number } {
  const key = `${colorHex}::${text}`;
  const existing = badgeTextureCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const lines = text.split('\n');
  const fontSize = 36;
  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 48);
  const padX = 28;
  const padY = 16;
  const lineH = fontSize * 1.2;
  const w = Math.ceil(maxW + padX * 2);
  const h = Math.ceil(lines.length * lineH + padY * 2);
  canvas.width = w;
  canvas.height = h;

  const r = Math.min(20, h / 2);
  ctx.fillStyle = 'rgba(5, 9, 22, 0.9)';
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, r);
  ctx.fill();
  ctx.stroke();

  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = colorHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, idx) => {
    const y = padY + lineH * (idx + 0.5);
    ctx.fillText(line, w / 2, y);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  if (badgeTextureCache.size > 160) {
    const firstKey = badgeTextureCache.keys().next().value;
    if (firstKey) {
      badgeTextureCache.get(firstKey)?.tex.dispose();
      badgeTextureCache.delete(firstKey);
    }
  }
  const entry = { tex, aspect: w / h };
  badgeTextureCache.set(key, entry);
  return entry;
}

function BadgeSprite3D({
  text,
  color,
  position,
  height = 0.52,
}: {
  text: string;
  color: string;
  position: [number, number, number];
  height?: number;
}) {
  const { tex, aspect } = useMemo(() => getBadgeTexture(text, color), [text, color]);
  return (
    <sprite position={position} scale={[height * aspect, height, 1]} renderOrder={14}>
      <spriteMaterial map={tex} transparent depthTest={false} toneMapped={false} />
    </sprite>
  );
}

// ── Beveled Substrate Instanced Architecture + Sculpted Braziers ─────────────
const DungeonArchitecture = React.memo(function DungeonArchitecture({
  grid,
  biome,
  tier,
  onTileClick,
  brazierPositions,
}: {
  grid: Tile[][];
  biome: CitadelBiome;
  tier: GraphicsTier;
  onTileClick: (row: number, col: number) => void;
  brazierPositions: readonly [number, number][];
}) {
  const preset = GRAPHICS_PRESETS[tier];
  const pbr = useMemo(() => getBiomePBRPack(biome, preset.pbrResolution), [biome, preset.pbrResolution]);

  const floorMat = useMemo(() => createSubstrateFloorMaterial(biome, pbr, 'high'), [biome, pbr]);
  const wallMat = useMemo(() => createSubstrateWallMaterial(biome, pbr, 'high'), [biome, pbr]);

  // Chiseled beveled stone geometries (20 tris vs 540 in RoundedBoxGeometry — 27x fewer triangles!)
  const { floorGeo, wallGeo } = useMemo(() => {
    return {
      floorGeo: createChiseledSlabGeometry(TILE_STEP * 0.96, FLOOR_H, TILE_STEP * 0.96, 0.055),
      wallGeo: createChiseledSlabGeometry(TILE_STEP * 0.97, WALL_H, TILE_STEP * 0.97, 0.072),
    };
  }, []);

  useEffect(() => {
    return () => {
      floorMat.dispose();
      wallMat.dispose();
    };
  }, [floorMat, wallMat]);

  const floorRef = useRef<THREE.InstancedMesh>(null);
  const wallRef = useRef<THREE.InstancedMesh>(null);
  const pillarRef = useRef<THREE.InstancedMesh>(null);

  const { floorCells, wallCells, pillarCells, visibleSet } = useMemo(() => {
    const floors: { row: number; col: number; zone: 'buff' | 'sac' | 'bridge'; revealed: boolean }[] = [];
    const walls: { row: number; col: number }[] = [];
    const pillars: { row: number; col: number }[] = [];
    const visible = new Set<number>();

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const tile = grid[r][c];
        if (tile.type === 'WALL') {
          let touchesPlayable = false;
          for (let dr = -1; dr <= 1 && !touchesPlayable; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              const nt = grid[r + dr]?.[c + dc];
              if (nt && nt.type !== 'WALL') {
                touchesPlayable = true;
                break;
              }
            }
          }
          if (touchesPlayable) {
            walls.push({ row: r, col: c });
            visible.add(r * GRID_COLS + c);
            if ((r + c) % 4 === 0) pillars.push({ row: r, col: c });
          }
        } else {
          const zone = r <= 7 ? 'buff' : r >= 13 ? 'sac' : 'bridge';
          floors.push({ row: r, col: c, zone, revealed: tile.type !== 'FOG' });
          visible.add(r * GRID_COLS + c);
        }
      }
    }

    return { floorCells: floors, wallCells: walls, pillarCells: pillars, visibleSet: visible };
  }, [grid]);

  // Deterministic Seeded Biome PCG (Floating Cliff Skirts, Abyss Monoliths, Biome Landmarks)
  const pcg = useMemo(
    () =>
      generateCitadelPCG({
        rows: GRID_ROWS,
        cols: GRID_COLS,
        tileStep: TILE_STEP,
        floorH: FLOOR_H,
        wallH: WALL_H,
        isWallAt: (r, c) => grid[r]?.[c]?.type === 'WALL',
        isVisibleCell: (r, c) => visibleSet.has(r * GRID_COLS + c),
        biomeId: biome.id,
        density: preset.pcgDensity,
      }),
    [grid, visibleSet, biome.id, preset.pcgDensity],
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (floorRef.current) {
      const cBuff = new THREE.Color(biome.buffWingTint).lerp(new THREE.Color('#ffffff'), 0.42);
      const cSac = new THREE.Color(biome.sacWingTint).lerp(new THREE.Color('#ffffff'), 0.36);
      const cBridge = new THREE.Color(biome.floorBase).lerp(new THREE.Color('#ffffff'), 0.46);
      const cFogFloor = new THREE.Color('#273054');

      floorRef.current.count = floorCells.length;
      floorCells.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col);
        dummy.position.set(x, -FLOOR_H / 2, z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        floorRef.current!.setMatrixAt(i, dummy.matrix);

        if (!cell.revealed) color.copy(cFogFloor);
        else if (cell.zone === 'buff') color.copy(cBuff);
        else if (cell.zone === 'sac') color.copy(cSac);
        else color.copy(cBridge);
        // Zero-GPU-cost deterministic tile-to-tile stone weathering variation!
        const tileHash = ((cell.row * 37 + cell.col * 73) % 11) / 10 - 0.5;
        color.multiplyScalar(1 + tileHash * 0.12);
        floorRef.current!.setColorAt(i, color);
      });
      floorRef.current.instanceMatrix.needsUpdate = true;
      if (floorRef.current.instanceColor) floorRef.current.instanceColor.needsUpdate = true;
    }

    if (wallRef.current) {
      wallRef.current.count = wallCells.length;
      wallCells.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col);
        dummy.position.set(x, WALL_H / 2 - FLOOR_H, z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        wallRef.current!.setMatrixAt(i, dummy.matrix);
        const wVar = 0.94 + (((cell.row * 29 + cell.col * 53) % 7) / 6) * 0.12;
        color.setRGB(wVar, wVar, wVar);
        wallRef.current!.setColorAt(i, color);
      });
      wallRef.current.instanceMatrix.needsUpdate = true;
      if (wallRef.current.instanceColor) wallRef.current.instanceColor.needsUpdate = true;
    }

    if (pillarRef.current) {
      pillarRef.current.count = pillarCells.length;
      pillarCells.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col);
        dummy.position.set(x, WALL_H - FLOOR_H + 0.16, z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, Math.PI / 4, 0);
        dummy.updateMatrix();
        pillarRef.current!.setMatrixAt(i, dummy.matrix);
      });
      pillarRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [floorCells, wallCells, pillarCells, biome]);

  const handleFloorPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 2 || e.instanceId === undefined) return;
    e.stopPropagation();
    const cell = floorCells[e.instanceId];
    if (cell && cell.revealed) {
      onTileClick(cell.row, cell.col);
    }
  };

  return (
    <group>
      {/* Procedural Astral Sky Dome + Floating Obsidian Cliffs + Biome PCG Landmarks */}
      <BiomePCGEnvironment
        biome={biome}
        pbr={pbr}
        pcg={pcg}
        arenaSpanX={GRID_COLS * TILE_STEP}
        arenaSpanZ={GRID_ROWS * TILE_STEP}
      />

      {/* Beveled Substrate Stone Floor Slabs — 1 Draw Call (stable args preserves instanceMatrix on live tier switch!) */}
      <instancedMesh
        ref={floorRef}
        args={INSTANCED_GRID_ARGS}
        geometry={floorGeo}
        material={floorMat}
        frustumCulled={false}
        receiveShadow
        onPointerDown={handleFloorPointerDown}
      />

      {/* Beveled Carved Ashlar Walls — 1 Draw Call */}
      <instancedMesh
        ref={wallRef}
        args={INSTANCED_GRID_ARGS}
        geometry={wallGeo}
        material={wallMat}
        frustumCulled={false}
        castShadow={preset.wallCastShadow}
        receiveShadow
      />

      {/* Sculpted Metallic Gold Finial Capitals — 1 Draw Call */}
      <instancedMesh
        ref={pillarRef}
        args={INSTANCED_GRID_ARGS}
        frustumCulled={false}
        castShadow={preset.wallCastShadow}
      >
        <cylinderGeometry args={[0.24, 0.34, 0.34, 6]} />
        <meshStandardMaterial
          color={biome.wallTrim}
          roughness={0.24}
          metalness={0.92}
          emissive={biome.wallTrim}
          emissiveIntensity={0.32}
        />
      </instancedMesh>

      {/* Instanced Sculpted Burning Braziers — 4 Draw Calls total (down from 36!) */}
      <SculptedBraziersInstanced
        positions={brazierPositions}
        baseY={WALL_H - FLOOR_H}
        torchColor={biome.torchColor}
        trimColor={biome.wallTrim}
      />
    </group>
  );
});

// ── Single-Pass Volumetric GLSL Fog of War (FSSS Torchlight Scatter, Half Overdraw!) ──
const FogOfWarLayer = React.memo(function FogOfWarLayer({
  grid,
  biome,
}: {
  grid: Tile[][];
  biome: CitadelBiome;
  volumetric: boolean;
}) {
  const mat = useMemo(
    () => createVolumetricFogOfWarMaterial(biome.fogMistPrimary, biome.fogMistSecondary, biome.torchColor),
    [biome.fogMistPrimary, biome.fogMistSecondary, biome.torchColor],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  const lowerFogRef = useRef<THREE.InstancedMesh>(null);

  const fogCells = useMemo(() => {
    const arr: { row: number; col: number }[] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        if (grid[r][c].type === 'FOG') arr.push({ row: r, col: c });
      }
    }
    return arr;
  }, [grid]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (lowerFogRef.current) {
      lowerFogRef.current.count = fogCells.length;
      fogCells.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col);
        dummy.position.set(x, 0.72, z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1.34, 1.34, 1);
        dummy.updateMatrix();
        lowerFogRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lowerFogRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [fogCells]);

  return (
    <instancedMesh
      ref={lowerFogRef}
      args={INSTANCED_GRID_ARGS}
      frustumCulled={false}
      material={mat}
      renderOrder={4}
    >
      <planeGeometry args={[TILE_STEP, TILE_STEP]} />
    </instancedMesh>
  );
});

// ── Sculpted Arcane Archer Hero with Smooth Movement & Shared Hero Uniforms ──
function HeroArcher3D({
  heroPosRef,
  heroDamagedUntilRef,
  power,
  biome,
  tier,
  auraActive = false,
  aimPointRef,
  despairIntensityRef,
}: {
  heroPosRef: React.MutableRefObject<PlayerPos>;
  heroDamagedUntilRef: React.MutableRefObject<number>;
  power: number;
  biome: CitadelBiome;
  tier: GraphicsTier;
  auraActive?: boolean;
  aimPointRef: React.MutableRefObject<AimPoint>;
  despairIntensityRef: React.MutableRefObject<number>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const curPos = useRef(
    new THREE.Vector3(
      ...(() => {
        const [x, z] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);
        return [x, 0, z] as [number, number, number];
      })(),
    ),
  );
  const facingYaw = useRef(Math.PI / 2);

  const haloMat = useMemo(() => createTorchHaloTSLMaterial(biome.torchColor), [biome.torchColor]);
  useEffect(() => () => haloMat.dispose(), [haloMat]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    const [tx, tz] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);
    const dx = tx - curPos.current.x;
    const dz = tz - curPos.current.z;
    const speedMag = Math.hypot(dx, dz);

    const aim = aimPointRef.current;
    if (aim.active) {
      const [ax, az] = gridToWorld(aim.row, aim.col);
      const adx = ax - curPos.current.x;
      const adz = az - curPos.current.z;
      if (Math.hypot(adx, adz) > 0.12) {
        facingYaw.current = Math.atan2(adx, adz);
      }
    } else if (speedMag > 0.01) {
      facingYaw.current = Math.atan2(dx, dz);
    }

    const stepAlpha = 1 - Math.exp(-26 * Math.min(delta, 0.05));
    curPos.current.x += dx * stepAlpha;
    curPos.current.z += dz * stepAlpha;
    const bobY = speedMag > 0.03 ? Math.abs(Math.sin(t * 14)) * 0.07 : Math.sin(t * 3.2) * 0.025;

    // Broadcast live Hero position & Overdrive state to Substrate Floor Runes & Volumetric Fog!
    sharedHeroWorldPos.value.set(curPos.current.x, 0.75 + bobY, curPos.current.z);
    sharedOverdriveMix.value += ((auraActive ? 1 : 0) - sharedOverdriveMix.value) * 0.15;

    const hurt = performance.now() < heroDamagedUntilRef.current;
    despairIntensityRef.current = hurt ? 1.0 : 0.0;

    if (groupRef.current) {
      groupRef.current.position.set(curPos.current.x, bobY, curPos.current.z);
      groupRef.current.rotation.y = shortestAngleLerp(
        groupRef.current.rotation.y,
        facingYaw.current,
        0.38,
      );
    }
  });

  return (
    <group ref={groupRef}>
      {/* Volumetric warm amber ground halo */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} material={haloMat} renderOrder={2}>
        <planeGeometry args={[6.2, 6.2]} />
      </mesh>

      {/* Concept-Art Sculpted Hero Archer */}
      <SculptedHeroArcherVisual
        biome={biome}
        tier={tier}
        auraActive={auraActive}
        hurtUntilRef={heroDamagedUntilRef}
      />

      {/* Crisp Unbloomed Floating Hero Power Sigil */}
      <BadgeSprite3D
        text={`${auraActive ? '🛡️ IMUNE · ' : '⚡ '}${formatPower(power)}`}
        color={auraActive ? '#fde047' : '#4ade80'}
        position={[0, 2.02, 0]}
        height={0.5}
      />
    </group>
  );
}

// ── Holographic Chrono-Ghost / 1v1 Live Rival ────────────────────────────────
function HolographicGhost3D({
  pose,
  isLiveRival = false,
}: {
  pose: SampledGhostPose;
  isLiveRival?: boolean;
}) {
  // Globally cached material — do NOT dispose on unmount!
  const mat = useMemo(() => createChronoGhostTSLMaterial(pose.color), [pose.color]);

  const groupRef = useRef<THREE.Group>(null);
  const smoothPos = useRef(
    new THREE.Vector3(
      ...(() => {
        const [x, z] = gridToWorld(pose.row, pose.col);
        return [x, 0, z] as [number, number, number];
      })(),
    ),
  );

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    const [tx, tz] = gridToWorld(pose.row, pose.col);
    const k = 1 - Math.exp(-10 * Math.min(delta, 0.05));
    smoothPos.current.x += (tx - smoothPos.current.x) * k;
    smoothPos.current.z += (tz - smoothPos.current.z) * k;
    if (groupRef.current) {
      groupRef.current.position.set(
        smoothPos.current.x,
        0.12 + Math.sin(t * 4.0) * 0.08,
        smoothPos.current.z,
      );
      groupRef.current.rotation.y = t * 0.9;
    }
  });

  return (
    <group ref={groupRef}>
      <mesh position={[0, 0.54, 0]} material={mat}>
        <cylinderGeometry args={[0.16, 0.38, 0.98, 8]} />
      </mesh>
      <mesh position={[0, 1.12, 0]} material={mat}>
        <octahedronGeometry args={[0.22, 0]} />
      </mesh>
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
        <ringGeometry args={[0.42, 0.65, 24]} />
      </mesh>
      <BadgeSprite3D
        text={`${isLiveRival ? '⚔️' : '👻'} ${pose.nickname} · ${formatPower(pose.power)}`}
        color={pose.color}
        position={[0, 1.72, 0]}
        height={0.44}
      />
    </group>
  );
}

// ── Sculpted Living 3D Monster / Winged Oracle Warden Boss ───────────────────
function LiveMonster3D({
  monster,
  liveMonstersRef,
  playerPower,
  auraActive,
}: {
  monster: LiveMonster;
  liveMonstersRef: React.MutableRefObject<LiveMonster[]>;
  playerPower: number;
  auraActive: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const hitFlashRef = useRef(monster.hitFlashUntil);

  const isBoss = monster.isBoss;
  const lvl = monster.level;
  const isImpossible = playerPower < Math.floor(lvl / 2);
  const isStronger = lvl >= playerPower;
  const isHuntable = !isBoss && !monster.shielded && !isStronger;
  const hpRatio = monster.maxHp > 0 ? Math.max(0, Math.min(1, monster.hp / monster.maxHp)) : 1;

  const bodyColor = isBoss
    ? '#ec4899'
    : isImpossible
      ? '#ef4444'
      : isStronger
        ? '#f97316'
        : monster.shielded
          ? '#fbbf24'
          : '#10b981';
  const badgeColor = isBoss
    ? '#fde047'
    : isImpossible
      ? '#fca5a5'
      : isStronger
        ? '#fdba74'
        : monster.shielded
          ? '#fde047'
          : '#6ee7b7';
  const badgeIcon = isBoss ? '👑' : monster.shielded ? '🛡️' : isStronger ? '🔥' : '🎯';
  const baseBodyTint = isBoss ? '#1c0928' : isHuntable ? '#0d2622' : '#18122b';

  const hpBarColor = isBoss
    ? '#ec4899'
    : isHuntable || auraActive
      ? hpRatio > 0.5
        ? '#34d399'
        : hpRatio > 0.25
          ? '#fbbf24'
          : '#f87171'
      : monster.shielded
        ? '#fbbf24'
        : '#fb7185';

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const live = liveMonstersRef.current.find((m) => m.id === monster.id);
    const r = live ? live.row : monster.row;
    const c = live ? live.col : monster.col;
    const [wx, wz] = gridToWorld(r, c);
    const bobY = Math.sin(t * 3.8 + monster.level) * 0.06;
    hitFlashRef.current = live ? live.hitFlashUntil : monster.hitFlashUntil;

    if (groupRef.current) {
      groupRef.current.position.set(wx, bobY, wz);
    }
  });

  const [initX, initZ] = gridToWorld(monster.row, monster.col);
  const barW = isBoss ? 1.75 : 0.96;

  return (
    <group ref={groupRef} position={[initX, 0, initZ]}>
      <SculptedMonsterVisual
        isBoss={isBoss}
        shielded={monster.shielded}
        isStronger={isStronger}
        baseTint={baseBodyTint}
        accentColor={bodyColor}
        hitFlashRef={hitFlashRef}
      />

      {/* Glowing Threat Ring on Floor */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[isBoss ? 0.92 : 0.46, isBoss ? 1.15 : 0.62, 24]} />
        <meshStandardMaterial
          color={bodyColor}
          emissive={bodyColor}
          emissiveIntensity={1.4}
          transparent
          opacity={0.78}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Crisp 3D Health Bar */}
      <group position={[0, isBoss ? 2.85 : 1.32, 0]}>
        <mesh position={[0, 0, -0.01]}>
          <planeGeometry args={[barW + 0.08, 0.14]} />
          <meshBasicMaterial color="#020617" transparent opacity={0.88} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[-(1 - hpRatio) * (barW * 0.5), 0, 0.01]}>
          <planeGeometry args={[Math.max(0.04, barW * hpRatio), 0.095]} />
          <meshBasicMaterial color={hpBarColor} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      </group>

      <BadgeSprite3D
        text={`${badgeIcon} ${formatPower(lvl)} · ${monster.hp}/${monster.maxHp}♥`}
        color={badgeColor}
        position={[0, isBoss ? 3.35 : 1.72, 0]}
        height={isBoss ? 0.56 : 0.46}
      />
    </group>
  );
}

// ── Top-Down FPS 360° Aim Raycast Plane + Crosshair Reticle & Sightline ──────
const AIM_PIP_INDICES = [0, 1, 2, 3, 4, 5];
const MAX_PLAYER_ARROWS = 28;
const MAX_ENEMY_ORBS = 44;

function AimReticleAndPlane3D({
  heroPosRef,
  aimPointRef,
  auraActive,
  onShootAt,
  onRightClickTile,
}: {
  heroPosRef: React.MutableRefObject<PlayerPos>;
  aimPointRef: React.MutableRefObject<AimPoint>;
  auraActive: boolean;
  onShootAt: (row: number, col: number) => void;
  onRightClickTile: (row: number, col: number) => void;
}) {
  const reticleRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const pipsRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const [hx, hz] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);

    const aim = aimPointRef.current;
    if (!reticleRef.current || !pipsRef.current) return;
    if (!aim.active) {
      reticleRef.current.visible = false;
      pipsRef.current.visible = false;
      return;
    }

    const [ax, az] = gridToWorld(aim.row, aim.col);
    reticleRef.current.visible = true;
    reticleRef.current.position.set(ax, 0.24, az);
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 2.2;
      const pulse = 1 + Math.sin(t * 7) * 0.08;
      ringRef.current.scale.setScalar(pulse);
    }

    const dx = ax - hx;
    const dz = az - hz;
    const len = Math.hypot(dx, dz);
    if (len < 0.35) {
      pipsRef.current.visible = false;
      return;
    }
    pipsRef.current.visible = true;
    const maxBeam = Math.min(len, TILE_STEP * 7.5);
    const ux = dx / len;
    const uz = dz / len;
    pipsRef.current.children.forEach((child, idx) => {
      const frac = (idx + 1) / (AIM_PIP_INDICES.length + 1);
      const dist = maxBeam * frac;
      child.position.set(hx + ux * dist, 0.72, hz + uz * dist);
    });
  });

  const accent = auraActive ? '#fde047' : '#38bdf8';

  return (
    <group>
      <mesh
        position={[0, 0.52, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(e) => {
          const [r, c] = worldToGridFloat(e.point.x, e.point.z);
          aimPointRef.current.row = r;
          aimPointRef.current.col = c;
          aimPointRef.current.active = true;
        }}
        onPointerDown={(e) => {
          const [r, c] = worldToGridFloat(e.point.x, e.point.z);
          aimPointRef.current.row = r;
          aimPointRef.current.col = c;
          aimPointRef.current.active = true;
          if (e.button === 0) {
            e.stopPropagation();
            onShootAt(r, c);
          } else if (e.button === 2) {
            e.stopPropagation();
            const rr = Math.round(r);
            const rc = Math.round(c);
            if (rr >= 0 && rr < GRID_ROWS && rc >= 0 && rc < GRID_COLS) {
              onRightClickTile(rr, rc);
            }
          }
        }}
      >
        <planeGeometry args={[144, 144]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      <group ref={reticleRef} visible={false} renderOrder={20}>
        <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} renderOrder={20}>
          <ringGeometry args={[0.42, 0.56, 24]} />
          <meshBasicMaterial color={accent} transparent opacity={0.95} depthTest={false} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={21}>
          <circleGeometry args={[0.12, 12]} />
          <meshBasicMaterial color="#ffffff" depthTest={false} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      </group>

      <group ref={pipsRef} visible={false} renderOrder={19}>
        {AIM_PIP_INDICES.map((idx) => (
          <mesh key={idx} renderOrder={19}>
            <sphereGeometry args={[0.085, 6, 6]} />
            <meshBasicMaterial color={accent} transparent opacity={0.78 - idx * 0.08} depthTest={false} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// ── Bloom-Ready Instanced 60fps Arrow & Enemy Plasma Pools (4 Draw Calls total vs 128!) ──
function LiveProjectilesPool3D({
  projectilesRef,
}: {
  projectilesRef: React.MutableRefObject<LiveProjectile[]>;
}) {
  const shaftRef = useRef<THREE.InstancedMesh>(null);
  const tipRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const poolArgs = useMemo<[undefined, undefined, number]>(() => [undefined, undefined, MAX_PLAYER_ARROWS], []);

  const shaftGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.052, 0.026, 1.15, 6);
    g.rotateX(Math.PI / 2);
    return g;
  }, []);
  const tipGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(0.12, 0.32, 6);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, 0.62);
    return g;
  }, []);

  useEffect(() => {
    return () => {
      shaftGeo.dispose();
      tipGeo.dispose();
    };
  }, [shaftGeo, tipGeo]);

  useFrame(() => {
    const sMesh = shaftRef.current;
    const tMesh = tipRef.current;
    if (!sMesh || !tMesh) return;
    const list = projectilesRef.current;
    const count = Math.min(MAX_PLAYER_ARROWS, list.length);
    sMesh.count = count;
    tMesh.count = count;

    for (let i = 0; i < count; i++) {
      const p = list[i];
      const [wx, wz] = gridToWorld(p.row, p.col);
      const s = p.isGolden ? 1.55 : 1.08;
      dummy.position.set(wx, 0.78, wz);
      dummy.rotation.set(0, Math.atan2(p.vCol, p.vRow), 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      sMesh.setMatrixAt(i, dummy.matrix);
      tMesh.setMatrixAt(i, dummy.matrix);
      color.set(p.isGolden ? '#fde047' : '#38bdf8').multiplyScalar(2.4);
      sMesh.setColorAt(i, color);
    }

    sMesh.instanceMatrix.needsUpdate = true;
    tMesh.instanceMatrix.needsUpdate = true;
    if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={shaftRef} args={poolArgs} geometry={shaftGeo} frustumCulled={false}>
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={tipRef} args={poolArgs} geometry={tipGeo} frustumCulled={false}>
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

function EnemyProjectilesPool3D({
  enemyProjectilesRef,
}: {
  enemyProjectilesRef: React.MutableRefObject<EnemyProjectile[]>;
}) {
  const outerRef = useRef<THREE.InstancedMesh>(null);
  const coreRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const poolArgs = useMemo<[undefined, undefined, number]>(() => [undefined, undefined, MAX_ENEMY_ORBS], []);

  useFrame((state) => {
    const oMesh = outerRef.current;
    const cMesh = coreRef.current;
    if (!oMesh || !cMesh) return;
    const t = state.clock.getElapsedTime();
    const list = enemyProjectilesRef.current;
    const count = Math.min(MAX_ENEMY_ORBS, list.length);
    oMesh.count = count;
    cMesh.count = count;

    for (let i = 0; i < count; i++) {
      const p = list[i];
      const [wx, wz] = gridToWorld(p.row, p.col);
      const s = Math.max(0.78, p.radius * 3.15);
      dummy.position.set(wx, 0.72, wz);
      dummy.rotation.set(t * 4, t * 6 + i, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      oMesh.setMatrixAt(i, dummy.matrix);
      cMesh.setMatrixAt(i, dummy.matrix);
      color.set(p.color).multiplyScalar(2.3);
      oMesh.setColorAt(i, color);
    }

    oMesh.instanceMatrix.needsUpdate = true;
    cMesh.instanceMatrix.needsUpdate = true;
    if (oMesh.instanceColor) oMesh.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={outerRef} args={poolArgs} frustumCulled={false}>
        <octahedronGeometry args={[0.25, 0]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={coreRef} args={poolArgs} frustumCulled={false}>
        <sphereGeometry args={[0.13, 6, 6]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

// ── Expanding Golden [Q] Mega Nova Shockwave Ring ────────────────────────────
function SuperNovaRingMesh({ nova }: { nova: SuperNovaFX }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const [nx, nz] = gridToWorld(nova.row, nova.col);

  useFrame(() => {
    if (!ringRef.current) return;
    const progress = (performance.now() - nova.createdAt) / 520;
    const alive = progress < 1;
    ringRef.current.visible = alive;
    if (!alive) return;
    const radius = 0.5 + progress * nova.maxRadius * TILE_STEP;
    ringRef.current.scale.set(radius, radius, 1);
    const mat = ringRef.current.material as THREE.MeshStandardMaterial;
    mat.opacity = Math.max(0, (1 - progress) * 0.92);
  });

  return (
    <mesh ref={ringRef} position={[nx, 0.3, nz]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={15}>
      <ringGeometry args={[0.76, 1.0, 36]} />
      <meshStandardMaterial
        color="#fde047"
        emissive="#fde047"
        emissiveIntensity={3.2}
        transparent
        opacity={0.92}
        depthTest={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

// ── Physics-Bouncing Instanced 3D Shard Burst (1 Draw Call vs 14!) ───────────
function WorldBurstMesh({ burst }: { burst: WorldBurstFX }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const [bx, bz] = gridToWorld(burst.row, burst.col);
  const shards = useMemo(() => {
    const count = burst.count ?? 14;
    return Array.from({ length: count }, (_, i) => {
      const ang = (Math.PI * 2 * i) / count + (i % 3) * 0.25;
      const spd = 1.6 + (i % 4) * 0.65;
      return {
        vx: Math.cos(ang) * spd,
        vy: 2.6 + (i % 3) * 1.1,
        vz: Math.sin(ang) * spd,
        scale: 0.13 + (i % 3) * 0.055,
      };
    });
  }, [burst.count]);

  const instArgs = useMemo<[undefined, undefined, number]>(() => [undefined, undefined, shards.length], [shards.length]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = Math.max(0, (performance.now() - burst.createdAt) / 1000);
    const alive = t < 0.72;
    mesh.visible = alive;
    if (!alive) return;
    const fade = Math.max(0.01, 1 - t / 0.72);
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      let py = 0.62 + s.vy * t - 5.6 * t * t;
      if (py < 0.08) {
        py = 0.08 + Math.abs(py - 0.08) * 0.42;
      }
      dummy.position.set(s.vx * t, py, s.vz * t);
      dummy.rotation.set(t * 8, t * 6, t * 4);
      dummy.scale.setScalar(s.scale * fade);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={instArgs} position={[bx, 0, bz]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color={burst.color} toneMapped={false} />
    </instancedMesh>
  );
}

// ── Sculpted Dungeon Pickups, Wing Archways & NG+ Portal ─────────────────────
function DungeonEntities({
  grid,
  biome,
  onTileClick,
}: {
  grid: Tile[][];
  biome: CitadelBiome;
  onTileClick: (row: number, col: number) => void;
}) {
  // Globally cached material — do NOT dispose on unmount!
  const portalMat = useMemo(() => createBossSanctumTSLMaterial(true), []);

  const portalRing = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (portalRing.current) {
      portalRing.current.rotation.z = t * 1.8;
    }
  });

  const entities = useMemo(() => {
    const list: { row: number; col: number; tile: Tile }[] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const t = grid[r][c];
        if (t.type === 'TRICKY_BUFF' || t.type === 'MAJOR_CHOICE' || t.type === 'PORTAL') {
          list.push({ row: r, col: c, tile: t });
        }
      }
    }
    return list;
  }, [grid]);

  return (
    <group>
      {entities.map(({ row, col, tile }) => {
        const [x, z] = gridToWorld(row, col);
        const handleClick = (e: ThreeEvent<PointerEvent>) => {
          if (e.button !== 2) return;
          e.stopPropagation();
          onTileClick(row, col);
        };

        if (tile.type === 'TRICKY_BUFF') {
          const isGood = (tile.multiplier ?? 1) >= 1;
          const colHex = isGood ? '#fbbf24' : '#f43f5e';
          return (
            <group key={`tb-${row}-${col}`} position={[x, 0, z]} onPointerDown={handleClick}>
              <SculptedRelicPedestal colorHex={colHex} trimColor={biome.wallTrim} />
              <BadgeSprite3D
                text={tile.multiplierLabel ?? '×2'}
                color={isGood ? '#fde047' : '#fda4af'}
                position={[0, 1.56, 0]}
                height={0.48}
              />
            </group>
          );
        }

        if (tile.type === 'MAJOR_CHOICE') {
          const isBuff = tile.pathId === 'buff';
          const accent = isBuff ? '#38bdf8' : '#fb7185';
          return (
            <group key={`mc-${row}-${col}`} position={[x, 0, z]} onPointerDown={handleClick}>
              <SculptedArchGateProp
                accentColor={accent}
                activated={Boolean(tile.activated)}
                trimColor={biome.wallTrim}
              />
              {!tile.activated && (
                <BadgeSprite3D
                  text={`${tile.label ?? ''} (${tile.multiplierLabel ?? ''})`}
                  color={accent}
                  position={[0, 2.75, 0]}
                  height={0.52}
                />
              )}
            </group>
          );
        }

        if (tile.type === 'PORTAL') {
          return (
            <group key={`portal-${row}-${col}`} position={[x, 0, z]} onPointerDown={handleClick}>
              <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} material={portalMat} renderOrder={2}>
                <planeGeometry args={[4.0, 4.0]} />
              </mesh>
              <mesh ref={portalRing} position={[0, 1.15, 0]} castShadow>
                <torusGeometry args={[0.84, 0.1, 10, 32]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#a855f7"
                  emissiveIntensity={2.2}
                  metalness={0.88}
                  roughness={0.14}
                />
              </mesh>
              <mesh position={[0, 1.15, 0]}>
                <circleGeometry args={[0.72, 24]} />
                <meshStandardMaterial
                  color="#c084fc"
                  emissive="#8b5cf6"
                  emissiveIntensity={1.65}
                  transparent
                  opacity={0.62}
                  side={THREE.DoubleSide}
                />
              </mesh>
              <BadgeSprite3D text="🌀 PORTAL NG+" color="#7dd3fc" position={[0, 2.4, 0]} height={0.54} />
            </group>
          );
        }

        return null;
      })}
    </group>
  );
}

// ── Floating 3D Dopamine Popups ──────────────────────────────────────────────
function FloatingPopups3D({ items }: { items: FloatingText[] }) {
  return (
    <group>
      {items.map((ft) => {
        const [x, z] = gridToWorld(ft.row, ft.col);
        return (
          <BadgeSprite3D
            key={ft.id}
            text={ft.subtext ? `${ft.subtext}\n${ft.text}` : ft.text}
            color={ft.color}
            position={[x, 2.52, z]}
            height={ft.subtext ? 0.84 : 0.52}
          />
        );
      })}
    </group>
  );
}

// ── Live Chrono-Ghosts Orchestrator ──────────────────────────────────────────
function ChronoGhostsLayer({
  ghosts,
  runStartPerfMs,
  liveRival,
}: {
  ghosts: ChronoGhost[];
  runStartPerfMs: number;
  liveRival: LiveRivalPose | null;
}) {
  const [poses, setPoses] = useState<SampledGhostPose[]>([]);
  const lastSampleRef = useRef(0);

  useFrame(() => {
    if (ghosts.length === 0) return;
    const now = performance.now();
    if (now - lastSampleRef.current < 120) return;
    lastSampleRef.current = now;
    const elapsed = Math.max(0, now - runStartPerfMs);
    const next: SampledGhostPose[] = [];
    for (const g of ghosts) {
      const s = sampleGhostAt(g, elapsed);
      if (s) next.push(s);
    }
    setPoses(next);
  });

  return (
    <group>
      {poses.map((p) => (
        <HolographicGhost3D key={p.ghostId} pose={p} />
      ))}
      {liveRival && (
        <HolographicGhost3D
          pose={{
            ghostId: 'live-rival',
            nickname: liveRival.nickname,
            row: liveRival.row,
            col: liveRival.col,
            power: liveRival.power,
            finished: false,
            color: '#22d3ee',
          }}
          isLiveRival
        />
      )}
    </group>
  );
}

// ── Isometric Follow Camera Rig (syncs focusWorldRef for shadows & MegaLights!) ─
function IsometricCameraRig({
  heroPosRef,
  zoomRef,
  focusWorldRef,
}: {
  heroPosRef: React.MutableRefObject<PlayerPos>;
  zoomRef: React.MutableRefObject<number>;
  focusWorldRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const { camera } = useThree();
  const targetRef = useRef(
    new THREE.Vector3(
      ...(() => {
        const [x, z] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);
        return [x, 0, z] as [number, number, number];
      })(),
    ),
  );

  useFrame((state, delta) => {
    tickCitadelShaderTime(state.clock.getElapsedTime());
    const [tx, tz] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);
    const k = 1 - Math.exp(-8.5 * Math.min(delta, 0.05));
    targetRef.current.x += (tx - targetRef.current.x) * k;
    targetRef.current.z += (tz - targetRef.current.z) * k;
    focusWorldRef.current.copy(targetRef.current);

    const zoom = Number.isFinite(zoomRef.current)
      ? Math.max(0.72, Math.min(1.85, zoomRef.current))
      : 1.16;
    camera.position.set(
      targetRef.current.x - 4.8 * zoom,
      13.2 * zoom,
      targetRef.current.z + 11.4 * zoom,
    );
    camera.lookAt(targetRef.current.x + 0.8, 0.25, targetRef.current.z);
  });

  return null;
}

// ── Main Exported Component ──────────────────────────────────────────────────
export function CitadelScene3D(props: CitadelScene3DProps) {
  const zoomRef = useRef(1.16);
  const containerRef = useRef<HTMLDivElement>(null);
  const focusWorldRef = useRef(new THREE.Vector3(0, 0, 0));
  const despairIntensityRef = useRef(0);
  const [resolvedInfo, setResolvedInfo] = useState<{ tier: GraphicsTier; backend: RenderBackendKind }>({
    tier: 'high',
    backend: 'webgl2',
  });

  // Strategic atmospheric braziers framing the Grand Entry Hall & Twin Gates
  const brazierPositions = useMemo<[number, number][]>(() => {
    const coords: [number, number][] = [
      [7, 2],
      [13, 2],
      [7, 5],
      [13, 5],
      [8, 0],
      [12, 0],
    ];
    return coords.map(([r, c]) => gridToWorld(r, c));
  }, []);

  // Static glowing relic & portal world positions for MegaLights pool
  const specialLightAnchors = useMemo(() => {
    const anchors: Array<{ x: number; z: number; color: string; intensity: number; distance: number; priority: number }> = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const t = props.grid[r][c];
        if (t.type === 'PORTAL') {
          const [x, z] = gridToWorld(r, c);
          anchors.push({ x, z, color: '#a855f7', intensity: 6.5, distance: 12, priority: 8 });
        } else if (t.type === 'TRICKY_BUFF') {
          const [x, z] = gridToWorld(r, c);
          const isGood = (t.multiplier ?? 1) >= 1;
          anchors.push({ x, z, color: isGood ? '#fbbf24' : '#f43f5e', intensity: 3.4, distance: 7.5, priority: 4 });
        }
      }
    }
    return anchors;
  }, [props.grid]);

  // Ground scorch decals derived from recent worldBursts & superNovas
  const impactDecals = useMemo<GroundDecalEvent[]>(() => {
    const list: GroundDecalEvent[] = [];
    for (const b of props.worldBursts ?? []) {
      const [x, z] = gridToWorld(b.row, b.col);
      list.push({ id: b.id, x, z, color: b.color, radius: 1.15, createdAt: b.createdAt });
    }
    for (const n of props.superNovas ?? []) {
      const [x, z] = gridToWorld(n.row, n.col);
      list.push({ id: n.id + 100000, x, z, color: '#fde047', radius: 2.8, createdAt: n.createdAt });
    }
    return list;
  }, [props.worldBursts, props.superNovas]);

  // UE5 MegaLights Dynamic Light Collector (0 allocations per frame!)
  const collectMegaLights = useCallback(
    (out: DynamicLightSlotInput[], elapsedSec: number) => {
      // 1. Hero flickering torchlight (always Priority 10!)
      const [hx, hz] = gridToWorld(props.heroPosRef.current.row, props.heroPosRef.current.col);
      out.push({
        x: hx,
        y: 1.95,
        z: hz,
        color: props.auraActive ? '#fde047' : props.biome.torchColor,
        intensity: (props.auraActive ? 9.5 : 6.4) + Math.sin(elapsedSec * 10.5) * 0.65,
        distance: props.auraActive ? 15 : 13,
        priority: 10,
      });

      // 2. Boss radiant sanctum light (Priority 9)
      for (const m of props.liveMonstersRef.current) {
        if (m.isBoss) {
          const [mx, mz] = gridToWorld(m.row, m.col);
          out.push({
            x: mx,
            y: 2.35,
            z: mz,
            color: '#ec4899',
            intensity: 8.5 + Math.sin(elapsedSec * 4.5) * 1.1,
            distance: 14,
            priority: 9,
          });
        }
      }

      // 3. Flickering Brazier firelights illuminating carved stone walls & floor bevels!
      for (let i = 0; i < brazierPositions.length; i++) {
        const [bx, bz] = brazierPositions[i];
        const flicker = 0.85 + 0.12 * Math.sin(elapsedSec * 9.1 + i * 2.1) + 0.06 * Math.cos(elapsedSec * 16.4 + i);
        out.push({
          x: bx,
          y: 1.65,
          z: bz,
          color: props.biome.torchColor,
          intensity: 4.8 * flicker,
          distance: 9.5,
          priority: 6,
        });
      }

      // 4. Flying player arrows (dynamic moving cyan/gold light sliding across stone!)
      const arrows = props.projectilesRef.current;
      for (let i = 0; i < arrows.length && i < 8; i++) {
        const a = arrows[i];
        const [ax, az] = gridToWorld(a.row, a.col);
        out.push({
          x: ax,
          y: 0.95,
          z: az,
          color: a.isGolden ? '#fde047' : '#38bdf8',
          intensity: a.isGolden ? 6.2 : 3.8,
          distance: a.isGolden ? 9.5 : 7.0,
          priority: 7,
        });
      }

      // 5. Enemy plasma orbs casting crimson glow
      const orbs = props.enemyProjectilesRef.current;
      for (let i = 0; i < orbs.length && i < 6; i++) {
        const o = orbs[i];
        const [ox, oz] = gridToWorld(o.row, o.col);
        out.push({
          x: ox,
          y: 0.85,
          z: oz,
          color: o.color,
          intensity: 3.2,
          distance: 6.5,
          priority: 5,
        });
      }

      // 6. Portals & Relic pedestals
      for (let i = 0; i < specialLightAnchors.length; i++) {
        const s = specialLightAnchors[i];
        out.push({
          x: s.x,
          y: 1.2,
          z: s.z,
          color: s.color,
          intensity: s.intensity * (0.9 + 0.1 * Math.sin(elapsedSec * 3.6 + i)),
          distance: s.distance,
          priority: s.priority,
        });
      }

      // 7. Transient explosion & Super Nova impact flashes!
      const now = performance.now();
      for (const b of props.worldBursts ?? []) {
        const age = (now - b.createdAt) / 420;
        if (age >= 0 && age < 1) {
          const [bx, bz] = gridToWorld(b.row, b.col);
          out.push({
            x: bx,
            y: 1.15,
            z: bz,
            color: b.color,
            intensity: 9.5 * (1 - age),
            distance: 11,
            priority: 9,
          });
        }
      }
      for (const n of props.superNovas ?? []) {
        const age = (now - n.createdAt) / 520;
        if (age >= 0 && age < 1) {
          const [nx, nz] = gridToWorld(n.row, n.col);
          out.push({
            x: nx,
            y: 1.8,
            z: nz,
            color: '#fde047',
            intensity: 14 * (1 - age),
            distance: 18,
            priority: 10,
          });
        }
      }
    },
    [
      props.heroPosRef,
      props.auraActive,
      props.biome.torchColor,
      props.liveMonstersRef,
      props.projectilesRef,
      props.enemyProjectilesRef,
      props.worldBursts,
      props.superNovas,
      brazierPositions,
      specialLightAnchors,
    ],
  );

  // Niagara Ribbon Trail Emitter Sampler (flying arrows + live rival + overdrive hero!)
  const sampleRibbonEmitters = useCallback(
    (out: RibbonEmitterSample[]) => {
      const arrows = props.projectilesRef.current;
      for (let i = 0; i < arrows.length; i++) {
        const a = arrows[i];
        const [x, z] = gridToWorld(a.row, a.col);
        out.push({
          x,
          y: 0.78,
          z,
          vx: a.vCol,
          vz: a.vRow,
          color: a.isGolden ? '#fde047' : '#38bdf8',
          scale: a.isGolden ? 1.55 : 0.95,
        });
      }
      if (props.auraActive) {
        const [hx, hz] = gridToWorld(props.heroPosRef.current.row, props.heroPosRef.current.col);
        out.push({ x: hx, y: 0.55, z: hz, vx: 1, vz: 0, color: '#fde047', scale: 1.25 });
      }
      if (props.liveRival) {
        const [rx, rz] = gridToWorld(props.liveRival.row, props.liveRival.col);
        out.push({ x: rx, y: 0.52, z: rz, vx: 1, vz: 0, color: '#22d3ee', scale: 1.1 });
      }
    },
    [props.projectilesRef, props.auraActive, props.heroPosRef, props.liveRival],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const next = zoomRef.current + (e.deltaY > 0 ? 0.09 : -0.09);
      zoomRef.current = Math.max(0.72, Math.min(1.85, next));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleTierResolved = useCallback((tier: GraphicsTier, backend: RenderBackendKind) => {
    setResolvedInfo((prev) => (prev.tier === tier && prev.backend === backend ? prev : { tier, backend }));
  }, []);

  const tierPreset = GRAPHICS_PRESETS[resolvedInfo.tier];

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: `radial-gradient(ellipse at 50% 35%, ${props.biome.fogColor} 0%, ${props.biome.voidBg} 75%)`,
        cursor: 'crosshair',
        touchAction: 'none',
        overscrollBehavior: 'contain',
      }}
    >
      <div style={{ position: 'absolute', inset: 0 }}>
        <WebGPUCanvasBridge
          sceneKind="solo"
          biome={props.biome}
          graphicsPref={props.graphicsPref ?? 'auto'}
          paused={props.paused}
          cameraConfig={CANVAS_CAMERA_CONFIG}
          focusWorldRef={focusWorldRef}
          despairIntensityRef={despairIntensityRef}
          onWebGLFailed={props.onWebGLFailed}
          onSceneReady={props.onSceneReady}
          onTierResolved={handleTierResolved}
        >
          {({ tier, preset }) => (
            <>
              <IsometricCameraRig
                heroPosRef={props.heroPosRef}
                zoomRef={zoomRef}
                focusWorldRef={focusWorldRef}
              />

              {/* Hybrid Fast MegaLights Rig (2..6 Real Lights + 1-Draw-Call Floor Light Pools!) */}
              <MegaLightsRig
                maxLights={preset.maxDynamicLights}
                maxLightPools={preset.maxLightPools}
                focusWorldRef={focusWorldRef}
                collectLights={collectMegaLights}
              />

              {/* UE5 Niagara GPU Motes, Brazier Embers, Ribbon Trails & Impact Decals */}
              <NiagaraAmbientMotes
                colorHex={props.biome.dustColor}
                emberHex={props.biome.torchColor}
                count={preset.particleBudget}
                spanX={GRID_COLS * TILE_STEP * 1.15}
                spanZ={GRID_ROWS * TILE_STEP * 1.15}
                brazierPositions={brazierPositions}
              />
              {tier !== 'low' && <NiagaraRibbonTrails sampleEmitters={sampleRibbonEmitters} />}
              {impactDecals.length > 0 && <NiagaraImpactDecals decals={impactDecals} />}

              <DungeonArchitecture
                grid={props.grid}
                biome={props.biome}
                tier={tier}
                onTileClick={props.onTileClick}
                brazierPositions={brazierPositions}
              />
              <FogOfWarLayer
                grid={props.grid}
                biome={props.biome}
                volumetric={preset.useVolumetricFog}
              />
              <DungeonEntities
                grid={props.grid}
                biome={props.biome}
                onTileClick={props.onTileClick}
              />
              {props.monsters.map((m) => (
                <LiveMonster3D
                  key={m.id}
                  monster={m}
                  liveMonstersRef={props.liveMonstersRef}
                  playerPower={props.playerPower}
                  auraActive={Boolean(props.auraActive)}
                />
              ))}
              <HeroArcher3D
                heroPosRef={props.heroPosRef}
                heroDamagedUntilRef={props.heroDamagedUntilRef}
                power={props.playerPower}
                biome={props.biome}
                tier={tier}
                auraActive={props.auraActive}
                aimPointRef={props.aimPointRef}
                despairIntensityRef={despairIntensityRef}
              />
              <AimReticleAndPlane3D
                heroPosRef={props.heroPosRef}
                aimPointRef={props.aimPointRef}
                auraActive={Boolean(props.auraActive)}
                onShootAt={props.onShootAt}
                onRightClickTile={props.onTileClick}
              />
              <LiveProjectilesPool3D projectilesRef={props.projectilesRef} />
              <EnemyProjectilesPool3D enemyProjectilesRef={props.enemyProjectilesRef} />
              {props.superNovas?.map((n) => (
                <SuperNovaRingMesh key={n.id} nova={n} />
              ))}
              {props.worldBursts?.map((b) => (
                <WorldBurstMesh key={b.id} burst={b} />
              ))}
              <ChronoGhostsLayer
                ghosts={props.ghosts}
                runStartPerfMs={props.runStartPerfMs}
                liveRival={props.liveRival}
              />
              <FloatingPopups3D items={props.floatingTexts} />
            </>
          )}
        </WebGPUCanvasBridge>
      </div>

      {/* Subtle Biome Watermark + Live Engine Backend Badge + Controls Hint */}
      <div
        style={{
          position: 'absolute',
          left: 12,
          bottom: 10,
          maxWidth: 'calc(100% - 252px)',
          pointerEvents: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          background: 'rgba(6, 9, 20, 0.82)',
          backdropFilter: 'blur(6px)',
          border: `1px solid ${props.biome.wallTrim}44`,
          borderRadius: 999,
          padding: '4px 10px',
          fontSize: 10.5,
          color: '#cbd5e1',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span style={{ color: props.biome.wallTrim, fontWeight: 800, flexShrink: 0 }}>◆ {props.biome.name}</span>
        <span
          style={{
            background: `${tierPreset.badgeColor}22`,
            border: `1px solid ${tierPreset.badgeColor}66`,
            color: tierPreset.badgeColor,
            borderRadius: 999,
            padding: '1px 6px',
            fontSize: 9,
            fontWeight: 900,
            letterSpacing: '0.06em',
            flexShrink: 0,
          }}
        >
          {resolvedInfo.backend.toUpperCase()} · {tierPreset.shortLabel}
        </span>
        <span style={{ opacity: 0.5, flexShrink: 0 }}>·</span>
        <span style={{ opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          WASD Livre · Shift Dash · Mouse/Espaço Atirar · [E] Escudo+Super · [Q] Nova · [F] Tela Cheia
        </span>
      </div>
    </div>
  );
}
