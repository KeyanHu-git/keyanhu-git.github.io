import { pageController } from '../flow/pageController'
import { useStore } from '../flow/useStore'
import { PAGES } from '../content/pages'
import styles from './TOC.module.css'

/**
 * Right-edge table of contents. Visible at all times; cinnabar dot +
 * label marks the active page; dusty-purple pulse marks the pending
 * target during a transition. Clicking an entry triggers a flow
 * transition through the page controller.
 */
export default function TOC() {
  const state = useStore(pageController.store)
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
