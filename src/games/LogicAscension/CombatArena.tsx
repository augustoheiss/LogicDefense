import {
  useState,
  useEffect,
  useRef,
  useCallback,
  CSSProperties,
} from 'react';
import { Question, snapVal } from './mathEngine';
import { formatPower } from './utils';
import { soundEngine } from './soundEngine';

export interface ChoiceOption {
  value: number;
  isCorrect: boolean;
}

interface CombatArenaProps {
  playerPower: number;
  monsterLevel: number;
  question: Question;
  choices: ChoiceOption[];
  onResult: (correct: boolean, survivedPower: number, speedBonusPct?: number) => void;
  isBoss?: boolean;
  isDesperationMode?: boolean;
  isImpossibleMode?: boolean;
  streak?: number;
  biomeAccent?: string;
  hexBonusPct?: number;
  duelTag?: string;
}

// ── Widescreen CombatArena 2.0 logical constants ─────────────────────────────
const ARENA_W = 640;
const ARENA_H = 240;
const MONSTER_MAX_HP = 5;
const TIMER_SECS = 30;
const CHARGE_SUPER_MS = 780;
const AUTO_FIRE_MS = 230;

interface ArrowEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  isSuper: boolean;
  color: string;
}

interface EnemyOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface DmgPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

function getLensPalette(lensTitle?: string): { primary: string; glow: string; tag: string } {
  const t = (lensTitle ?? '').toLowerCase();
  if (t.includes('fração') || t.includes('fracao') || t.includes('cabem') || t.includes('pizza')) {
    return { primary: '#c084fc', glow: '#a855f7', tag: 'CRISTAL DE FRAÇÃO' };
  }
  if (t.includes('japon') || t.includes('subtra') || t.includes('tempo')) {
    return { primary: '#38bdf8', glow: '#0284c7', tag: 'LÂMINA CIANO' };
  }
  if (t.includes('pemdas') || t.includes('quadrado') || t.includes('fator')) {
    return { primary: '#34d399', glow: '#059669', tag: 'RAIO ALGÉBRICO' };
  }
  return { primary: '#fbbf24', glow: '#f59e0b', tag: 'FLECHA SOLAR' };
}

function FractionLabel({ text }: { text: string }) {
  const parts = text.split('/');
  if (parts.length !== 2) {
    return <span>{text}</span>;
  }
  return (
    <span
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        lineHeight: 1.05,
        verticalAlign: 'middle',
      }}
    >
      <span style={{ fontSize: '0.82em', paddingBottom: 2 }}>{parts[0]}</span>
      <span style={{ width: '115%', height: 2, background: 'currentColor', borderRadius: 2 }} />
      <span style={{ fontSize: '0.82em', paddingTop: 2 }}>{parts[1]}</span>
    </span>
  );
}

const ARENA_STYLES = `
@keyframes ca2-enter {
  from { opacity: 0; transform: scale(0.94) translateY(10px); }
  to   { opacity: 1; transform: scale(1) translateY(0); }
}
@keyframes ca2-shake {
  0%,100% { transform: translateX(0); }
  20% { transform: translateX(-6px); }
  40% { transform: translateX(6px); }
  60% { transform: translateX(-4px); }
  80% { transform: translateX(4px); }
}
@keyframes ca2-desp {
  0%,100% { box-shadow: 0 0 28px rgba(239,68,68,0.4), inset 0 0 24px rgba(239,68,68,0.14); }
  50%     { box-shadow: 0 0 56px rgba(239,68,68,0.75), inset 0 0 42px rgba(239,68,68,0.28); }
}
`;

type BtnState = 'idle' | 'correct' | 'wrong' | 'reveal' | 'dim' | 'eliminated';

