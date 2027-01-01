/**
 * PvPArenaScene3D — Unreal Next-Gen Single-Screen 3D Arena for Logic Ascension PvP (25×43)
 * Shares the unified `scene3d/core/` WebGPU/TSL engine with CitadelScene3D:
 * - Substrate PBR 512² Beveled Architecture + Floating Obsidian Cliffs + Astral Nebula Dome
 * - UE5 MegaLights Dynamic Light Pool (Solar/Obsidian Cores, Contested Altars, Flying Arrows, Players)
 * - Lumen (SSGI/GTAO/SSR + PMREM IBL), Contact Shadows, Volumetric Godrays, Selective HDR Bloom & TRAA
 * - Sculpted Team Archetypes & Niagara GPU Motes/Ribbon Trails for up to 30 concurrent players!
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { getBiomeForStage, type CitadelBiome } from '../scene3d/biomes';
import { formatPower } from '../utils';
import type { AimPoint, PlayerPos } from '../types';
import {
  GRAPHICS_PRESETS,
  type GraphicsPreference,
  type GraphicsTier,
  type RenderBackendKind,
} from '../scene3d/core/graphicsQuality';
import { WebGPUCanvasBridge } from '../scene3d/core/WebGPUCanvasBridge';
import { MegaLightsRig, type DynamicLightSlotInput } from '../scene3d/core/MegaLightsRig';
import { getBiomePBRPack } from '../scene3d/materials/pbrTextureForge';
import {
  createBossSanctumTSLMaterial,
  createSubstrateCrystalMaterial,
  createSubstrateFloorMaterial,
  createSubstrateWallMaterial,
  sharedHeroWorldPos,
  tickCitadelShaderTime,
} from '../scene3d/materials/tslMaterialFunctions';
import { createChiseledSlabGeometry } from '../scene3d/architecture/chiseledGeometry';
import { generateCitadelPCG } from '../scene3d/architecture/citadelPCG';
import { BiomePCGEnvironment } from '../scene3d/architecture/BiomePCGEnvironment';
import {
  SculptedHeroArcherVisual,
  SculptedMonsterVisual,
} from '../scene3d/entities/StylizedEntities3D';
import {
  NiagaraAmbientMotes,
  NiagaraRibbonTrails,
  type RibbonEmitterSample,
} from '../scene3d/vfx/CitadelNiagaraVFX';
import {
  PVP_FLAG_ALIVE,
  PVP_FLAG_AURA,
  PVP_FLAG_BOT,
  PVP_FLAG_BOUNTY,
  PVP_FLAG_CHANNELING,
  PVP_FLAG_CURSE,
  PVP_FLAG_SACRIFICE,
  TILE_OBSIDIAN_BASE,
  TILE_ORACLE_SANCTUM,
  TILE_SOLAR_BASE,
  TILE_WALL,
  type PvPStaticMap,
  type PvPWorldRefState,
} from './pvpTypes';

export interface PvPArenaScene3DProps {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  myPeerId: string | null;
  cameraPosRef: React.MutableRefObject<PlayerPos>;
  aimPointRef: React.MutableRefObject<AimPoint>;
  graphicsPref?: GraphicsPreference;
  hidePerfBadge?: boolean;
  onPointerFireChange: (firing: boolean) => void;
  onAltarInteract: (altarId: string) => void;
  onWebGLFailed: () => void;
  onSceneReady?: () => void;
}

const TILE_STEP = 1.65;
const FLOOR_H = 0.44;
const WALL_H = 1.22;
const MAX_PROJ_POOL = 96;
const MAX_ORB_POOL = 50;
const PVP_CAMERA_CONFIG = {
  fov: 44,
  near: 0.5,
  far: 190,
  position: [0, 16, 14] as [number, number, number],
};

function gridToWorld(row: number, col: number, rows: number, cols: number): [number, number] {
  return [(col - cols / 2) * TILE_STEP, (row - rows / 2) * TILE_STEP];
}

function worldToGrid(x: number, z: number, rows: number, cols: number): [number, number] {
  return [z / TILE_STEP + rows / 2, x / TILE_STEP + cols / 2];
}

const pvpBadgeCache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();

function getPvPBadgeTex(text: string, borderColor: string): { tex: THREE.CanvasTexture; aspect: number } {
  const key = `${borderColor}::${text}`;
  const hit = pvpBadgeCache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const fontSize = 32;
  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  const w = Math.ceil(Math.max(ctx.measureText(text).width, 52) + 34);
  const h = 56;
  canvas.width = w;
  canvas.height = h;

  ctx.fillStyle = 'rgba(4, 8, 22, 0.92)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 18);
  ctx.fill();
  ctx.stroke();

  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  if (pvpBadgeCache.size > 220) {
    const first = pvpBadgeCache.keys().next().value;
    if (first) {
      pvpBadgeCache.get(first)?.tex.dispose();
      pvpBadgeCache.delete(first);
    }
  }
  const entry = { tex, aspect: w / h };
  pvpBadgeCache.set(key, entry);
  return entry;
}

function PvPBadgeSprite({
  text,
  color,
  position,
  height = 0.5,
}: {
  text: string;
  color: string;
  position: [number, number, number];
  height?: number;
}) {
  const { tex, aspect } = useMemo(() => getPvPBadgeTex(text, color), [text, color]);
  return (
    <sprite position={position} scale={[height * aspect, height, 1]} renderOrder={14}>
      <spriteMaterial map={tex} transparent depthTest={false} toneMapped={false} />
    </sprite>
  );
}

// ── Beveled Substrate 25×43 Symmetric Arena + Floating Cliffs & PCG ──────────
const PvPArchitecture3D = React.memo(function PvPArchitecture3D({
  map,
  biome,
  tier,
}: {
  map: PvPStaticMap;
  biome: CitadelBiome;
  tier: GraphicsTier;
}) {
  const preset = GRAPHICS_PRESETS[tier];
  const pbr = useMemo(() => getBiomePBRPack(biome, preset.pbrResolution), [biome, preset.pbrResolution]);
  const floorMat = useMemo(() => createSubstrateFloorMaterial(biome, pbr, 'high'), [biome, pbr]);
  const wallMat = useMemo(() => createSubstrateWallMaterial(biome, pbr, 'high'), [biome, pbr]);

  const { floorGeo, wallGeo } = useMemo(() => {
    return {
      floorGeo: createChiseledSlabGeometry(TILE_STEP * 0.96, FLOOR_H, TILE_STEP * 0.96, 0.055),
      wallGeo: createChiseledSlabGeometry(TILE_STEP * 0.96, WALL_H, TILE_STEP * 0.96, 0.072),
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
  const maxInstances = map.rows * map.cols;
  const instArgs = useMemo<[undefined, undefined, number]>(() => [undefined, undefined, maxInstances], [maxInstances]);

  const { floors, walls } = useMemo(() => {
    const f: Array<{ row: number; col: number; code: number }> = [];
    const w: Array<{ row: number; col: number }> = [];
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const code = map.grid[r][c];
        if (code === TILE_WALL) w.push({ row: r, col: c });
        else f.push({ row: r, col: c, code });
      }
    }
    return { floors: f, walls: w };
  }, [map]);

  const pcg = useMemo(
    () =>
      generateCitadelPCG({
        rows: map.rows,
        cols: map.cols,
        tileStep: TILE_STEP,
        floorH: FLOOR_H,
        wallH: WALL_H,
        isWallAt: (r, c) => map.grid[r]?.[c] === TILE_WALL,
        isVisibleCell: (r, c) => r >= 0 && r < map.rows && c >= 0 && c < map.cols,
        biomeId: biome.id,
        density: preset.pcgDensity * 0.85,
      }),
    [map, biome.id, preset.pcgDensity],
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (floorRef.current) {
      floorRef.current.count = floors.length;
      floors.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col, map.rows, map.cols);
        dummy.position.set(x, -FLOOR_H / 2, z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        floorRef.current!.setMatrixAt(i, dummy.matrix);

        if (cell.code === TILE_SOLAR_BASE) col.set('#1b6e98');
        else if (cell.code === TILE_OBSIDIAN_BASE) col.set('#6a2c9c');
        else if (cell.code === TILE_ORACLE_SANCTUM) col.set('#7c6018');
        else col.set(cell.col < map.cols / 2 ? '#2b3b54' : '#342c54');
        floorRef.current!.setColorAt(i, col);
      });
      floorRef.current.instanceMatrix.needsUpdate = true;
      if (floorRef.current.instanceColor) floorRef.current.instanceColor.needsUpdate = true;
    }

    if (wallRef.current) {
      wallRef.current.count = walls.length;
      const wWhite = new THREE.Color('#ffffff');
      walls.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col, map.rows, map.cols);
        dummy.position.set(x, WALL_H / 2 - FLOOR_H, z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        wallRef.current!.setMatrixAt(i, dummy.matrix);
        wallRef.current!.setColorAt(i, wWhite);
      });
      wallRef.current.instanceMatrix.needsUpdate = true;
      if (wallRef.current.instanceColor) wallRef.current.instanceColor.needsUpdate = true;
    }
  }, [floors, walls, map.rows, map.cols]);

  return (
    <group>
      <BiomePCGEnvironment
        biome={biome}
        pbr={pbr}
        pcg={pcg}
        arenaSpanX={map.cols * TILE_STEP}
        arenaSpanZ={map.rows * TILE_STEP}
      />

      <instancedMesh
        ref={floorRef}
        args={instArgs}
        geometry={floorGeo}
        material={floorMat}
        frustumCulled={false}
        receiveShadow
      />
      <instancedMesh
        ref={wallRef}
        args={instArgs}
        geometry={wallGeo}
        material={wallMat}
        frustumCulled={false}
        castShadow={preset.wallCastShadow}
        receiveShadow
      />
    </group>
  );
});

// ── Sculpted Citadel Cores (Solar ☀️ Left & Obsidian 🔮 Right) ───────────────
function CitadelCores3D({
  map,
  worldRef,
}: {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
}) {
  const [coreState, setCoreState] = useState<[[number, boolean], [number, boolean]]>([
    [1200, true],
    [1200, true],
  ]);
  const mesh0Ref = useRef<THREE.Mesh>(null);
  const mesh1Ref = useRef<THREE.Mesh>(null);
  const ring0Ref = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const lastSyncRef = useRef(0);

  // Globally cached materials — do NOT dispose on unmount!
  const solarMat = useMemo(() => createSubstrateCrystalMaterial('#38bdf8', 1.75), []);
  const obsidianMat = useMemo(() => createSubstrateCrystalMaterial('#c084fc', 1.75), []);
  const sanctumSolarMat = useMemo(() => createBossSanctumTSLMaterial(true), []);
  const sanctumObsMat = useMemo(() => createBossSanctumTSLMaterial(false), []);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (mesh0Ref.current) {
      mesh0Ref.current.rotation.y += delta * 0.9;
      mesh0Ref.current.position.y = 1.6 + Math.sin(t * 2.5) * 0.12;
    }
    if (mesh1Ref.current) {
      mesh1Ref.current.rotation.y -= delta * 0.9;
      mesh1Ref.current.position.y = 1.6 + Math.cos(t * 2.5) * 0.12;
    }
    if (ring0Ref.current) ring0Ref.current.rotation.z = t * 1.1;
    if (ring1Ref.current) ring1Ref.current.rotation.z = -t * 1.1;

    if (t - lastSyncRef.current > 0.2) {
      lastSyncRef.current = t;
      const c = worldRef.current.cores;
      setCoreState((prev) =>
        prev[0][0] === c[0][0] && prev[0][1] === c[0][1] && prev[1][0] === c[1][0] && prev[1][1] === c[1][1]
          ? prev
          : [
              [c[0][0], c[0][1]],
              [c[1][0], c[1][1]],
            ],
      );
    }
  });

  return (
    <group>
      {map.cores.map((core) => {
        const [x, z] = gridToWorld(core.row, core.col, map.rows, map.cols);
        const [hp, shielded] = coreState[core.team];
        const color = core.team === 0 ? '#38bdf8' : '#c084fc';
        return (
          <group key={core.team} position={[x, 0, z]}>
            {/* Glowing Sanctum Mandala under each Citadel Core */}
            <mesh
              position={[0, 0.05, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              material={core.team === 0 ? sanctumSolarMat : sanctumObsMat}
              renderOrder={2}
            >
              <planeGeometry args={[5.2, 5.2]} />
            </mesh>
            {/* Octagonal Stepped Obsidian-Gold Plinth */}
            <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[1.38, 1.62, 0.4, 8]} />
              <meshStandardMaterial color="#181f33" metalness={0.55} roughness={0.42} />
            </mesh>
            <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[1.05, 1.24, 0.28, 8]} />
              <meshStandardMaterial color="#d9a441" metalness={0.9} roughness={0.22} />
            </mesh>
            {hp > 0 && (
              <>
                <mesh
                  ref={core.team === 0 ? mesh0Ref : mesh1Ref}
                  position={[0, 1.6, 0]}
                  material={core.team === 0 ? solarMat : obsidianMat}
                  castShadow
                >
                  <octahedronGeometry args={[0.92, 0]} />
                </mesh>
                <mesh
                  ref={core.team === 0 ? ring0Ref : ring1Ref}
                  position={[0, 1.6, 0]}
                  rotation={[Math.PI / 2.6, 0, 0]}
                >
                  <torusGeometry args={[1.32, 0.06, 8, 28]} />
                  <meshStandardMaterial
                    color={color}
                    emissive={color}
                    emissiveIntensity={2.0}
                    metalness={0.85}
                    roughness={0.2}
                  />
                </mesh>
              </>
            )}
            {hp > 0 && shielded && (
              <mesh position={[0, 1.6, 0]}>
                <icosahedronGeometry args={[1.58, 1]} />
                <meshBasicMaterial color="#fde047" transparent opacity={0.2} wireframe depthWrite={false} />
              </mesh>
            )}
            <PvPBadgeSprite
              text={`${core.team === 0 ? '☀️' : '🔮'} ${hp}${shielded ? ' 🛡️' : ''}`}
              color={shielded ? '#fde047' : color}
              position={[0, 3.35, 0]}
              height={0.62}
            />
          </group>
        );
      })}
    </group>
  );
}

