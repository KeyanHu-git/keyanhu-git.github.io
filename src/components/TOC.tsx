import { pageController } from '../flow/pageController'
import { useStoreSelector } from '../flow/useStore'
import { PAGES } from '../content/pages'
import styles from './TOC.module.css'

/**
 * A silent chapter ruler. Visible numbers would duplicate the page's own
 * eyebrow and compete with the scene, so the ruler communicates state only
 * through length and colour. The full page labels remain available to
 * assistive technology through each button's aria-label.
 */
export default function TOC() {
  const currentId = useStoreSelector(pageController.store, (state) => state.currentId)
  const toId = useStoreSelector(pageController.store, (state) => state.toId)
  // Enter the closing layout before the eye arrives and retain it for the
  // complete about -> home exit while currentId is still `about`.
  const closingMode = currentId === 'about' || toId === 'about'

  return (
    <nav
      className={`${styles.toc} ${closingMode ? styles.tocClosing : ''}`}
      aria-label="Pages"
    >
      <ul>
        {PAGES.map((p) => {
          const active = p.id === currentId
          const pending = toId === p.id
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