export function CombatArena({
  playerPower,
  monsterLevel,
  question,
  choices,
  onResult,
  isBoss = false,
  isDesperationMode = false,
  isImpossibleMode = false,
  streak = 0,
  biomeAccent = '#fbbf24',
  hexBonusPct = 0,
  duelTag,
}: CombatArenaProps) {
  const highRisk = isDesperationMode || isImpossibleMode;
  const lensPal = getLensPalette(question.lensTitle);

  const [timeLeft, setTimeLeft] = useState(TIMER_SECS);
  const [monsterHp, setMonsterHp] = useState(MONSTER_MAX_HP);
  const [stunned5050, setStunned5050] = useState(false);
  const [eliminatedSet, setEliminatedSet] = useState<Set<number>>(() => new Set());
  const [livePower, setLivePower] = useState(playerPower);
  const [usedSecondWind, setUsedSecondWind] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [resolved, setResolved] = useState<'none' | 'win' | 'lose'>('none');
  const [toast, setToast] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const startTimeRef = useRef<number>(performance.now());
  const resolvedRef = useRef(false);
  const livePowerRef = useRef(playerPower);
  const usedSecondWindRef = useRef(false);
  const stunnedRef = useRef(false);

  // Canvas 60fps mutable simulation state (zero React re-renders per frame!)
  const simRef = useRef({
    archerX: ARENA_W / 2,
    targetX: ARENA_W / 2,
    monsterX: ARENA_W / 2,
    monsterDir: 1,
    monsterHp: MONSTER_MAX_HP,
    monsterFlash: 0,
    playerFlash: 0,
    pointerDown: false,
    chargeStartMs: 0,
    lastAutoFireMs: 0,
    lastOrbMs: performance.now() + 900,
    hitStopUntil: 0,
    shakeFrames: 0,
    arrows: [] as ArrowEntity[],
    orbs: [] as EnemyOrb[],
    sparks: [] as Spark[],
    popups: [] as DmgPopup[],
  });

  useEffect(() => {
    soundEngine.playCombatStart(isBoss);
    soundEngine.setMusicIntensity(isBoss ? 'boss' : highRisk ? 'desperation' : 'combat');
    return () => {
      soundEngine.setMusicIntensity('explore');
    };
  }, [isBoss, highRisk]);

  // Countdown timer
  useEffect(() => {
    const id = setInterval(() => {
      if (resolvedRef.current) return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          resolvedRef.current = true;
          setResolved('lose');
          soundEngine.playMathError();
          setTimeout(() => onResult(false, livePowerRef.current, 0), 900);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [onResult]);

  // Trigger 50/50 Lifeline when Archer stuns the monster
  const triggerStun5050 = useCallback(() => {
    if (stunnedRef.current) return;
    stunnedRef.current = true;
    setStunned5050(true);
    soundEngine.playStun5050();
    setToast('⚡ ATORDOADO! 2 alternativas falsas eliminadas (50/50)!');

    const wrongIndices = choices
      .map((c, idx) => ({ idx, isCorrect: c.isCorrect }))
      .filter((x) => !x.isCorrect)
      .map((x) => x.idx);
    const toElim = new Set<number>(wrongIndices.slice(0, 2));
    setEliminatedSet(toElim);
  }, [choices]);

  // ── 60fps Widescreen Kinetic Archery Canvas Loop ───────────────────────────
  useEffect(() => {
    let rafId = 0;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const spawnSparks = (x: number, y: number, color: string, count: number) => {
      const s = simRef.current;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
        const spd = 1.6 + Math.random() * 4.2;
        s.sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 1,
          maxLife: 24 + Math.random() * 18,
          color,
          size: 2.2 + Math.random() * 3.2,
        });
      }
      if (s.sparks.length > 140) s.sparks.splice(0, s.sparks.length - 140);
    };

    const fireArrow = (isSuper: boolean) => {
      const s = simRef.current;
      s.arrows.push({
        x: s.archerX,
        y: ARENA_H - 46,
        vx: 0,
        vy: isSuper ? -12.5 : -9.2,
        isSuper,
        color: isSuper ? '#fde047' : lensPal.primary,
      });
      soundEngine.playArrow(isSuper);
    };

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== ARENA_W * dpr || canvas.height !== ARENA_H * dpr) {
        canvas.width = ARENA_W * dpr;
        canvas.height = ARENA_H * dpr;
      }

      const s = simRef.current;
      const bulletTime = highRisk ? 0.68 : 1.0;

      // Update simulation unless in hit-stop freeze frame
      if (!resolvedRef.current && now >= s.hitStopUntil) {
        s.archerX += (s.targetX - s.archerX) * 0.22;
        s.archerX = Math.max(42, Math.min(ARENA_W - 42, s.archerX));

        // Monster glide
        const mSpeed = (isBoss ? 2.5 : 2.0) * (stunnedRef.current ? 0.2 : bulletTime);
        s.monsterX += s.monsterDir * mSpeed;
        if (s.monsterX > ARENA_W - 76) {
          s.monsterX = ARENA_W - 76;
          s.monsterDir = -1;
        } else if (s.monsterX < 76) {
          s.monsterX = 76;
          s.monsterDir = 1;
        }

        // Auto-fire while holding pointer (before full super charge threshold or repeating)
        if (s.pointerDown && now - s.chargeStartMs < CHARGE_SUPER_MS && now - s.lastAutoFireMs > AUTO_FIRE_MS) {
          // Draw feedback sound once
          if (now - s.chargeStartMs > 260) {
            soundEngine.playBowDraw();
          }
          s.lastAutoFireMs = now;
        }

        // Enemy orb attack
        if (!stunnedRef.current && now - s.lastOrbMs > (isBoss ? 1450 : 1950)) {
          s.lastOrbMs = now;
          const dx = s.archerX - s.monsterX;
          const dy = ARENA_H - 36 - 48;
          const len = Math.max(1, Math.hypot(dx, dy));
          const spd = (isBoss ? 3.5 : 2.9) * bulletTime;
          s.orbs.push({
            x: s.monsterX,
            y: 56,
            vx: (dx / len) * spd,
            vy: (dy / len) * spd,
            r: isBoss ? 8 : 6.5,
          });
        }

        // Move arrows & check Monster collision
        for (let i = s.arrows.length - 1; i >= 0; i--) {
          const a = s.arrows[i];
          a.x += a.vx;
          a.y += a.vy;
          if (a.y < -20) {
            s.arrows.splice(i, 1);
            continue;
          }
          const hitRadius = isBoss ? 46 : 36;
          if (Math.abs(a.x - s.monsterX) < hitRadius && Math.abs(a.y - 48) < 28) {
            const dmg = a.isSuper ? 3 : 1;
            s.arrows.splice(i, 1);
            s.monsterFlash = 10;
            soundEngine.playMonsterHit();
            spawnSparks(a.x, a.y, a.isSuper ? '#fde047' : lensPal.primary, a.isSuper ? 22 : 10);
            if (a.isSuper) {
              s.hitStopUntil = now + 45; // Crisp 45ms AAA hit-stop!
              if (!reducedMotion) s.shakeFrames = 10;
            }
            if (!stunnedRef.current) {
              s.monsterHp = Math.max(0, s.monsterHp - dmg);
              setMonsterHp(s.monsterHp);
              s.popups.push({
                x: s.monsterX + (Math.random() - 0.5) * 24,
                y: 36,
                text: a.isSuper ? `⚡ SUPER -${dmg}!` : `-${dmg}`,
                color: a.isSuper ? '#fde047' : lensPal.primary,
                life: 36,
              });
              if (s.monsterHp <= 0) {
                triggerStun5050();
              }
            }
          }
        }

        // Move enemy orbs & check Archer dodge
        for (let i = s.orbs.length - 1; i >= 0; i--) {
          const o = s.orbs[i];
          o.x += o.vx;
          o.y += o.vy;
          if (o.y > ARENA_H + 20 || o.x < -20 || o.x > ARENA_W + 20) {
            s.orbs.splice(i, 1);
            continue;
          }
          if (Math.hypot(o.x - s.archerX, o.y - (ARENA_H - 34)) < o.r + 16) {
            s.orbs.splice(i, 1);
            s.playerFlash = 14;
            if (!reducedMotion) s.shakeFrames = 8;
            spawnSparks(s.archerX, ARENA_H - 34, '#f43f5e', 14);
          }
        }
      }

      if (s.monsterFlash > 0) s.monsterFlash--;
      if (s.playerFlash > 0) s.playerFlash--;
      if (s.shakeFrames > 0) s.shakeFrames--;

      // Update sparks & popups
      for (let i = s.sparks.length - 1; i >= 0; i--) {
        const p = s.sparks[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= 1 / p.maxLife;
        if (p.life <= 0) s.sparks.splice(i, 1);
      }
      for (let i = s.popups.length - 1; i >= 0; i--) {
        const pop = s.popups[i];
        pop.y -= 0.9;
        pop.life--;
        if (pop.life <= 0) s.popups.splice(i, 1);
      }

      // ── Render Frame ───────────────────────────────────────────────────────
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (s.shakeFrames > 0) {
        const mag = s.shakeFrames * 0.45;
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // Obsidian Citadel Sanctum Backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, ARENA_H);
      bg.addColorStop(0, highRisk ? '#1d0710' : '#080c1f');
      bg.addColorStop(0.55, '#0b1024');
      bg.addColorStop(1, '#121830');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);

      // Perspective sanctuary stone floor lines
      ctx.strokeStyle = `${biomeAccent}22`;
      ctx.lineWidth = 1;
      for (let gx = -120; gx <= ARENA_W + 120; gx += 64) {
        ctx.beginPath();
        ctx.moveTo(ARENA_W / 2 + (gx - ARENA_W / 2) * 0.45, 76);
        ctx.lineTo(gx, ARENA_H);
        ctx.stroke();
      }
      for (let gy = 90; gy < ARENA_H; gy += 36) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(ARENA_W, gy);
        ctx.stroke();
      }

      // Central sanctum glowing rune ring
      ctx.save();
      ctx.strokeStyle = stunnedRef.current ? 'rgba(56,189,248,0.35)' : `${lensPal.primary}2c`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(ARENA_W / 2, ARENA_H * 0.58, 120, 32, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Monster Guardian at Top
      ctx.save();
      ctx.translate(s.monsterX, 48 + Math.sin(now * 0.005) * 4);
      const mColor = s.monsterFlash > 0 ? '#ffffff' : isBoss ? '#ec4899' : highRisk ? '#f97316' : '#a855f7';
      const mGlow = ctx.createRadialGradient(0, 0, 6, 0, 0, isBoss ? 54 : 38);
      mGlow.addColorStop(0, `${mColor}66`);
      mGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = mGlow;
      ctx.beginPath();
      ctx.arc(0, 0, isBoss ? 54 : 38, 0, Math.PI * 2);
      ctx.fill();

      // Spinning golden ring for Boss
      if (isBoss) {
        ctx.save();
        ctx.rotate(now * 0.002);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Diamond guardian silhouette
      const sz = isBoss ? 26 : 20;
      ctx.fillStyle = s.monsterFlash > 0 ? '#ffffff' : '#1b112c';
      ctx.strokeStyle = mColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -sz);
      ctx.lineTo(sz * 1.15, 0);
      ctx.lineTo(0, sz);
      ctx.lineTo(-sz * 1.15, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing core eye
      ctx.fillStyle = stunnedRef.current ? '#38bdf8' : mColor;
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();

      // Stun stars if 50/50 unlocked
      if (stunnedRef.current) {
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('⚡ ATORDOADO (50/50)', 0, -sz - 8);
      }
      ctx.restore();

      // Enemy Orbs
      for (const o of s.orbs) {
        const og = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, o.r * 2.2);
        og.addColorStop(0, '#fff');
        og.addColorStop(0.45, '#f43f5e');
        og.addColorStop(1, 'transparent');
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Arrows with Elemental Trails
      for (const a of s.arrows) {
        ctx.save();
        ctx.strokeStyle = a.color;
        ctx.lineWidth = a.isSuper ? 5 : 2.6;
        ctx.shadowColor = a.color;
        ctx.shadowBlur = a.isSuper ? 18 : 8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + (a.isSuper ? 26 : 16));
        ctx.lineTo(a.x, a.y - 8);
        ctx.stroke();
        // Arrowhead
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - 12);
        ctx.lineTo(a.x - (a.isSuper ? 7 : 4), a.y - 2);
        ctx.lineTo(a.x + (a.isSuper ? 7 : 4), a.y - 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Hero Archer + Parabolic Bow Tension Physics
      const chargeRatio = s.pointerDown
        ? Math.min(1, (now - s.chargeStartMs) / CHARGE_SUPER_MS)
        : 0;
      ctx.save();
      ctx.translate(s.archerX, ARENA_H - 34);

      // Ground glow beneath hero
      const hGlow = ctx.createRadialGradient(0, 6, 4, 0, 6, 36);
      hGlow.addColorStop(0, s.playerFlash > 0 ? 'rgba(244,63,94,0.75)' : `${lensPal.primary}55`);
      hGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = hGlow;
      ctx.beginPath();
      ctx.arc(0, 6, 36, 0, Math.PI * 2);
      ctx.fill();

      // Cloak shoulders
      ctx.fillStyle = s.playerFlash > 0 ? '#ef4444' : '#1e3a5f';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(16, 12);
      ctx.lineTo(-16, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Curved Golden Bow + Dynamic Tension String
      const pull = chargeRatio * 14;
      ctx.strokeStyle = chargeRatio >= 1 ? '#fde047' : '#f59e0b';
      ctx.lineWidth = chargeRatio >= 1 ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.arc(0, -6, 22, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      // Bowstring bending back with charge!
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-19, -15);
      ctx.lineTo(0, -12 + pull);
      ctx.lineTo(19, -15);
      ctx.stroke();

      // Nocked glowing elemental arrow while charging
      if (s.pointerDown) {
        ctx.strokeStyle = chargeRatio >= 1 ? '#fde047' : lensPal.primary;
        ctx.lineWidth = chargeRatio >= 1 ? 3.8 : 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -12 + pull);
        ctx.lineTo(0, -34 + pull * 0.45);
        ctx.stroke();
      }
      ctx.restore();

      // Sparks & Popups
      for (const p of s.sparks) {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const pop of s.popups) {
        ctx.globalAlpha = Math.min(1, pop.life / 18);
        ctx.fillStyle = pop.color;
        ctx.font = 'bold 13px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      // Bullet-time crimson vignette in Desperation Mode
      if (highRisk) {
        const pulse = 0.14 + 0.08 * Math.sin(now * 0.008);
        ctx.strokeStyle = `rgba(239, 68, 68, ${pulse + 0.2})`;
        ctx.lineWidth = 12;
        ctx.strokeRect(0, 0, ARENA_W, ARENA_H);
      }

      // Expose quick fire hook on ref for pointerUp
      (canvas as unknown as { __fireArrow?: (s: boolean) => void }).__fireArrow = fireArrow;

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [biomeAccent, highRisk, isBoss, lensPal.primary, triggerStun5050]);

  const updatePointerX = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    simRef.current.targetX = ((clientX - rect.left) / rect.width) * ARENA_W;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updatePointerX(e.clientX);
    simRef.current.pointerDown = true;
    simRef.current.chargeStartMs = performance.now();
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    updatePointerX(e.clientX);
  };

  const handleCanvasPointerUp = () => {
    if (!simRef.current.pointerDown) return;
    const heldMs = performance.now() - simRef.current.chargeStartMs;
    simRef.current.pointerDown = false;
    const fire = (canvasRef.current as unknown as { __fireArrow?: (s: boolean) => void } | null)?.__fireArrow;
    if (fire && !resolvedRef.current) {
      fire(heldMs >= CHARGE_SUPER_MS);
    }
  };

  // ── Answer Choice Handler (Second Wind + Speed Bonus + Streak) ─────────────
  const handleSelectChoice = useCallback(
    (idx: number) => {
      if (resolvedRef.current || eliminatedSet.has(idx)) return;
      const opt = choices[idx];
      if (!opt) return;
      setSelectedIdx(idx);

      const elapsedSec = (performance.now() - startTimeRef.current) / 1000;
      const speedBonus = elapsedSec <= 5 ? 20 : elapsedSec <= 10 ? 10 : 0;

      if (opt.isCorrect) {
        resolvedRef.current = true;
        setResolved('win');
        soundEngine.playMathEureka(streak + 1);
        setToast(
          speedBonus > 0
            ? `✨ EUREKA! +${speedBonus}% Bônus de Velocidade${hexBonusPct ? ` +${hexBonusPct}% Contra-Hex!` : ''}`
            : '✨ RESPOSTA EXATA!',
        );
        setTimeout(() => {
          onResult(true, livePowerRef.current, speedBonus + hexBonusPct);
        }, 720);
        return;
      }

      // First mistake: Second Wind Shield (if not high-risk Boss/Desperation)
      if (!usedSecondWindRef.current && !highRisk && !isBoss) {
        usedSecondWindRef.current = true;
        setUsedSecondWind(true);
        const halved = Math.max(1, Math.floor(livePowerRef.current * 0.5));
        livePowerRef.current = halved;
        setLivePower(halved);
        soundEngine.playSecondWind();
        setEliminatedSet((prev) => new Set([...prev, idx]));
        setSelectedIdx(null);
        setToast('🛡️ SEGUNDO FÔLEGO! Poder dividido ao meio — tente novamente!');
        return;
      }

      resolvedRef.current = true;
      setResolved('lose');
      soundEngine.playMathError();
      setTimeout(() => {
        onResult(false, livePowerRef.current, 0);
      }, 950);
    },
    [choices, eliminatedSet, hexBonusPct, highRisk, isBoss, onResult, streak],
  );

  // Keyboard shortcuts [1]–[4]
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (resolvedRef.current) return;
      if (e.key >= '1' && e.key <= '4') {
        e.preventDefault();
        handleSelectChoice(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSelectChoice]);

  const getBtnState = (idx: number, opt: ChoiceOption): BtnState => {
    if (eliminatedSet.has(idx)) return 'eliminated';
    if (resolved !== 'none') {
      if (opt.isCorrect) return selectedIdx === idx ? 'correct' : 'reveal';
      if (selectedIdx === idx) return 'wrong';
      return 'dim';
    }
    return 'idle';
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        background: 'rgba(3, 5, 14, 0.88)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
      }}
    >
      <style>{ARENA_STYLES}</style>
      <div
        style={{
          width: '100%',
          maxWidth: 740,
          maxHeight: '94vh',
          overflowY: 'auto',
          background: 'linear-gradient(165deg, #0b1124 0%, #060914 100%)',
          border: `1.5px solid ${highRisk ? '#ef4444' : isBoss ? '#ec4899' : `${lensPal.primary}66`}`,
          borderRadius: 18,
          padding: '18px 20px',
          color: '#f1f5f9',
          fontFamily: "'Inter', system-ui, sans-serif",
          animation: highRisk ? 'ca2-enter 0.28s ease, ca2-desp 1.8s ease infinite' : 'ca2-enter 0.28s ease',
          boxShadow: '0 28px 90px rgba(0,0,0,0.9)',
        }}
      >
        {/* Top Combat Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '0.16em',
                background: `${lensPal.primary}20`,
                border: `1px solid ${lensPal.primary}66`,
                color: lensPal.primary,
              }}
            >
              🏹 {lensPal.tag}
            </span>
            {question.lensTitle && (
              <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700 }}>{question.lensTitle}</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, fontWeight: 800 }}>
            <span style={{ color: '#4ade80' }}>⚡ Você: {formatPower(livePower)}</span>
            {duelTag ? (
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(251, 191, 36, 0.16)',
                  border: '1px solid rgba(251, 191, 36, 0.5)',
                  color: '#fde68a',
                  fontSize: 11.5,
                }}
              >
                {duelTag}
              </span>
            ) : (
              <>
                <span style={{ color: '#64748b' }}>vs</span>
                <span style={{ color: isBoss ? '#f472b6' : '#fb923c' }}>
                  {isBoss ? '👑 Guardião' : '👹 Inimigo'}: {formatPower(monsterLevel)}
                </span>
              </>
            )}
            <span
              style={{
                padding: '3px 10px',
                borderRadius: 8,
                background: timeLeft <= 8 ? 'rgba(239,68,68,0.22)' : 'rgba(15,23,42,0.8)',
                border: `1px solid ${timeLeft <= 8 ? '#ef4444' : '#334155'}`,
                color: timeLeft <= 8 ? '#fca5a5' : '#e2e8f0',
              }}
            >
              ⏱ {timeLeft}s
            </span>
          </div>
        </div>

        {/* High Risk / Hex Banner */}
        {(highRisk || hexBonusPct > 0) && (
          <div
            style={{
              marginBottom: 10,
              padding: '7px 12px',
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 700,
              textAlign: 'center',
              background: highRisk ? 'rgba(239,68,68,0.16)' : 'rgba(168,85,247,0.18)',
              border: `1px solid ${highRisk ? 'rgba(239,68,68,0.5)' : 'rgba(192,132,252,0.5)'}`,
              color: highRisk ? '#fecaca' : '#e9d5ff',
            }}
          >
            {highRisk
              ? '🔥 MODO DESESPERO (BULLET-TIME) — Inimigo superior! Acerte a conta para absorver +50% em superação heroica!'
              : `⚡ SELO HEX DO RIVAL ATIVO — Acerte para ganhar +${hexBonusPct}% de Contra-Poder!`}
          </div>
        )}

        {/* Widescreen 60fps Tactical Archery Canvas */}
        <div
          style={{
            position: 'relative',
            borderRadius: 12,
            overflow: 'hidden',
            border: '1px solid rgba(148,163,184,0.2)',
            marginBottom: 12,
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            style={{
              width: '100%',
              aspectRatio: `${ARENA_W} / ${ARENA_H}`,
              display: 'block',
              cursor: 'crosshair',
              touchAction: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 10,
              top: 8,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'rgba(2,6,23,0.72)',
              padding: '3px 9px',
              borderRadius: 99,
              fontSize: 10,
              color: '#cbd5e1',
              pointerEvents: 'none',
            }}
          >
            <span>Escudo 50/50:</span>
            <span style={{ color: stunned5050 ? '#38bdf8' : '#fbbf24', fontWeight: 800 }}>
              {stunned5050 ? 'ATIVO!' : `${monsterHp}/${MONSTER_MAX_HP} HP`}
            </span>
          </div>
          <div
            style={{
              position: 'absolute',
              right: 10,
              bottom: 6,
              fontSize: 10,
              color: 'rgba(226,232,240,0.75)',
              background: 'rgba(2,6,23,0.68)',
              padding: '2px 8px',
              borderRadius: 99,
              pointerEvents: 'none',
            }}
          >
            Arraste p/ mirar · Segure 0.8s = Super-Flecha (libera 50/50)
          </div>
        </div>

        {/* Equation Display */}
        <div
          style={{
            textAlign: 'center',
            padding: '12px 14px',
            borderRadius: 12,
            background: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            marginBottom: 12,
          }}
        >
          <div
            style={{
              fontSize: 'clamp(24px, 4.4vw, 34px)',
              fontWeight: 900,
              color: '#f8fafc',
              letterSpacing: '0.03em',
            }}
          >
            {question.expression} <span style={{ color: lensPal.primary }}>= ?</span>
          </div>
          {question.hint && (
            <div style={{ marginTop: 5, fontSize: 12, color: '#94a3b8' }}>
              💡 {question.hint}
            </div>
          )}
        </div>

        {/* Toast feedback */}
        {toast && (
          <div
            style={{
              marginBottom: 10,
              textAlign: 'center',
              fontSize: 12,
              fontWeight: 800,
              color: toast.startsWith('🛡️') ? '#fde047' : '#86efac',
            }}
          >
            {toast}
          </div>
        )}

        {/* 4 Tactile Obsidian-Glass Choice Cards ([1]–[4]) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
          {choices.map((opt, idx) => {
            const st = getBtnState(idx, opt);
            const snapped = snapVal(opt.value);
            const displayLabel = question.answerLabels?.[snapped] ?? String(snapped);
            const mapStyle: Record<BtnState, CSSProperties> = {
              idle: {
                background: 'rgba(15,23,42,0.9)',
                border: '1.5px solid #334155',
                color: '#f8fafc',
                cursor: 'pointer',
              },
              correct: {
                background: 'rgba(16,185,129,0.22)',
                border: '2px solid #34d399',
                color: '#6ee7b7',
                cursor: 'default',
                transform: 'scale(1.02)',
              },
              wrong: {
                background: 'rgba(239,68,68,0.22)',
                border: '2px solid #f87171',
                color: '#fca5a5',
                cursor: 'default',
                animation: 'ca2-shake 0.35s ease',
              },
              reveal: {
                background: 'rgba(16,185,129,0.14)',
                border: '2px dashed #34d399',
                color: '#6ee7b7',
                cursor: 'default',
              },
              dim: {
                background: 'rgba(15,23,42,0.45)',
                border: '1px solid #1e293b',
                color: '#475569',
                opacity: 0.45,
                cursor: 'default',
              },
              eliminated: {
                background: 'rgba(15,23,42,0.25)',
                border: '1px dashed #1e293b',
                color: '#334155',
                opacity: 0.2,
                pointerEvents: 'none',
              },
            };

            return (
              <button
                key={idx}
                type="button"
                disabled={st !== 'idle'}
                onClick={() => handleSelectChoice(idx)}
                style={{
                  position: 'relative',
                  padding: '14px 12px',
                  borderRadius: 12,
                  fontSize: 22,
                  fontWeight: 900,
                  transition: 'transform 0.12s, border-color 0.12s',
                  ...mapStyle[st],
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: 8,
                    fontSize: 10,
                    fontWeight: 800,
                    color: '#64748b',
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: 'rgba(2,6,23,0.55)',
                  }}
                >
                  {idx + 1}
                </span>
                <FractionLabel text={displayLabel} />
              </button>
            );
          })}
        </div>

        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748b' }}>
          <span>⌨️ Atalhos [1] [2] [3] [4] · {usedSecondWind ? '🛡️ Segundo Fôlego usado' : '🛡️ Segundo Fôlego pronto'}</span>
          <span>🔥 Streak: ×{streak}</span>
        </div>
      </div>
    </div>
  );
}