// ── 4 Tiers of Math Altars + Sacrifice Obelisks + Contested Buff Relics ──────
function AltarsAndBuffs3D({
  map,
  worldRef,
  onAltarInteract,
}: {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  onAltarInteract: (altarId: string) => void;
}) {
  const [snapTick, setSnapTick] = useState(0);
  const lastSyncRef = useRef(0);
  // Globally cached material — do NOT dispose on unmount!
  const oracleFloorMat = useMemo(() => createBossSanctumTSLMaterial(false), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (t - lastSyncRef.current > 0.25) {
      lastSyncRef.current = t;
      setSnapTick(worldRef.current.tick);
    }
  });

  void snapTick;
  const altars = worldRef.current.altars;
  const buffs = worldRef.current.buffs;

  const tierColors: Record<number, string> = {
    1: '#34d399',
    2: '#38bdf8',
    3: '#c084fc',
    4: '#fde047',
  };

  return (
    <group>
      {altars.map((a) => {
        const [x, z] = gridToWorld(a.row, a.col, map.rows, map.cols);
        const ready = a.cdSec <= 0;
        const isSac = a.kind === 'sacrifice';
        const isOracle = a.kind === 'oracle';
        const color = isSac ? '#fb7185' : (tierColors[a.tier] ?? '#34d399');
        const label = !ready ? `${a.cdSec}s` : isSac ? '💀 ×½→×3' : isOracle ? '🟡 ORÁCULO T4' : `T${a.tier}`;

        return (
          <group
            key={a.id}
            position={[x, 0, z]}
            onClick={(e) => {
              e.stopPropagation();
              if (ready) onAltarInteract(a.id);
            }}
          >
            {isOracle && (
              <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} material={oracleFloorMat} renderOrder={2}>
                <planeGeometry args={[4.4, 4.4]} />
              </mesh>
            )}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
              <ringGeometry args={[isOracle ? 1.15 : 0.62, isOracle ? 1.5 : 0.9, 24]} />
              <meshStandardMaterial
                color={a.contestants > 1 ? '#f97316' : color}
                emissive={a.contestants > 1 ? '#f97316' : color}
                emissiveIntensity={ready ? 2.1 : 0.2}
                transparent
                opacity={ready ? 0.85 : 0.22}
                side={THREE.DoubleSide}
              />
            </mesh>
            {ready && (
              <mesh position={[0, isOracle ? 1.15 : 0.72, 0]} castShadow>
                {isSac ? (
                  <coneGeometry args={[0.44, 1.24, 5]} />
                ) : isOracle ? (
                  <dodecahedronGeometry args={[0.72, 0]} />
                ) : (
                  <octahedronGeometry args={[0.4, 0]} />
                )}
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={1.65}
                  roughness={0.18}
                  metalness={0.45}
                />
              </mesh>
            )}
            {ready && (isOracle || a.contestants > 0) && (
              <mesh position={[0, 4.2, 0]}>
                <cylinderGeometry args={[0.14, 0.55, 8.4, 12, 1, true]} />
                <meshStandardMaterial
                  color={a.contestants > 1 ? '#f97316' : color}
                  emissive={a.contestants > 1 ? '#f97316' : color}
                  emissiveIntensity={2.2}
                  transparent
                  opacity={0.28}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
            )}
            <PvPBadgeSprite
              text={label}
              color={ready ? color : '#64748b'}
              position={[0, isOracle ? 2.4 : 1.62, 0]}
              height={isOracle || isSac ? 0.52 : 0.4}
            />
          </group>
        );
      })}

      {buffs.map((b) => {
        const [x, z] = gridToWorld(b.row, b.col, map.rows, map.cols);
        const ready = b.cdSec <= 0;
        return (
          <group key={b.id} position={[x, 0, z]}>
            {ready ? (
              <>
                <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.42, 0.5, 0.24, 8]} />
                  <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.65} />
                </mesh>
                <mesh position={[0, 0.82, 0]} rotation={[0.4, 0.6, 0]} castShadow>
                  <octahedronGeometry args={[0.44, 0]} />
                  <meshStandardMaterial
                    color="#facc15"
                    emissive="#facc15"
                    emissiveIntensity={1.95}
                    roughness={0.14}
                    metalness={0.4}
                  />
                </mesh>
                <PvPBadgeSprite text={`💎 ${b.label}`} color="#fde047" position={[0, 1.65, 0]} height={0.44} />
              </>
            ) : (
              <PvPBadgeSprite text={`💎 ${b.cdSec}s`} color="#64748b" position={[0, 0.9, 0]} height={0.34} />
            )}
          </group>
        );
      })}
    </group>
  );
}

