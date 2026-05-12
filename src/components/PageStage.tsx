import { pageController } from '../flow/pageController'
import { useStore } from '../flow/useStore'
import { PAGES, type PageDef } from '../content/pages'
import styles from './PageStage.module.css'

/**
 * HTML overlay above the particle canvas.
 *
 * During a transition we render *both* the outgoing page and the
 * incoming page as separate layers. The outgoing layer fades out over
 * the first half of progress; the incoming layer fades in over the
 * second half. The result reads as a clean crossfade synced with the
 * particle flow.
 */
export default function PageStage() {
  const state = useStore(pageController.store)
  const from = PAGES.find((p) => p.id === state.currentId)!
  const to = state.toId ? PAGES.find((p) => p.id === state.toId)! : null

  const inFlight = state.phase === 'transitioning' && to
  const p = state.progress

  // Out: 1 → 0 over the first 50 % of progress
  // In:  0 → 1 over the last  50 % of progress
  const outOp = inFlight ? Math.max(0, 1 - p * 2) : 1
  const inOp  = inFlight ? Math.max(0, p * 2 - 1) : 0

  return (
    <div className={styles.stage}>
      <h1 className={styles.srOnly}>
        Keyan Hu — {from.subtitle.replace(/<[^>]+>/g, ' ')}
      </h1>

      <div className={styles.anchor} aria-hidden="true" />

      <Layer def={from} opacity={outOp} stateKey="from" />
      {inFlight && to && (
        <Layer def={to} opacity={inOp} stateKey="to" />
      )}
    </div>
  )
}

function Layer({ def, opacity, stateKey }: {
  def: PageDef
  opacity: number
  stateKey: 'from' | 'to'
}) {
  return (
    <div
      key={def.id + ':' + stateKey}
      className={styles.body}
      style={{ opacity }}
      aria-hidden={opacity < 0.05}
    >
      <p
        className={styles.subtitle}
        dangerouslySetInnerHTML={{ __html: def.subtitle }}
      />
      {def.meta && <p className={styles.meta}>{def.meta}</p>}
      {def.links && def.links.length > 0 && (
        <ul className={styles.links}>
          {def.links.map((l) => (
            <li key={l.label}>
              <a
                href={l.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                {l.label} <span aria-hidden="true">→</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
