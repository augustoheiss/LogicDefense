/**
 * PvPArenaScene3D — Shared Single-Screen 3D WebGL Arena for Logic Ascension PvP (25×43)
 * Reuses the Obsidian/Gold PBR biome pipeline from `scene3d/biomes.ts`, InstancedMesh
 * architecture (≤ 4 draw calls for 1,075 tiles), cached Canvas sprite badges, and
 * 60fps ref-driven interpolation for up to 30 concurrent players without React re-renders.
 */

import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { getBiomeForStage, getBiomeTextures } from '../scene3d/biomes';
import { formatPower } from '../utils';
import type { AimPoint, PlayerPos } from '../types';
import {
  PVP_FLAG_ALIVE,
  PVP_FLAG_AURA,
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
  onPointerFireChange: (firing: boolean) => void;
  onAltarInteract: (altarId: string) => void;
  onWebGLFailed: () => void;
}

const TILE_STEP = 1.65;
const FLOOR_H = 0.42;
const WALL_H = 1.18;
const MAX_PROJ_POOL = 96;
const MAX_ORB_POOL = 50;
const CANVAS_DPR: [number, number] = [1, 1.25];
const CANVAS_GL_CONFIG = {
  antialias: false,
  powerPreference: 'high-performance' as const,
  stencil: false,
  depth: true,
  toneMapping: THREE.ACESFilmicToneMapping,
  toneMappingExposure: 1.18,
};

function gridToWorld(row: number, col: number, rows: number, cols: number): [number, number] {
  return [(col - cols / 2) * TILE_STEP, (row - rows / 2) * TILE_STEP];
}

function worldToGrid(x: number, z: number, rows: number, cols: number): [number, number] {
  return [z / TILE_STEP + rows / 2, x / TILE_STEP + cols / 2];
}

// Cached obsidian-pill 3D sprites (zero Troika ReadPixels / zero memory leak)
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

  ctx.fillStyle = 'rgba(4, 8, 22, 0.9)';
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

class PvPWebGLErrorBoundary extends Component<
  { onFallback: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onFallback();
  }
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

// ── Instanced 25×43 Symmetric Arena Floor & Walls (≤ 3 draw calls!) ──────────
const PvPArchitecture3D = React.memo(function PvPArchitecture3D({ map }: { map: PvPStaticMap }) {
  const biome = useMemo(() => getBiomeForStage(1, 0), []);
  const textures = useMemo(() => getBiomeTextures(biome), [biome]);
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
        if (code === TILE_WALL) {
          w.push({ row: r, col: c });
        } else {
          f.push({ row: r, col: c, code });
        }
      }
    }
    return { floors: f, walls: w };
  }, [map]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (floorRef.current) {
      floorRef.current.count = floors.length;
      floors.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col, map.rows, map.cols);
        dummy.position.set(x, -FLOOR_H / 2, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        floorRef.current!.setMatrixAt(i, dummy.matrix);

        if (cell.code === TILE_SOLAR_BASE) col.set('#134e6f');
        else if (cell.code === TILE_OBSIDIAN_BASE) col.set('#4c1d6e');
        else if (cell.code === TILE_ORACLE_SANCTUM) col.set('#5c4813');
        else col.set(cell.col < map.cols / 2 ? '#1e293b' : '#231f38');
        floorRef.current!.setColorAt(i, col);
      });
      floorRef.current.instanceMatrix.needsUpdate = true;
      if (floorRef.current.instanceColor) floorRef.current.instanceColor.needsUpdate = true;
    }

    if (wallRef.current) {
      wallRef.current.count = walls.length;
      walls.forEach((cell, i) => {
        const [x, z] = gridToWorld(cell.row, cell.col, map.rows, map.cols);
        dummy.position.set(x, WALL_H / 2 - FLOOR_H, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        wallRef.current!.setMatrixAt(i, dummy.matrix);
      });
      wallRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [floors, walls, map.rows, map.cols]);

  return (
    <group>
      <instancedMesh ref={floorRef} args={instArgs} frustumCulled={false}>
        <boxGeometry args={[TILE_STEP * 0.96, FLOOR_H, TILE_STEP * 0.96]} />
        <meshStandardMaterial
          map={textures.floorMap}
          emissiveMap={textures.floorEmissiveMap}
          emissive="#ffffff"
          emissiveIntensity={0.48}
          roughness={0.62}
          metalness={0.28}
        />
      </instancedMesh>
      <instancedMesh ref={wallRef} args={instArgs} frustumCulled={false}>
        <boxGeometry args={[TILE_STEP * 0.96, WALL_H, TILE_STEP * 0.96]} />
        <meshStandardMaterial
          map={textures.wallMap}
          roughness={0.68}
          metalness={0.26}
        />
      </instancedMesh>
    </group>
  );
});

