import { useEffect } from 'react'
import BackgroundScene from './components/BackgroundScene'
import PageStage from './components/PageStage'
import TOC from './components/TOC'
import { pageController } from './lib/pageController'
import styles from './App.module.css'

/**
 * One single page. Particle cloud is the entire visual medium; HTML on
 * top provides the small subtitle / meta / links. Navigation never
 * scrolls — it triggers a flow-matching transition of the particle
 * field. TOC entries, page clicks, and wheel events all funnel into
 * the same page controller.
 */
export default function App() {
  // page-level click → next page (unless click is on a button/link)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('a, button, [data-no-advance]')) return
      pageController.next()
    }
    window.addEventListener('click', onClick)
    return () => window.removeEventListener('click', onClick)
  }, [])

  return (
    <div className={styles.app}>
      <BackgroundScene />
      <PageStage />
      <TOC />
    </div>
  )
}
