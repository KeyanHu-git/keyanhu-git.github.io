import type { CSSProperties, ReactNode } from 'react'
import type { PageDef, WorkEntry } from '../content/pages'
import styles from './ResearchPage.module.css'

interface ResearchPageProps {
  page: PageDef
  opacity: number
  titleY?: number
  imageWidth?: number
  renderFigure?: (paper: WorkEntry, eager: boolean) => ReactNode
  figureCaption?: string | null
}

export default function ResearchPage({
  page,
  opacity,
  titleY = 20,
  imageWidth = 24,
  renderFigure,
  figureCaption = 'representative figure',
}: ResearchPageProps) {
  const pageIndex = page.tocLabel.trim().split(/\s+/)[0]
  const layerStyle = {
    opacity,
    pointerEvents: opacity > 0.52 ? 'auto' : 'none',
    '--research-title-y': `${titleY}vh`,
    '--research-image-width': `${imageWidth}%`,
  } as CSSProperties

  return (
    <section
      className={styles.layer}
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
        data-no-advance
        data-native-scroll
        data-page-id={page.id}
      >
        <ol className={styles.paperList}>
          {(page.works ?? []).map((paper, index) => (
            <PaperRow
              key={paper.id}
              paper={paper}
              number={`${pageIndex}.${index + 1}`}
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
  number,
  eager,
  renderFigure,
  figureCaption,
}: {
  paper: WorkEntry
  number: string
  eager: boolean
  renderFigure?: (paper: WorkEntry, eager: boolean) => ReactNode
  figureCaption: string | null
}) {
  return (
    <li className={styles.paperRow}>
      <div className={styles.paperCopy}>
        <p className={styles.paperIndex}>{number}</p>
        <h2>{paper.title}</h2>
        <p className={styles.authors}>
          {paper.authors.map((author, index) => (
            <span
              key={author}
              className={author === 'Keyan Hu' ? styles.selfAuthor : undefined}
            >
              {author}{index < paper.authors.length - 1 ? ', ' : ''}
            </span>
          ))}
        </p>
        <div className={styles.paperFooter}>
          <p className={styles.venue}>// {paper.venue} · {paper.role}</p>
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
