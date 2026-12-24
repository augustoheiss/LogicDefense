/**
 * RealDOMSpatialBudgeter.ts
 *
 * Motor de bissecção espacial contínua no DOM Real para páginas físicas A4/Letter.
 * Executa busca binária estritamente delimitada de O(log2(1/epsilon)) <= 10 passos
 * em sandbox offscreen isolado (contain: layout style size !important).
 *
 * Correção v4:
 * - Emite `--cv-font-scale` como escalar SEM UNIDADE (ex: `0.8650`, piso legível >= 9.2pt),
 *   eliminando o bug IACVT (`px * rem` ilegal no CSS `calc()`).
 * - Aplica variáveis diretamente no `.cv-root` interno (além do wrapper) para que
 *   styles inline do React nunca sombreiem a densidade convergida.
 * - Calcula `excessHeightMm` acionável quando o conteúdo excede o piso legível de 1 página.
 */

export interface BudgetConfig {
  pageHeightPx: number   // 1122.52px para A4 a 96 DPI
  marginTopPx: number    // Margem física superior já reservada
  marginBottomPx: number // Margem física inferior já reservada
  epsilonPx: number      // Buffer subpixel LayoutNG (padrão: 4px)
  maxIterations: number  // Limite estrito (padrão: 10)
  enablePruning: boolean // Poda graciosa de itens com data-fit-priority="low"
  minFontScale: number   // Piso tipográfico legível (padrão: 0.84 -> ~9.2pt)
  maxFontScale: number   // Teto tipográfico (padrão: 1.04)
}

export interface BudgeterResult {
  optimalT: number        // Escalar ótimo em [0.0, 1.0]
  appliedFontScale: number // Multiplicador unitless real aplicado em --cv-font-scale
  converged: boolean      // true se coube dentro do orçamento de altura
  iterationsUsed: number  // Número de passos executados
  finalHeightPx: number   // Altura final medida em pixels
  excessHeightMm: number  // Excesso em mm (> 0 quando não converge no piso legível)
  prunedCount: number     // Elementos secundários ocultados por poda
}

const PX_PER_MM = 96 / 25.4

export class RealDOMSpatialBudgeter {
  private static readonly DEFAULT_CONFIG: BudgetConfig = {
    pageHeightPx: 1122.52,
    marginTopPx: 0,
    marginBottomPx: 0,
    epsilonPx: 4.0,
    maxIterations: 10,
    enablePruning: true,
    minFontScale: 0.84,
    maxFontScale: 1.02,
  }

