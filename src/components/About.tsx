import { useRef } from 'react'
import { useParticleHeading } from '../lib/useParticleHeading'
import styles from './About.module.css'

export default function About() {
  const ref = useRef<HTMLElement>(null)
  const anchor = useRef<HTMLDivElement>(null)

  useParticleHeading({
    id: 'about',
    text: 'Boundaries',
    font: (px) => `italic 300 ${px}px/0.92 "Fraunces", Georgia, serif`,
    getFontPx: () => Math.min(window.innerWidth * 0.1, 170),
    elRef: ref,
    anchorRef: anchor
  })

  return (
    <section ref={ref} className={styles.about} id="about">
      <div className={styles.inner}>
        <div ref={anchor} className={styles.particleAnchor} aria-hidden="true">
          <span className={styles.particleWord}><em>Boundaries</em></span>
        </div>
        <div className={styles.grid}>
          <div className={styles.body}>
            <p className={styles.lede}>
              I’m <em>Keyan Hu</em>,&nbsp;a graduate student at
              Central&nbsp;South&nbsp;University.
            </p>

            <p className={styles.bio}>
              I work on <em>conditional diffusion</em> and cross-modal
              generative models — and lately, on the ways{' '}
              <em>discriminative</em> and <em>diffusion-based</em>
              {' '}learning can be composed without one quietly dominating
              the other. The recent thread runs through dense
              segmentation, change detection, and boundary refinement.
            </p>

            <p className={styles.bio}>
              The thing that ties these together is small:
              <em> a representation rarely fails because it is wrong —
              it fails because it carries the wrong frequency band.</em>
            </p>

            <p className={styles.bioDim}>
              I write here when something we finished is interesting enough
              to be re-read by a stranger.
            </p>
          </div>

          <aside className={styles.contact}>
            <a href="mailto:phycheor@gmail.com" className={styles.contactLink}>
              <span className={styles.contactLabel}>email →</span>
              <span className={styles.contactValue}>phycheor@gmail.com</span>
            </a>
            <a
              href="https://github.com/KeyanHu-git"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.contactLink}
            >
              <span className={styles.contactLabel}>code →</span>
              <span className={styles.contactValue}>github.com/KeyanHu-git</span>
            </a>
          </aside>
        </div>

        <footer className={styles.footer}>
          <span>set in Fraunces · Inter · JetBrains Mono</span>
          <span>· 2026 ·</span>
        </footer>
      </div>
    </section>
  )
}
