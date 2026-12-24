import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  CVDesignConfig,
  CustomPageDimensions,
  LayoutVariant,
  PageFormat,
  ThemeVariant,
  ViewMode,
} from '../tools/cv-maker/types/cv'
import { DEFAULT_DESIGN_CONFIG } from '../tools/cv-maker/types/cv'
import { DEFAULT_JOHN_DOE_YAML } from '../tools/cv-maker/templates/defaultTemplate'
import { parseYamlToCV } from '../tools/cv-maker/services/yamlService'
import { getLayoutBlueprint } from '../tools/cv-maker/engine/blueprints'
import { PageFormatEngine } from '../tools/cv-maker/engine/PageFormatEngine'
import { calculateAtsReport } from '../tools/cv-maker/engine/AtsEngine'
import { RealDOMSpatialBudgeter } from '../tools/cv-maker/services/RealDOMSpatialBudgeter'
import { CVPrintContainer } from '../tools/cv-maker/components/CVViewer/CVPrintContainer'
import { UniversalLayoutRenderer } from '../tools/cv-maker/components/CVViewer/UniversalLayoutRenderer'

import '../tools/cv-maker/styles/cv-themes.css'
import '../tools/cv-maker/styles/cv-print.css'
import '../tools/cv-maker/styles/cv-viewer.css'
import '../tools/cv-maker/styles/cv-canvas-builder.css'
import '../tools/cv-maker/styles/cv-maker.css'

export interface HeadlessRenderInput {
  yaml: string
  layout?: LayoutVariant
  theme?: ThemeVariant
  viewMode?: ViewMode
  pageFormat?: PageFormat
  customPageDimensions?: CustomPageDimensions
  designConfig?: Partial<CVDesignConfig>
  autoFitSinglePage?: boolean
  jobDescription?: string
}

export interface HeadlessReadyReport {
  ok: boolean
  error?: string
  atsScore: number
  fitScale: number
  converged: boolean
  pageHeightPx: number
  fontsLoaded: number
}

declare global {
  interface Window {
    __CV_RENDER_INPUT__?: HeadlessRenderInput
    __CV_READY__?: HeadlessReadyReport
  }
}

function resolveInitialInput(): HeadlessRenderInput {
  if (typeof window !== 'undefined' && window.__CV_RENDER_INPUT__) {
    return window.__CV_RENDER_INPUT__
  }
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#payload=')) {
    try {
      const encoded = window.location.hash.slice('#payload='.length)
      const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
      const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
      const binary = atob(b64 + pad)
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
      return JSON.parse(new TextDecoder().decode(bytes)) as HeadlessRenderInput
    } catch {
      // Fallback below
    }
  }
  return {
    yaml: DEFAULT_JOHN_DOE_YAML,
    layout: 'linear',
    theme: 'executive',
    viewMode: 'cv',
    pageFormat: 'a4',
    autoFitSinglePage: true,
  }
}

/**
 * Dedicated Zero-Divergence Print Shell mounted at /__cv_print (outside portal Layout).
 * Renders the exact same 10 React CV layouts, 5 themes, 31 local WOFF2 fonts, and
 * RealDOMSpatialBudgeter used in the interactive web app for 1:1 API/CLI/MCP PDF compilation.
 */
