import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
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
import { type CitadelBiome, getBiomeTextures } from './biomes';
import {
  createBossSanctumMaterial,
  createChronoGhostMaterial,
  createFogOfWarMaterial,
  createTorchHaloMaterial,
} from './shaders/citadelShaders';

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
}

const TILE_STEP = 1.65;
const FLOOR_H = 0.42;
const WALL_H = 1.15;
const MAX_GRID_INSTANCES = GRID_ROWS * GRID_COLS; // 375 fixed capacity
const INSTANCED_GRID_ARGS: [undefined, undefined, number] = [undefined, undefined, MAX_GRID_INSTANCES];
const DUST_COUNT = 110;
const CANVAS_DPR: [number, number] = [1, 1.25];
const CANVAS_GL_CONFIG = {
  antialias: false,
  powerPreference: 'high-performance' as const,
  stencil: false,
  depth: true,
  toneMapping: THREE.ACESFilmicToneMapping,
  toneMappingExposure: 1.18,
};
const CANVAS_CAMERA_CONFIG = {
  fov: 42,
  near: 0.5,
  far: 140,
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

// ── Zero-Troika Cached Obsidian-Pill 3D Sprite Badge (Zero ReadPixels / Zero Context Loss!) ──
const badgeTextureCache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();

function getBadgeTexture(text: string, color: string): { tex: THREE.CanvasTexture; aspect: number } {
  const key = `${color}::${text}`;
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

  // Obsidian pill background with glowing accent border
  const r = Math.min(20, h / 2);
  ctx.fillStyle = 'rgba(5, 9, 22, 0.88)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, r);
  ctx.fill();
  ctx.stroke();

  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, idx) => {
    const y = padY + lineH * (idx + 0.5);
    ctx.fillText(line, w / 2, y);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  // Cap cache cleanly so dynamic popups never leak RAM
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
    <sprite position={position} scale={[height * aspect, height, 1]} renderOrder={12}>
      <spriteMaterial map={tex} transparent depthTest={false} toneMapped={false} />
    </sprite>
  );
}

