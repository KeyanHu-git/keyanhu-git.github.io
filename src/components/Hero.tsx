import { useEffect, useRef, useState } from 'react'
import { useParticleHeading } from '../lib/useParticleHeading'
import styles from './Hero.module.css'

const TOTAL_STEPS = 50
const SUBTITLE = 'Notes on conditional diffusion, cross-modal generative\nmodels, and the work of boundaries.'

const CYCLE = {
  SAMPLE_START: 0.4,
  SAMPLE_END:   2.4,
  REST_END:     7.0,
  RELEASE_END:  9.5,
  TOTAL:        13.0
}

/**
 * Hero — the RAF loop runs at 60Hz, but state changes ONCE per phase
 * transition. The live step counter is written directly to the DOM via
 * ref to avoid causing 60 React re-renders per second (the previous
 * version's biggest perf cost).
 */
export default function Hero() {
  const heroRef = useRef<HTMLElement>(null)
  const nameAnchor = useRef<HTMLDivElement>(null)
  const stepLabelRef = useRef<HTMLParagraphElement>(null)
  const subtitleRef = useRef<HTMLParagraphElement>(null)
  const caretRef = useRef<HTMLSpanElement>(null)
  const bindRef = useRef(0)
  const phaseRef = useRef<'pre' | 'sampling' | 'settled'>('pre')

  // we *only* re-render React for cross-component CSS class shifts
  // (e.g. "metadata visible") — a handful per page lifetime, not per frame.
  const [phaseState, setPhaseState] = useState<'pre' | 'sampling' | 'settled'>('pre')
  const [subtitleStarted, setSubtitleStarted] = useState(false)

  useEffect(() => {
    let alive = true
    let raf = 0
    let cycleAnchor = 0
    const t0 = performance.now()

    const tick = () => {
      if (!alive) return
      const tSec = (performance.now() - t0) / 1000
      const ct = tSec - cycleAnchor

      let bind = 0
      let p: 'pre' | 'sampling' | 'settled' = 'pre'
      if (ct < CYCLE.SAMPLE_START) { bind = 0; p = 'pre' }
      else if (ct < CYCLE.SAMPLE_END) {
        const u = (ct - CYCLE.SAMPLE_START) / (CYCLE.SAMPLE_END - CYCLE.SAMPLE_START)
        bind = 1 - Math.pow(1 - u, 2.4); p = 'sampling'
      } else if (ct < CYCLE.REST_END) { bind = 1; p = 'settled' }
      else if (ct < CYCLE.RELEASE_END) {
        const u = (ct - CYCLE.REST_END) / (CYCLE.RELEASE_END - CYCLE.REST_END)
        bind = 1 - u; p = 'settled'
      } else if (ct < CYCLE.TOTAL) { bind = 0; p = 'settled' }
      else { cycleAnchor += CYCLE.TOTAL; bind = 0; p = 'settled' }

      bindRef.current = bind

      // update phase state (and DOM-bound CSS) ONLY when it changes
      if (p !== phaseRef.current) {
        phaseRef.current = p
        setPhaseState(p)
      }

      // direct-DOM step counter — bypass React entirely
      if (stepLabelRef.current && tSec < CYCLE.SAMPLE_END) {
        const u = Math.max(0, Math.min(1, (ct - CYCLE.SAMPLE_START) / (CYCLE.SAMPLE_END - CYCLE.SAMPLE_START)))
        const step = Math.round((1 - Math.pow(1 - u, 2.4)) * TOTAL_STEPS)
        const sigma = Math.max(0, 1 - step / TOTAL_STEPS)
        stepLabelRef.current.textContent = p === 'pre'
          ? '// awaiting sample'
          : `// ${String(step).padStart(2, '0')} / ${TOTAL_STEPS} · σ ${sigma.toFixed(2)} · seed 0x4b`
      }

      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { alive = false; cancelAnimationFrame(raf) }
  }, [])

  // typewriter the subtitle once we settle for the first time
  useEffect(() => {
    if (phaseState !== 'settled' || subtitleStarted) return
    setSubtitleStarted(true)
    const delay = setTimeout(() => {
      let i = 0
      const subTarget = subtitleRef.current
      const caret = caretRef.current
      const id = setInterval(() => {
        i += 1
        if (subTarget) {
          // render line breaks; only update textContent of the inner span
          const slice = SUBTITLE.slice(0, i)
          subTarget.innerHTML = slice
            .split('\n')
            .map((line) => line)
            .join('<br>')
        }
        if (i >= SUBTITLE.length) {
          clearInterval(id)
          if (caret) caret.style.display = 'none'
        }
      }, 18)
    }, 350)
    return () => clearTimeout(delay)
  }, [phaseState, subtitleStarted])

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
      <h1 className={styles.srOnly}>Keyan Hu — notes on conditional diffusion, cross-modal generative models, and the work of boundaries.</h1>

      <div ref={nameAnchor} className={styles.nameAnchor} aria-hidden="true" />

      <div className={styles.belowName}>
        <p
          ref={stepLabelRef}
          className={`${styles.metadata} ${phaseState !== 'pre' ? styles.metadataVisible : ''}`}
          aria-hidden="true"
        >
          // awaiting sample
        </p>

        <p
          className={`${styles.subtitle} ${subtitleStarted ? styles.subtitleVisible : ''}`}
          aria-hidden="true"
        >
          <span ref={subtitleRef} />
          <span ref={caretRef} className={styles.caret}>▍</span>
        </p>
      </div>
    </section>
  )
}
