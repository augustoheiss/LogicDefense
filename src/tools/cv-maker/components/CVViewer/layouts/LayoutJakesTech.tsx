import React from 'react'
import type { BaseLayoutProps } from './types'
import { CVPageCard } from '../renderers/CVPageCard'
import { IconMail, IconPhone, IconMapPin, IconGlobe, renderNetworkIcon } from '../../blocks/MonoIcons'

function formatPeriod(start?: string, end?: string | null): string {
  if (!start && !end) return ''
  if (start && !end) return `${start} – Atual`
  return [start, end].filter(Boolean).join(' – ')
}

function cleanUrl(url?: string): string {
  return (url || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
}

/**
 * Global Preset 02 — Jake's Tech (Overleaf Jake's Resume / RenderCV Big Tech Engineering Gold Standard)
 * Maximum ATS density, monochrome vector micro-icons, surgical 2-line headers, 2-col inline skills grid.
 */
export const LayoutJakesTech: React.FC<BaseLayoutProps> = ({
  data,
  pageNumber = 1,
  totalPages = 1,
  pageLabel = 'Currículo',
}) => {
  const { basics, work, education, projects, skills, certificates, languages } = data
  const locationStr = basics.location
    ? [basics.location.city, basics.location.region, basics.location.countryCode].filter(Boolean).join(', ')
    : ''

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
      <article className="cv-editorial-sheet cv-preset-jakes">
        <header className="ed-jakes-header">
          <h1 className="ed-name">{basics.name}</h1>
          {basics.label && <div className="ed-role">{basics.label}</div>}
          <div className="ed-jakes-contacts">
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
            {basics.profiles?.map((p, i) => (
              <a key={i} href={p.url} target="_blank" rel="noopener noreferrer">
                {renderNetworkIcon(p.network, 10.5)} {p.username}
              </a>
            ))}
          </div>
        </header>

        {basics.summary && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Resumo</h2>
            <p className="ed-summary">{basics.summary}</p>
          </section>
        )}

        {work && work.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Experiência</h2>
            {work.map((w, idx) => (
              <div key={idx} className="ed-entry">
                <div className="ed-entry-row">
                  <strong className="ed-entry-primary">{w.position}</strong>
                  <span className="ed-entry-date">{formatPeriod(w.startDate, w.endDate)}</span>
                </div>
                <div className="ed-entry-row ed-entry-row--sub">
                  <em className="ed-entry-secondary">{w.company || w.name}</em>
                  {w.location && <span className="ed-entry-right">{w.location}</span>}
                </div>
                {w.highlights && w.highlights.length > 0 ? (
                  <ul className="ed-bullets">
                    {w.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                ) : (
                  w.summary && <p className="ed-entry-summary">{w.summary}</p>
                )}
              </div>
            ))}
          </section>
        )}

        {projects && projects.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Projetos</h2>
            {projects.map((p, idx) => (
              <div key={idx} className="ed-entry ed-entry--compact">
                <div className="ed-entry-row">
                  <span className="ed-entry-primary">
                    <strong>{p.name}</strong>
                    {p.keywords && p.keywords.length > 0 && (
                      <span className="ed-tech-pipe">
                        {' '}| <em>{p.keywords.join(', ')}</em>
                      </span>
                    )}
                  </span>
                  {p.url && (
                    <a className="ed-entry-link" href={p.url} target="_blank" rel="noopener noreferrer">
                      {cleanUrl(p.url)}
                    </a>
                  )}
                </div>
                {p.highlights && p.highlights.length > 0 ? (
                  <ul className="ed-bullets">
                    {p.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                ) : (
                  p.description && (
                    <ul className="ed-bullets">
                      <li>{p.description}</li>
                    </ul>
                  )
                )}
              </div>
            ))}
          </section>
        )}

        {skills && skills.length > 0 && (
          <section className="ed-section">
            <h2 className="ed-section-heading">Stack &amp; Competências Técnicas</h2>
            <div className="ed-jakes-skills-grid">
              {skills.map((s, idx) => (
                <div key={idx} className="ed-jakes-skill-row">
                  <strong className="ed-jakes-skill-cat">{s.name}:</strong>
                  <span className="ed-jakes-skill-list">{(s.keywords || []).join(', ')}</span>
                </div>
              ))}
            </div>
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
                    {ed.score ? ` (${ed.score})` : ''}
                  </em>
                </div>
              </div>
            ))}
          </section>
        )}

        {((certificates && certificates.length > 0) || (languages && languages.length > 0)) && (
          <section className="ed-section" data-fit-priority="low">
            <h2 className="ed-section-heading">Certificações &amp; Idiomas</h2>
            <div className="ed-jakes-skills-grid">
              {certificates && certificates.length > 0 && (
                <div className="ed-jakes-skill-row">
                  <strong className="ed-jakes-skill-cat">Certificações:</strong>
                  <span className="ed-jakes-skill-list">
                    {certificates.map((c) => `${c.name}${c.date ? ` (${c.date})` : ''}`).join(' · ')}
                  </span>
                </div>
              )}
              {languages && languages.length > 0 && (
                <div className="ed-jakes-skill-row">
                  <strong className="ed-jakes-skill-cat">Idiomas:</strong>
                  <span className="ed-jakes-skill-list">
                    {languages.map((l) => `${l.language} — ${l.fluency}`).join(' · ')}
                  </span>
                </div>
              )}
            </div>
          </section>
        )}
      </article>
    </CVPageCard>
  )
}
