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
 * Global Preset 03 — Swiss Editorial (Swiss International Typographic Style / Typst Brilliant-CV)
 * Asymmetric 21%/79% architectural grid, 0.5pt rules, monochrome SVGs, 100% ATS-first DOM order.
 */
export const LayoutSwissEditorial: React.FC<BaseLayoutProps> = ({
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
      <article className="cv-editorial-sheet cv-preset-swiss">
        <header className="ed-swiss-masthead">
          <div className="ed-swiss-identity">
            <h1 className="ed-name">{basics.name}</h1>
            {basics.label && <div className="ed-role">{basics.label}</div>}
          </div>
          <div className="ed-swiss-contacts">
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
          <section className="ed-swiss-band">
            <h2 className="ed-swiss-rail">Perfil</h2>
            <div className="ed-swiss-body">
              <p className="ed-summary">{basics.summary}</p>
            </div>
          </section>
        )}

        {work && work.length > 0 && (
          <section className="ed-swiss-band">
            <h2 className="ed-swiss-rail">Experiência</h2>
            <div className="ed-swiss-body">
              {work.map((w, idx) => (
                <div key={idx} className="ed-entry">
                  <div className="ed-entry-row">
                    <strong className="ed-entry-primary">
                      {w.position}
                      <span className="ed-swiss-company"> · {w.company || w.name}</span>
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
            </div>
          </section>
        )}

        {projects && projects.length > 0 && (
          <section className="ed-swiss-band">
            <h2 className="ed-swiss-rail">Projetos</h2>
            <div className="ed-swiss-body">
              {projects.map((p, idx) => (
                <div key={idx} className="ed-entry ed-entry--compact">
                  <div className="ed-entry-row">
                    <strong className="ed-entry-primary">{p.name}</strong>
                    {p.url && (
                      <a className="ed-entry-link" href={p.url} target="_blank" rel="noopener noreferrer">
                        {cleanUrl(p.url)}
                      </a>
                    )}
                  </div>
                  {p.description && <p className="ed-entry-summary">{p.description}</p>}
                  {p.keywords && p.keywords.length > 0 && (
                    <div className="ed-swiss-tags">
                      {p.keywords.map((k, i) => (
                        <span key={i} className="ed-swiss-tag">{k}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {skills && skills.length > 0 && (
          <section className="ed-swiss-band">
            <h2 className="ed-swiss-rail">Competências</h2>
            <div className="ed-swiss-body">
              <div className="ed-skills-lines">
                {skills.map((s, idx) => (
                  <div key={idx} className="ed-skill-line">
                    <strong>{s.name}:</strong> <span>{(s.keywords || []).join(' · ')}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {education && education.length > 0 && (
          <section className="ed-swiss-band">
            <h2 className="ed-swiss-rail">Formação</h2>
            <div className="ed-swiss-body">
              {education.map((ed, idx) => (
                <div key={idx} className="ed-entry ed-entry--compact">
                  <div className="ed-entry-row">
                    <strong className="ed-entry-primary">
                      {[ed.studyType, ed.area].filter(Boolean).join(' em ')}
                    </strong>
                    <span className="ed-entry-date">{formatPeriod(ed.startDate, ed.endDate)}</span>
                  </div>
                  <div className="ed-entry-secondary">{ed.institution}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {((certificates && certificates.length > 0) || (languages && languages.length > 0)) && (
          <section className="ed-swiss-band" data-fit-priority="low">
            <h2 className="ed-swiss-rail">Credenciais</h2>
            <div className="ed-swiss-body">
              {certificates && certificates.length > 0 && (
                <div className="ed-skill-line">
                  <strong>Certificações:</strong>{' '}
                  <span>{certificates.map((c) => `${c.name}${c.date ? ` (${c.date})` : ''}`).join(' · ')}</span>
                </div>
              )}
              {languages && languages.length > 0 && (
                <div className="ed-skill-line">
                  <strong>Idiomas:</strong>{' '}
                  <span>{languages.map((l) => `${l.language} (${l.fluency})`).join(' · ')}</span>
                </div>
              )}
            </div>
          </section>
        )}
      </article>
    </CVPageCard>
  )
}
