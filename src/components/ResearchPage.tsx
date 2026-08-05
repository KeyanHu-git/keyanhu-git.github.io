import type { CSSProperties } from 'react'
import type { PageDef, WorkEntry } from '../content/pages'
import styles from './ResearchPage.module.css'

interface ResearchPageProps {
  page: PageDef
  opacity: number
  titleY?: number
  imageWidth?: number
}

export default function ResearchPage({
  page,
  opacity,
  titleY = 20,
  imageWidth = 24,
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
}: {
  paper: WorkEntry
  number: string
  eager: boolean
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
        <img
          src={paper.image}
          alt={paper.imageAlt}
          style={{ objectPosition: paper.imagePosition }}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
        />
        <span aria-hidden="true">representative figure</span>
      </figure>
    </li>
  )
}
