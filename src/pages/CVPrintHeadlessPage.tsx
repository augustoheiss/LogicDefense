import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  CVDesignConfig,
  CustomPageDimensions,
  LayoutVariant,
  PageFormat,
  ThemeVariant,
  ViewMode,
} from '../tools/cv-maker/types/cv'
import { resolveThemeDesignConfig } from '../tools/cv-maker/types/cv'
import { DEFAULT_JOHN_DOE_YAML } from '../tools/cv-maker/templates/defaultTemplate'
import { parseYamlToCV } from '../tools/cv-maker/services/yamlService'
import { getLayoutBlueprint } from '../tools/cv-maker/engine/blueprints'
import { PageFormatEngine } from '../tools/cv-maker/engine/PageFormatEngine'
import { calculateAtsReport } from '../tools/cv-maker/engine/AtsEngine'
import { RealDOMSpatialBudgeter } from '../tools/cv-maker/services/RealDOMSpatialBudgeter'
import { CVPrintContainer } from '../tools/cv-maker/components/CVViewer/CVPrintContainer'
import { UniversalLayoutRenderer } from '../tools/cv-maker/components/CVViewer/UniversalLayoutRenderer'
import {
  UniversalPresetDocumentView,
  type UniversalDocumentPreset,
} from '../tools/cv-maker/components/UniversalRenderers/UniversalPresetDocumentView'

import '../tools/cv-maker/styles/cv-themes.css'
import '../tools/cv-maker/styles/cv-editorial-presets.css'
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
  targetPages?: 1 | 2 | 'auto'
  jobDescription?: string
  documentMode?: 'cv' | 'universal'
  documentPreset?: UniversalDocumentPreset
}

export interface HeadlessReadyReport {
  ok: boolean
  error?: string
  atsScore: number
  fitScale: number
  appliedFontScale: number
  converged: boolean
  pageHeightPx: number
  excessHeightMm: number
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
    layout: 'jakes_tech',
    theme: 'slate_ink',
    viewMode: 'cv',
    pageFormat: 'a4',
    autoFitSinglePage: true,
    documentMode: 'cv',
  }
}

/**
 * Dedicated Zero-Divergence Print Shell mounted at /__cv_print (outside portal Layout).
 * Renders all 15 React CV layouts (5 global editorial presets + 10 classic), 8 themes,
 * 31 static TrueType WOFF2 fonts (0 Type3!), and Universal Document presets (executive_brief,
 * tech_rfc, commercial_proposal) with RealDOMSpatialBudgeter convergence.
 */
