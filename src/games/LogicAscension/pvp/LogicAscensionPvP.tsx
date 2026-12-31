/**
 * LogicAscensionPvP — Single-Screen Shared-Arena Team PvP Orchestrator ("Guerra da Ascensão")
 * World NEVER stops when solving math runes/altars!
 * Supports 3v3 / 5v5 (with fill-in Bots) up to Classroom 15v15 (30 players) in 3D or HD 2D.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { loadLocalPassport, submitArcadeScore } from '../../_shared/arcadeClient';
import { soundEngine } from '../soundEngine';
import { formatPower } from '../utils';
import type { AimPoint, Direction, PlayerPos } from '../types';
import { LiveMathChannelHUD } from './LiveMathChannelHUD';
import { PvPArenaCanvas2D } from './PvPArenaCanvas2D';
import { PvPArenaScene3D } from './PvPArenaScene3D';
import {
  cycleGraphicsPreference,
  GRAPHICS_PRESETS,
  type GraphicsPreference,
  loadGraphicsPreference,
  resolveGraphicsTier,
  saveGraphicsPreference,
} from '../scene3d/core/graphicsQuality';
import { AscensionPvPClient, createPvPRoom, quickPlayPvP, resolvePvPRoom } from './pvpClient';
import { PvPLobbyModal } from './PvPLobbyModal';
import { PvPMinimap } from './PvPMinimap';
import { PvPScoreboardModal } from './PvPScoreboardModal';
import {
  applyCompactSnapshot,
  createInitialPvPWorld,
  PVP_FLAG_ALIVE,
  PVP_FLAG_AURA,
  PVP_FLAG_CURSE,
  PVP_FLAG_SACRIFICE,
  type ActiveMathChannel,
  type PvPFeedItem,
  type PvPLoadingStatusPayload,
  type PvPMatchOverPayload,
  type PvPPreset,
  type PvPRoomSummary,
  type PvPRosterMember,
  type PvPStaticMap,
  type PvPTeam,
} from './pvpTypes';

interface LogicAscensionPvPProps {
  initialJoinCode?: string | null;
  onExitToMenu: () => void;
}

let feedSeq = 1;

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export function LogicAscensionPvP({ initialJoinCode, onExitToMenu }: LogicAscensionPvPProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const clientRef = useRef<AscensionPvPClient | null>(null);
  const worldRef = useRef(createInitialPvPWorld());
  const cameraPosRef = useRef<PlayerPos>({ row: 12, col: 2 });
  const aimPointRef = useRef<AimPoint>({ row: 12, col: 21, active: false });
  const keysDownRef = useRef<Set<Direction>>(new Set());
  const pointerFiringRef = useRef(false);
  const pendingDashRef = useRef(false);
  const pendingNovaRef = useRef(false);
  const autoTouchCooldownUntilRef = useRef<number>(0);

  const [nickname, setNickname] = useState<string>(() => loadLocalPassport()?.nickname || 'Arqueiro');
  const [phase, setPhase] = useState<'lobby' | 'loading' | 'playing' | 'ended'>('lobby');
  const [loadingStatus, setLoadingStatus] = useState<PvPLoadingStatusPayload | null>(null);
  const localSceneReadyRef = useRef(false);
  const phaseRef = useRef<'lobby' | 'loading' | 'playing' | 'ended'>('lobby');
  phaseRef.current = phase;
  const [renderMode, setRenderMode] = useState<'3d' | '2d'>('3d');
  const [graphicsPref, setGraphicsPref] = useState<GraphicsPreference>(() => loadGraphicsPreference());
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [isMuted, setIsMuted] = useState(() => soundEngine.isMuted());

  const [room, setRoom] = useState<PvPRoomSummary | null>(null);
  const [roster, setRoster] = useState<PvPRosterMember[]>([]);
  const [staticMap, setStaticMap] = useState<PvPStaticMap | null>(null);
  const [myPeerId, setMyPeerId] = useState<string | null>(null);
  const [myTeam, setMyTeam] = useState<PvPTeam>(0);
  const [isHost, setIsHost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Live HUD state (throttled ~5 Hz from worldRef for crisp zero-jank UI!)
  const [hudState, setHudState] = useState({
    remSec: 240,
    scores: [300, 300] as [number, number],
    cores: [
      [1200, true],
      [1200, true],
    ] as [[number, boolean], [number, boolean]],
    myPower: 10,
    myQuiver: 12,
    myNova: 0,
    myAlive: true,
    myRespawn: 0,
    myAura: false,
    myCurse: false,
    mySacrifice: false,
  });

  const [activeChannel, setActiveChannel] = useState<ActiveMathChannel | null>(null);
  const activeChannelRef = useRef<ActiveMathChannel | null>(null);
  activeChannelRef.current = activeChannel;

  const [feed, setFeed] = useState<PvPFeedItem[]>([]);
  const [toast, setToast] = useState<{ msg: string; color: string } | null>(null);
  const [matchOver, setMatchOver] = useState<PvPMatchOverPayload | null>(null);

  const pushFeed = useCallback((msg: string, color: string = '#cbd5e1') => {
    const item: PvPFeedItem = { id: ++feedSeq, msg, color, ts: Date.now() };
    setFeed((prev) => [item, ...prev].slice(0, 5));
  }, []);

  const showToast = useCallback((msg: string, color: string = '#fde047') => {
    setToast({ msg, color });
    setTimeout(() => {
      setToast((cur) => (cur?.msg === msg ? null : cur));
    }, 2600);
  }, []);

  // Fullscreen sync
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else el.requestFullscreen?.().catch(() => {});
  }, []);

  // Cleanup WebSocket on unmount
  useEffect(() => {
    return () => {
      clientRef.current?.disconnect();
      soundEngine.setMusicIntensity('menu');
    };
  }, []);

  // ── WebSocket Message Dispatcher ──────────────────────────────────────────
  const handleServerMessage = useCallback(
    (msg: Record<string, unknown>) => {
      const t = String(msg.t ?? '');

      if (t === 'welcome') {
        const pid = String(msg.peerId ?? '');
        const teamVal = (Number(msg.team ?? 0) === 1 ? 1 : 0) as PvPTeam;
        setMyPeerId(pid);
        setMyTeam(teamVal);
        cameraPosRef.current = { row: 12, col: teamVal === 0 ? 2 : 40 };
        setIsHost(Boolean(msg.isHost));
        if (msg.map) setStaticMap(msg.map as PvPStaticMap);
        if (msg.room) {
          const r = msg.room as PvPRoomSummary;
          setRoom(r);
          if (r.preset === 'classroom_15v15') {
            setRenderMode('2d');
          }
          if (r.state === 'loading') {
            localSceneReadyRef.current = false;
            if (msg.loading) setLoadingStatus(msg.loading as PvPLoadingStatusPayload);
            setPhase('loading');
          } else if (r.state === 'playing') {
            setPhase('playing');
            soundEngine.setMusicIntensity('combat');
          }
        }
        return;
      }

      if (t === 'lobby') {
        if (msg.room) setRoom(msg.room as PvPRoomSummary);
        if (Array.isArray(msg.roster)) setRoster(msg.roster as PvPRosterMember[]);
        setIsHost((prev) => (msg.hostPeerId ? String(msg.hostPeerId) === clientRef.current?.peerId : prev));
        return;
      }

      if (t === 'match_loading') {
        worldRef.current = createInitialPvPWorld();
        pointerFiringRef.current = false;
        pendingDashRef.current = false;
        pendingNovaRef.current = false;
        setMatchOver(null);
        setActiveChannel(null);
        setFeed([]);
        if (msg.room) setRoom(msg.room as PvPRoomSummary);
        if (msg.loading) setLoadingStatus(msg.loading as PvPLoadingStatusPayload);
        // On rematch the arena canvas is already mounted and ready; on fresh start from lobby it will mount now
        const wasInLobby = phaseRef.current === 'lobby';
        if (wasInLobby) {
          localSceneReadyRef.current = false;
        }
        setPhase('loading');
        requestAnimationFrame(() => {
          wrapperRef.current?.scrollIntoView({ behavior: 'auto', block: 'center' });
        });
        if (!wasInLobby && localSceneReadyRef.current) {
          clientRef.current?.sendSceneReady();
        }
        return;
      }

      if (t === 'loading_status') {
        if (msg.room) setRoom(msg.room as PvPRoomSummary);
        setLoadingStatus(msg as unknown as PvPLoadingStatusPayload);
        return;
      }

      if (t === 'match_start') {
        if (phaseRef.current !== 'loading') {
          worldRef.current = createInitialPvPWorld();
        }
        pointerFiringRef.current = false;
        pendingDashRef.current = false;
        pendingNovaRef.current = false;
        setMatchOver(null);
        setActiveChannel(null);
        setLoadingStatus(null);
        setPhase('playing');
        setFeed([]);
        soundEngine.playRoomReveal();
        soundEngine.setMusicIntensity('combat');
        (document.activeElement as HTMLElement | null)?.blur?.();
        requestAnimationFrame(() => {
          wrapperRef.current?.focus({ preventScroll: true });
          wrapperRef.current?.scrollIntoView({ behavior: 'auto', block: 'nearest' });
        });
        pushFeed('⚔️ TODOS PRONTOS! GUERRA DA ASCENSÃO INICIADA — Bots e jogadores liberados juntos!', '#fde047');
        return;
      }

      if (t === 'snap') {
        applyCompactSnapshot(worldRef.current, msg, performance.now());
        return;
      }

      if (t === 'ev') {
        const ev = String(msg.ev ?? '');
        if (ev === 'math_open') {
          soundEngine.playCombatStart(msg.altarKind === 'oracle');
          setActiveChannel({
            qid: String(msg.qid),
            altarId: String(msg.altarId),
            altarKind: (msg.altarKind as 'rune' | 'sacrifice' | 'oracle') ?? 'rune',
            tier: Number(msg.tier ?? 1),
            lensTitle: String(msg.lensTitle ?? ''),
            expression: String(msg.expression ?? ''),
            hint: String(msg.hint ?? ''),
            choices: Array.isArray(msg.choices) ? (msg.choices as string[]) : [],
            contested: Boolean(msg.contested),
            anchored: Boolean(msg.anchored),
            openedAtMs: performance.now(),
            timeoutMs: Number(msg.timeoutMs ?? 18_000),
          });
        } else if (ev === 'math_contested') {
          soundEngine.playHexWarning();
          setActiveChannel((cur) =>
            cur && cur.altarId === String(msg.altarId)
              ? { ...cur, contested: true, rivalName: String(msg.rival ?? '') }
              : cur,
          );
        } else if (ev === 'math_result') {
          setActiveChannel(null);
          const ok = Boolean(msg.ok);
          if (ok) {
            soundEngine.playMathEureka(2);
            showToast(String(msg.msg ?? '✅ Acertou!'), '#4ade80');
          } else {
            soundEngine.playMathError();
            showToast(String(msg.msg ?? '❌ Resposta incorreta!'), '#f87171');
          }
        } else if (ev === 'math_stolen') {
          setActiveChannel(null);
          soundEngine.playHeroHit();
          showToast(String(msg.msg ?? '⚡ Altar roubado pelo rival!'), '#fb923c');
        } else if (ev === 'math_closed') {
          setActiveChannel(null);
        } else if (ev === 'oracle_event') {
          soundEngine.playBossSpawn();
          pushFeed(String(msg.msg ?? '👑 Evento do Oráculo!'), '#fde047');
          showToast(String(msg.msg ?? '👑 Guardião do Vazio invocado!'), '#fde047');
        } else if (ev === 'feed') {
          pushFeed(String(msg.msg ?? ''), String(msg.color ?? '#cbd5e1'));
        } else if (ev === 'ping') {
          soundEngine.playHexWarning();
          pushFeed(String(msg.msg ?? ''), '#38bdf8');
        } else if (ev === 'toast') {
          showToast(String(msg.msg ?? ''), String(msg.color ?? '#fde047'));
        }
        return;
      }

      if (t === 'match_over') {
        const res = msg as unknown as PvPMatchOverPayload;
        keysDownRef.current.clear();
        pointerFiringRef.current = false;
        setActiveChannel(null);
        setMatchOver(res);
        setPhase('ended');
        soundEngine.setMusicIntensity('menu');
        soundEngine.playVictoryFanfare();

        // Persist player's PvP score to SQLite / Turso asynchronously
        const myRow = res.scoreboard.find((r) => r.id === clientRef.current?.peerId);
        if (myRow) {
          void submitArcadeScore('logic-ascension', {
            mode: 'pvp',
            seed: room?.short_code ?? 'pvp-arena',
            score: Math.max(1, myRow.power),
            waveOrFloor: 1,
            mathCorrect: myRow.mathCorrect,
            mathTotal: myRow.mathTotal,
            bestStreak: myRow.kills,
            durationMs: res.durationMs,
            nickname: myRow.nick,
            classroomCode: loadLocalPassport()?.classroomCode,
            meta: {
              kills: myRow.kills,
              deaths: myRow.deaths,
              assists: myRow.assists,
              coreDamage: myRow.coreDamage,
              won: res.winnerTeam === myRow.team,
            },
          });
        }
      }
    },
    [pushFeed, room?.short_code, showToast],
  );

  const connectToRoom = useCallback(
    (summary: PvPRoomSummary) => {
      clientRef.current?.disconnect();
      const client = new AscensionPvPClient(handleServerMessage, (st, detail) => {
        if (st === 'error' || st === 'closed') {
          setError(detail ?? 'Conexão encerrada.');
        }
      });
      clientRef.current = client;
      setRoom(summary);
      setError(null);
      client.connect(summary.room_id, nickname.trim() || 'Arqueiro', 'auto');
    },
    [handleServerMessage, nickname],
  );

  const handleCreateRoom = async (opts: {
    preset: PvPPreset;
    fillBots: boolean;
    isPrivate: boolean;
    durationSec: number;
  }) => {
    setBusy(true);
    setError(null);
    try {
      const created = await createPvPRoom({
        hostNickname: nickname.trim() || 'Arqueiro',
        preset: opts.preset,
        fillBots: opts.fillBots,
        isPrivate: opts.isPrivate,
        durationSec: opts.durationSec,
      });
      connectToRoom(created);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Servidor PvP indisponível.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickPlay = useCallback(
    async (opts: { fillBots: boolean; preset?: PvPPreset }) => {
      setBusy(true);
      setError(null);
      try {
        const matched = await quickPlayPvP({
          nickname: nickname.trim() || 'Arqueiro',
          fillBots: opts.fillBots,
          preset: opts.preset ?? '5v5',
        });
        worldRef.current = createInitialPvPWorld();
        setMatchOver(null);
        setActiveChannel(null);
        setLoadingStatus(null);
        setPhase(matched.state === 'playing' ? 'playing' : 'lobby');
        connectToRoom(matched);
        if (matched.action === 'joined_live') {
          showToast('⚡ Entrando na arena ao vivo substituindo um Bot!', '#4ade80');
        } else if (matched.action === 'joined_lobby') {
          showToast(`⚡ Arena encontrada (${matched.short_code})!`, '#38bdf8');
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Servidor de Partida Rápida indisponível.');
      } finally {
        setBusy(false);
      }
    },
    [connectToRoom, nickname, showToast],
  );

  const handleJoinRoom = useCallback(
    async (shortCode: string) => {
      setBusy(true);
      setError(null);
      try {
        const resolved = await resolvePvPRoom(shortCode);
        connectToRoom(resolved);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Sala não encontrada.');
      } finally {
        setBusy(false);
      }
    },
    [connectToRoom],
  );

  // Auto-join deep-link `?pvp=HEISS-XXXX` if provided
  useEffect(() => {
    if (initialJoinCode && !room) {
      void handleJoinRoom(initialJoinCode);
    }
  }, [initialJoinCode, room, handleJoinRoom]);

  const flushMoveInputNow = useCallback(() => {
    const keys = keysDownRef.current;
    let mr = 0;
    let mc = 0;
    if (keys.has('UP')) mr -= 1;
    if (keys.has('DOWN')) mr += 1;
    if (keys.has('LEFT')) mc -= 1;
    if (keys.has('RIGHT')) mc += 1;
    const len = Math.hypot(mr, mc);
    if (len > 1) {
      mr /= len;
      mc /= len;
    }
    clientRef.current?.sendInput({
      mr,
      mc,
      ar: aimPointRef.current.row,
      ac: aimPointRef.current.col,
      fire: pointerFiringRef.current && !activeChannelRef.current,
      dash: pendingDashRef.current,
      nova: pendingNovaRef.current,
    });
    pendingDashRef.current = false;
    pendingNovaRef.current = false;
  }, []);

  // ── Keyboard Controls (Physical e.code WASD/Arrows + Instant Flush — Zero Stuck Keys!) ──
  useEffect(() => {
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return Boolean(
        el &&
          (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable),
      );
    };
    const toDir = (e: KeyboardEvent): Direction | null => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          return 'UP';
        case 'KeyS':
        case 'ArrowDown':
          return 'DOWN';
        case 'KeyA':
        case 'ArrowLeft':
          return 'LEFT';
        case 'KeyD':
        case 'ArrowRight':
          return 'RIGHT';
        default:
          return null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const d = toDir(e);
      if (d) {
        if (phase === 'playing') e.preventDefault();
        const had = keysDownRef.current.has(d);
        keysDownRef.current.add(d);
        if (phase === 'playing' && !had) flushMoveInputNow();
        return;
      }
      if (phase !== 'playing') return;

      if (e.code === 'KeyF') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (e.key === 'Shift') {
        e.preventDefault();
        pendingDashRef.current = true;
        autoTouchCooldownUntilRef.current = performance.now() + 1800;
        soundEngine.playDash();
        flushMoveInputNow();
        return;
      }
      if (e.code === 'KeyQ') {
        e.preventDefault();
        pendingNovaRef.current = true;
        soundEngine.playSuperNova();
        flushMoveInputNow();
        return;
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        const me = myPeerId ? worldRef.current.players.get(myPeerId) : undefined;
        if (me) {
          const near = worldRef.current.altars.find(
            (a) => a.cdSec <= 0 && Math.hypot(a.row - me.row, a.col - me.col) <= 1.6,
          );
          if (near) clientRef.current?.sendTouchAltar(near.id);
        }
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        pointerFiringRef.current = true;
        flushMoveInputNow();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        pointerFiringRef.current = false;
        if (phase === 'playing') flushMoveInputNow();
        return;
      }
      const d = toDir(e);
      if (d) {
        const had = keysDownRef.current.delete(d);
        if (phase === 'playing' && had) flushMoveInputNow();
      }
    };

    const clearHeld = () => {
      const hadAny = keysDownRef.current.size > 0 || pointerFiringRef.current;
      keysDownRef.current.clear();
      pointerFiringRef.current = false;
      if (phase === 'playing' && hadAny) flushMoveInputNow();
    };

    const onVisChange = () => {
      if (document.hidden) clearHeld();
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp, { capture: true });
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('keyup', onKeyUp, { capture: true });
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [phase, myPeerId, toggleFullscreen, flushMoveInputNow]);

  // ── 15 Hz Input Loop + Auto-Touch Nearby Math Runes + HUD Sync ───────────
  useEffect(() => {
    if (phase !== 'playing') return;
    let hudTick = 0;

    const id = setInterval(() => {
      const now = performance.now();
      const world = worldRef.current;
      const me = myPeerId ? world.players.get(myPeerId) : undefined;
      if (me) {
        cameraPosRef.current = { row: me.renderRow, col: me.renderCol };
      }

      // Compute directional input
      const keys = keysDownRef.current;
      let mr = 0;
      let mc = 0;
      if (keys.has('UP')) mr -= 1;
      if (keys.has('DOWN')) mr += 1;
      if (keys.has('LEFT')) mc -= 1;
      if (keys.has('RIGHT')) mc += 1;
      const len = Math.hypot(mr, mc);
      if (len > 1) {
        mr /= len;
        mc /= len;
      }

      const fire = pointerFiringRef.current && !activeChannelRef.current;
      const dash = pendingDashRef.current;
      const nova = pendingNovaRef.current;
      pendingDashRef.current = false;
      pendingNovaRef.current = false;

      if (fire) soundEngine.playArrow(Boolean(me && me.flags & PVP_FLAG_AURA));

      clientRef.current?.sendInput({
        mr,
        mc,
        ar: aimPointRef.current.row,
        ac: aimPointRef.current.col,
        fire,
        dash,
        nova,
      });

      // Auto-touch Math Runes simply by walking onto them! (world NEVER stops!)
      if (
        me &&
        Boolean(me.flags & PVP_FLAG_ALIVE) &&
        !activeChannelRef.current &&
        now >= autoTouchCooldownUntilRef.current
      ) {
        const touched = world.altars.find(
          (a) => a.cdSec <= 0 && Math.hypot(a.row - me.row, a.col - me.col) <= 1.28,
        );
        if (touched) {
          autoTouchCooldownUntilRef.current = now + 900;
          clientRef.current?.sendTouchAltar(touched.id);
        }
      }

      // Sync React HUD at ~5 Hz (every 3rd input tick) so React overhead stays negligible
      hudTick += 1;
      if (hudTick % 3 === 0) {
        setHudState({
          remSec: world.remSec,
          scores: [world.scores[0], world.scores[1]],
          cores: [
            [world.cores[0][0], world.cores[0][1]],
            [world.cores[1][0], world.cores[1][1]],
          ],
          myPower: me?.power ?? 0,
          myQuiver: me?.quiver ?? 0,
          myNova: me?.nova ?? 0,
          myAlive: Boolean(me && me.flags & PVP_FLAG_ALIVE),
          myRespawn: me?.respawnSec ?? 0,
          myAura: Boolean(me && me.flags & PVP_FLAG_AURA),
          myCurse: Boolean(me && me.flags & PVP_FLAG_CURSE),
          mySacrifice: Boolean(me && me.flags & PVP_FLAG_SACRIFICE),
        });
      }
    }, 66);

    return () => clearInterval(id);
  }, [phase, myPeerId]);

  const handleSceneReady = useCallback(() => {
    localSceneReadyRef.current = true;
    clientRef.current?.sendSceneReady();
  }, []);

  if (phase === 'lobby') {
    return (
      <PvPLobbyModal
        nickname={nickname}
        onChangeNickname={setNickname}
        room={room}
        roster={roster}
        myPeerId={myPeerId}
        isHost={isHost}
        busy={busy}
        error={error}
        onQuickPlay={(opts) => void handleQuickPlay(opts)}
        onCreateRoom={(opts) => void handleCreateRoom(opts)}
        onJoinRoom={(code) => void handleJoinRoom(code)}
        onUpdateLobby={(cfg) => clientRef.current?.sendLobbyConfig(cfg)}
        onStartMatch={() => clientRef.current?.sendStartMatch()}
        onLeave={() => {
          clientRef.current?.disconnect();
          onExitToMenu();
        }}
      />
    );
  }

  return (
    <div
      ref={wrapperRef}
      tabIndex={-1}
      style={{
        outline: 'none',
        position: 'relative',
        width: '100%',
        height: isFullscreen ? '100vh' : 'min(82vh, 760px)',
        minHeight: 580,
        display: 'flex',
        flexDirection: 'column',
        background: '#040610',
        color: '#f8fafc',
        fontFamily: "'Inter', system-ui, sans-serif",
        userSelect: 'none',
        overflow: 'hidden',
      }}
    >
      {/* Top PvP War Header Bar (Single Screen — Solar vs Obsidian!) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          padding: '8px 14px',
          background: 'rgba(6, 10, 24, 0.94)',
          borderBottom: '1px solid rgba(56, 189, 248, 0.35)',
          flexWrap: 'wrap',
          zIndex: 30,
        }}
      >
        {/* Solar Score & Core */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: 10, fontWeight: 900, color: '#38bdf8', letterSpacing: '0.12em' }}>
              ☀️ SOLAR {myTeam === 0 ? '(SEU TIME)' : ''}
            </div>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#e0f2fe' }}>
              ⚡ {formatPower(hudState.scores[0])}{' '}
              <span style={{ fontSize: 11, color: hudState.cores[0][1] ? '#fde047' : '#7dd3fc' }}>
                · Núcleo {hudState.cores[0][0]} {hudState.cores[0][1] ? '🛡️' : '💥'}
              </span>
            </div>
          </div>
        </div>

        {/* Center Match Clock + Room Code */}
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: 22,
              fontWeight: 900,
              color: hudState.remSec <= 60 ? '#fb7185' : '#fde047',
              lineHeight: 1,
            }}
          >
            ⏱ {formatClock(hudState.remSec)}
          </div>
          <div style={{ fontSize: 9, fontWeight: 800, color: hudState.remSec <= 60 ? '#fda4af' : '#94a3b8', marginTop: 2 }}>
            {hudState.remSec <= 60 ? '🔥 ASCENSÃO FINAL — ESCUDOS CAÍRAM!' : 'GUERRA DA ASCENSÃO · MUNDO AO VIVO'}
          </div>
        </div>

        {/* Obsidian Score & Core */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10, fontWeight: 900, color: '#c084fc', letterSpacing: '0.12em' }}>
              {myTeam === 1 ? '(SEU TIME) ' : ''}OBSIDIANA 🔮
            </div>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#f3e8ff' }}>
              <span style={{ fontSize: 11, color: hudState.cores[1][1] ? '#fde047' : '#d8b4fe' }}>
                {hudState.cores[1][1] ? '🛡️' : '💥'} Núcleo {hudState.cores[1][0]} ·{' '}
              </span>
              ⚡ {formatPower(hudState.scores[1])}
            </div>
          </div>
        </div>

        {/* Utility Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {room && (
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}${window.location.pathname}?pvp=${encodeURIComponent(room.short_code)}`;
                navigator.clipboard?.writeText(url).catch(() => {});
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1800);
              }}
              style={{
                background: 'rgba(251,191,36,0.16)',
                border: '1px solid rgba(251,191,36,0.5)',
                color: '#fde68a',
                borderRadius: 7,
                padding: '5px 8px',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {copiedCode ? '✅ Link!' : `🔗 ${room.short_code}`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setRenderMode((m) => (m === '3d' ? '2d' : '3d'))}
            style={{
              background: 'rgba(56,189,248,0.14)',
              border: '1px solid rgba(56,189,248,0.45)',
              color: '#7dd3fc',
              borderRadius: 7,
              padding: '5px 8px',
              fontSize: 10,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {renderMode === '3d' ? '🧊 3D' : '🗺️ 2D'}
          </button>
          {renderMode === '3d' && (() => {
            const p = GRAPHICS_PRESETS[resolveGraphicsTier(graphicsPref)];
            return (
              <button
                type="button"
                onClick={() => {
                  const next = cycleGraphicsPreference(graphicsPref);
                  setGraphicsPref(next);
                  saveGraphicsPreference(next);
                }}
                title="Qualidade Gráfica UE5 (Auto → Épico → Alto → Médio → Baixo)"
                style={{
                  background: `${p.badgeColor}20`,
                  border: `1px solid ${p.badgeColor}77`,
                  color: p.badgeColor,
                  borderRadius: 7,
                  padding: '5px 8px',
                  fontSize: 10,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✨ {graphicsPref === 'auto' ? p.shortLabel : p.shortLabel}
              </button>
            );
          })()}
          <button
            type="button"
            onClick={toggleFullscreen}
            style={{
              background: 'rgba(148,163,184,0.15)',
              border: '1px solid #475569',
              color: '#e2e8f0',
              borderRadius: 7,
              padding: '5px 8px',
              fontSize: 10,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {isFullscreen ? '🗗' : '⛶'}
          </button>
          <button
            type="button"
            onClick={() => setIsMuted(soundEngine.toggleMuted())}
            style={{
              background: 'rgba(148,163,184,0.15)',
              border: '1px solid #475569',
              color: '#e2e8f0',
              borderRadius: 7,
              padding: '5px 8px',
              fontSize: 10,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {isMuted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            onClick={() => {
              clientRef.current?.disconnect();
              soundEngine.setMusicIntensity('menu');
              onExitToMenu();
            }}
            style={{
              background: 'rgba(239,68,68,0.18)',
              border: '1px solid rgba(248,113,113,0.5)',
              color: '#fecaca',
              borderRadius: 7,
              padding: '5px 8px',
              fontSize: 10,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Sair
          </button>
        </div>
      </div>

      {/* Main Single-Screen Shared Arena Viewport */}
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {staticMap && (
          renderMode === '3d' ? (
            <PvPArenaScene3D
              map={staticMap}
              worldRef={worldRef}
              myPeerId={myPeerId}
              cameraPosRef={cameraPosRef}
              aimPointRef={aimPointRef}
              graphicsPref={graphicsPref}
              onPointerFireChange={(f) => {
                pointerFiringRef.current = phaseRef.current === 'playing' ? f : false;
              }}
              onAltarInteract={(aid) => {
                if (phaseRef.current === 'playing') clientRef.current?.sendTouchAltar(aid);
              }}
              onSceneReady={handleSceneReady}
              onWebGLFailed={() => setRenderMode('2d')}
            />
          ) : (
            <PvPArenaCanvas2D
              map={staticMap}
              worldRef={worldRef}
              myPeerId={myPeerId}
              cameraPosRef={cameraPosRef}
              aimPointRef={aimPointRef}
              onPointerFireChange={(f) => {
                pointerFiringRef.current = phaseRef.current === 'playing' ? f : false;
              }}
              onAltarInteract={(aid) => {
                if (phaseRef.current === 'playing') clientRef.current?.sendTouchAltar(aid);
              }}
              onSceneReady={handleSceneReady}
            />
          )
        )}

        {/* League-of-Legends-Style Synchronized Loading Barrier (Bots & Clock Frozen Until Slowest PC Loads!) */}
        {phase === 'loading' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 45,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 18,
              background: 'rgba(4, 7, 18, 0.78)',
              backdropFilter: 'blur(7px)',
            }}
          >
            <div
              style={{
                width: 'min(680px, 100%)',
                background: 'linear-gradient(160deg, rgba(12, 18, 38, 0.96), rgba(7, 10, 24, 0.96))',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                borderRadius: 16,
                padding: '20px 22px',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65)',
              }}
            >
              <div style={{ textAlign: 'center', marginBottom: 14 }}>
                {loadingStatus && loadingStatus.countdownSec > 0 ? (
                  <>
                    <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: '0.14em', color: '#4ade80' }}>
                      ✅ TODOS OS JOGADORES CARREGARAM O MAPA!
                    </div>
                    <div style={{ fontSize: 34, fontWeight: 950, color: '#fde047', marginTop: 4, lineHeight: 1.1 }}>
                      ⚔️ BATALHA EM {Math.max(1, Math.ceil(loadingStatus.countdownSec))}…
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: '0.14em', color: '#38bdf8' }}>
                      ⏳ CARREGAMENTO SINCRONIZADO · ESTILO ARENA
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: '#f8fafc', marginTop: 4 }}>
                      Aguardando todos os jogadores carregarem o mapa…
                    </div>
                    <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                      Bots, monstros e cronômetro ficam <strong style={{ color: '#fde047' }}>100% congelados</strong> até o computador mais lento ficar pronto.
                    </div>
                  </>
                )}
              </div>

              {/* Mirrored Solar vs Obsidian Loading Roster */}
              {loadingStatus && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 12,
                    marginBottom: 14,
                  }}
                >
                  {([0, 1] as const).map((teamIdx) => {
                    const accent = teamIdx === 0 ? '#38bdf8' : '#c084fc';
                    const members = loadingStatus.players.filter((p) => p.team === teamIdx);
                    return (
                      <div
                        key={teamIdx}
                        style={{
                          background: 'rgba(15, 23, 42, 0.72)',
                          border: `1px solid ${accent}44`,
                          borderRadius: 12,
                          padding: 10,
                        }}
                      >
                        <div style={{ fontSize: 11, fontWeight: 900, color: accent, letterSpacing: '0.08em', marginBottom: 8 }}>
                          {teamIdx === 0 ? '☀️ TIME SOLAR' : '🔮 TIME OBSIDIANA'}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {members.map((m) => {
                            const isMe = m.id === myPeerId;
                            return (
                              <div
                                key={m.id}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: 8,
                                  padding: '5px 8px',
                                  borderRadius: 8,
                                  background: isMe ? 'rgba(34, 197, 94, 0.14)' : 'rgba(2, 6, 23, 0.55)',
                                  border: isMe ? '1px solid rgba(74, 222, 128, 0.45)' : '1px solid rgba(148, 163, 184, 0.14)',
                                  fontSize: 12,
                                }}
                              >
                                <span style={{ fontWeight: isMe ? 900 : 700, color: isMe ? '#86efac' : '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {m.nick} {isMe ? '(Você)' : ''}
                                </span>
                                {m.isBot ? (
                                  <span style={{ fontSize: 10, fontWeight: 800, color: '#94a3b8', whiteSpace: 'nowrap' }}>
                                    🤖 Em espera
                                  </span>
                                ) : m.loaded ? (
                                  <span style={{ fontSize: 10.5, fontWeight: 900, color: '#4ade80', whiteSpace: 'nowrap' }}>
                                    ✅ 100% Pronto
                                  </span>
                                ) : (
                                  <span style={{ fontSize: 10.5, fontWeight: 900, color: '#fbbf24', whiteSpace: 'nowrap' }}>
                                    ⏳ Carregando…
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Synchronized Loading Progress Bar */}
              {loadingStatus && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 800, color: '#cbd5e1', marginBottom: 6 }}>
                    <span>
                      Jogadores prontos: <strong style={{ color: '#4ade80' }}>{loadingStatus.loadedHumans} / {loadingStatus.totalHumans}</strong>
                    </span>
                    <span style={{ color: '#94a3b8' }}>
                      {loadingStatus.countdownSec > 0
                        ? 'Sincronizando início…'
                        : `Espera máx.: ${Math.ceil(loadingStatus.timeoutRemSec)}s`}
                    </span>
                  </div>
                  <div style={{ height: 8, borderRadius: 99, background: 'rgba(30, 41, 59, 0.9)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${loadingStatus.totalHumans > 0 ? Math.round((loadingStatus.loadedHumans / loadingStatus.totalHumans) * 100) : 100}%`,
                        background: loadingStatus.allLoaded
                          ? 'linear-gradient(90deg, #22c55e, #fde047)'
                          : 'linear-gradient(90deg, #38bdf8, #818cf8)',
                        transition: 'width 240ms ease',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Top-Left Live Status Pills + Kill/Event Feed */}
        <div
          style={{
            position: 'absolute',
            left: 12,
            top: 12,
            zIndex: 25,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxWidth: 340,
            pointerEvents: 'none',
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span
              style={{
                background: 'rgba(4,8,20,0.88)',
                border: '1px solid #4ade80',
                color: '#4ade80',
                padding: '4px 10px',
                borderRadius: 99,
                fontSize: 13,
                fontWeight: 900,
              }}
            >
              ⚡ {formatPower(hudState.myPower)}
            </span>
            <span
              style={{
                background: hudState.myAura ? 'rgba(250,204,21,0.28)' : 'rgba(4,8,20,0.88)',
                border: `1px solid ${hudState.myAura ? '#fde047' : '#38bdf8'}`,
                color: hudState.myAura ? '#fde047' : '#7dd3fc',
                padding: '4px 10px',
                borderRadius: 99,
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              {hudState.myAura ? '🌟 SUPER FLECHAS ∞' : `🏹 ${hudState.myQuiver}/12`}
            </span>
            {hudState.myNova > 0 && (
              <span
                style={{
                  background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                  color: '#020617',
                  padding: '4px 10px',
                  borderRadius: 99,
                  fontSize: 11,
                  fontWeight: 900,
                }}
              >
                ☄️ Nova [Q] ×{hudState.myNova}
              </span>
            )}
            {hudState.mySacrifice && (
              <span style={{ background: '#9f1239', color: '#ffe4e6', padding: '4px 10px', borderRadius: 99, fontSize: 11, fontWeight: 900 }}>
                💀 SACRIFÍCIO ATIVO!
              </span>
            )}
            {hudState.myCurse && (
              <span style={{ background: 'rgba(239,68,68,0.28)', border: '1px solid #ef4444', color: '#fecaca', padding: '4px 8px', borderRadius: 99, fontSize: 11, fontWeight: 800 }}>
                ⚠️ Maldição ×0.85
              </span>
            )}
          </div>

          {/* Live Kill / Event Feed */}
          {feed.map((f) => (
            <div
              key={f.id}
              style={{
                background: 'rgba(4, 8, 22, 0.78)',
                borderLeft: `3px solid ${f.color}`,
                padding: '4px 9px',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                color: '#f1f5f9',
              }}
            >
              {f.msg}
            </div>
          ))}
        </div>

        {/* Top-Right Tactical Minimap */}
        <PvPMinimap map={staticMap} worldRef={worldRef} myPeerId={myPeerId} />

        {/* Center Floating Toast Feedback */}
        {toast && (
          <div
            style={{
              position: 'absolute',
              top: 14,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 40,
              background: 'rgba(4, 8, 22, 0.92)',
              border: `1.5px solid ${toast.color}`,
              color: toast.color,
              borderRadius: 99,
              padding: '6px 16px',
              fontSize: 13,
              fontWeight: 900,
              pointerEvents: 'none',
            }}
          >
            {toast.msg}
          </div>
        )}

        {/* Respawn Banner (never freezes world — watch the live fight for 5s!) */}
        {!hudState.myAlive && phase === 'playing' && (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '44%',
              transform: 'translate(-50%, -50%)',
              zIndex: 32,
              background: 'rgba(15, 23, 42, 0.9)',
              border: '2px solid #f87171',
              borderRadius: 14,
              padding: '14px 24px',
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 900, color: '#fca5a5' }}>💀 ABATIDO NA ARENA</div>
            <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 4 }}>
              Renascendo na base em <strong style={{ color: '#fde047' }}>{hudState.myRespawn.toFixed(1)}s</strong>...
            </div>
          </div>
        )}

        {/* Quick Team Tactical Ping Strip + Controls Hint (bottom-left, hidden when channel HUD covers it) */}
        {!activeChannel && (
          <div
            style={{
              position: 'absolute',
              left: 12,
              bottom: 12,
              zIndex: 25,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            {(
              [
                ['protect', '🛡️ Me protege'],
                ['center', '🟡 Centro!'],
                ['sacrifice', '💀 Sacrifício'],
                ['core', '⚔️ Núcleo!'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => clientRef.current?.sendPing(k)}
                style={{
                  background: 'rgba(4, 8, 22, 0.82)',
                  border: '1px solid rgba(148,163,184,0.35)',
                  color: '#e2e8f0',
                  borderRadius: 99,
                  padding: '4px 10px',
                  fontSize: 10,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {lbl}
              </button>
            ))}
            <span
              style={{
                background: 'rgba(4, 8, 22, 0.78)',
                borderRadius: 99,
                padding: '4px 10px',
                fontSize: 10,
                color: '#94a3b8',
                fontWeight: 700,
              }}
            >
              WASD Mover · Clique/Espaço Atirar · Shift Dash · Toque Runas / [E] Contas · [Q] Nova
            </span>
          </div>
        )}

        {/* Non-Blocking Live Math Channel HUD (World keeps running at 60fps behind it!) */}
        {activeChannel && (
          <LiveMathChannelHUD
            channel={activeChannel}
            onAnswer={(qid, idx) => clientRef.current?.sendMathAnswer(qid, idx)}
            onCancel={() => {
              autoTouchCooldownUntilRef.current = performance.now() + 1800;
              clientRef.current?.sendCancelMath();
              setActiveChannel(null);
            }}
          />
        )}
      </div>

      {/* Post-Match Scoreboard + Caderno do Oráculo */}
      {matchOver && (
        <PvPScoreboardModal
          result={matchOver}
          myPeerId={myPeerId}
          myTeam={myTeam}
          isHost={isHost}
          isQuickPlay={Boolean(room?.is_quickplay)}
          onRematch={() => clientRef.current?.sendStartMatch()}
          onNextQuickPlay={() => void handleQuickPlay({ fillBots: room?.fill_bots ?? true, preset: room?.preset ?? '5v5' })}
          onExit={() => {
            clientRef.current?.disconnect();
            onExitToMenu();
          }}
        />
      )}
    </div>
  );
}
