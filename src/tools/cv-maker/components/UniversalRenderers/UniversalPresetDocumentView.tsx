import React from 'react'
import { parse as parseYaml } from 'yaml'

export type UniversalDocumentPreset = 'executive_brief' | 'tech_rfc' | 'commercial_proposal'

interface UniversalPresetDocumentViewProps {
  yamlSource: string
  preset: UniversalDocumentPreset
}

interface ParsedDocSection {
  title?: string
  heading?: string
  body?: string
  summary?: string
  callout?: string
  bullets?: string[]
  code?: string
  table?: {
    headers?: string[]
    rows?: (string | number)[][]
  }
}

interface ParsedUniversalDoc {
  kicker?: string
  title?: string
  subtitle?: string
  author?: string
  organization?: string
  date?: string
  version?: string
  status?: string
  summary?: string
  executive_summary?: string
  kpis?: { value: string; label: string }[]
  sections?: ParsedDocSection[]
  [key: string]: unknown
}

/**
 * Renderizador Editorial Universal para Documentos Estruturados em YAML (CV Maker 4.0 / Document Engine).
 * Suporta Executive Brief, Technical RFC / ADR e Commercial Proposal com 0 Type3 e Smart PDF.
 */
export const UniversalPresetDocumentView: React.FC<UniversalPresetDocumentViewProps> = ({
  yamlSource,
  preset,
}) => {
  let doc: ParsedUniversalDoc = {}
  let parseErr: string | null = null
  try {
    const parsed = parseYaml(yamlSource)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      doc = parsed as ParsedUniversalDoc
    } else {
      parseErr = 'O documento YAML deve ser um mapeamento raiz (ex: title, summary, sections).'
    }
  } catch (err) {
    parseErr = (err as Error).message || 'YAML inválido'
  }

  if (parseErr) {
    return (
      <div className="cv-editorial-sheet cv-doc-universal">
        <h1>Erro no YAML do Documento</h1>
        <pre>{parseErr}</pre>
      </div>
    )
  }

  const defaultKickers: Record<UniversalDocumentPreset, string> = {
    executive_brief: 'Executive Brief',
    tech_rfc: 'Architecture RFC / Technical Specification',
    commercial_proposal: 'Commercial Proposal & Statement of Work',
  }

  const kicker = doc.kicker || defaultKickers[preset]
  const title = doc.title || 'Documento Executivo'
  const summary = doc.executive_summary || doc.summary
  const kpis = Array.isArray(doc.kpis) ? doc.kpis.slice(0, 4) : []
  const sections = Array.isArray(doc.sections) ? doc.sections : []

  // Fallback para chaves arbitrarias caso o agente envie YAML sem `sections:` explicito
  const reservedKeys = new Set([
    'kicker', 'title', 'subtitle', 'author', 'organization', 'date', 'version',
    'status', 'summary', 'executive_summary', 'kpis', 'sections', 'meta', 'design',
  ])
  const extraEntries = Object.entries(doc).filter(([k, v]) => !reservedKeys.has(k) && v != null)

  return (
    <article className={`cv-editorial-sheet cv-doc-universal cv-doc-${preset}`}>
      <header style={{ marginBottom: 'var(--cv-section-gap, 5mm)' }}>
        <div className="doc-kicker">{kicker}</div>
        <h1 className="doc-title">{title}</h1>
        {doc.subtitle && <p className="doc-subtitle">{doc.subtitle}</p>}
        <div className="doc-meta-bar">
          {doc.organization && <span><strong>Organização:</strong> {doc.organization}</span>}
          {doc.author && <span><strong>Autor:</strong> {doc.author}</span>}
          {doc.date && <span><strong>Data:</strong> {doc.date}</span>}
          {doc.version && <span><strong>Versão:</strong> {doc.version}</span>}
          {doc.status && <span><strong>Status:</strong> {doc.status}</span>}
        </div>
      </header>

      {summary && (
        <section className="ed-section">
          <div className="doc-callout">
            <strong style={{ display: 'block', marginBottom: '1mm', fontSize: '9pt', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Sumário Executivo
            </strong>
            <p className="ed-summary">{summary}</p>
          </div>
        </section>
      )}

      {kpis.length > 0 && (
        <section
          className="ed-section"
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.min(4, kpis.length)}, minmax(0, 1fr))`,
            gap: '3mm',
          }}
        >
          {kpis.map((kpi, idx) => (
            <div
              key={idx}
              style={{
                padding: '2.4mm 3mm',
                backgroundColor: 'var(--cv-color-surface, #f8fafc)',
                border: '0.6pt solid var(--cv-color-border, #cbd5e1)',
                borderTop: '1.8pt solid var(--cv-color-accent, #1d4ed8)',
                borderRadius: '2pt',
                breakInside: 'avoid',
              }}
            >
              <div style={{ fontSize: '13.5pt', fontWeight: 700, color: 'var(--cv-color-primary, #0f172a)', fontVariantNumeric: 'tabular-nums' }}>
                {kpi.value}
              </div>
              <div style={{ fontSize: '8.5pt', color: 'var(--cv-color-text-muted, #475569)', marginTop: '0.8mm' }}>
                {kpi.label}
              </div>
            </div>
          ))}
        </section>
      )}

      {sections.map((sec, idx) => (
        <section key={idx} className="ed-section">
          {(sec.title || sec.heading) && (
            <h2 className="ed-section-heading">{sec.title || sec.heading}</h2>
          )}
          {(sec.body || sec.summary) && (
            <p className="ed-summary" style={{ marginBottom: '1.8mm' }}>
              {sec.body || sec.summary}
            </p>
          )}
          {sec.callout && (
            <div className="doc-callout">
              <p className="ed-summary">{sec.callout}</p>
            </div>
          )}
          {Array.isArray(sec.bullets) && sec.bullets.length > 0 && (
            <ul className="ed-bullets">
              {sec.bullets.map((b, bi) => (
                <li key={bi}>{b}</li>
              ))}
            </ul>
          )}
          {sec.code && <pre className="doc-code">{sec.code}</pre>}
          {sec.table && Array.isArray(sec.table.rows) && sec.table.rows.length > 0 && (
            <table className="doc-table">
              {Array.isArray(sec.table.headers) && sec.table.headers.length > 0 && (
                <thead>
                  <tr>
                    {sec.table.headers.map((h, hi) => (
                      <th key={hi}>{h}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {sec.table.rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci}>{String(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}

      {extraEntries.map(([key, value]) => (
        <section key={key} className="ed-section">
          <h2 className="ed-section-heading">{key.replace(/_/g, ' ')}</h2>
          {typeof value === 'string' || typeof value === 'number' ? (
            <p className="ed-summary">{String(value)}</p>
          ) : Array.isArray(value) ? (
            <ul className="ed-bullets">
              {value.map((item, idx) => (
                <li key={idx}>
                  {typeof item === 'object' && item !== null
                    ? Object.entries(item as Record<string, unknown>)
                        .map(([ik, iv]) => `${ik}: ${String(iv)}`)
                        .join(' · ')
                    : String(item)}
                </li>
              ))}
            </ul>
          ) : typeof value === 'object' && value !== null ? (
            <table className="doc-table">
              <tbody>
                {Object.entries(value as Record<string, unknown>).map(([ok, ov]) => (
                  <tr key={ok}>
                    <td style={{ fontWeight: 700, width: '35%' }}>{ok}</td>
                    <td>{typeof ov === 'object' ? JSON.stringify(ov) : String(ov)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      ))}
    </article>
  )
}
