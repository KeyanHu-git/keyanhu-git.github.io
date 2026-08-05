import { pageController } from '../flow/pageController'
import { useStore } from '../flow/useStore'
import { PAGES } from '../content/pages'
import styles from './TOC.module.css'

/**
 * Desktop: a quiet chapter ruler whose labels surface on approach/focus.
 * Compact layouts keep the established bottom progress navigation.
 */
export default function TOC() {
  const state = useStore(pageController.store)

  return (
    <nav
      className={`${styles.toc} ${state.currentId === 'about' ? styles.tocClosing : ''}`}
      aria-label="Pages"
    >
      <ul>
        {PAGES.map((p) => {
          const active = p.id === state.currentId
          const pending = state.toId === p.id
          const [index, ...nameParts] = p.tocLabel.trim().split(/\s+/)
          return (
            <li key={p.id}>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  pageController.goTo(p.id)
                }}
                className={`${styles.item} ${active ? styles.active : ''} ${pending ? styles.pending : ''}`}
                aria-label={p.tocLabel}
                aria-current={active ? 'page' : undefined}
              >
                <span className={styles.dot} aria-hidden="true" />
                <span className={styles.label} aria-hidden="true">
                  <span className={styles.index}>{index}</span>
                  <span className={styles.name}>{nameParts.join(' ')}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
