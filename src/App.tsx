import BackgroundScene from './components/BackgroundScene'
import Hero from './components/Hero'
import Imprint from './components/Imprint'
import Issue from './components/Issue'
import styles from './App.module.css'

/**
 * Page composition:
 *   • Hero      — dark, cinematic, particle sampler converging "Keyan Hu"
 *   • Imprint   — cinnabar publisher's seal bridging the two colour systems
 *   • Issue     — paper-coloured editorial spread
 *
 * No fade gradient between hero and issue. The Imprint is the bridge —
 * it reframes the dark→paper contrast as the cover band of a printed
 * publication rather than a vestigial colour transition.
 */
export default function App() {
  return (
    <div className={styles.app}>
      <BackgroundScene />
      <main className={styles.main}>
        <Hero />
        <Imprint />
        <Issue />
      </main>
    </div>
  )
}
