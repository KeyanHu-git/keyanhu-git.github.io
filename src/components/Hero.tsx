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

export default function Hero() {
  const heroRef = useRef<HTMLElement>(null)
  const nameAnchor = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'pre' | 'sampling' | 'settled'>('pre')
  const [step, setStep] = useState(0)
  const [subtitleChars, setSubtitleChars] = useState(0)
  const bindRef = useRef(0)
  const t0Ref = useRef(performance.now())

  // particle-driven cycle: keeps cycling forever, drives the bind ref the
  // heading registration reads.
  useEffect(() => {
    let alive = true
    let raf = 0
    let cycleAnchor = 0

    const tick = () => {
      if (!alive) return
      const tSec = (performance.now() - t0Ref.current) / 1000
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
      if (tSec < CYCLE.SAMPLE_END) {
        const u = Math.max(0, Math.min(1, (ct - CYCLE.SAMPLE_START) / (CYCLE.SAMPLE_END - CYCLE.SAMPLE_START)))
        setStep(Math.round((1 - Math.pow(1 - u, 2.4)) * TOTAL_STEPS))
      }
      setPhase(p)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { alive = false; cancelAnimationFrame(raf) }
  }, [])

  useEffect(() => {
    if (phase !== 'settled' || subtitleChars > 0) return
    const delay = setTimeout(() => {
      let i = 0
      const id = setInterval(() => {
        i += 1
        setSubtitleChars(i)
        if (i >= SUBTITLE.length) clearInterval(id)
      }, 18)
    }, 350)
    return () => clearTimeout(delay)
  }, [phase, subtitleChars])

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

  const sigma = Math.max(0, 1 - step / TOTAL_STEPS)
  const stepLabel = phase === 'pre'
    ? '// awaiting sample'
    : `// ${String(step).padStart(2, '0')} / ${TOTAL_STEPS} · σ ${sigma.toFixed(2)} · seed 0x4b`

  return (
    <section ref={heroRef} className={styles.hero}>
      <h1 className={styles.srOnly}>Keyan Hu — notes on conditional diffusion, cross-modal generative models, and the work of boundaries.</h1>

      <div ref={nameAnchor} className={styles.nameAnchor} aria-hidden="true" />

      <div className={styles.belowName}>
        <p className={`${styles.metadata} ${phase !== 'pre' ? styles.metadataVisible : ''}`} aria-hidden="true">
          {stepLabel}
        </p>

        <p className={`${styles.subtitle} ${subtitleChars > 0 ? styles.subtitleVisible : ''}`} aria-hidden="true">
          {SUBTITLE.slice(0, subtitleChars).split('\n').map((line, i, arr) => (
            <span key={i}>
              {line}
              {i < arr.length - 1 && <br />}
            </span>
          ))}
          {subtitleChars > 0 && subtitleChars < SUBTITLE.length && (
            <span className={styles.caret} aria-hidden="true">▍</span>
          )}
        </p>
      </div>
    </section>
  )
}
