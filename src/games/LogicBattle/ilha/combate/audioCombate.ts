import type { EventoCombate, TipoEventoCombate } from './eventosCombate'

/**
 * Sintetizador procedural de áudio de combate via Web Audio API (Singleton Lazy).
 *
 * Resolve o antipadrão de criar `new AudioContext()` a cada som (limite de ~6 contextos no Chrome):
 * - 1 único `AudioContext` compartilhado, inicializado/resumido apenas após gesto do usuário.
 * - Cap rígido de `MAX_VOZES = 6` vozes simultâneas e cooldown de `45 ms` por categoria.
 * - Atenuação espacial por distância (`1 / (1 + d / 18)`) para batalhas intensas soarem limpas.
 * - Falha silenciosa em ambientes headless (Playwright / SSR / autoplay bloqueado).
 */

const MAX_VOZES = 6
const COOLDOWN_CATEGORIA_MS = 45

let ctxGlobal: AudioContext | null = null
let bufferRuidoGlobal: AudioBuffer | null = null
let vozesAtivas = 0
let mudoGlobal = false
const ultimoSomPorTipo = new Map<string, number>()

function obterAudioContext(): AudioContext | null {
  if (mudoGlobal || typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    if (!ctxGlobal) {
      ctxGlobal = new Ctor()
    }
    if (ctxGlobal.state === 'suspended') {
      return null
    }
    return ctxGlobal
  } catch {
    return null
  }
}

/**
 * Deve ser chamado em um handler de gesto do usuário (`pointerdown`/`keydown`) para destravar o áudio.
 */
export function desbloquearAudioCombate(): void {
  if (typeof window === 'undefined') return
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return
  try {
    if (!ctxGlobal) ctxGlobal = new Ctor()
    if (ctxGlobal.state === 'suspended') {
      void ctxGlobal.resume().catch(() => undefined)
    }
  } catch {
    // Headless ou política restrita: ignora silenciosamente
  }
}

export function definirMudoAudioCombate(mudo: boolean): void {
  mudoGlobal = mudo
}

function obterBufferRuido(ctx: AudioContext): AudioBuffer {
  if (bufferRuidoGlobal && bufferRuidoGlobal.sampleRate === ctx.sampleRate) {
    return bufferRuidoGlobal
  }
  const tamanho = Math.floor(ctx.sampleRate * 0.25)
  const buf = ctx.createBuffer(1, tamanho, ctx.sampleRate)
  const dados = buf.getChannelData(0)
  for (let i = 0; i < tamanho; i += 1) {
    dados[i] = Math.random() * 2 - 1
  }
  bufferRuidoGlobal = buf
  return buf
}

function liberarVoz(duracaoSeg: number): void {
  vozesAtivas += 1
  setTimeout(() => {
    vozesAtivas = Math.max(0, vozesAtivas - 1)
  }, Math.ceil(duracaoSeg * 1000) + 25)
}

function tocarRuidoFiltrado(
  ctx: AudioContext,
  agora: number,
  duracao: number,
  freqInicial: number,
  freqFinal: number,
  tipoFiltro: BiquadFilterType,
  ganho: number,
): void {
  const src = ctx.createBufferSource()
  src.buffer = obterBufferRuido(ctx)
  const filtro = ctx.createBiquadFilter()
  filtro.type = tipoFiltro
  filtro.frequency.setValueAtTime(freqInicial, agora)
  filtro.frequency.exponentialRampToValueAtTime(Math.max(40, freqFinal), agora + duracao)

  const amp = ctx.createGain()
  amp.gain.setValueAtTime(Math.max(0.001, ganho), agora)
  amp.gain.exponentialRampToValueAtTime(0.0008, agora + duracao)

  src.connect(filtro)
  filtro.connect(amp)
  amp.connect(ctx.destination)
  src.start(agora)
  src.stop(agora + duracao)
}

function tocarTom(
  ctx: AudioContext,
  agora: number,
  duracao: number,
  tipo: OscillatorType,
  freqInicial: number,
  freqFinal: number,
  ganho: number,
  atraso = 0,
): void {
  const osc = ctx.createOscillator()
  const amp = ctx.createGain()
  const inicio = agora + atraso
  osc.type = tipo
  osc.frequency.setValueAtTime(freqInicial, inicio)
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqFinal), inicio + duracao)
  amp.gain.setValueAtTime(Math.max(0.001, ganho), inicio)
  amp.gain.exponentialRampToValueAtTime(0.0008, inicio + duracao)
  osc.connect(amp)
  amp.connect(ctx.destination)
  osc.start(inicio)
  osc.stop(inicio + duracao)
}

/**
 * Toca o som metálico icônico (*DING!*) de headshot / crítico 5×.
 */