// ── WebGL Safety Error Boundary ──────────────────────────────────────────────
class WebGLErrorBoundary extends Component<
  { onFallback: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('[CitadelScene3D WebGLErrorBoundary]', error);
    this.props.onFallback();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

// ── Static / Instanced Dungeon Architecture (≤ 4 draw calls total!) ──────────
const DungeonArchitecture = React.memo(function DungeonArchitecture({
  grid,
  biome,
  onTileClick,
}: {
  grid: Tile[][];
  biome: CitadelBiome;
  onTileClick: (row: number, col: number) => void;
}) {
  const textures = useMemo(() => getBiomeTextures(biome), [biome]);
  const floorRef = useRef<THREE.InstancedMesh>(null);
  const wallRef = useRef<THREE.InstancedMesh>(null);
  const pillarRef = useRef<THREE.InstancedMesh>(null);

  const { floorCells, wallCells, pillarCells, brazierPositions } = useMemo(() => {
    const floors: { row: number; col: number; zone: 'buff' | 'sac' | 'bridge'; revealed: boolean }[] = [];
    const walls: { row: number; col: number }[] = [];
    const pillars: { row: number; col: number }[] = [];
    const braziers: [number, number][] = [];

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const tile = grid[r][c];
        if (tile.type === 'WALL') {
          // Only render walls adjacent to at least one non-wall tile so the citadel
          // floats organically like an obsidian island over the astral nebula!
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
            if ((r + c) % 4 === 0) pillars.push({ row: r, col: c });
          }
        } else {
          const zone = r <= 7 ? 'buff' : r >= 13 ? 'sac' : 'bridge';
          floors.push({ row: r, col: c, zone, revealed: tile.type !== 'FOG' });
        }
      }
    }

    // Strategic atmospheric braziers framing the Grand Entry Hall & Twin Gates
    const brazierCoords: [number, number][] = [
      [7, 2],
      [13, 2],
      [7, 5],
      [13, 5],
      [8, 0],
      [12, 0],
    ];
    for (const [r, c] of brazierCoords) {
      braziers.push(gridToWorld(r, c));
    }

    return { floorCells: floors, wallCells: walls, pillarCells: pillars, brazierPositions: braziers };
  }, [grid]);

  // Populate instanced transforms & per-wing colors using fixed-capacity InstancedMeshes
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (floorRef.current) {
      const cBuff = new THREE.Color(biome.buffWingTint).lerp(new THREE.Color('#ffffff'), 0.28);
      const cSac = new THREE.Color(biome.sacWingTint).lerp(new THREE.Color('#ffffff'), 0.22);
      const cBridge = new THREE.Color(biome.floorBase).lerp(new THREE.Color('#ffffff'), 0.28);
      const cFogFloor = new THREE.Color('#1a1f3c');

      floorRef.current.count = floorCells.length;
      floorCells.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col);
        dummy.position.set(x, -FLOOR_H / 2, z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        floorRef.current!.setMatrixAt(i, dummy.matrix);

        if (!cell.revealed) {
          color.copy(cFogFloor);
        } else if (cell.zone === 'buff') {
          color.copy(cBuff);
        } else if (cell.zone === 'sac') {
          color.copy(cSac);
        } else {
          color.copy(cBridge);
        }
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
      });
      wallRef.current.instanceMatrix.needsUpdate = true;
    }

    if (pillarRef.current) {
      pillarRef.current.count = pillarCells.length;
      pillarCells.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col);
        dummy.position.set(x, WALL_H - FLOOR_H + 0.14, z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, Math.PI / 4, 0);
        dummy.updateMatrix();
        pillarRef.current!.setMatrixAt(i, dummy.matrix);
      });
      pillarRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [floorCells, wallCells, pillarCells, biome]);

  const handleFloorPointerDown = (e: ThreeEvent<PointerEvent>) => {
    // Right-click on floor tile triggers optional click-to-walk BFS; Left-click shoots via aim plane!
    if (e.button !== 2 || e.instanceId === undefined) return;
    e.stopPropagation();
    const cell = floorCells[e.instanceId];
    if (cell && cell.revealed) {
      onTileClick(cell.row, cell.col);
    }
  };

  return (
    <group>
      {/* Stone Floor Slabs — 1 Draw Call, stable INSTANCED_GRID_ARGS never recreates GPU buffers */}
      <instancedMesh
        ref={floorRef}
        args={INSTANCED_GRID_ARGS}
        frustumCulled={false}
        receiveShadow
        onPointerDown={handleFloorPointerDown}
      >
        <boxGeometry args={[TILE_STEP * 0.96, FLOOR_H, TILE_STEP * 0.96]} />
        <meshStandardMaterial
          map={textures.floorMap}
          emissiveMap={textures.floorEmissiveMap}
          emissive="#ffffff"
          emissiveIntensity={0.62}
          bumpMap={textures.bumpMap}
          bumpScale={0.05}
          roughness={0.62}
          metalness={0.28}
        />
      </instancedMesh>

      {/* Beveled Masonry Walls — 1 Draw Call */}
      <instancedMesh
        ref={wallRef}
        args={INSTANCED_GRID_ARGS}
        frustumCulled={false}
        receiveShadow
      >
        <boxGeometry args={[TILE_STEP * 0.97, WALL_H, TILE_STEP * 0.97]} />
        <meshStandardMaterial
          map={textures.wallMap}
          bumpMap={textures.bumpMap}
          bumpScale={0.06}
          roughness={0.68}
          metalness={0.24}
        />
      </instancedMesh>

      {/* Carved Obsidian-Gold Finial Pedestals — 1 Draw Call */}
      <instancedMesh
        ref={pillarRef}
        args={INSTANCED_GRID_ARGS}
        frustumCulled={false}
      >
        <boxGeometry args={[0.42, 0.28, 0.42]} />
        <meshStandardMaterial
          color={biome.wallTrim}
          roughness={0.35}
          metalness={0.82}
          emissive={biome.wallTrim}
          emissiveIntensity={0.22}
        />
      </instancedMesh>

      {/* Burning Corner Braziers around Start Hall */}
      {brazierPositions.map(([x, z], i) => (
        <group key={i} position={[x, WALL_H - FLOOR_H + 0.05, z]}>
          <mesh position={[0, 0.2, 0]}>
            <cylinderGeometry args={[0.32, 0.2, 0.35, 8]} />
            <meshStandardMaterial color="#3b2f24" metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.52, 0]}>
            <octahedronGeometry args={[0.22, 0]} />
            <meshBasicMaterial color={biome.torchColor} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
});