// ── Both Citadel Cores (Solar ☀️ Left & Obsidian 🔮 Right) ───────────────────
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
  const lastSyncRef = useRef(0);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (mesh0Ref.current) mesh0Ref.current.rotation.y += delta * 0.9;
    if (mesh1Ref.current) mesh1Ref.current.rotation.y -= delta * 0.9;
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
            <mesh position={[0, 0.35, 0]}>
              <cylinderGeometry args={[1.1, 1.35, 0.7, 8]} />
              <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
            </mesh>
            {hp > 0 && (
              <mesh ref={core.team === 0 ? mesh0Ref : mesh1Ref} position={[0, 1.45, 0]}>
                <octahedronGeometry args={[0.85, 0]} />
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={0.85}
                  metalness={0.3}
                  roughness={0.2}
                />
              </mesh>
            )}
            {hp > 0 && shielded && (
              <mesh position={[0, 1.45, 0]}>
                <sphereGeometry args={[1.45, 16, 12]} />
                <meshBasicMaterial color="#fde047" transparent opacity={0.18} wireframe />
              </mesh>
            )}
            <PvPBadgeSprite
              text={`${core.team === 0 ? '☀️' : '🔮'} ${hp}${shielded ? ' 🛡️' : ''}`}
              color={shielded ? '#fde047' : color}
              position={[0, 3.05, 0]}
              height={0.6}
            />
          </group>
        );
      })}
    </group>
  );
}