export default function CVPrintHeadlessPage() {
  const [input] = useState<HeadlessRenderInput>(() => resolveInitialInput())
  const containerRef = useRef<HTMLDivElement>(null)

  const isUniversalDoc = input.documentMode === 'universal'
  const layout: LayoutVariant = input.layout || 'jakes_tech'
  const theme: ThemeVariant = input.theme || 'executive'
  const viewMode: ViewMode = input.viewMode || 'cv'
  const pageFormat: PageFormat = input.pageFormat || 'a4'
  const documentPreset: UniversalDocumentPreset = input.documentPreset || 'executive_brief'

  const designConfig: CVDesignConfig = useMemo(
    () => resolveThemeDesignConfig(theme, input.designConfig),
    [theme, input.designConfig]
  )

  const parsed = useMemo(
    () => (isUniversalDoc ? { data: null, error: null } : parseYamlToCV(input.yaml || '')),
    [input.yaml, isUniversalDoc]
  )
  const blueprint = useMemo(() => getLayoutBlueprint(layout), [layout])

  useEffect(() => {
    let cancelled = false

    async function prepareAndSignal() {
      try {
        document.body.classList.add('cv-is-printing')
        document.documentElement.classList.add('cv-is-printing')
        document.documentElement.setAttribute('data-cv-theme', theme)
        document.body.setAttribute('data-cv-theme', theme)
        document.body.style.margin = '0'
        document.body.style.padding = '0'

        const dim = PageFormatEngine.applyFormat(
          pageFormat,
          document.documentElement,
          input.customPageDimensions
        )

        document.documentElement.style.setProperty('--cv-color-bg', designConfig.colorBg || '#ffffff')
        if (designConfig.backgroundPattern && designConfig.backgroundPattern !== 'none') {
          document.documentElement.style.setProperty(
            '--cv-bg-image',
            `url("${designConfig.backgroundPattern}")`
          )
        } else {
          document.documentElement.style.setProperty('--cv-bg-image', 'none')
        }

        // Apply density preset defaults before spatial budgeting
        const density = designConfig.density
        if (density === 'compact') {
          document.documentElement.style.setProperty('--cv-font-scale', '0.92')
          document.documentElement.style.setProperty('--cv-section-gap', '3.0mm')
          document.documentElement.style.setProperty('--cv-item-gap', '1.9mm')
          document.documentElement.style.setProperty('--cv-page-pad-y', '11.5mm')
          document.documentElement.style.setProperty('--cv-page-pad-x', '13mm')
        } else if (density === 'airy') {
          document.documentElement.style.setProperty('--cv-font-scale', '1.02')
          document.documentElement.style.setProperty('--cv-section-gap', '5.0mm')
          document.documentElement.style.setProperty('--cv-item-gap', '3.2mm')
          document.documentElement.style.setProperty('--cv-page-pad-y', '16mm')
          document.documentElement.style.setProperty('--cv-page-pad-x', '17mm')
        }

        if (!isUniversalDoc && (parsed.error || !parsed.data)) {
          window.__CV_READY__ = {
            ok: false,
            error: parsed.error || 'YAML inválido',
            atsScore: 0,
            fitScale: 1,
            appliedFontScale: 1,
            converged: false,
            pageHeightPx: 0,
            excessHeightMm: 0,
            fontsLoaded: 0,
          }
          return
        }

        let fontsLoaded = 0
        if (document.fonts && document.fonts.ready) {
          try {
            await document.fonts.ready
            for (const f of document.fonts) {
              if (f.status === 'loaded') fontsLoaded++
            }
          } catch {
            // Continue with local fonts
          }
        }

        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        if (cancelled) return

        const printable =
          (document.getElementById('cv-printable-document') as HTMLElement | null) ||
          containerRef.current

        let fitScale = 1.0
        let appliedFontScale = designConfig.fontScale || 1.0
        let converged = true
        let excessHeightMm = 0
        let pageHeightPx = printable ? Math.round(printable.scrollHeight) : Math.round(dim.heightPx)

        const shouldFitSingle =
          !isUniversalDoc &&
          viewMode === 'cv' &&
          (input.targetPages === 1 || (input.targetPages !== 2 && input.targetPages !== 'auto' && Boolean(input.autoFitSinglePage)))

        if (shouldFitSingle && printable) {
          try {
            const fitRes = await RealDOMSpatialBudgeter.fitToBudget(printable, {
              pageHeightPx: dim.heightPx,
            })
            fitScale = Number(fitRes.optimalT.toFixed(3))
            appliedFontScale = fitRes.appliedFontScale
            converged = fitRes.converged
            pageHeightPx = Math.round(fitRes.finalHeightPx)
            excessHeightMm = fitRes.excessHeightMm
          } catch {
            // Keep default scale on edge case
          }
        }

        const atsScore =
          !isUniversalDoc && parsed.data
            ? calculateAtsReport(parsed.data, input.jobDescription).overallScore
            : 100

        if (!cancelled) {
          window.__CV_READY__ = {
            ok: true,
            atsScore,
            fitScale,
            appliedFontScale,
            converged,
            pageHeightPx,
            excessHeightMm,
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
            appliedFontScale: 1,
            converged: false,
            pageHeightPx: 0,
            excessHeightMm: 0,
            fontsLoaded: 0,
          }
        }
      }
    }

    prepareAndSignal()
    return () => {
      cancelled = true
    }
  }, [
    isUniversalDoc,
    parsed,
    pageFormat,
    theme,
    input.customPageDimensions,
    input.autoFitSinglePage,
    input.targetPages,
    input.jobDescription,
    viewMode,
    designConfig,
  ])

  if (isUniversalDoc) {
    const universalVars: React.CSSProperties = ({
      '--cv-font-heading': `'${designConfig.fontHeading}', Georgia, sans-serif`,
      '--cv-font-body': `'${designConfig.fontBody}', sans-serif`,
      '--cv-font-scale': `${designConfig.fontScale || 1.0}`,
      '--cv-color-primary': designConfig.colorPrimary,
      '--cv-color-secondary': designConfig.colorSecondary,
      '--cv-color-text': designConfig.colorText,
      '--cv-color-text-muted': designConfig.colorTextMuted,
      '--cv-color-bg': designConfig.colorBg,
      '--cv-color-surface': designConfig.colorSurface,
      '--cv-color-border': designConfig.colorBorder,
      '--cv-color-accent': designConfig.colorAccent,
      ...(designConfig.marginMm ? {
        '--cv-page-pad-y': `${designConfig.marginMm}mm`,
        '--cv-page-pad-x': `${designConfig.marginMm}mm`,
      } : {}),
    } as React.CSSProperties)

    return (
      <div ref={containerRef} style={{ margin: 0, padding: 0, background: 'transparent' }}>
        <CVPrintContainer>
          <div className={`cv-root theme-${theme}`} style={universalVars}>
            <UniversalPresetDocumentView yamlSource={input.yaml || ''} preset={documentPreset} />
          </div>
        </CVPrintContainer>
      </div>
    )
  }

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
