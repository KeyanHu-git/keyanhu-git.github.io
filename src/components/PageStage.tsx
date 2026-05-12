import { pageController } from '../flow/pageController'
import { useStore } from '../flow/useStore'
import { PAGES, type PageDef } from '../content/pages'
import styles from './PageStage.module.css'

/**
 * The HTML overlay that lives on top of the particle canvas.
 *
 * Holds the screen-reader title (for SEO + a11y; the visible giant
 * word is painted by particles), and the small subtitle / meta /
 * links of the active page. Text fades on the release+settle clock
 * so the page's HTML reads as one coordinated breath with the cloud.
 */
export default function PageStage() {
  const state = useStore(pageController.store)
  const def: PageDef = PAGES.find((p) => p.id === state.currentId)!

  let textOpacity = 1
  if (state.phase === 'release')      textOpacity = 1 - state.phaseProgress
  else if (state.phase === 'settling') textOpacity = state.phaseProgress

  return (
    <div className={styles.stage}>
      <h1 className={styles.srOnly}>
        Keyan Hu — {def.subtitle.replace(/<[^>]+>/g, ' ')}
      </h1>

      <div className={styles.anchor} aria-hidden="true" />

      <div
        className={styles.body}
        style={{ opacity: textOpacity }}
        aria-hidden="true"
      >
        <p
          className={styles.subtitle}
          dangerouslySetInnerHTML={{ __html: def.subtitle }}
        />
        {def.meta && <p className={styles.meta}>{def.meta}</p>}
        {def.links && def.links.length > 0 && (
          <ul className={styles.links}>
            {def.links.map((l) => (
              <li key={l.label}>
                <a
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                >
                  {l.label} <span aria-hidden="true">→</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