export function tocarSomCriticoHeadshot(): void {
  const ctx = obterAudioContext()
  if (!ctx) return
  const agoraMs = performance.now()
  if (agoraMs - (ultimoSomPorTipo.get('critico') ?? 0) < 35) return
  ultimoSomPorTipo.set('critico', agoraMs)
  const t = ctx.currentTime
  tocarTom(ctx, t, 0.14, 'triangle', 1560, 2340, 0.11)
  tocarTom(ctx, t, 0.22, 'sine', 2340, 2090, 0.08, 0.035)
}

export function tocarSomTrocaArma(): void {
  const ctx = obterAudioContext()
  if (!ctx) return
  const t = ctx.currentTime
  tocarTom(ctx, t, 0.06, 'square', 320, 520, 0.03)
}

export function tocarSomAlertaAtaque(): void {
  const ctx = obterAudioContext()
  if (!ctx) return
  const t = ctx.currentTime
  tocarTom(ctx, t, 0.14, 'triangle', 520, 780, 0.05)
}

export function tocarSomAnoitecer(): void {
  const ctx = obterAudioContext()
  if (!ctx) return
  const t = ctx.currentTime
  // Uivo atmosférico suave indicando chegada da noite e da fauna selvagem
  tocarTom(ctx, t, 0.55, 'sine', 290, 440, 0.045)
  tocarTom(ctx, t, 0.75, 'sine', 440, 210, 0.04, 0.5)
}

export function tocarSomAmanhecer(): void {
  const ctx = obterAudioContext()
  if (!ctx) return
  const t = ctx.currentTime
  tocarTom(ctx, t, 0.25, 'triangle', 440, 660, 0.035)
  tocarTom(ctx, t, 0.32, 'triangle', 660, 880, 0.03, 0.18)
}

export function tocarSomVarredura(): void {
  const ctx = obterAudioContext()
  if (!ctx) return
  const t = ctx.currentTime
  tocarTom(ctx, t, 0.35, 'sine', 480, 1240, 0.06)
  tocarTom(ctx, t, 0.28, 'triangle', 1240, 860, 0.04, 0.22)
}

/**
 * Toca som sintetizado de um evento de combate com atenuação por distância até a câmera.
 */
export function tocarSomEventoCombate(evento: EventoCombate, distanciaDaCameraMetros: number): void {
  if (evento.critico && evento.acertou && evento.lado === 'aliado') {
    tocarSomCriticoHeadshot()
  }
  const ctx = obterAudioContext()
  if (!ctx || vozesAtivas >= MAX_VOZES) return
  if (!Number.isFinite(distanciaDaCameraMetros) || distanciaDaCameraMetros > 95) return

  const chave: TipoEventoCombate = evento.tipo
  const agoraMs = performance.now()
  if (agoraMs - (ultimoSomPorTipo.get(chave) ?? 0) < COOLDOWN_CATEGORIA_MS) return
  ultimoSomPorTipo.set(chave, agoraMs)

  const atenuacao = 1 / (1 + Math.max(0, distanciaDaCameraMetros) / 18)
  const t = ctx.currentTime

  switch (evento.tipo) {
    case 'tiro_carabina':
      liberarVoz(0.11)
      tocarRuidoFiltrado(ctx, t, 0.085, 2200, 380, 'bandpass', 0.095 * atenuacao)
      tocarTom(ctx, t, 0.065, 'triangle', 260, 85, 0.07 * atenuacao)
      break
    case 'tiro_escopeta':
      liberarVoz(0.22)
      tocarRuidoFiltrado(ctx, t, 0.19, 1300, 140, 'lowpass', 0.16 * atenuacao)
      tocarTom(ctx, t, 0.14, 'sawtooth', 140, 44, 0.12 * atenuacao)
      break
    case 'tiro_sniper':
      liberarVoz(0.32)
      tocarRuidoFiltrado(ctx, t, 0.15, 3600, 420, 'highpass', 0.14 * atenuacao)
      tocarTom(ctx, t, 0.18, 'sawtooth', 420, 62, 0.12 * atenuacao)
      // Clique metálico de ferrolho após o tiro
      tocarTom(ctx, t, 0.055, 'square', 920, 680, 0.03 * atenuacao, 0.22)
      break
    case 'flecha':
      liberarVoz(0.1)
      tocarTom(ctx, t, 0.08, 'triangle', 540, 210, 0.045 * atenuacao)
      break
    case 'torre':
      liberarVoz(0.14)
      tocarTom(ctx, t, 0.12, 'sine', 680, 240, 0.055 * atenuacao)
      tocarRuidoFiltrado(ctx, t, 0.09, 1800, 600, 'bandpass', 0.04 * atenuacao)
      break
    case 'golpe_melee':
      liberarVoz(0.08)
      tocarRuidoFiltrado(ctx, t, 0.06, 900, 260, 'bandpass', 0.045 * atenuacao)
      break
    case 'abate':
      liberarVoz(0.18)
      tocarTom(ctx, t, 0.16, 'triangle', 190, 65, 0.06 * atenuacao)
      break
  }
}
