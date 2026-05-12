import { useEffect, useState } from 'react'
import { pageController, type PageState } from '../lib/pageController'
import { PAGES } from '../lib/pages'
import styles from './TOC.module.css'

/**
 * Right-edge table of contents. Visible at all times, low-strength so
 * the central particle word always wins the eye; cinnabar dot + label
 * marks the active page; clicking an entry triggers a flow transition.
 */
export default function TOC() {
  const [state, setState] = useState<PageState>(pageController.getState())

  useEffect(() => {
    const unsub = pageController.subscribe(setState)
    return () => { unsub() }
  }, [])

  const transitioning = state.phase !== 'idle'

  return (
    <nav className={styles.toc} aria-label="Pages">
      <ul>
        {PAGES.map((p) => {
          const active = p.id === state.currentId
          const pending = state.pendingId === p.id
          return (
            <li key={p.id}>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  pageController.goTo(p.id)
                }}
                disabled={transitioning}
                className={`${styles.item} ${active ? styles.active : ''} ${pending ? styles.pending : ''}`}
              >
                <span className={styles.dot} aria-hidden="true" />
                <span className={styles.label}>{p.tocLabel}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