// ── Sculpted Dynamic Live Players (Smooth 60fps Interpolation for 1..30 Players!) ──
function DynamicPlayerMesh3D({
  playerId,
  map,
  worldRef,
  isMe,
  biome,
  tier,
}: {
  playerId: string;
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  isMe: boolean;
  biome: CitadelBiome;
  tier: GraphicsTier;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const initialPlayer = worldRef.current.players.get(playerId);
  const [badgeText, setBadgeText] = useState('');
  const [badgeColor, setBadgeColor] = useState(
    isMe ? '#4ade80' : initialPlayer?.team === 1 ? '#f472b6' : '#38bdf8',
  );
  const [team, setTeam] = useState<0 | 1>(initialPlayer?.team ?? 0);
  const [hasAura, setHasAura] = useState(false);
  const lastUiSyncRef = useRef(-1);

  useFrame((state, delta) => {
    const p = worldRef.current.players.get(playerId);
    if (!p || !groupRef.current) return;
    const alive = Boolean(p.flags & PVP_FLAG_ALIVE);
    groupRef.current.visible = alive;
    if (!alive) return;

    const alpha = 1 - Math.exp(-15 * Math.min(delta, 0.05));
    const prevR = p.renderRow;
    const prevC = p.renderCol;
    p.renderRow += (p.row - p.renderRow) * alpha;
    p.renderCol += (p.col - p.renderCol) * alpha;

    const [x, z] = gridToWorld(p.renderRow, p.renderCol, map.rows, map.cols);
    groupRef.current.position.set(x, 0, z);

    const dc = p.renderCol - prevC;
    const dr = p.renderRow - prevR;
    if (Math.hypot(dc, dr) > 0.004) {
      groupRef.current.rotation.y = Math.atan2(dc, dr);
    }

    if (isMe) {
      sharedHeroWorldPos.value.set(x, 0.75, z);
    }

    const auraNow = Boolean(p.flags & PVP_FLAG_AURA);
    const hasSac = Boolean(p.flags & PVP_FLAG_SACRIFICE);
    const isHeavyChan = Boolean(p.flags & PVP_FLAG_CHANNELING) && p.channelTier >= 3;
    if (beamRef.current) {
      beamRef.current.visible = isHeavyChan || hasSac;
    }

    const t = state.clock.elapsedTime;
    if (lastUiSyncRef.current < 0 || t - lastUiSyncRef.current > 0.16) {
      lastUiSyncRef.current = t;
      setTeam(p.team);
      setHasAura(auraNow || hasSac);
      const isBot = Boolean(p.flags & PVP_FLAG_BOT);
      const crown = p.flags & PVP_FLAG_BOUNTY ? '👑 ' : '';
      const sac = hasSac ? '💀 ' : '';
      const chan = p.flags & PVP_FLAG_CHANNELING ? '🧠 ' : '';
      const curse = p.flags & PVP_FLAG_CURSE ? '⚠️' : '';
      const rolePrefix = isMe ? '⭐ VOCÊ · ' : isBot ? '' : p.team === 0 ? '☀️ ' : '🔮 ';
      setBadgeText(`${crown}${sac}${chan}${rolePrefix}${p.nick.slice(0, 10)} · ${formatPower(p.power)}${curse}`);
      setBadgeColor(isMe ? '#4ade80' : p.team === 0 ? '#38bdf8' : '#f472b6');
    }
  });

  const cloakColor = isMe ? '#15803d' : team === 0 ? '#0369a1' : '#86198f';
  const rimColor = isMe ? '#4ade80' : team === 0 ? '#38bdf8' : '#f472b6';

  return (
    <group ref={groupRef}>
      {/* Team Base Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[0.44, 0.6, 20]} />
        <meshStandardMaterial
          color={rimColor}
          emissive={rimColor}
          emissiveIntensity={1.65}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Sculpted Arcane Archer Silhouette */}
      <SculptedHeroArcherVisual
        biome={biome}
        tier={tier}
        auraActive={hasAura}
        baseCloakColor={cloakColor}
        accentColor={rimColor}
      />

      {/* Heavy Channeling Sky Beam */}
      <mesh ref={beamRef} visible={false} position={[0, 3.8, 0]}>
        <cylinderGeometry args={[0.14, 0.56, 7.6, 12, 1, true]} />
        <meshStandardMaterial
          color="#fde047"
          emissive="#fde047"
          emissiveIntensity={2.5}
          transparent
          opacity={0.32}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {badgeText && (
        <PvPBadgeSprite text={badgeText} color={badgeColor} position={[0, 2.02, 0]} height={0.44} />
      )}
    </group>
  );
}

// ── Sculpted Dynamic Monsters & Allied Void Guardian Bosses ──────────────────
function DynamicMonsterMesh3D({
  monsterId,
  map,
  worldRef,
}: {
  monsterId: string;
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const hitFlashRef = useRef(0);
  const m = worldRef.current.monsters.get(monsterId);
  const isBoss = Boolean(m?.isBoss);
  const shielded = Boolean(m?.shielded);
  const team = m?.team ?? -1;

  useFrame((_state, delta) => {
    const cur = worldRef.current.monsters.get(monsterId);
    if (!cur || !groupRef.current) return;
    const alpha = 1 - Math.exp(-12 * Math.min(delta, 0.05));
    cur.renderRow += (cur.row - cur.renderRow) * alpha;
    cur.renderCol += (cur.col - cur.renderCol) * alpha;
    const [x, z] = gridToWorld(cur.renderRow, cur.renderCol, map.rows, map.cols);
    groupRef.current.position.set(x, 0, z);
  });

  if (!m) return null;
  const color = isBoss
    ? team === 0
      ? '#38bdf8'
      : '#ec4899'
    : shielded
      ? '#f59e0b'
      : '#fb923c';

  return (
    <group ref={groupRef}>
      <SculptedMonsterVisual
        isBoss={isBoss}
        shielded={shielded}
        isStronger={shielded || isBoss}
        baseTint={isBoss ? '#1c0928' : '#1b142c'}
        accentColor={color}
        hitFlashRef={hitFlashRef}
      />
      <PvPBadgeSprite
        text={`${isBoss ? '👑 GUARDIÃO' : shielded ? '🛡️' : '👹'} ${m.hp}/${m.maxHp}`}
        color={color}
        position={[0, isBoss ? 3.2 : 1.65, 0]}
        height={isBoss ? 0.56 : 0.4}
      />
    </group>
  );
}

// ── Roster + Monster Registry Sync ───────────────────────────────────────────
function DynamicEntitiesLayer3D({
  map,
  worldRef,
  myPeerId,
  biome,
  tier,
}: {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  myPeerId: string | null;
  biome: CitadelBiome;
  tier: GraphicsTier;
}) {
  const [playerIds, setPlayerIds] = useState<string[]>(() => Array.from(worldRef.current.players.keys()));
  const [monsterIds, setMonsterIds] = useState<string[]>(() => Array.from(worldRef.current.monsters.keys()));
  const lastSyncRef = useRef(-1);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (lastSyncRef.current >= 0 && t - lastSyncRef.current < 0.16) return;
    lastSyncRef.current = t;
    const pIds = Array.from(worldRef.current.players.keys());
    setPlayerIds((prev) => (prev.length === pIds.length && prev.every((id, i) => id === pIds[i]) ? prev : pIds));
    const mIds = Array.from(worldRef.current.monsters.keys());
    setMonsterIds((prev) => (prev.length === mIds.length && prev.every((id, i) => id === mIds[i]) ? prev : mIds));
  });

  return (
    <group>
      {playerIds.map((id) => (
        <DynamicPlayerMesh3D
          key={id}
          playerId={id}
          map={map}
          worldRef={worldRef}
          isMe={id === myPeerId}
          biome={biome}
          tier={tier}
        />
      ))}
      {monsterIds.map((id) => (
        <DynamicMonsterMesh3D key={id} monsterId={id} map={map} worldRef={worldRef} />
      ))}
    </group>
  );
}

