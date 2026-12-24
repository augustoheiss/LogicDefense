import React from 'react'
import type { BaseLayoutProps } from './types'
import { CVPageCard } from '../renderers/CVPageCard'
import { IconMail, IconPhone, IconMapPin, IconGlobe } from '../../blocks/MonoIcons'

function formatPeriod(start?: string, end?: string | null): string {
  if (!start && !end) return ''
  if (start && !end) return `${start} – Atual`
  return [start, end].filter(Boolean).join(' – ')
}

function cleanUrl(url?: string): string {
  return (url || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
}

interface KpiItem {
  value: string
  label: string
}

/**
 * Extrai estritamente KPIs literais presentes no YAML (meta.kpis ou metricas reais dos bullets).
 * Zero fabricacao: so exibe se houver numero/percentual/moeda real no texto do candidato.
 */
function extractGroundedKpis(data: BaseLayoutProps['data']): KpiItem[] {
  const explicit = (data.meta as Record<string, unknown> | undefined)?.kpis
  if (Array.isArray(explicit) && explicit.length > 0) {
    return explicit
      .filter((k): k is KpiItem => Boolean(k && typeof k === 'object' && 'value' in k && 'label' in k))
      .slice(0, 4)
  }

  const found: KpiItem[] = []
  const seen = new Set<string>()
  const metricRe = /((?:US\$|R\$|\$|€)\s?\d+(?:[.,]\d+)?\s?(?:k|m|mi|mil|b)?(?:\/ano|\/mes)?|\d+(?:[.,]\d+)?\s?(?:%|k\s?TPS|M\+?|x\b))/i

  const candidates: string[] = []
  if (data.work) {
    for (const w of data.work) {
      for (const h of w.highlights || []) candidates.push(h)
    }
  }
  if (data.basics.summary) candidates.push(data.basics.summary)

  for (const text of candidates) {
    if (found.length >= 3) break
    const m = text.match(metricRe)
    if (!m) continue
    const val = m[1].trim()
    if (seen.has(val.toLowerCase())) continue
    seen.add(val.toLowerCase())
    // Label curto e fiel ao proprio trecho
    const cleaned = text.replace(/\s+/g, ' ').trim()
    const shortLabel = cleaned.length > 56 ? cleaned.slice(0, 53).replace(/\s+\S*$/, '') + '…' : cleaned
    found.push({ value: val, label: shortLabel })
  }
  return found
}

/**
 * Global Preset 04 — Executive Boardroom (C-Level / VP / Staff+ Brief)
 * Authoritative Lora serif display + Inter sans body, top executive bar, grounded KPI strip.
 */
export const LayoutExecutiveBoard: React.FC<BaseLayoutProps> = ({
  data,
  pageNumber = 1,
  totalPages = 1,
  pageLabel = 'Currículo',
}) => {
  const { basics, work, education, projects, skills, certificates, languages } = data
  const locationStr = basics.location
    ? [basics.location.city, basics.location.region, basics.location.countryCode].filter(Boolean).join(', ')
    : ''
  const kpis = extractGroundedKpis(data)

  return (
    <CVPageCard
      pageNumber={pageNumber}
      totalPages={totalPages}
      candidateName={basics.name}
      candidateLabel={basics.label}
      pageLabel={pageLabel}
      className="cv-editorial-page-host"
      showPageFooter={false}
      showContinuationHeader={false}
    >
      <article className="cv-editorial-sheet cv-preset-executive">
        <header className="ed-exec-masthead">
          <div className="ed-exec-title-block">
            <h1 className="ed-name">{basics.name}</h1>
            {basics.label && <div className="ed-role">{basics.label}</div>}
          </div>
          <div className="ed-exec-contacts">
            {basics.email && (
              <a href={`mailto:${basics.email}`}>
                <IconMail size={10.5} /> {basics.email}
              </a>
            )}
            {basics.phone && (
              <span>
                <IconPhone size={10.5} /> {basics.phone}
              </span>
            )}
            {locationStr && (
              <span>
                <IconMapPin size={10.5} /> {locationStr}
              </span>
            )}
            {basics.url && (
              <a href={basics.url} target="_blank" rel="noopener noreferrer">
                <IconGlobe size={10.5} /> {cleanUrl(basics.url)}
              </a>
            )}
          </div>
        </header>

        {basics.summary && (
          <section className="ed-section">
            <p className="ed-exec-summary">{basics.summary}</p>
          </section>
        )}

        {kpis.length >= 2 && (
          <section className="ed-exec-kpis" aria-label="Destaques Quantificados">
            {kpis.map((kpi, idx) => (
              <div key={idx} className="ed-exec-kpi-card">
                <div className="ed-exec-kpi-value">{kpi.value}</div>
                <div className="ed-exec-kpi-label">{kpi.label}</div>
              </div>
            ))}
          </section>
        )}

        {work && work.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Liderança &amp; Experiência Executiva</h2>
            {work.map((w, idx) => (
              <div key={idx} className="ed-entry">
                <div className="ed-entry-row">
                  <strong className="ed-entry-primary">
                    {w.position} <span className="ed-exec-sep">|</span> {w.company || w.name}
                  </strong>
                  <span className="ed-entry-date">{formatPeriod(w.startDate, w.endDate)}</span>
                </div>
                {w.summary && <p className="ed-entry-summary">{w.summary}</p>}
                {w.highlights && w.highlights.length > 0 && (
                  <ul className="ed-bullets">
                    {w.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        )}

        {projects && projects.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Iniciativas &amp; Arquiteturas Estratégicas</h2>
            <div className="ed-exec-two-col">
              {projects.map((p, idx) => (
                <div key={idx} className="ed-entry ed-entry--compact">
                  <div className="ed-entry-row">
                    <strong className="ed-entry-primary">{p.name}</strong>
                  </div>
                  {p.description && <p className="ed-entry-summary">{p.description}</p>}
                  {p.keywords && p.keywords.length > 0 && (
                    <div className="ed-exec-stack">{p.keywords.join(' · ')}</div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="ed-section ed-exec-footer-grid">
          {skills && skills.length > 0 && (
            <div>
              <h2 className="ed-section-heading">Domínios &amp; Stack</h2>
              <div className="ed-skills-lines">
                {skills.map((s, idx) => (
                  <div key={idx} className="ed-skill-line">
                    <strong>{s.name}:</strong> <span>{(s.keywords || []).join(', ')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            {education && education.length > 0 && (
              <div style={{ marginBottom: '0.45rem' }}>
                <h2 className="ed-section-heading">Formação</h2>
                {education.map((ed, idx) => (
                  <div key={idx} className="ed-skill-line">
                    <strong>{[ed.studyType, ed.area].filter(Boolean).join(' em ')}</strong> — {ed.institution} ({formatPeriod(ed.startDate, ed.endDate)})
                  </div>
                ))}
              </div>
            )}
            {((certificates && certificates.length > 0) || (languages && languages.length > 0)) && (
              <div data-fit-priority="low">
                <h2 className="ed-section-heading">Credenciais &amp; Idiomas</h2>
                {certificates && certificates.length > 0 && (
                  <div className="ed-skill-line">
                    <strong>Certificações:</strong> {certificates.map((c) => c.name).join(' · ')}
                  </div>
                )}
                {languages && languages.length > 0 && (
                  <div className="ed-skill-line">
                    <strong>Idiomas:</strong> {languages.map((l) => `${l.language} (${l.fluency})`).join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </article>
    </CVPageCard>
  )
}
