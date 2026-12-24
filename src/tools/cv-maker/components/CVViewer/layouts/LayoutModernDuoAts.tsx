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
 * Global Preset 05 — Modern Duo ATS-First (2-Column Visual + Strict Linear ATS DOM Order)
 * CRITICAL INVARIANT: Header -> Main (Summary, Work, Projects, Education) come FIRST in the DOM,
 * and Sidebar (Skills, Certifications, Languages) comes SECOND in DOM, visually placed on left
 * via CSS Grid `grid-area`. Result: Stunning 2-column look + 100% ATS-safe binary text order!
 */
export const LayoutModernDuoAts: React.FC<BaseLayoutProps> = ({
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
      <article className="cv-editorial-sheet cv-preset-duo">
        {/* 1. DOM FIRST: Identity & Contacts */}
        <header className="ed-duo-header">
          <div>
            <h1 className="ed-name">{basics.name}</h1>
            {basics.label && <div className="ed-role">{basics.label}</div>}
          </div>
          <div className="ed-duo-contacts">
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

        <div className="ed-duo-grid">
          {/* 2. DOM SECOND (Visual Right Column): Core Experience & Education */}
          <main className="ed-duo-main">
            {basics.summary && (
              <section className="ed-section">
                <h2 className="ed-section-heading">Resumo Profissional</h2>
                <p className="ed-summary">{basics.summary}</p>
              </section>
            )}

            {work && work.length > 0 && (
              <section className="ed-section">
                <h2 className="ed-section-heading">Experiência Profissional</h2>
                {work.map((w, idx) => (
                  <div key={idx} className="ed-entry">
                    <div className="ed-entry-row">
                      <strong className="ed-entry-primary">{w.position}</strong>
                      <span className="ed-entry-date">{formatPeriod(w.startDate, w.endDate)}</span>
                    </div>
                    <div className="ed-entry-secondary">
                      {w.company || w.name}
                      {w.location ? ` · ${w.location}` : ''}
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
                <h2 className="ed-section-heading">Projetos em Destaque</h2>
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
              </section>
            )}
          </main>

          {/* 3. DOM THIRD (Visual Left Sidebar): Skills, Education, Certs, Languages */}
          <aside className="ed-duo-sidebar">
            {skills && skills.length > 0 && (
              <section className="ed-section">
                <h2 className="ed-section-heading">Competências</h2>
                {skills.map((s, idx) => (
                  <div key={idx} className="ed-duo-skill-group">
                    <div className="ed-duo-skill-name">{s.name}</div>
                    <div className="ed-duo-skill-tags">
                      {(s.keywords || []).map((k, i) => (
                        <span key={i} className="ed-duo-tag">{k}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {education && education.length > 0 && (
              <section className="ed-section">
                <h2 className="ed-section-heading">Formação</h2>
                {education.map((ed, idx) => (
                  <div key={idx} className="ed-duo-edu">
                    <strong className="ed-entry-primary">{[ed.studyType, ed.area].filter(Boolean).join(' em ')}</strong>
                    <div className="ed-entry-secondary">{ed.institution}</div>
                    <div className="ed-entry-date">{formatPeriod(ed.startDate, ed.endDate)}</div>
                  </div>
                ))}
              </section>
            )}

            {certificates && certificates.length > 0 && (
              <section className="ed-section" data-fit-priority="low">
                <h2 className="ed-section-heading">Certificações</h2>
                {certificates.map((c, idx) => (
                  <div key={idx} className="ed-duo-cert">
                    <div className="ed-duo-cert-name">{c.name}</div>
                    <div className="ed-entry-date">
                      {[c.issuer, c.date].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {languages && languages.length > 0 && (
              <section className="ed-section" data-fit-priority="low">
                <h2 className="ed-section-heading">Idiomas</h2>
                {languages.map((l, idx) => (
                  <div key={idx} className="ed-duo-lang-row">
                    <strong>{l.language}</strong>
                    <span>{l.fluency}</span>
                  </div>
                ))}
              </section>
            )}
          </aside>
        </div>
      </article>
    </CVPageCard>
  )
}
