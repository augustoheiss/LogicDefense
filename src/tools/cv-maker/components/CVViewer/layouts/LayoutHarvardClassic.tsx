import React from 'react'
import type { BaseLayoutProps } from './types'
import { CVPageCard } from '../renderers/CVPageCard'

function formatPeriod(start?: string, end?: string | null): string {
  if (!start && !end) return ''
  if (start && !end) return `${start} – Atual`
  return [start, end].filter(Boolean).join(' – ')
}

function cleanUrl(url?: string): string {
  return (url || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
}

/**
 * Global Preset 01 — Harvard Classic (OCS / Wall Street / Consulting Gold Standard)
 * 100% single-column ATS perfection, Lora serif, small-caps rules, right-aligned tabular dates, zero boxes.
 */
export const LayoutHarvardClassic: React.FC<BaseLayoutProps> = ({
  data,
  pageNumber = 1,
  totalPages = 1,
  pageLabel = 'Currículo',
}) => {
  const { basics, work, education, projects, skills, certificates, languages } = data
  const locationStr = basics.location
    ? [basics.location.city, basics.location.region, basics.location.countryCode].filter(Boolean).join(', ')
    : ''

  const contactItems: React.ReactNode[] = []
  if (locationStr) contactItems.push(<span key="loc">{locationStr}</span>)
  if (basics.email) contactItems.push(<a key="email" href={`mailto:${basics.email}`}>{basics.email}</a>)
  if (basics.phone) contactItems.push(<span key="phone">{basics.phone}</span>)
  if (basics.url) contactItems.push(<a key="url" href={basics.url} target="_blank" rel="noopener noreferrer">{cleanUrl(basics.url)}</a>)
  if (basics.profiles) {
    basics.profiles.forEach((p, i) => {
      contactItems.push(
        <a key={`p-${i}`} href={p.url} target="_blank" rel="noopener noreferrer">
          {p.network}: {p.username}
        </a>
      )
    })
  }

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
      <article className="cv-editorial-sheet cv-preset-harvard">
        <header className="ed-harvard-header">
          <h1 className="ed-name">{basics.name}</h1>
          {basics.label && <div className="ed-role">{basics.label}</div>}
          {contactItems.length > 0 && (
            <div className="ed-inline-contacts">
              {contactItems.map((node, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && <span className="ed-dot-sep" aria-hidden="true">·</span>}
                  {node}
                </React.Fragment>
              ))}
            </div>
          )}
        </header>

        {basics.summary && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Resumo Executivo</h2>
            <p className="ed-summary">{basics.summary}</p>
          </section>
        )}

        {work && work.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Experiência Profissional</h2>
            {work.map((w, idx) => (
              <div key={idx} className="ed-entry">
                <div className="ed-entry-row">
                  <strong className="ed-entry-primary">{w.company || w.name}</strong>
                  <span className="ed-entry-right">{w.location || formatPeriod(w.startDate, w.endDate)}</span>
                </div>
                <div className="ed-entry-row ed-entry-row--sub">
                  <em className="ed-entry-secondary">{w.position}</em>
                  {w.location && <span className="ed-entry-date">{formatPeriod(w.startDate, w.endDate)}</span>}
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

        {education && education.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Formação Acadêmica</h2>
            {education.map((ed, idx) => (
              <div key={idx} className="ed-entry ed-entry--compact">
                <div className="ed-entry-row">
                  <strong className="ed-entry-primary">{ed.institution}</strong>
                  <span className="ed-entry-date">{formatPeriod(ed.startDate, ed.endDate)}</span>
                </div>
                <div className="ed-entry-row ed-entry-row--sub">
                  <em className="ed-entry-secondary">
                    {[ed.studyType, ed.area].filter(Boolean).join(' em ')}
                    {ed.score ? ` — ${ed.score}` : ''}
                  </em>
                </div>
              </div>
            ))}
          </section>
        )}

        {projects && projects.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Projetos &amp; Publicações</h2>
            {projects.map((p, idx) => (
              <div key={idx} className="ed-entry ed-entry--compact">
                <div className="ed-entry-row">
                  <span className="ed-entry-primary">
                    <strong>{p.name}</strong>
                    {p.keywords && p.keywords.length > 0 && (
                      <em className="ed-inline-stack"> — {p.keywords.join(', ')}</em>
                    )}
                  </span>
                  {p.url && (
                    <a className="ed-entry-link" href={p.url} target="_blank" rel="noopener noreferrer">
                      {cleanUrl(p.url)}
                    </a>
                  )}
                </div>
                {p.description && <p className="ed-entry-summary">{p.description}</p>}
                {p.highlights && p.highlights.length > 0 && (
                  <ul className="ed-bullets">
                    {p.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        )}

        {skills && skills.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Competências Técnicas</h2>
            <div className="ed-skills-lines">
              {skills.map((s, idx) => (
                <div key={idx} className="ed-skill-line">
                  <strong>{s.name}:</strong>{' '}
                  <span>{(s.keywords || []).join(', ')}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {((certificates && certificates.length > 0) || (languages && languages.length > 0)) && (
          <section className="ed-section" data-fit-priority="low">
            <h2 className="ed-section-heading">Certificações &amp; Idiomas</h2>
            {certificates && certificates.length > 0 && (
              <div className="ed-skill-line">
                <strong>Certificações:</strong>{' '}
                <span>
                  {certificates
                    .map((c) => [c.name, c.issuer ? `(${c.issuer}${c.date ? `, ${c.date}` : ''})` : c.date].filter(Boolean).join(' '))
                    .join(' · ')}
                </span>
              </div>
            )}
            {languages && languages.length > 0 && (
              <div className="ed-skill-line">
                <strong>Idiomas:</strong>{' '}
                <span>{languages.map((l) => `${l.language} (${l.fluency})`).join(' · ')}</span>
              </div>
            )}
          </section>
        )}
      </article>
    </CVPageCard>
  )
}