// ── Swirling GLSL Volumetric Fog of War ──────────────────────────────────────
const FogOfWarLayer = React.memo(function FogOfWarLayer({ grid, biome }: { grid: Tile[][]; biome: CitadelBiome }) {
  const mat = useMemo(
    () => createFogOfWarMaterial(biome.fogMistPrimary, biome.fogMistSecondary),
    [biome.fogMistPrimary, biome.fogMistSecondary],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  const fogMeshRef = useRef<THREE.InstancedMesh>(null);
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
    if (!fogMeshRef.current) return;
    const dummy = new THREE.Object3D();
    fogMeshRef.current.count = fogCells.length;
    fogCells.forEach((cell, i) => {
      const [x, z] = gridToWorld(cell.row, cell.col);
      dummy.position.set(x, 0.58, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(1.26, 1.26, 1);
      dummy.updateMatrix();
      fogMeshRef.current!.setMatrixAt(i, dummy.matrix);
    });
    fogMeshRef.current.instanceMatrix.needsUpdate = true;
  }, [fogCells]);

  useFrame((state) => {
    mat.uniforms.uTime.value = state.clock.getElapsedTime();
  });

  return (
    <instancedMesh
      ref={fogMeshRef}
      args={INSTANCED_GRID_ARGS}
      frustumCulled={false}
      material={mat}
      renderOrder={4}
    >
      <planeGeometry args={[TILE_STEP, TILE_STEP]} />
    </instancedMesh>
  );
});

