import BackgroundScene from './components/BackgroundScene'
import Hero from './components/Hero'
import Issue from './components/Issue'
import styles from './App.module.css'

/**
 * Page composition:
 *   • Hero — dark, cinematic, particle sampler converging "Keyan Hu"
 *   • Issue — paper-coloured editorial spread (Magazine grid system)
 *
 * The particle canvas is mounted globally but its visibility is driven
 * by scroll: it fades out as the user leaves the hero and the page
 * transitions visually from dark to paper.
 */
export default function App() {
  return (
    <div className={styles.app}>
      <BackgroundScene />
      <main className={styles.main}>
        <Hero />
        <div className={styles.transition} aria-hidden="true" />
        <Issue />
      </main>
    </div>
  )
}
