import { Link, Navigate, useParams } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import { findDiaryEntry } from '../data/diary'
import { diaryDateLabel } from '../data/diarySearch'

function extractYoutubeVideoId(href?: string): string | null {
  if (!href) return null
  try {
    const u = new URL(href)
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0]
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
    }
    if (u.hostname === 'www.youtube.com' || u.hostname === 'youtube.com') {
      const id = u.searchParams.get('v') || ''
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
    }
  } catch {
    return null
  }
  return null
}

export function DiarioPostPage() {
  const { slug } = useParams()
  const entry = findDiaryEntry(slug)

  if (!entry) return <Navigate to="/diario" replace />

  return (
    <article className="diario diario-post">
      <p className="diario-post__crumb">
        <Link to="/">Início</Link>
        <span aria-hidden="true"> · </span>
        <Link to="/diario">Diário de bordo</Link>
        <span aria-hidden="true"> · </span>
        <span>{entry.edition}</span>
      </p>

      <header className="diario-post__header">
        <p className="diario-filter__meta">
          {entry.edition} · {diaryDateLabel(entry.date)} · {entry.readingMinutes} min de leitura
        </p>
        <h1>{entry.title}</h1>
        <p className="diario-hero__sub">{entry.subtitle}</p>
        <ul className="diario-axes" aria-label="Eixos">
          {entry.axes.map((axis) => (
            <li key={axis}>{axis}</li>
          ))}
        </ul>
      </header>

      <aside className="diario-seal">
        <p className="diario-seal__label">Selo do martelo</p>
        <p>{entry.disclosure}</p>
      </aside>

      <div className="prose diario-article">
        <ReactMarkdown
          components={{
            a({ href, children }) {
              const ytId = extractYoutubeVideoId(href)
              const label = typeof children === 'string' ? children : ''
              if (ytId && label.toLowerCase().startsWith('vídeo:')) {
                const title = label.replace(/^vídeo:\s*/i, '').trim() || 'Vídeo tutorial Sekundo'
                return (
                  <span className="diario-video-embed">
                    <iframe
                      src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`}
                      title={title}
                      loading="lazy"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                    />
                    <a
                      href={`https://youtu.be/${ytId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="diario-video-embed__caption"
                    >
                      ▶ {title} (abrir no YouTube ↗)
                    </a>
                  </span>
                )
              }
              const isExternal = Boolean(href && /^https?:\/\//i.test(href))
              return (
                <a
                  href={href}
                  {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  {children}
                </a>
              )
            },
            img({ src, alt }) {
              return (
                <span className="diario-figure" role="figure" aria-label={alt || 'Imagem do artigo'}>
                  <img src={src} alt={alt || ''} loading="lazy" />
                  {alt ? <span className="diario-figure__caption">{alt}</span> : null}
                </span>
              )
            },
          }}
        >
          {entry.body}
        </ReactMarkdown>
      </div>

      <p className="diario-post__back">
        <Link to="/diario">← Todos os diários</Link>
      </p>
    </article>
  )
}