// ── Bloom-Ready Pooled Instanced Arrows + Enemy Plasma Orbs (2 Draw Calls!) ──
function PooledProjectiles3D({
  map,
  worldRef,
}: {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
}) {
  const arrowRef = useRef<THREE.InstancedMesh>(null);
  const orbRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useFrame(() => {
    const now = performance.now();
    const dtExtrap = Math.min(0.08, Math.max(0, (now - worldRef.current.lastSnapAt) / 1000));

    if (arrowRef.current) {
      const list = worldRef.current.projectiles;
      const count = Math.min(MAX_PROJ_POOL, list.length);
      arrowRef.current.count = count;
      for (let i = 0; i < count; i++) {
        const pr = list[i];
        const er = pr.row + pr.vr * dtExtrap;
        const ec = pr.col + pr.vc * dtExtrap;
        const [x, z] = gridToWorld(er, ec, map.rows, map.cols);
        dummy.position.set(x, 0.78, z);
        dummy.rotation.set(0, -Math.atan2(pr.vr, pr.vc), 0);
        dummy.scale.set(pr.isGolden ? 1.55 : 1.08, pr.isGolden ? 1.45 : 1.05, pr.isGolden ? 1.45 : 1.05);
        dummy.updateMatrix();
        arrowRef.current.setMatrixAt(i, dummy.matrix);
        color.set(pr.isGolden ? '#fde047' : pr.team === 0 ? '#38bdf8' : '#f472b6');
        arrowRef.current.setColorAt(i, color);
      }
      arrowRef.current.instanceMatrix.needsUpdate = true;
      if (arrowRef.current.instanceColor) arrowRef.current.instanceColor.needsUpdate = true;
    }

    if (orbRef.current) {
      const orbs = worldRef.current.enemyOrbs;
      const count = Math.min(MAX_ORB_POOL, orbs.length);
      orbRef.current.count = count;
      for (let i = 0; i < count; i++) {
        const o = orbs[i];
        const [x, z] = gridToWorld(o.row + o.vr * dtExtrap, o.col + o.vc * dtExtrap, map.rows, map.cols);
        dummy.position.set(x, 0.72, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        orbRef.current.setMatrixAt(i, dummy.matrix);
      }
      orbRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={arrowRef} args={[undefined, undefined, MAX_PROJ_POOL]} frustumCulled={false}>
        <boxGeometry args={[0.85, 0.14, 0.14]} />
        <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={3.0} />
      </instancedMesh>
      <instancedMesh ref={orbRef} args={[undefined, undefined, MAX_ORB_POOL]} frustumCulled={false}>
        <octahedronGeometry args={[0.26, 0]} />
        <meshStandardMaterial color="#fb7185" emissive="#fb7185" emissiveIntensity={3.0} />
      </instancedMesh>
    </group>
  );
}

// ── Aim Plane & Isometric Follow Camera ──────────────────────────────────────
function PvPCameraAndAim3D({
  map,
  worldRef,
  myPeerId,
  cameraPosRef,
  aimPointRef,
  zoomRef,
  focusWorldRef,
  onPointerFireChange,
}: {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  myPeerId: string | null;
  cameraPosRef: React.MutableRefObject<PlayerPos>;
  aimPointRef: React.MutableRefObject<AimPoint>;
  zoomRef: React.MutableRefObject<number>;
  focusWorldRef: React.MutableRefObject<THREE.Vector3>;
  onPointerFireChange: (firing: boolean) => void;
}) {
  const { camera, size } = useThree();
  const [initX, initZ] = gridToWorld(cameraPosRef.current.row, cameraPosRef.current.col, map.rows, map.cols);
  const targetRef = useRef(new THREE.Vector3(initX, 0, initZ));
  const snappedToHeroRef = useRef(false);
  const reticleRef = useRef<THREE.Mesh>(null);

  useFrame((state, delta) => {
    tickCitadelShaderTime(state.clock.getElapsedTime());
    const me = myPeerId ? worldRef.current.players.get(myPeerId) : undefined;
    const focusRow = me ? me.renderRow : cameraPosRef.current.row;
    const focusCol = me ? me.renderCol : cameraPosRef.current.col;
    const [tx, tz] = gridToWorld(focusRow, focusCol, map.rows, map.cols);

    if (me && !snappedToHeroRef.current) {
      targetRef.current.set(tx, 0, tz);
      snappedToHeroRef.current = true;
    } else {
      const k = 1 - Math.exp(-11.0 * Math.min(delta, 0.05));
      targetRef.current.x += (tx - targetRef.current.x) * k;
      targetRef.current.z += (tz - targetRef.current.z) * k;
    }
    focusWorldRef.current.copy(targetRef.current);

    // On narrow portrait smartphones, widen camera distance automatically so teammates & enemies stay clearly visible!
    const aspect = size.width / Math.max(1, size.height);
    const portraitBoost = aspect < 0.85 ? 1.44 : aspect < 1.1 ? 1.2 : 1.0;
    const zoom = Math.max(0.75, Math.min(2.35, zoomRef.current * portraitBoost));
    camera.position.set(targetRef.current.x - 4.4 * zoom, 14.0 * zoom, targetRef.current.z + 11.8 * zoom);
    camera.lookAt(targetRef.current.x + 0.5, 0.2, targetRef.current.z);

    if (reticleRef.current && aimPointRef.current.active) {
      const [ax, az] = gridToWorld(aimPointRef.current.row, aimPointRef.current.col, map.rows, map.cols);
      reticleRef.current.position.set(ax, 0.1, az);
      reticleRef.current.visible = true;
    }
  });

  const handleMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.pointerType === 'touch') return;
    const [r, c] = worldToGrid(e.point.x, e.point.z, map.rows, map.cols);
    aimPointRef.current = { row: r, col: c, active: true };
  };

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.02, 0]}
        onPointerMove={handleMove}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') return;
          handleMove(e);
          if (e.button === 0) onPointerFireChange(true);
        }}
        onPointerUp={(e) => {
          if (e.pointerType === 'touch') return;
          onPointerFireChange(false);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'touch') return;
          onPointerFireChange(false);
        }}
      >
        <planeGeometry args={[map.cols * TILE_STEP + 18, map.rows * TILE_STEP + 18]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh ref={reticleRef} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.32, 0.45, 20]} />
        <meshBasicMaterial color="#fde047" toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