  /**
   * Encontra o escalar ótimo t em [0, 1] e aplica as variáveis CSS ideais no documento real.
   */
  public static async fitToBudget(
    sourceElement: HTMLElement,
    config: Partial<BudgetConfig> = {}
  ): Promise<BudgeterResult> {
    const rootStyle = typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null
    const dynamicWidth = rootStyle ? (parseFloat(rootStyle.getPropertyValue('--cv-page-width-px')) || 793.70) : 793.70
    const dynamicHeight = rootStyle ? (parseFloat(rootStyle.getPropertyValue('--cv-page-height-px')) || 1122.52) : 1122.52

    const cfg: BudgetConfig = {
      ...this.DEFAULT_CONFIG,
      pageHeightPx: dynamicHeight,
      ...config,
    }
    const hBudget = cfg.pageHeightPx - cfg.marginTopPx - cfg.marginBottomPx - cfg.epsilonPx

    const sandbox = document.createElement('div')
    sandbox.style.cssText = `
      contain: layout style size !important;
      position: fixed !important;
      top: -10000px !important;
      left: -10000px !important;
      width: ${dynamicWidth}px !important;
      visibility: hidden !important;
      pointer-events: none !important;
      z-index: -9999 !important;
    `

    const clone = sourceElement.cloneNode(true) as HTMLElement
    clone.querySelectorAll('[data-cv-interactive="true"], button, .cv-no-print, .no-print').forEach((el) => el.remove())

    sandbox.appendChild(clone)
    document.body.appendChild(sandbox)

    const resolveTargets = (rootEl: HTMLElement): HTMLElement[] => {
      const targets: HTMLElement[] = [rootEl]
      const innerRoots = rootEl.querySelectorAll<HTMLElement>('.cv-root, .cv-editorial-sheet, .cv-page-a4')
      innerRoots.forEach((el) => targets.push(el))
      return targets
    }

    const applyScalar = (rootEl: HTMLElement, t: number): number => {
      const clamped = Math.max(0, Math.min(1, t))
      const fontScale = cfg.minFontScale + clamped * (cfg.maxFontScale - cfg.minFontScale)
      const lineHeight = 1.24 + clamped * (1.44 - 1.24)
      const sectionGapMm = 2.4 + clamped * (5.2 - 2.4)
      const itemGapMm = 1.4 + clamped * (3.2 - 1.4)
      const padYMm = 11.5 + clamped * (15.5 - 11.5)
      const padXMm = 12.5 + clamped * (16.0 - 12.5)

      for (const targetEl of resolveTargets(rootEl)) {
        targetEl.style.setProperty('--cv-font-scale', fontScale.toFixed(4))
        targetEl.style.setProperty('--cv-line-height', lineHeight.toFixed(3))
        targetEl.style.setProperty('--cv-section-gap', `${sectionGapMm.toFixed(2)}mm`)
        targetEl.style.setProperty('--cv-item-gap', `${itemGapMm.toFixed(2)}mm`)
        targetEl.style.setProperty('--cv-page-pad-y', `${padYMm.toFixed(2)}mm`)
        targetEl.style.setProperty('--cv-page-pad-x', `${padXMm.toFixed(2)}mm`)
      }
      return fontScale
    }

    const measureContentHeight = (rootEl: HTMLElement): number => {
      const sheet = rootEl.querySelector<HTMLElement>('.cv-editorial-sheet, .cv-card')
      if (sheet) {
        return Math.max(sheet.scrollHeight, sheet.getBoundingClientRect().height)
      }
      return rootEl.scrollHeight
    }

    let low = 0.0
    let high = 1.0
    let optimalT = 0.0
    let foundFit = false
    let iterationsUsed = 0
    let prunedCount = 0

    // 1. Checagem rápida no modo relaxado (t = 1.0)
    let appliedScale = applyScalar(clone, 1.0)
    const relaxedH = measureContentHeight(clone)
    if (relaxedH <= hBudget) {
      document.body.removeChild(sandbox)
      appliedScale = applyScalar(sourceElement, 1.0)
      return {
        optimalT: 1.0,
        appliedFontScale: Number(appliedScale.toFixed(4)),
        converged: true,
        iterationsUsed: 1,
        finalHeightPx: Math.round(relaxedH),
        excessHeightMm: 0,
        prunedCount: 0,
      }
    }

    // 2. Busca Binária (Bissecção) estritamente limitada
    for (let i = 0; i < cfg.maxIterations; i++) {
      iterationsUsed++
      const mid = (low + high) / 2
      applyScalar(clone, mid)
      const currentH = measureContentHeight(clone)

      if (currentH <= hBudget) {
        optimalT = mid
        foundFit = true
        low = mid
      } else {
        high = mid
      }
    }

    if (!foundFit) {
      optimalT = 0.0
    }

    appliedScale = applyScalar(clone, optimalT)
    let finalH = measureContentHeight(clone)
    let converged = finalH <= hBudget

    if (!converged && cfg.enablePruning) {
      prunedCount = this.pruneLowPriorityContent(clone, hBudget, measureContentHeight)
      finalH = measureContentHeight(clone)
      converged = finalH <= hBudget
    }

    const excessPx = Math.max(0, finalH - hBudget)
    const excessHeightMm = Number((excessPx / PX_PER_MM).toFixed(1))

    document.body.removeChild(sandbox)

    appliedScale = applyScalar(sourceElement, optimalT)
    if (prunedCount > 0 && cfg.enablePruning) {
      this.pruneLowPriorityContent(sourceElement, hBudget, measureContentHeight)
    }

    return {
      optimalT: Number(optimalT.toFixed(4)),
      appliedFontScale: Number(appliedScale.toFixed(4)),
      converged,
      iterationsUsed,
      finalHeightPx: Math.round(finalH),
      excessHeightMm,
      prunedCount,
    }
  }

  private static pruneLowPriorityContent(
    root: HTMLElement,
    hBudget: number,
    measure: (el: HTMLElement) => number
  ): number {
    const prunables = Array.from(root.querySelectorAll<HTMLElement>('[data-fit-priority="low"]'))
    let pruned = 0
    for (const el of prunables) {
      if (measure(root) <= hBudget) break
      el.style.display = 'none'
      pruned++
    }
    return pruned
  }
}