// ── All 4 Tiers of Math Altars + Sacrifice Obelisks + Contested Buff Relics ──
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

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (t - lastSyncRef.current > 0.25) {
      lastSyncRef.current = t;
      setSnapTick(worldRef.current.tick);
    }
  });

  // Reference snapTick so component re-reads low-frequency altar cooldown changes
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
        const label = !ready
          ? `${a.cdSec}s`
          : isSac
            ? '💀 ×½→×3'
            : isOracle
              ? '🟡 ORÁCULO T4'
              : `T${a.tier}`;

        return (
          <group
            key={a.id}
            position={[x, 0, z]}
            onClick={(e) => {
              e.stopPropagation();
              if (ready) onAltarInteract(a.id);
            }}
          >
            {/* Glowing Floor Rune Ring */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
              <ringGeometry args={[isOracle ? 1.1 : 0.62, isOracle ? 1.45 : 0.88, 24]} />
              <meshBasicMaterial
                color={a.contestants > 1 ? '#f97316' : color}
                transparent
                opacity={ready ? 0.82 : 0.18}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
            {/* Floating Rune Crystal / Sacrifice Obelisk / Oracle Beacon */}
            {ready && (
              <mesh position={[0, isOracle ? 1.1 : 0.65, 0]}>
                {isSac ? (
                  <coneGeometry args={[0.42, 1.15, 5]} />
                ) : isOracle ? (
                  <dodecahedronGeometry args={[0.68, 0]} />
                ) : (
                  <octahedronGeometry args={[0.38, 0]} />
                )}
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={0.85}
                  roughness={0.2}
                  metalness={0.35}
                />
              </mesh>
            )}
            {/* Vertical light column when active Oracle or contested */}
            {ready && (isOracle || a.contestants > 0) && (
              <mesh position={[0, 3.8, 0]}>
                <cylinderGeometry args={[0.12, 0.48, 7.6, 10, 1, true]} />
                <meshBasicMaterial
                  color={a.contestants > 1 ? '#f97316' : color}
                  transparent
                  opacity={0.26}
                  side={THREE.DoubleSide}
                  toneMapped={false}
                />
              </mesh>
            )}
            <PvPBadgeSprite
              text={label}
              color={ready ? color : '#64748b'}
              position={[0, isOracle ? 2.25 : 1.55, 0]}
              height={isOracle || isSac ? 0.52 : 0.4}
            />
          </group>
        );
      })}

      {/* Contested Buff Relics (×1.5) */}
      {buffs.map((b) => {
        const [x, z] = gridToWorld(b.row, b.col, map.rows, map.cols);
        const ready = b.cdSec <= 0;
        return (
          <group key={b.id} position={[x, 0, z]}>
            {ready ? (
              <>
                <mesh position={[0, 0.72, 0]} rotation={[0.4, 0.6, 0]}>
                  <octahedronGeometry args={[0.42, 0]} />
                  <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={0.9} />
                </mesh>
                <PvPBadgeSprite text={`💎 ${b.label}`} color="#fde047" position={[0, 1.55, 0]} height={0.44} />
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

// ── Dynamic Live Players (Smooth 60fps Interpolation for 1..30 Players!) ─────
function DynamicPlayerMesh3D({
  playerId,
  map,
  worldRef,
  isMe,
}: {
  playerId: string;
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  isMe: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const auraRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const [badgeText, setBadgeText] = useState('');
  const [badgeColor, setBadgeColor] = useState('#38bdf8');
  const [team, setTeam] = useState<0 | 1>(0);
  const lastUiSyncRef = useRef(0);

  useFrame((state, delta) => {
    const p = worldRef.current.players.get(playerId);
    if (!p || !groupRef.current) return;
    const alive = Boolean(p.flags & PVP_FLAG_ALIVE);
    groupRef.current.visible = alive;
    if (!alive) return;

    // Exponential smooth interpolation to server authoritative coords
    const alpha = 1 - Math.exp(-15 * Math.min(delta, 0.05));
    p.renderRow += (p.row - p.renderRow) * alpha;
    p.renderCol += (p.col - p.renderCol) * alpha;

    const [x, z] = gridToWorld(p.renderRow, p.renderCol, map.rows, map.cols);
    groupRef.current.position.set(x, 0, z);

    const hasAura = Boolean(p.flags & PVP_FLAG_AURA);
    const hasSac = Boolean(p.flags & PVP_FLAG_SACRIFICE);
    const isHeavyChan = Boolean(p.flags & PVP_FLAG_CHANNELING) && p.channelTier >= 3;
    if (auraRef.current) {
      auraRef.current.visible = hasAura || hasSac;
      auraRef.current.rotation.z += delta * 2.5;
    }
    if (beamRef.current) {
      beamRef.current.visible = isHeavyChan || hasSac;
    }

    const t = state.clock.elapsedTime;
    if (t - lastUiSyncRef.current > 0.16) {
      lastUiSyncRef.current = t;
      setTeam(p.team);
      const crown = p.flags & PVP_FLAG_BOUNTY ? '👑 ' : '';
      const sac = hasSac ? '💀 ' : '';
      const chan = p.flags & PVP_FLAG_CHANNELING ? '🧠 ' : '';
      const curse = p.flags & PVP_FLAG_CURSE ? '⚠️' : '';
      setBadgeText(`${crown}${sac}${chan}${p.nick.slice(0, 10)} · ${formatPower(p.power)}${curse}`);
      setBadgeColor(isMe ? '#4ade80' : p.team === 0 ? '#38bdf8' : '#f472b6');
    }
  });

  const bodyColor = isMe ? '#22c55e' : team === 0 ? '#0ea5e9' : '#c026d3';

  return (
    <group ref={groupRef}>
      {/* Team Base Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[0.42, 0.56, 20]} />
        <meshBasicMaterial color={isMe ? '#4ade80' : team === 0 ? '#38bdf8' : '#f472b6'} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {/* Cloak / Torso */}
      <mesh position={[0, 0.55, 0]}>
        <coneGeometry args={[0.4, 1.0, 8]} />
        <meshStandardMaterial color={bodyColor} roughness={0.35} metalness={0.35} />
      </mesh>
      {/* Head / Hood */}
      <mesh position={[0, 1.15, 0]}>
        <sphereGeometry args={[0.25, 10, 10]} />
        <meshStandardMaterial color="#f8fafc" emissive={bodyColor} emissiveIntensity={0.28} />
      </mesh>
      {/* Overdrive / Sacrifice Halo */}
      <mesh ref={auraRef} visible={false} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.14, 0]}>
        <ringGeometry args={[0.68, 0.88, 24]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.85} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {/* Heavy Channeling Sky Beam */}
      <mesh ref={beamRef} visible={false} position={[0, 3.6, 0]}>
        <cylinderGeometry args={[0.14, 0.52, 7.2, 10, 1, true]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.28} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {badgeText && (
        <PvPBadgeSprite text={badgeText} color={badgeColor} position={[0, 1.85, 0]} height={0.44} />
      )}
    </group>
  );
}

// ── Dynamic Monsters & Allied Void Guardian Bosses ───────────────────────────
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
      <mesh position={[0, isBoss ? 1.1 : 0.65, 0]}>
        <dodecahedronGeometry args={[isBoss ? 0.9 : 0.48, 0]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.45} roughness={0.35} />
      </mesh>
      {shielded && (
        <mesh position={[0, 0.65, 0]}>
          <sphereGeometry args={[0.78, 12, 10]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.28} wireframe />
        </mesh>
      )}
      <PvPBadgeSprite
        text={`${isBoss ? '👑 GUARDIÃO' : shielded ? '🛡️' : '👹'} ${m.hp}/${m.maxHp}`}
        color={color}
        position={[0, isBoss ? 2.45 : 1.55, 0]}
        height={isBoss ? 0.56 : 0.4}
      />
    </group>
  );
}

// ── Roster + Monster Registry Sync (low-frequency key list only!) ────────────
function DynamicEntitiesLayer3D({
  map,
  worldRef,
  myPeerId,
}: {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  myPeerId: string | null;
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
        <DynamicPlayerMesh3D key={id} playerId={id} map={map} worldRef={worldRef} isMe={id === myPeerId} />
      ))}
      {monsterIds.map((id) => (
        <DynamicMonsterMesh3D key={id} monsterId={id} map={map} worldRef={worldRef} />
      ))}
    </group>
  );
}

