import type { CSSProperties, ReactNode, Ref } from 'react'
import { getAuthorOrcidUrl } from '../content/authorProfiles'
import type { PageDef, WorkEntry } from '../content/pages'
import styles from './ResearchPage.module.css'

interface ResearchPageProps {
  page: PageDef
  opacity: number
  titleY?: number
  imageWidth?: number
  renderFigure?: (paper: WorkEntry, eager: boolean) => ReactNode
  figureCaption?: string | null
  layerRef?: Ref<HTMLElement>
  visualizeNoAdvanceZones?: boolean
}

export default function ResearchPage({
  page,
  opacity,
  titleY = 20,
  imageWidth = 21,
  renderFigure,
  figureCaption = 'representative figure',
  layerRef,
  visualizeNoAdvanceZones = false,
}: ResearchPageProps) {
  const layerStyle = {
    opacity,
    pointerEvents: opacity > 0.52 ? 'auto' : 'none',
    '--research-title-y': `${titleY}vh`,
    '--research-image-width': `${imageWidth}%`,
  } as CSSProperties

  return (
    <section
      ref={layerRef}
      className={`${styles.layer} ${visualizeNoAdvanceZones ? styles.zoneVisualization : ''}`}
      style={layerStyle}
      aria-hidden={opacity < 0.05}
    >
      <h1 className={styles.srOnly}>{page.title}</h1>
      <p
        className={styles.subtitle}
        dangerouslySetInnerHTML={{ __html: page.subtitle }}
      />

      <div
        className={styles.paperViewport}
        data-native-scroll
        data-page-id={page.id}
      >
        <ol className={styles.paperList}>
          {(page.works ?? []).map((paper, index) => (
            <PaperRow
              key={paper.id}
              paper={paper}
              eager={index === 0}
              renderFigure={renderFigure}
              figureCaption={figureCaption}
            />
          ))}
        </ol>
      </div>
    </section>
  )
}

function PaperRow({
  paper,
  eager,
  renderFigure,
  figureCaption,
}: {
  paper: WorkEntry
  eager: boolean
  renderFigure?: (paper: WorkEntry, eager: boolean) => ReactNode
  figureCaption: string | null
}) {
  const [year, month] = paper.published.split('-')

  return (
    <li className={styles.paperRow} data-no-advance>
      <div className={styles.paperCopy}>
        <time className={styles.paperDate} dateTime={paper.published}>
          <span className={styles.dateFull}>{year}.{month}</span>
          <span className={styles.dateCompact}>{year.slice(-2)}.{month}</span>
        </time>
        <h2>{paper.title}</h2>
        <p className={styles.authors}>
          {paper.authors.map((author, index) => {
            const orcidUrl = getAuthorOrcidUrl(author)

            return (
              <span
                key={author}
                className={`${styles.authorToken} ${author === 'Keyan Hu' ? styles.selfAuthor : ''}`}
              >
                {orcidUrl ? (
                  <a
                    className={styles.authorLink}
                    href={orcidUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${author} — ORCID profile`}
                    title={`${author} · ORCID`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <span className={styles.authorInk}>{author}</span>
                    <span className={styles.authorReveal} aria-hidden="true">
                      {author}
                    </span>
                  </a>
                ) : (
                  author
                )}
                {index < paper.authors.length - 1 ? ', ' : ''}
              </span>
            )
          })}
        </p>
        <div className={styles.paperFooter}>
          <p className={styles.venue}>
            <span className={styles.venueName}>{paper.venue}</span>
            {' '}
            <span className={styles.venueRole}>{paper.role}</span>
          </p>
          {paper.links && paper.links.length > 0 && (
            <ul className={styles.links}>
              {paper.links.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {link.label} <span aria-hidden="true">↗</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <figure className={styles.figure}>
        {renderFigure ? renderFigure(paper, eager) : (
          <img
            src={paper.image}
            alt={paper.imageAlt}
            style={{ objectPosition: paper.imagePosition }}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
          />
        )}
        {figureCaption && <span aria-hidden="true">{figureCaption}</span>}
      </figure>
    </li>
  )
}
