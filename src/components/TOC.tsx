import { pageController } from '../flow/pageController'
import { useStore } from '../flow/useStore'
import { PAGES } from '../content/pages'
import styles from './TOC.module.css'

/**
 * A silent chapter ruler. Visible numbers would duplicate the page's own
 * eyebrow and compete with the scene, so the ruler communicates state only
 * through length and colour. The full page labels remain available to
 * assistive technology through each button's aria-label.
 */
export default function TOC() {
  const state = useStore(pageController.store)
  // Enter the closing layout before the eye arrives and retain it for the
  // complete about -> home exit while currentId is still `about`.
  const closingMode = state.currentId === 'about' || state.toId === 'about'

  return (
    <nav
      className={`${styles.toc} ${closingMode ? styles.tocClosing : ''}`}
      aria-label="Pages"
    >
      <ul>
        {PAGES.map((p) => {
          const active = p.id === state.currentId
          const pending = state.toId === p.id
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
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
