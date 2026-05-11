import { useEffect, useRef, useState } from 'react'
import { useParticleHeading } from '../lib/useParticleHeading'
import styles from './Hero.module.css'

const TOTAL_STEPS = 50
const SUBTITLE =
  'Notes on conditional diffusion, cross-modal generative models,\nand the quiet work of boundaries.'

const TIMING = {
  SAMPLE_START_MS: 400,
  SAMPLE_END_MS:  2400,
  /** After settling, bind stays high until the user scrolls away. No looping. */
}

/**
 * Hero — single sampler pass:
 *   t=0       black canvas
 *   t=400ms   particles begin converging toward "Keyan Hu"
 *   t=2400ms  bind=1, name resolved
 *   t=2750ms  metadata mono line fades in
 *   t=3100ms  subtitle typewriter starts
 *   thereafter, bind stays at 1; particles hold the name with gentle drift.
 *
 * No re-sample loop. The wow is the door — once the user enters, the
 * particle cloud holds the name as long as the hero is visible; it
 * fades out smoothly as soon as the user scrolls toward the issue.
 */
export default function Hero() {
  const heroRef = useRef<HTMLElement>(null)
  const nameAnchor = useRef<HTMLDivElement>(null)
  const stepLabelRef = useRef<HTMLParagraphElement>(null)
  const subtitleRef = useRef<HTMLSpanElement>(null)
  const caretRef = useRef<HTMLSpanElement>(null)
  const bindRef = useRef(0)
  const [metadataVisible, setMetadataVisible] = useState(false)
  const [subtitleVisible, setSubtitleVisible] = useState(false)

  useEffect(() => {
    let alive = true
    let raf = 0
    const t0 = performance.now()
    let metadataKicked = false
    let subtitleKicked = false

    const tick = () => {
      if (!alive) return
      const t = performance.now() - t0

      let bind: number
      if (t < TIMING.SAMPLE_START_MS) bind = 0
      else if (t < TIMING.SAMPLE_END_MS) {
        const u = (t - TIMING.SAMPLE_START_MS) /
          (TIMING.SAMPLE_END_MS - TIMING.SAMPLE_START_MS)
        // easeOutQuart — quick at start, gentle finish
        bind = 1 - Math.pow(1 - u, 2.4)
      } else {
        bind = 1
      }

      // scroll-aware kill: as soon as the user starts to scroll, bind
      // crashes proportionally. By the time they've scrolled 30% of
      // viewport height bind is 0 — particles release, FBO clears,
      // no laddered ghost in the transition zone.
      const scrolled = window.scrollY
      const killStart = window.innerHeight * 0.05
      const killEnd   = window.innerHeight * 0.30
      const killProg = Math.max(0, Math.min(1,
        (scrolled - killStart) / (killEnd - killStart)
      ))
      bind *= (1 - killProg)

      bindRef.current = bind

      // direct-DOM step counter — bypass React
      if (stepLabelRef.current && t < TIMING.SAMPLE_END_MS + 200) {
        const u = Math.max(0, Math.min(1,
          (t - TIMING.SAMPLE_START_MS) /
          (TIMING.SAMPLE_END_MS - TIMING.SAMPLE_START_MS)
        ))
        const step = Math.round((1 - Math.pow(1 - u, 2.4)) * TOTAL_STEPS)
        const sigma = Math.max(0, 1 - step / TOTAL_STEPS)
        stepLabelRef.current.textContent = t < TIMING.SAMPLE_START_MS
          ? '// awaiting sample'
          : `// ${String(step).padStart(2, '0')} / ${TOTAL_STEPS} · σ ${sigma.toFixed(2)} · seed 0x4b`
      }

      if (!metadataKicked && t > 2750) {
        metadataKicked = true
        setMetadataVisible(true)
      }
      if (!subtitleKicked && t > 3100) {
        subtitleKicked = true
        setSubtitleVisible(true)
      }

      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { alive = false; cancelAnimationFrame(raf) }
  }, [])

  // typewriter the subtitle once it becomes visible
  useEffect(() => {
    if (!subtitleVisible) return
    let i = 0
    const id = setInterval(() => {
      i += 1
      const slice = SUBTITLE.slice(0, i)
      if (subtitleRef.current) {
        subtitleRef.current.innerHTML = slice
          .split('\n')
          .join('<br>')
      }
      if (i >= SUBTITLE.length) {
        clearInterval(id)
        if (caretRef.current) caretRef.current.style.display = 'none'
      }
    }, 18)
    return () => clearInterval(id)
  }, [subtitleVisible])

  useParticleHeading({
    id: 'hero',
    text: 'Keyan',
    italicSuffix: {
      text: ' Hu',
      font: (px) => `italic 300 ${px}px/0.92 "Fraunces", Georgia, serif`
    },
    font: (px) => `300 ${px}px/0.92 "Fraunces", Georgia, serif`,
    getFontPx: () => Math.min(window.innerWidth * 0.14, 220),
    bind: () => bindRef.current,
    elRef: heroRef,
    anchorRef: nameAnchor
  })

  return (
    <section ref={heroRef} className={styles.hero}>
      <h1 className={styles.srOnly}>
        Keyan Hu — notes on conditional diffusion, cross-modal generative models,
        and the work of boundaries.
      </h1>

      <div ref={nameAnchor} className={styles.nameAnchor} aria-hidden="true" />

      <div className={styles.belowName}>
        <p
          ref={stepLabelRef}
          className={`${styles.metadata} ${metadataVisible ? styles.metadataVisible : ''}`}
          aria-hidden="true"
        >
          // awaiting sample
        </p>

        <p
          className={`${styles.subtitle} ${subtitleVisible ? styles.subtitleVisible : ''}`}
          aria-hidden="true"
        >
          <span ref={subtitleRef} />
          <span ref={caretRef} className={styles.caret}>▍</span>
        </p>
      </div>

      <div className={styles.scrollHint} aria-hidden="true">
        <span>scroll</span>
        <span className={styles.scrollLine} />
      </div>
    </section>
  )
}