export default function CVPrintHeadlessPage() {
  const [input] = useState<HeadlessRenderInput>(() => resolveInitialInput())
  const containerRef = useRef<HTMLDivElement>(null)

  const layout: LayoutVariant = input.layout || 'linear'
  const theme: ThemeVariant = input.theme || 'executive'
  const viewMode: ViewMode = input.viewMode || 'cv'
  const pageFormat: PageFormat = input.pageFormat || 'a4'

  const designConfig: CVDesignConfig = useMemo(
    () => ({
      ...DEFAULT_DESIGN_CONFIG,
      ...(input.designConfig || {}),
    }),
    [input.designConfig]
  )

  const parsed = useMemo(() => parseYamlToCV(input.yaml || ''), [input.yaml])
  const blueprint = useMemo(() => getLayoutBlueprint(layout), [layout])

  useEffect(() => {
    let cancelled = false

    async function prepareAndSignal() {
      try {
        document.body.classList.add('cv-is-printing')
        document.documentElement.classList.add('cv-is-printing')
        document.body.style.margin = '0'
        document.body.style.padding = '0'

        const dim = PageFormatEngine.applyFormat(
          pageFormat,
          document.documentElement,
          input.customPageDimensions
        )

        if (designConfig.colorBg) {
          document.documentElement.style.setProperty('--cv-color-bg', designConfig.colorBg)
        }
        if (designConfig.backgroundPattern && designConfig.backgroundPattern !== 'none') {
          document.documentElement.style.setProperty(
            '--cv-bg-image',
            `url("${designConfig.backgroundPattern}")`
          )
        } else {
          document.documentElement.style.setProperty('--cv-bg-image', 'none')
        }

        if (parsed.error || !parsed.data) {
          window.__CV_READY__ = {
            ok: false,
            error: parsed.error || 'YAML inválido',
            atsScore: 0,
            fitScale: 1,
            converged: false,
            pageHeightPx: 0,
            fontsLoaded: 0,
          }
          return
        }

        // Wait for local WOFF2 fonts before measuring DOM heights
        let fontsLoaded = 0
        if (document.fonts && document.fonts.ready) {
          try {
            await document.fonts.ready
            for (const f of document.fonts) {
              if (f.status === 'loaded') fontsLoaded++
            }
          } catch {
            // Continue with system fallback
          }
        }

        // Allow 2 animation frames for layout settlement
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        if (cancelled) return

        const printable =
          (document.getElementById('cv-printable-document') as HTMLElement | null) ||
          containerRef.current

        let fitScale = 1.0
        let converged = true
        let pageHeightPx = printable ? Math.round(printable.scrollHeight) : Math.round(dim.heightPx)

        if (input.autoFitSinglePage && viewMode === 'cv' && printable) {
          try {
            const fitRes = await RealDOMSpatialBudgeter.fitToBudget(printable, {
              pageHeightPx: dim.heightPx,
            })
            fitScale = Number(fitRes.optimalT.toFixed(3))
            converged = fitRes.converged
            pageHeightPx = Math.round(fitRes.finalHeightPx)
          } catch {
            // Keep default scale if budgeter encounters an edge case
          }
        }

        const atsReport = calculateAtsReport(parsed.data, input.jobDescription)

        if (!cancelled) {
          window.__CV_READY__ = {
            ok: true,
            atsScore: atsReport.overallScore,
            fitScale,
            converged,
            pageHeightPx,
            fontsLoaded,
          }
        }
      } catch (err) {
        if (!cancelled) {
          window.__CV_READY__ = {
            ok: false,
            error: (err as Error).message || 'Erro interno no print shell',
            atsScore: 0,
            fitScale: 1,
            converged: false,
            pageHeightPx: 0,
            fontsLoaded: 0,
          }
        }
      }
    }

    prepareAndSignal()
    return () => {
      cancelled = true
    }
  }, [parsed, pageFormat, input.customPageDimensions, input.autoFitSinglePage, input.jobDescription, viewMode, designConfig])

  if (parsed.error || !parsed.data) {
    return (
      <div style={{ padding: '16mm', fontFamily: 'Inter, sans-serif', color: '#991b1b' }}>
        <h1>Erro de validação YAML</h1>
        <pre>{parsed.error || 'Estrutura YAML inválida'}</pre>
      </div>
    )
  }

  return (
    <div ref={containerRef} style={{ margin: 0, padding: 0, background: 'transparent' }}>
      <CVPrintContainer>
        <UniversalLayoutRenderer
          data={parsed.data}
          blueprint={blueprint}
          theme={theme}
          viewMode={viewMode}
          designConfig={designConfig}
        />
      </CVPrintContainer>
    </div>
  )
}