export function PvPArenaScene3D(props: PvPArenaScene3DProps) {
  const biome = useMemo(() => getBiomeForStage(1, 0), []);
  const zoomRef = useRef(1.2);
  const wrapRef = useRef<HTMLDivElement>(null);
  const focusWorldRef = useRef(new THREE.Vector3(0, 0, 0));
  const despairIntensityRef = useRef(0);
  const [resolvedInfo, setResolvedInfo] = useState<{ tier: GraphicsTier; backend: RenderBackendKind }>({
    tier: 'high',
    backend: 'webgl2',
  });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      zoomRef.current = Math.max(0.75, Math.min(1.85, zoomRef.current + (e.deltaY > 0 ? 0.09 : -0.09)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // MegaLights Dynamic Light Pool for the 25×43 PvP Arena!
  const collectPvPLights = useCallback(
    (out: DynamicLightSlotInput[], elapsedSec: number) => {
      const world = props.worldRef.current;
      const me = props.myPeerId ? world.players.get(props.myPeerId) : undefined;
      if (me) {
        despairIntensityRef.current = me.flags & PVP_FLAG_SACRIFICE ? 0.85 : 0;
        const [mx, mz] = gridToWorld(me.renderRow, me.renderCol, props.map.rows, props.map.cols);
        out.push({
          x: mx,
          y: 2.0,
          z: mz,
          color: me.flags & PVP_FLAG_AURA ? '#fde047' : me.team === 0 ? '#38bdf8' : '#f472b6',
          intensity: me.flags & PVP_FLAG_AURA ? 9.5 : 6.2,
          distance: 14,
          priority: 10,
        });
      }

      // Solar & Obsidian Citadel Cores
      for (const core of props.map.cores) {
        const [cx, cz] = gridToWorld(core.row, core.col, props.map.rows, props.map.cols);
        out.push({
          x: cx,
          y: 2.3,
          z: cz,
          color: core.team === 0 ? '#38bdf8' : '#c084fc',
          intensity: 8.5 + Math.sin(elapsedSec * 3.4 + core.team) * 1.1,
          distance: 15,
          priority: 9,
        });
      }

      // Ready Altars (especially Oracle T4 & Sacrifice!)
      for (const a of world.altars) {
        if (a.cdSec > 0) continue;
        const [ax, az] = gridToWorld(a.row, a.col, props.map.rows, props.map.cols);
        const col = a.kind === 'sacrifice' ? '#fb7185' : a.kind === 'oracle' ? '#fde047' : a.tier === 3 ? '#c084fc' : '#38bdf8';
        out.push({
          x: ax,
          y: 1.5,
          z: az,
          color: col,
          intensity: a.kind === 'oracle' ? 8.2 : a.kind === 'sacrifice' ? 5.8 : 3.6,
          distance: a.kind === 'oracle' ? 14 : 9,
          priority: a.kind === 'oracle' ? 9 : a.kind === 'sacrifice' ? 7 : 4,
        });
      }

      // Flying Golden Arrows illuminating the arena!
      const projs = world.projectiles;
      for (let i = 0; i < projs.length && i < 10; i++) {
        const pr = projs[i];
        const [px, pz] = gridToWorld(pr.row, pr.col, props.map.rows, props.map.cols);
        out.push({
          x: px,
          y: 0.9,
          z: pz,
          color: pr.isGolden ? '#fde047' : pr.team === 0 ? '#38bdf8' : '#f472b6',
          intensity: pr.isGolden ? 5.8 : 3.2,
          distance: 8,
          priority: pr.isGolden ? 7 : 4,
        });
      }
    },
    [props.map, props.worldRef, props.myPeerId],
  );

  const samplePvPRibbons = useCallback(
    (out: RibbonEmitterSample[]) => {
      const projs = props.worldRef.current.projectiles;
      for (let i = 0; i < projs.length && i < 24; i++) {
        const pr = projs[i];
        const [x, z] = gridToWorld(pr.row, pr.col, props.map.rows, props.map.cols);
        out.push({
          x,
          y: 0.78,
          z,
          vx: pr.vc,
          vz: pr.vr,
          color: pr.isGolden ? '#fde047' : pr.team === 0 ? '#38bdf8' : '#f472b6',
          scale: pr.isGolden ? 1.55 : 0.95,
        });
      }
    },
    [props.map, props.worldRef],
  );

  const handleTierResolved = useCallback((tier: GraphicsTier, backend: RenderBackendKind) => {
    setResolvedInfo((prev) => (prev.tier === tier && prev.backend === backend ? prev : { tier, backend }));
  }, []);

  const tierPreset = GRAPHICS_PRESETS[resolvedInfo.tier];

  return (
    <div
      ref={wrapRef}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: 'radial-gradient(ellipse at 50% 40%, #101730 0%, #040610 80%)',
        cursor: 'crosshair',
        overflow: 'hidden',
        touchAction: 'none',
      }}
    >
      <div style={{ position: 'absolute', inset: 0 }}>
        <WebGPUCanvasBridge
          sceneKind="pvp"
          biome={biome}
          graphicsPref={props.graphicsPref ?? 'auto'}
          cameraConfig={PVP_CAMERA_CONFIG}
          focusWorldRef={focusWorldRef}
          despairIntensityRef={despairIntensityRef}
          onWebGLFailed={props.onWebGLFailed}
          onSceneReady={props.onSceneReady}
          onTierResolved={handleTierResolved}
        >
          {({ tier, preset }) => (
            <>
              <MegaLightsRig
                maxLights={preset.maxDynamicLights}
                maxLightPools={preset.maxLightPools}
                focusWorldRef={focusWorldRef}
                collectLights={collectPvPLights}
              />
              <NiagaraAmbientMotes
                colorHex="#fbbf24"
                emberHex="#38bdf8"
                count={Math.min(360, preset.particleBudget)}
                spanX={props.map.cols * TILE_STEP * 1.1}
                spanZ={props.map.rows * TILE_STEP * 1.1}
              />
              {tier !== 'low' && <NiagaraRibbonTrails sampleEmitters={samplePvPRibbons} />}

              <PvPArchitecture3D map={props.map} biome={biome} tier={tier} />
              <CitadelCores3D map={props.map} worldRef={props.worldRef} />
              <AltarsAndBuffs3D map={props.map} worldRef={props.worldRef} onAltarInteract={props.onAltarInteract} />
              <DynamicEntitiesLayer3D
                map={props.map}
                worldRef={props.worldRef}
                myPeerId={props.myPeerId}
                biome={biome}
                tier={tier}
              />
              <PooledProjectiles3D map={props.map} worldRef={props.worldRef} />
              <PvPCameraAndAim3D
                map={props.map}
                worldRef={props.worldRef}
                myPeerId={props.myPeerId}
                cameraPosRef={props.cameraPosRef}
                aimPointRef={props.aimPointRef}
                zoomRef={zoomRef}
                focusWorldRef={focusWorldRef}
                onPointerFireChange={props.onPointerFireChange}
              />
            </>
          )}
        </WebGPUCanvasBridge>
      </div>

      {/* Subtle Live Backend/Tier Pill (hidden on mobile where top bar already shows tier & thumb controls occupy bottom) */}
      {!props.hidePerfBadge && (
        <div
          style={{
            position: 'absolute',
            right: 12,
            bottom: 10,
            pointerEvents: 'none',
            background: 'rgba(6, 9, 20, 0.78)',
            border: `1px solid ${tierPreset.badgeColor}55`,
            color: tierPreset.badgeColor,
            borderRadius: 999,
            padding: '3px 9px',
            fontSize: 9.5,
            fontWeight: 900,
            letterSpacing: '0.06em',
            whiteSpace: 'nowrap',
          }}
        >
          UE5 · {resolvedInfo.backend.toUpperCase()} · {tierPreset.shortLabel}
        </div>
      )}
    </div>
  );
}
