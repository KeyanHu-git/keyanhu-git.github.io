import BackgroundScene from './components/BackgroundScene'
import Hero from './components/Hero'
import PixelDiffusion from './components/PixelDiffusion'
import Issue from './components/Issue'
import styles from './App.module.css'

/**
 * Three acts:
 *   1. Hero          — cinematic dark; particles converge into "Keyan Hu"
 *   2. PixelDiffusion — scroll-driven reverse-diffusion grid; noise → paper
 *   3. Issue         — a single paper-coloured personal page
 *
 * No Imprint band any more — the pixel-diffusion section *is* the bridge.
 * Form = content all the way: a real reverse-sampling trajectory takes
 * you from one visual language to the other.
 */
export default function App() {
  return (
    <div className={styles.app}>
      <BackgroundScene />
      <main className={styles.main}>
        <Hero />
        <PixelDiffusion />
        <Issue />
      </main>
    </div>
  )
}
