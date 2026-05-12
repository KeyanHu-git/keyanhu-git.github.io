import { useRef } from 'react'
import { useParticleHeading } from '../lib/useParticleHeading'
import styles from './ParticleSection.module.css'

interface Link {
  label: string
  href: string
}

interface Props {
  id: string
  /** word the particle cloud forms */
  particleText: string
  /** Fraunces font shape (regular / italic) */
  italic?: boolean
  /** the small meta line shown above the particle anchor */
  eyebrow: string
  /** the italic dek shown below the particle anchor */
  dek: string
  /** mono metadata strip under the dek */
  meta: string
  links?: Link[]
}

/**
 * Generic page section that gives the particle cloud a sticky target.
 *
 * Internal structure:
 *   • section: 150vh tall — gives the user 50vh of scroll while the
 *     sticky layer is pinned, so the particle word holds for a full
 *     beat instead of flying past in a single frame.
 *   • sticky inner: 100vh; the anchor div lives at 40% of viewport
 *     height (matching the hero layout). Because the anchor is sticky,
 *     it stays at the same viewport coordinate during the entire
 *     section scroll → no per-frame target drift → no laddered ghost.
 *   • body: eyebrow + dek + meta + links, centred under the anchor.
 */
export default function ParticleSection({
  id,
  particleText,
  italic = false,
  eyebrow,
  dek,
  meta,
  links = []
}: Props) {
  const sectionRef = useRef<HTMLElement>(null)
  const anchorRef = useRef<HTMLDivElement>(null)

  const mainFont = (px: number) =>
    italic
      ? `italic 300 ${px}px/0.92 "Fraunces", Georgia, serif`
      : `300 ${px}px/0.92 "Fraunces", Georgia, serif`

  useParticleHeading({
    id,
    text: particleText,
    font: mainFont,
    getFontPx: () => Math.min(window.innerWidth * 0.13, 200),
    elRef: sectionRef,
    anchorRef
  })

  return (
    <section ref={sectionRef} id={id} className={styles.section}>
      <div className={styles.sticky}>
        <div ref={anchorRef} className={styles.anchor} aria-hidden="true" />

        <div className={styles.body}>
          <p className={styles.eyebrow}>{eyebrow}</p>
          <p className={styles.dek}>{dek}</p>
          <p className={styles.meta}>{meta}</p>

          {links.length > 0 && (
            <ul className={styles.links}>
              {links.map((l) => (
                <li key={l.label}>
                  <a href={l.href} target="_blank" rel="noopener noreferrer">
                    {l.label} <span aria-hidden="true">→</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
