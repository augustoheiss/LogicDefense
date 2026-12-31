// ============================================================
// LOGIC ASCENSION — 4-STEM ADAPTIVE PROCEDURAL WEB AUDIO ENGINE
// Zero external audio files (0 KB).
// Includes DynamicsCompressorNode anti-clipping master bus,
// adaptive tempo-synced soundtrack stems (explore/combat/boss/
// desperation), and tactile bow + math eureka SFX.
// ============================================================

const MUTE_STORAGE_KEY = 'logic_ascension_muted';

export type MusicIntensity = 'menu' | 'explore' | 'combat' | 'desperation' | 'boss';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private muted: boolean = false;
  private lastPlayed: Record<string, number> = {};
  private intensity: MusicIntensity = 'menu';
  private stemTimer: ReturnType<typeof setInterval> | null = null;
  private beatStep: number = 0;

  constructor() {
    try {
      const saved = window.localStorage.getItem(MUTE_STORAGE_KEY);
      if (saved === 'true') this.muted = true;
    } catch {
      // ignore storage errors
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        // Master compressor prevents clipping when multiple SFX + 4 stems overlap
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -14;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 6;
        this.compressor.attack.value = 0.005;
        this.compressor.release.value = 0.16;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.36;

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.22;

        this.musicGain.connect(this.compressor);
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private canPlay(key: string, minIntervalMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayed[key] ?? 0;
    if (now - prev < minIntervalMs) return false;
    this.lastPlayed[key] = now;
    return true;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, String(mute));
    } catch {
      // ignore
    }
    if (this.masterGain && this.musicGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.36, now, 0.03);
        this.musicGain.gain.setTargetAtTime(mute ? 0 : 0.22, now, 0.03);
      } catch {
        // ignore
      }
    }
    if (mute) {
      this.stopAdaptiveMusic();
    } else if (this.intensity !== 'menu') {
      this.startAdaptiveMusicLoop();
    }
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playMathEureka(1);
    }
    return this.muted;
  }

  /** Transitions adaptive soundtrack stems cleanly across dungeon states */
  public setMusicIntensity(next: MusicIntensity): void {
    this.intensity = next;
    if (next === 'menu' || this.muted) {
      this.stopAdaptiveMusic();
      return;
    }
    this.startAdaptiveMusicLoop();
  }

  private startAdaptiveMusicLoop(): void {
    if (this.stemTimer !== null) return;
    // 116 BPM eighth-note grid (~258 ms per step)
    this.stemTimer = setInterval(() => {
      this.tickAdaptiveStems();
    }, 260);
  }

  public stopAdaptiveMusic(): void {
    if (this.stemTimer !== null) {
      clearInterval(this.stemTimer);
      this.stemTimer = null;
    }
  }

  private playStemNote(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    peakGain: number,
    filterHz: number = 1400,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(24, freq), now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterHz, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);

      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // ignore
    }
  }

  private tickAdaptiveStems(): void {
    if (this.muted || this.intensity === 'menu') return;
    const step = this.beatStep % 16;
    this.beatStep++;

    // D Dorian mystical scale: D2=73.42, A2=110, C3=130.81, D3=146.83, F3=174.61, G3=196, A3=220
    const bassProg = [73.42, 73.42, 87.31, 65.41]; // D2, D2, F2, C2
    const barIdx = Math.floor(this.beatStep / 16) % bassProg.length;
    const root = bassProg[barIdx];

    // Stem 0: Obsidian Crypt Pad (soft warm drone every 8 steps)
    if (step % 8 === 0) {
      this.playStemNote(root * 2, 1.9, 'sine', 0.14, 650);
      this.playStemNote(root * 3, 1.6, 'triangle', 0.07, 900);
    }

    // Stem 1: Exploration Mystical Arp (gentle pluck)
    if (this.intensity === 'explore' && (step === 0 || step === 6 || step === 10)) {
      const arp = [293.66, 349.23, 440, 523.25];
      this.playStemNote(arp[(step + barIdx) % arp.length], 0.32, 'triangle', 0.07, 1300);
    }

    // Stem 2: Combat Tactical Pulse (bass eighth drive)
    if (this.intensity === 'combat' || this.intensity === 'boss' || this.intensity === 'desperation') {
      if (step % 2 === 0) {
        this.playStemNote(root, 0.2, 'sawtooth', 0.11, 480);
      }
      if (step % 4 === 2) {
        this.playStemNote(root * 4, 0.14, 'triangle', 0.08, 1600);
      }
    }

    // Stem 3: Desperation Heartbeat & Boss Choir Intensity
    if (this.intensity === 'desperation' && (step % 4 === 0 || step % 4 === 1)) {
      this.playStemNote(step % 4 === 0 ? 58 : 48, 0.16, 'sine', 0.26, 220);
    }
    if (this.intensity === 'boss' && step % 4 === 0) {
      const choir = [220, 261.63, 293.66, 329.63];
      this.playStemNote(choir[barIdx % choir.length], 0.9, 'sawtooth', 0.09, 780);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak: number = 0.16,
    delaySec: number = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.015, durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + durationSec + 0.01);
    } catch {
      // fail silently
    }
  }

  /** Soft rhythmic stone footstep tick on the citadel grid */
  public playStep(): void {
    if (!this.canPlay('step', 85)) return;
    this.playTone(175, 88, 0.04, 'triangle', 0.07, 0);
  }

  /** Stepping on a TrickyBuff or Major Choice */
  public playBuff(isPositive: boolean): void {
    if (isPositive) {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((f, i) => {
        this.playTone(f, f * 1.03, 0.22, 'triangle', 0.16, i * 0.045);
      });
    } else {
      this.playTone(310, 155, 0.28, 'sawtooth', 0.14, 0);
      this.playTone(233, 116, 0.32, 'triangle', 0.14, 0.08);
    }
  }

  /** Mystical chord when the Oracle lifts the fog of a new room */
  public playRoomReveal(): void {
    if (!this.canPlay('reveal', 200)) return;
    const notes = [329.63, 440, 659.25, 880];
    notes.forEach((f, i) => {
      this.playTone(f, f * 1.01, 0.34, 'sine', 0.12, i * 0.055);
    });
  }

  /** Entering combat with a monster or Boss */
  public playCombatStart(isBoss: boolean): void {
    if (isBoss) {
      this.playTone(110, 98, 0.45, 'sawtooth', 0.22, 0);
      this.playTone(164.81, 146.83, 0.5, 'triangle', 0.18, 0.12);
    } else {
      this.playTone(260, 390, 0.12, 'triangle', 0.12, 0);
    }
  }

  /** Subtle bowstring draw hum */
  public playBowDraw(): void {
    if (!this.canPlay('bow_draw', 320)) return;
    this.playTone(180, 340, 0.24, 'sine', 0.05, 0);
  }

  /** Kinetic arrow shot */
  public playArrow(isSuper: boolean = false): void {
    if (!this.canPlay(isSuper ? 'super_arrow' : 'arrow', isSuper ? 80 : 120)) return;
    if (isSuper) {
      this.playTone(580, 1240, 0.18, 'triangle', 0.18, 0);
      this.playTone(880, 440, 0.22, 'sine', 0.14, 0.04);
      this.playTone(146, 65, 0.2, 'triangle', 0.16, 0);
    } else {
      this.playTone(620, 240, 0.065, 'triangle', 0.08, 0);
    }
  }

  /** Arrow hits monster */
  public playMonsterHit(): void {
    if (!this.canPlay('m_hit', 70)) return;
    this.playTone(195, 82, 0.08, 'sawtooth', 0.11, 0);
  }

  /** Monster stunned -> 50/50 lifeline unlocked! */
  public playStun5050(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.playTone(f, f * 1.04, 0.26, 'triangle', 0.18, i * 0.05);
    });
  }

  /** Rival Hex warning chime in 1v1 Split-Citadel */
  public playHexWarning(): void {
    this.playTone(466.16, 233.08, 0.25, 'sawtooth', 0.13, 0);
    this.playTone(349.23, 698.46, 0.22, 'triangle', 0.12, 0.12);
  }

  /** Dopamine Eureka Arpeggio scaled by streak */
  public playMathEureka(streak: number = 1): void {
    const semitones = Math.min(7, Math.max(0, streak - 1));
    const mult = Math.pow(2, semitones / 12);
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((f, i) => {
      this.playTone(f * mult, f * mult * 1.01, 0.34, 'triangle', 0.18, i * 0.05);
    });
    this.playTone(130, 48, 0.38, 'sine', 0.24, 0);
  }

  /** Tactical shield-absorb sound on 1st mistake (Second Wind) */
  public playSecondWind(): void {
    this.playTone(240, 140, 0.18, 'triangle', 0.18, 0);
    this.playTone(180, 260, 0.22, 'sine', 0.14, 0.12);
  }

  /** Math combat defeat / wrong final answer */
  public playMathError(): void {
    this.playTone(220, 164.81, 0.2, 'sawtooth', 0.15, 0);
    this.playTone(164.81, 110, 0.28, 'triangle', 0.15, 0.14);
  }

  /** Boss spawns in the corridor */
  public playBossSpawn(): void {
    this.playTone(130.81, 98.0, 0.5, 'sawtooth', 0.22, 0);
    this.playTone(196.0, 146.83, 0.55, 'triangle', 0.18, 0.18);
  }

  /** Victory portal fanfare */
  public playVictoryFanfare(): void {
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    fanfare.forEach((f, i) => {
      this.playTone(f, f * 1.01, 0.38, 'triangle', 0.2, i * 0.07);
    });
  }

  /** Instant 3D direct kill pop in the Citadel! */
  public playDirectKill(): void {
    if (!this.canPlay('direct_kill', 90)) return;
    this.playTone(220, 660, 0.14, 'triangle', 0.17, 0);
    this.playTone(440, 880, 0.18, 'sine', 0.13, 0.04);
    this.playTone(135, 55, 0.18, 'sawtooth', 0.12, 0);
  }

  /** Metallic ricochet when an arrow bounces off a Golden Shielded Guardian */
  public playShieldRicochet(): void {
    if (!this.canPlay('ricochet', 140)) return;
    this.playTone(980, 1480, 0.09, 'sine', 0.13, 0);
    this.playTone(1320, 620, 0.14, 'triangle', 0.11, 0.04);
  }

  /** Golden Overdrive Aura activation chime */
  public playAuraActivate(): void {
    const chord = [440, 554.37, 659.25, 880, 1108.73];
    chord.forEach((f, i) => {
      this.playTone(f, f * 1.02, 0.32, 'triangle', 0.15, i * 0.035);
    });
  }

  /** Crisp stone impact thud when a free-aim arrow hits a dungeon wall */
  public playWallThud(): void {
    if (!this.canPlay('wall_thud', 90)) return;
    this.playTone(150, 62, 0.06, 'triangle', 0.09, 0);
  }

  /** Enemy shoots a plasma orb toward the hero */
  public playEnemyShot(): void {
    if (!this.canPlay('enemy_shot', 180)) return;
    this.playTone(340, 175, 0.09, 'sawtooth', 0.055, 0);
  }

  /** Hero takes damage from an enemy projectile */
  public playHeroHit(): void {
    if (!this.canPlay('hero_hit', 220)) return;
    this.playTone(190, 68, 0.22, 'sawtooth', 0.18, 0);
    this.playTone(120, 48, 0.24, 'triangle', 0.15, 0.03);
  }

  /** Bullet harmlessly absorbed by Math Overdrive Invincibility Shield! */
  public playShieldAbsorb(): void {
    if (!this.canPlay('shield_abs', 110)) return;
    this.playTone(760, 1180, 0.08, 'sine', 0.09, 0);
  }

  /** Quick [Shift] Arcane Dash whoosh */
  public playDash(): void {
    if (!this.canPlay('dash', 200)) return;
    this.playTone(260, 740, 0.11, 'triangle', 0.11, 0);
  }

  /** [Q] Mega Arcane Nova shockwave during Math Overdrive! */
  public playSuperNova(): void {
    if (!this.canPlay('nova', 250)) return;
    this.playTone(140, 52, 0.35, 'sawtooth', 0.22, 0);
    this.playTone(440, 1180, 0.28, 'triangle', 0.18, 0);
    this.playTone(880, 1760, 0.32, 'sine', 0.14, 0.05);
  }
}

export const soundEngine = new SoundEngine();