// ── Pooled Instanced Arrows + Enemy Plasma Orbs (2 draw calls total!) ────────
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
        dummy.position.set(x, 0.72, z);
        dummy.rotation.set(0, -Math.atan2(pr.vr, pr.vc), 0);
        dummy.scale.set(pr.isGolden ? 1.5 : 1.0, pr.isGolden ? 1.4 : 1.0, pr.isGolden ? 1.4 : 1.0);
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
        dummy.position.set(x, 0.7, z);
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
        <boxGeometry args={[0.72, 0.14, 0.14]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={orbRef} args={[undefined, undefined, MAX_ORB_POOL]} frustumCulled={false}>
        <sphereGeometry args={[0.24, 8, 8]} />
        <meshBasicMaterial color="#fb7185" toneMapped={false} />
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
  onPointerFireChange,
}: {
  map: PvPStaticMap;
  worldRef: React.MutableRefObject<PvPWorldRefState>;
  myPeerId: string | null;
  cameraPosRef: React.MutableRefObject<PlayerPos>;
  aimPointRef: React.MutableRefObject<AimPoint>;
  zoomRef: React.MutableRefObject<number>;
  onPointerFireChange: (firing: boolean) => void;
}) {
  const { camera } = useThree();
  const [initX, initZ] = gridToWorld(cameraPosRef.current.row, cameraPosRef.current.col, map.rows, map.cols);
  const targetRef = useRef(new THREE.Vector3(initX, 0, initZ));
  const snappedToHeroRef = useRef(false);
  const reticleRef = useRef<THREE.Mesh>(null);

  useFrame((_state, delta) => {
    const me = myPeerId ? worldRef.current.players.get(myPeerId) : undefined;
    const focusRow = me ? me.renderRow : cameraPosRef.current.row;
    const focusCol = me ? me.renderCol : cameraPosRef.current.col;
    const [tx, tz] = gridToWorld(focusRow, focusCol, map.rows, map.cols);

    if (me && !snappedToHeroRef.current) {
      // Instant snap to hero's real spawn on the very first snapshot (zero center-to-base swoop!)
      targetRef.current.set(tx, 0, tz);
      snappedToHeroRef.current = true;
    } else {
      const k = 1 - Math.exp(-11.0 * Math.min(delta, 0.05));
      targetRef.current.x += (tx - targetRef.current.x) * k;
      targetRef.current.z += (tz - targetRef.current.z) * k;
    }

    const zoom = Math.max(0.75, Math.min(1.85, zoomRef.current));
    camera.position.set(targetRef.current.x - 4.4 * zoom, 14.0 * zoom, targetRef.current.z + 11.8 * zoom);
    camera.lookAt(targetRef.current.x + 0.5, 0.2, targetRef.current.z);

    if (reticleRef.current && aimPointRef.current.active) {
      const [ax, az] = gridToWorld(aimPointRef.current.row, aimPointRef.current.col, map.rows, map.cols);
      reticleRef.current.position.set(ax, 0.1, az);
      reticleRef.current.visible = true;
    }
  });

  const handleMove = (e: ThreeEvent<PointerEvent>) => {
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
          handleMove(e);
          if (e.button === 0) onPointerFireChange(true);
        }}
        onPointerUp={() => onPointerFireChange(false)}
        onPointerLeave={() => onPointerFireChange(false)}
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
  const zoomRef = useRef(1.22);
  const wrapRef = useRef<HTMLDivElement>(null);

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

  return (
    <PvPWebGLErrorBoundary onFallback={props.onWebGLFailed}>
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
          <Canvas
            shadows={false}
            dpr={CANVAS_DPR}
            gl={CANVAS_GL_CONFIG}
            camera={{ fov: 44, near: 0.5, far: 160, position: [0, 16, 14] }}
            onCreated={({ gl }) => {
              gl.domElement.addEventListener('webglcontextlost', (ev) => {
                ev.preventDefault();
                setTimeout(() => props.onWebGLFailed(), 1800);
              });
            }}
          >
            <color attach="background" args={['#040610']} />
            <fog attach="fog" args={['#090f24', 32, 92]} />
            <ambientLight intensity={1.35} />
            <hemisphereLight args={['#fde68a', '#1e1b4b', 0.85]} />
            <directionalLight position={[18, 28, 16]} intensity={1.9} color="#fef3c7" />
            <directionalLight position={[-18, 14, -16]} intensity={0.95} color="#38bdf8" />

            <PvPArchitecture3D map={props.map} />
            <CitadelCores3D map={props.map} worldRef={props.worldRef} />
            <AltarsAndBuffs3D map={props.map} worldRef={props.worldRef} onAltarInteract={props.onAltarInteract} />
            <DynamicEntitiesLayer3D map={props.map} worldRef={props.worldRef} myPeerId={props.myPeerId} />
            <PooledProjectiles3D map={props.map} worldRef={props.worldRef} />
            <PvPCameraAndAim3D
              map={props.map}
              worldRef={props.worldRef}
              myPeerId={props.myPeerId}
              cameraPosRef={props.cameraPosRef}
              aimPointRef={props.aimPointRef}
              zoomRef={zoomRef}
              onPointerFireChange={props.onPointerFireChange}
            />
          </Canvas>
        </div>
      </div>
    </PvPWebGLErrorBoundary>
  );
}