// ── Floating Astral Starfield & Golden Dust Motes (Zero-CPU GPU Points Shader!) ──
const AstralDustField = React.memo(function AstralDustField({ colorHex }: { colorHex: string }) {
  const { geometry, material } = useMemo(() => {
    const positions = new Float32Array(DUST_COUNT * 3);
    const phases = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.sin(i * 78.233) * 43758.5453;
      const c = Math.sin(i * 39.425) * 43758.5453;
      positions[i * 3] = (a - Math.floor(a) - 0.5) * 46;
      positions[i * 3 + 1] = (b - Math.floor(b) - 0.25) * 10;
      positions[i * 3 + 2] = (c - Math.floor(c) - 0.5) * 30;
      phases[i] = i * 0.7;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(colorHex) },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 pos = position;
          pos.x += sin(uTime * 0.35 + aPhase) * 0.45;
          pos.y += mod(uTime * 0.25 + aPhase, 5.0) - 2.0;
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(28.0 / max(1.0, -mvPos.z), 2.0, 6.5);
          vAlpha = 0.45 + 0.35 * sin(uTime * 1.8 + aPhase);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(uColor, (1.0 - d * 2.0) * vAlpha);
        }
      `,
    });
    return { geometry: geom, material: mat };
  }, [colorHex]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.getElapsedTime();
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
});

// ── Sculpted 3D Arcane Archer Hero with Smooth Hop, Torchlight & Golden Overdrive Aura ──
function HeroArcher3D({
  heroPosRef,
  heroDamagedUntilRef,
  power,
  biome,
  auraActive = false,
  aimPointRef,
}: {
  heroPosRef: React.MutableRefObject<PlayerPos>;
  heroDamagedUntilRef: React.MutableRefObject<number>;
  power: number;
  biome: CitadelBiome;
  auraActive?: boolean;
  aimPointRef: React.MutableRefObject<AimPoint>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const cloakMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const bowRef = useRef<THREE.Group>(null);
  const auraRingRef = useRef<THREE.Mesh>(null);
  const domeRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const curPos = useRef(new THREE.Vector3(...(() => {
    const [x, z] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);
    return [x, 0, z] as [number, number, number];
  })()));
  const facingYaw = useRef(Math.PI / 2);

  const haloMat = useMemo(() => createTorchHaloMaterial(biome.torchColor), [biome.torchColor]);
  useEffect(() => () => haloMat.dispose(), [haloMat]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    haloMat.uniforms.uTime.value = t;

    // 60fps continuous fluid analog movement (ZERO grid-hopping!)
    const [tx, tz] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);
    const dx = tx - curPos.current.x;
    const dz = tz - curPos.current.z;
    const speedMag = Math.hypot(dx, dz);

    // 360° top-down FPS aim: rotate hero smoothly toward live crosshair reticle!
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

    if (groupRef.current) {
      groupRef.current.position.set(curPos.current.x, bobY, curPos.current.z);
      groupRef.current.rotation.y = shortestAngleLerp(
        groupRef.current.rotation.y,
        facingYaw.current,
        0.38,
      );
    }
    if (cloakMatRef.current) {
      const hurt = performance.now() < heroDamagedUntilRef.current;
      cloakMatRef.current.color.set(hurt ? '#ef4444' : '#1d3557');
      cloakMatRef.current.emissive.set(hurt ? '#ff2244' : auraActive ? '#f59e0b' : '#000000');
      cloakMatRef.current.emissiveIntensity = hurt ? 1.2 : auraActive ? 0.35 : 0;
    }
    if (bowRef.current) {
      bowRef.current.position.y = 0.72 + Math.sin(t * 3.5) * 0.04;
    }
    if (auraRingRef.current) {
      auraRingRef.current.rotation.z = t * 2.6;
      auraRingRef.current.rotation.x = Math.PI / 2 + Math.sin(t * 3) * 0.12;
    }
    if (domeRef.current) {
      domeRef.current.rotation.y = t * 0.85;
      const pulse = 1 + Math.sin(t * 6) * 0.035;
      domeRef.current.scale.setScalar(pulse);
    }
    if (lightRef.current) {
      lightRef.current.intensity = (auraActive ? 7.8 : 5.4) + Math.sin(t * 10.5) * 0.55;
    }
  });

  return (
    <group ref={groupRef}>
      {/* Dynamic flickering torchlight attached to Hero */}
      <pointLight
        ref={lightRef}
        position={[0, 1.8, 0]}
        color={auraActive ? '#fde047' : biome.torchColor}
        intensity={5.4}
        distance={13}
        decay={1.7}
      />

      {/* Volumetric warm amber ground halo */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} material={haloMat} renderOrder={2}>
        <planeGeometry args={[5.8, 5.8]} />
      </mesh>

      {/* Arcane Cloak Body */}
      <mesh position={[0, 0.52, 0]} castShadow>
        <coneGeometry args={[0.38, 1.02, 8]} />
        <meshStandardMaterial ref={cloakMatRef} color="#1d3557" roughness={0.55} metalness={0.25} />
      </mesh>

      {/* Gold Mantle Trim */}
      <mesh position={[0, 0.86, 0]}>
        <torusGeometry args={[0.24, 0.055, 8, 16]} />
        <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} emissive="#b45309" emissiveIntensity={0.25} />
      </mesh>

      {/* Hooded Head */}
      <mesh position={[0, 1.12, 0]} castShadow>
        <dodecahedronGeometry args={[0.23, 0]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.35} />
      </mesh>

      {/* Glowing Visor Eyes */}
      <mesh position={[0, 1.13, 0.19]}>
        <boxGeometry args={[0.18, 0.06, 0.05]} />
        <meshBasicMaterial color="#38bdf8" toneMapped={false} />
      </mesh>

      {/* Radiant Golden Bow + Nocked Arcane Arrow */}
      <group ref={bowRef} position={[0.34, 0.72, 0.16]} rotation={[0, 0.25, 0]}>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.34, 0.035, 8, 18, Math.PI * 1.15]} />
          <meshStandardMaterial
            color="#fde047"
            emissive="#f59e0b"
            emissiveIntensity={0.75}
            metalness={0.8}
            roughness={0.2}
          />
        </mesh>
        <mesh position={[0, 0, 0.18]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.65, 6]} />
          <meshBasicMaterial color="#7dd3fc" toneMapped={false} />
        </mesh>
      </group>

      {/* Radiant Golden-Cyan Invincibility Shield Dome during Math Overdrive! */}
      {auraActive && (
        <group>
          <mesh ref={auraRingRef} position={[0, 0.55, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.92, 0.055, 8, 28]} />
            <meshBasicMaterial color="#fde047" transparent opacity={0.92} toneMapped={false} />
          </mesh>
          <mesh ref={domeRef} position={[0, 0.68, 0]} renderOrder={8}>
            <sphereGeometry args={[0.96, 16, 12]} />
            <meshBasicMaterial
              color="#38bdf8"
              transparent
              opacity={0.18}
              wireframe
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {/* Floating Hero Power Sigil */}
      <BadgeSprite3D
        text={`${auraActive ? '🛡️ IMUNE · ' : '⚡ '}${formatPower(power)}`}
        color={auraActive ? '#fde047' : '#4ade80'}
        position={[0, 1.88, 0]}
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
  const mat = useMemo(() => createChronoGhostMaterial(pose.color), [pose.color]);
  useEffect(() => () => mat.dispose(), [mat]);

  const groupRef = useRef<THREE.Group>(null);
  const smoothPos = useRef(new THREE.Vector3(...(() => {
    const [x, z] = gridToWorld(pose.row, pose.col);
    return [x, 0, z] as [number, number, number];
  })()));

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    mat.uniforms.uTime.value = t;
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
      <mesh position={[0, 0.52, 0]} material={mat}>
        <coneGeometry args={[0.35, 0.98, 8]} />
      </mesh>
      <mesh position={[0, 1.08, 0]} material={mat}>
        <octahedronGeometry args={[0.22, 0]} />
      </mesh>
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
        <ringGeometry args={[0.42, 0.62, 24]} />
      </mesh>
      <BadgeSprite3D
        text={`${isLiveRival ? '⚔️' : '👻'} ${pose.nickname} · ${formatPower(pose.power)}`}
        color={pose.color}
        position={[0, 1.66, 0]}
        height={0.44}
      />
    </group>
  );
}

// ── Continuous 60fps Living 3D Monster / Void Boss Entity ─────────────────────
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
  const bodyMeshRef = useRef<THREE.Mesh>(null);
  const bodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const shieldRef = useRef<THREE.Mesh>(null);
  const bossRing2Ref = useRef<THREE.Mesh>(null);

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
  const baseBodyTint = isBoss ? '#1a0924' : isHuntable ? '#0d2622' : '#18122b';
  const baseEmissiveIntensity = isBoss ? 0.78 : monster.shielded ? 0.56 : 0.46;

  // Color of the 3D HP bar communicates clearly whether normal arrows OR Super Overdrive [E] breaks it!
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
    const flashing = performance.now() < (live ? live.hitFlashUntil : monster.hitFlashUntil);

    if (groupRef.current) {
      groupRef.current.position.set(wx, bobY, wz);
    }
    if (bodyMeshRef.current) {
      bodyMeshRef.current.scale.setScalar(flashing ? 1.24 : 1.0);
      if (isBoss) bodyMeshRef.current.rotation.y = t * 0.7;
    }
    if (bodyMatRef.current) {
      bodyMatRef.current.color.set(flashing ? '#ffffff' : baseBodyTint);
      bodyMatRef.current.emissive.set(flashing ? '#ffffff' : bodyColor);
      bodyMatRef.current.emissiveIntensity = flashing ? 1.7 : baseEmissiveIntensity;
    }
    if (shieldRef.current) {
      shieldRef.current.rotation.z = t * (isBoss ? 1.1 : 1.9);
      shieldRef.current.rotation.x = Math.PI / 2 + Math.sin(t * 2.2) * 0.25;
    }
    if (bossRing2Ref.current) {
      bossRing2Ref.current.rotation.z = -t * 1.4;
      bossRing2Ref.current.rotation.y = t * 0.85;
    }
  });

  const [initX, initZ] = gridToWorld(monster.row, monster.col);
  const barW = isBoss ? 1.65 : 0.96;

  return (
    <group ref={groupRef} position={[initX, 0, initZ]}>
      {/* Armored Shard Body (or Towering Void Boss Octahedron) */}
      <mesh ref={bodyMeshRef} position={[0, isBoss ? 1.15 : 0.62, 0]}>
        {isBoss ? (
          <octahedronGeometry args={[0.72, 0]} />
        ) : (
          <dodecahedronGeometry args={[monster.shielded || isStronger ? 0.48 : 0.4, 0]} />
        )}
        <meshStandardMaterial
          ref={bodyMatRef}
          color={baseBodyTint}
          emissive={bodyColor}
          emissiveIntensity={baseEmissiveIntensity}
          roughness={0.28}
          metalness={0.68}
        />
      </mesh>
      {/* Glowing Core Eye */}
      {!isBoss && (
        <mesh position={[0, 0.68, 0.34]}>
          <octahedronGeometry args={[0.13, 0]} />
          <meshBasicMaterial color={bodyColor} toneMapped={false} />
        </mesh>
      )}
      {/* Rotating Golden Rune Shield Ring on Sealed Guardians & Boss */}
      {(monster.shielded || isBoss) && (
        <mesh ref={shieldRef} position={[0, isBoss ? 1.18 : 0.65, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[isBoss ? 1.12 : 0.68, 0.055, 8, 28]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.86} toneMapped={false} />
        </mesh>
      )}
      {isBoss && (
        <>
          <mesh ref={bossRing2Ref} position={[0, 1.18, 0]}>
            <torusGeometry args={[0.88, 0.045, 8, 24]} />
            <meshBasicMaterial color="#f472b6" transparent opacity={0.9} toneMapped={false} />
          </mesh>
          <pointLight position={[0, 2.2, 0]} color="#ec4899" intensity={6.5} distance={11} />
        </>
      )}
      {/* Threat Ring on Floor */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[isBoss ? 0.82 : 0.46, isBoss ? 1.05 : 0.6, 24]} />
        <meshBasicMaterial color={bodyColor} transparent opacity={0.78} side={THREE.DoubleSide} />
      </mesh>
      {/* Live 3D Health Bar above EVERY enemy (shows real damage from arrows & [E] Super Overdrive!) */}
      <group position={[0, isBoss ? 2.15 : 1.24, 0]}>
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
        position={[0, isBoss ? 2.62 : 1.62, 0]}
        height={isBoss ? 0.56 : 0.46}
      />
    </group>
  );
}

// ── Top-Down FPS 360° Aim Raycast Plane + Crosshair Reticle & Sightline ──────
const AIM_PIP_INDICES = [0, 1, 2, 3, 4, 5];
const PROJECTILE_SLOTS = Array.from({ length: 24 }, (_, i) => i);
const ENEMY_ORB_SLOTS = Array.from({ length: 40 }, (_, i) => i);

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
      {/* Invisible full-citadel ground raycast plane covering entire 35×21 Grand Arenas */}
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

      {/* Glowing Floor Crosshair Reticle (always visible on top of walls/pillars!) */}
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

      {/* Sightline Laser Pips from Hero Bow toward Crosshair */}
      <group ref={pipsRef} visible={false} renderOrder={19}>
        {AIM_PIP_INDICES.map((idx) => (
          <mesh key={idx} renderOrder={19}>
            <sphereGeometry args={[0.09, 6, 6]} />
            <meshBasicMaterial color={accent} transparent opacity={0.78 - idx * 0.08} depthTest={false} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// ── Zero-Allocation 60fps 3D Projectile Arrow Pool (24 player slots!) ────────
function LiveProjectilesPool3D({
  projectilesRef,
}: {
  projectilesRef: React.MutableRefObject<LiveProjectile[]>;
}) {
  const poolRef = useRef<THREE.Group>(null);

  useFrame(() => {
    if (!poolRef.current) return;
    const list = projectilesRef.current;
    const children = poolRef.current.children;
    for (let i = 0; i < children.length; i++) {
      const slot = children[i] as THREE.Group;
      if (i < list.length) {
        const p = list[i];
        const [wx, wz] = gridToWorld(p.row, p.col);
        slot.visible = true;
        slot.position.set(wx, 0.78, wz);
        slot.rotation.y = Math.atan2(p.vCol, p.vRow);
        const s = p.isGolden ? 1.55 : 1.05;
        slot.scale.set(s, s, s);
        const shaft = slot.children[0] as THREE.Mesh;
        const mat = shaft.material as THREE.MeshBasicMaterial;
        mat.color.set(p.isGolden ? '#fde047' : '#38bdf8');
      } else {
        slot.visible = false;
      }
    }
  });

  return (
    <group ref={poolRef}>
      {PROJECTILE_SLOTS.map((slot) => (
        <group key={slot} visible={false}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.055, 0.028, 1.1, 6]} />
            <meshBasicMaterial color="#38bdf8" toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, 0.58]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.12, 0.3, 6]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ── Zero-Allocation 60fps Enemy Plasma Fireballs Pool (40 live slots!) ───────
function EnemyProjectilesPool3D({
  enemyProjectilesRef,
}: {
  enemyProjectilesRef: React.MutableRefObject<EnemyProjectile[]>;
}) {
  const poolRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!poolRef.current) return;
    const t = state.clock.getElapsedTime();
    const list = enemyProjectilesRef.current;
    const children = poolRef.current.children;
    for (let i = 0; i < children.length; i++) {
      const slot = children[i] as THREE.Group;
      if (i < list.length) {
        const p = list[i];
        const [wx, wz] = gridToWorld(p.row, p.col);
        slot.visible = true;
        slot.position.set(wx, 0.72, wz);
        slot.rotation.y = t * 6 + i;
        slot.rotation.x = t * 4;
        const s = Math.max(0.75, p.radius * 3.1);
        slot.scale.setScalar(s);
        const core = slot.children[0] as THREE.Mesh;
        (core.material as THREE.MeshBasicMaterial).color.set(p.color);
      } else {
        slot.visible = false;
      }
    }
  });

  return (
    <group ref={poolRef}>
      {ENEMY_ORB_SLOTS.map((slot) => (
        <group key={slot} visible={false}>
          <mesh>
            <octahedronGeometry args={[0.24, 0]} />
            <meshBasicMaterial color="#fb7185" toneMapped={false} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.13, 8, 8]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </mesh>
        </group>
      ))}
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
    const mat = ringRef.current.material as THREE.MeshBasicMaterial;
    mat.opacity = Math.max(0, (1 - progress) * 0.9);
  });

  return (
    <mesh ref={ringRef} position={[nx, 0.3, nz]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={15}>
      <ringGeometry args={[0.78, 1.0, 36]} />
      <meshBasicMaterial color="#fde047" transparent opacity={0.9} depthTest={false} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ── Live 3D Shard Explosion Burst on Direct Kills & Room Reveals ─────────────
function WorldBurstMesh({ burst }: { burst: WorldBurstFX }) {
  const groupRef = useRef<THREE.Group>(null);
  const [bx, bz] = gridToWorld(burst.row, burst.col);
  const shards = useMemo(() => {
    const count = burst.count ?? 12;
    return Array.from({ length: count }, (_, i) => {
      const ang = (Math.PI * 2 * i) / count + (i % 3) * 0.25;
      const spd = 1.4 + (i % 4) * 0.55;
      return {
        vx: Math.cos(ang) * spd,
        vy: 2.2 + (i % 3) * 0.9,
        vz: Math.sin(ang) * spd,
        scale: 0.12 + (i % 3) * 0.05,
      };
    });
  }, [burst.count]);

  useFrame(() => {
    if (!groupRef.current) return;
    const t = Math.max(0, (performance.now() - burst.createdAt) / 1000);
    const alive = t < 0.65;
    groupRef.current.visible = alive;
    if (!alive) return;
    const fade = Math.max(0.01, 1 - t / 0.65);
    groupRef.current.children.forEach((child, idx) => {
      const s = shards[idx];
      if (!s) return;
      child.position.set(
        s.vx * t,
        Math.max(0.08, 0.6 + s.vy * t - 4.8 * t * t),
        s.vz * t,
      );
      child.rotation.set(t * 7, t * 5, 0);
      child.scale.setScalar(s.scale * fade);
    });
  });

  return (
    <group ref={groupRef} position={[bx, 0, bz]}>
      {shards.map((_, i) => (
        <mesh key={i}>
          <octahedronGeometry args={[1, 0]} />
          <meshBasicMaterial color={burst.color} transparent opacity={0.95} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

// ── Static Dungeon Pickups & Portals (Relics, Wing Gates, NG+ Portal) ────────
function DungeonEntities({
  grid,
  onTileClick,
}: {
  grid: Tile[][];
  onTileClick: (row: number, col: number) => void;
}) {
  const portalMat = useMemo(() => createBossSanctumMaterial(true), []);
  useEffect(() => () => {
    portalMat.dispose();
  }, [portalMat]);

  const rootRef = useRef<THREE.Group>(null);
  const portalRing = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    portalMat.uniforms.uTime.value = t;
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
    <group ref={rootRef}>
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
              <mesh position={[0, 0.14, 0]}>
                <cylinderGeometry args={[0.36, 0.45, 0.28, 6]} />
                <meshStandardMaterial color="#1f2937" roughness={0.6} metalness={0.4} />
              </mesh>
              <mesh position={[0, 0.78, 0]}>
                <octahedronGeometry args={[0.32, 0]} />
                <meshStandardMaterial
                  color={colHex}
                  emissive={colHex}
                  emissiveIntensity={0.85}
                  metalness={0.5}
                  roughness={0.18}
                />
              </mesh>
              <BadgeSprite3D
                text={tile.multiplierLabel ?? '×2'}
                color={isGood ? '#fde047' : '#fda4af'}
                position={[0, 1.46, 0]}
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
              <mesh position={[-0.7, 0.75, 0]} castShadow>
                <boxGeometry args={[0.28, 1.5, 0.28]} />
                <meshStandardMaterial
                  color={tile.activated ? '#334155' : '#1e293b'}
                  metalness={0.5}
                  roughness={0.4}
                />
              </mesh>
              <mesh position={[0.7, 0.75, 0]} castShadow>
                <boxGeometry args={[0.28, 1.5, 0.28]} />
                <meshStandardMaterial
                  color={tile.activated ? '#334155' : '#1e293b'}
                  metalness={0.5}
                  roughness={0.4}
                />
              </mesh>
              <mesh position={[0, 1.52, 0]}>
                <boxGeometry args={[1.76, 0.24, 0.32]} />
                <meshStandardMaterial
                  color={accent}
                  emissive={accent}
                  emissiveIntensity={tile.activated ? 0.15 : 0.78}
                  metalness={0.7}
                  roughness={0.25}
                />
              </mesh>
              {!tile.activated && (
                <BadgeSprite3D
                  text={`${tile.label ?? ''} (${tile.multiplierLabel ?? ''})`}
                  color={accent}
                  position={[0, 2.2, 0]}
                  height={0.52}
                />
              )}
            </group>
          );
        }

        if (tile.type === 'PORTAL') {
          return (
            <group key={`portal-${row}-${col}`} position={[x, 0, z]} onPointerDown={handleClick}>
              <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} material={portalMat} renderOrder={2}>
                <planeGeometry args={[3.6, 3.6]} />
              </mesh>
              <mesh ref={portalRing} position={[0, 1.05, 0]}>
                <torusGeometry args={[0.78, 0.095, 10, 32]} />
                <meshStandardMaterial color="#38bdf8" emissive="#a855f7" emissiveIntensity={1.1} metalness={0.8} roughness={0.15} />
              </mesh>
              <mesh position={[0, 1.05, 0]}>
                <circleGeometry args={[0.66, 24]} />
                <meshBasicMaterial color="#c084fc" transparent opacity={0.55} side={THREE.DoubleSide} />
              </mesh>
              <BadgeSprite3D text="🌀 PORTAL NG+" color="#7dd3fc" position={[0, 2.2, 0]} height={0.54} />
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
            position={[x, 2.45, z]}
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
    // Throttle React state update to 8Hz — smooth lerp happens inside HolographicGhost3D useFrame at 60fps!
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

// ── Isometric Follow Camera Rig with Continuous 60fps Follow & Wide Arena Framing ──
function IsometricCameraRig({
  heroPosRef,
  zoomRef,
}: {
  heroPosRef: React.MutableRefObject<PlayerPos>;
  zoomRef: React.MutableRefObject<number>;
}) {
  const { camera } = useThree();
  const targetRef = useRef(new THREE.Vector3(...(() => {
    const [x, z] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);
    return [x, 0, z] as [number, number, number];
  })()));

  useFrame((_state, delta) => {
    const [tx, tz] = gridToWorld(heroPosRef.current.row, heroPosRef.current.col);
    const k = 1 - Math.exp(-8.5 * Math.min(delta, 0.05));
    targetRef.current.x += (tx - targetRef.current.x) * k;
    targetRef.current.z += (tz - targetRef.current.z) * k;

    const zoom = Number.isFinite(zoomRef.current)
      ? Math.max(0.72, Math.min(1.85, zoomRef.current))
      : 1.18;
    // Wide panoramic 3/4 Hades / Diablo arena framing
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
  const zoomRef = useRef(1.18);
  const containerRef = useRef<HTMLDivElement>(null);

  // Native non-passive wheel listener so zooming the 3D camera NEVER scrolls the browser page!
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

  return (
    <WebGLErrorBoundary onFallback={props.onWebGLFailed}>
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
        {/* Absolutely positioned Canvas wrapper breaks CSS Grid/Flex ResizeObserver feedback loops on Fullscreen exit/enter! */}
        <div style={{ position: 'absolute', inset: 0 }}>
        <Canvas
          shadows={false}
          dpr={CANVAS_DPR}
          frameloop={props.paused ? 'demand' : 'always'}
          gl={CANVAS_GL_CONFIG}
          camera={CANVAS_CAMERA_CONFIG}
          onCreated={({ gl }) => {
            let lostTimer: ReturnType<typeof setTimeout> | null = null;
            gl.domElement.addEventListener('webglcontextlost', (ev) => {
              ev.preventDefault();
              lostTimer = setTimeout(() => props.onWebGLFailed(), 2500);
            });
            gl.domElement.addEventListener('webglcontextrestored', () => {
              if (lostTimer) {
                clearTimeout(lostTimer);
                lostTimer = null;
              }
            });
          }}
        >
          <color attach="background" args={[props.biome.voidBg]} />
          <fog attach="fog" args={[props.biome.fogColor, 26, 76]} />

          {/* High-FPS Obsidian & Torchlight Illumination (Zero shadowmap pass overhead!) */}
          <ambientLight color={props.biome.ambientColor} intensity={1.25} />
          <hemisphereLight args={[props.biome.directionalColor, '#1e1b4b', 0.9]} />
          <directionalLight position={[14, 24, 14]} intensity={2.0} color={props.biome.directionalColor} />
          <directionalLight position={[-16, 12, -14]} intensity={0.85} color="#38bdf8" />

          <IsometricCameraRig heroPosRef={props.heroPosRef} zoomRef={zoomRef} />
          <AstralDustField colorHex={props.biome.dustColor} />
          <DungeonArchitecture
            grid={props.grid}
            biome={props.biome}
            onTileClick={props.onTileClick}
          />
          <FogOfWarLayer grid={props.grid} biome={props.biome} />
          <DungeonEntities
            grid={props.grid}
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
            auraActive={props.auraActive}
            aimPointRef={props.aimPointRef}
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
        </Canvas>
        </div>

        {/* Subtle Biome Watermark + Controls Hint (bounded so it never touches bottom-right controls) */}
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
            background: 'rgba(6, 9, 20, 0.78)',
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
          <span style={{ opacity: 0.5, flexShrink: 0 }}>·</span>
          <span style={{ opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            WASD Livre · Shift Dash · Mouse/Espaço Atirar · [E] Escudo+Super · [Q] Nova · [F] Tela Cheia
          </span>
        </div>
      </div>
    </WebGLErrorBoundary>
  );
}
