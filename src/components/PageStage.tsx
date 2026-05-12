import { useEffect, useState } from 'react'
import { pageController, type PageState } from '../lib/pageController'
import { PAGES, type PageDef } from '../lib/pages'
import styles from './PageStage.module.css'

/**
 * The HTML overlay that lives on top of the particle canvas.
 *
 * It holds:
 *   • A centred anchor at 42% viewport height — *only* a layout
 *     reference; the giant word is rendered by particles. We render
 *     a screen-reader h1 for accessibility.
 *   • The subtitle / meta / links of the active page (below the
 *     anchor). These fade out during the release phase and fade in
 *     during settling, so the page's text reads as a single
 *     coordinated breath with the particles.
 */
export default function PageStage() {
  const [state, setState] = useState<PageState>(pageController.getState())

  useEffect(() => {
    const unsub = pageController.subscribe(setState)
    return () => { unsub() }
  }, [])

  const def: PageDef = PAGES.find((p) => p.id === state.currentId)!

  // overlay opacity: full when idle, dipping during release, recovering
  // during settling — synced with the particle bind ramp.
  let textOpacity = 1
  if (state.phase === 'release') textOpacity = 1 - state.phaseProgress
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
