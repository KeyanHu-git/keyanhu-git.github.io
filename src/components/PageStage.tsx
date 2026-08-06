import { loopEyeExitProgress, pageController } from '../flow/pageController'
import { useStore } from '../flow/useStore'
import { PAGES, type PageDef } from '../content/pages'
import PaperMediaStack from '../research-lab/PaperMediaStack'
import ResearchPage from './ResearchPage'
import styles from './PageStage.module.css'

/**
 * HTML overlay above the particle canvas.
 *
 * During a transition, outgoing information fades over the first half and
 * incoming information fades over the second. The research directions use
 * the same shared renderer as the local layout lab; home and the closing eye
 * retain their own deliberately sparse compositions.
 */
export default function PageStage() {
  const state = useStore(pageController.store)
  const from = PAGES.find((page) => page.id === state.currentId)!
  const to = state.toId
    ? PAGES.find((page) => page.id === state.toId)!
    : null
  const inFlight = state.phase === 'transitioning' && !!to
  const isLoopTransition = inFlight && state.currentId === 'about' && state.toId === 'home'
  const smoothstep = (edge0: number, edge1: number, value: number) => {
    const x = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
    return x * x * (3 - 2 * x)
  }
  const eyeExitProgress = isLoopTransition ? loopEyeExitProgress(state.progress) : state.progress
  const outOpacity = isLoopTransition
    ? 1 - smoothstep(0.04, 0.42, eyeExitProgress)
    : inFlight ? Math.max(0, 1 - state.progress * 2) : 1
  const inOpacity = isLoopTransition
    ? smoothstep(0.74, 0.92, state.progress)
    : inFlight ? Math.max(0, state.progress * 2 - 1) : 0

  return (
    <div className={styles.stage}>
      <h1 className={styles.srOnly}>
        Keyan Hu — {from.subtitle.replace(/<[^>]+>/g, ' ')}
      </h1>
      <Layer def={from} opacity={outOpacity} stateKey="from" />
      {inFlight && to && (
        <Layer def={to} opacity={inOpacity} stateKey="to" />
      )}
    </div>
  )
}

function Layer({
  def,
  opacity,
  stateKey,
}: {
  def: PageDef
  opacity: number
  stateKey: 'from' | 'to'
}) {
  if (def.closing) {
    return (
      <ClosingLayer
        def={def}
        opacity={opacity}
        stateKey={stateKey}
      />
    )
  }

  if (def.works?.length) {
    return (
      <ResearchPage
        key={`${def.id}:${stateKey}`}
        page={def}
        opacity={opacity}
        renderFigure={(paper, eager) => (
          <PaperMediaStack paper={paper} eager={eager} />
        )}
        figureCaption={null}
      />
    )
  }

  return (
    <div
      key={`${def.id}:${stateKey}`}
      className={styles.body}
      style={{ opacity }}
      aria-hidden={opacity < 0.05}
    >
      <p
        className={styles.subtitle}
        dangerouslySetInnerHTML={{ __html: def.subtitle }}
      />
      {def.meta && <p className={styles.meta}>{def.meta}</p>}
    </div>
  )
}

function ClosingLayer({
  def,
  opacity,
  stateKey,
}: {
  def: PageDef
  opacity: number
  stateKey: 'from' | 'to'
}) {
  const closing = def.closing!
  const [index, title] = closing.eyebrow.split('/').map((part) => part.trim())
  return (
    <section
      key={`${def.id}:${stateKey}`}
      className={styles.closing}
      style={{ opacity }}
      aria-hidden={opacity < 0.05}
      data-no-advance
    >
      <p className={styles.closingTitle}>
        <span className={styles.closingIndex}>{index}</span>
        <i className={styles.closingRule} aria-hidden="true" />
        <span>{title}</span>
      </p>
      <div className={styles.closingActions}>
        {closing.links.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target={link.href.startsWith('mailto:') ? undefined : '_blank'}
            rel={link.href.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
            onClick={(event) => event.stopPropagation()}
          >
            {link.label} <span aria-hidden="true">↗</span>
          </a>
        ))}
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            pageController.goTo('home')
          }}
        >
          begin again <span aria-hidden="true">↺</span>
        </button>
      </div>
    </section>
  )
}
