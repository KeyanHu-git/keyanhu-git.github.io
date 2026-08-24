import { useEffect, useRef, type Ref } from 'react'
import { loopEyeExitProgress, pageController, type PageState } from '../flow/pageController'
import { useStoreSelector } from '../flow/useStore'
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
  const currentId = useStoreSelector(pageController.store, (state) => state.currentId)
  const toId = useStoreSelector(pageController.store, (state) => state.toId)
  const from = PAGES.find((page) => page.id === currentId)!
  const to = toId
    ? PAGES.find((page) => page.id === toId)!
    : null
  const inFlight = !!to
  const fromLayerRef = useRef<HTMLElement>(null)
  const toLayerRef = useRef<HTMLElement>(null)

  useEffect(() => pageController.subscribe((state) => {
    const { outOpacity, inOpacity } = layerOpacities(state)
    applyLayerOpacity(fromLayerRef.current, outOpacity)
    applyLayerOpacity(toLayerRef.current, inOpacity)
  }), [currentId, toId])

  const initial = layerOpacities(pageController.getState())

  return (
    <div className={styles.stage}>
      <h1 className={styles.srOnly}>
        Keyan Hu — {from.subtitle.replace(/<[^>]+>/g, ' ')}
      </h1>
      <Layer def={from} opacity={initial.outOpacity} stateKey="from" layerRef={fromLayerRef} />
      {inFlight && to && (
        <Layer def={to} opacity={initial.inOpacity} stateKey="to" layerRef={toLayerRef} />
      )}
    </div>
  )
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const x = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return x * x * (3 - 2 * x)
}

function layerOpacities(state: PageState) {
  const inFlight = state.phase === 'transitioning' && !!state.toId
  const isLoopTransition = inFlight && state.currentId === 'about' && state.toId === 'home'
  const eyeExitProgress = isLoopTransition ? loopEyeExitProgress(state.progress) : state.progress
  return {
    outOpacity: isLoopTransition
      ? 1 - smoothstep(0.04, 0.42, eyeExitProgress)
      : inFlight ? Math.max(0, 1 - state.progress * 2) : 1,
    inOpacity: isLoopTransition
      ? smoothstep(0.74, 0.92, state.progress)
      : inFlight ? Math.max(0, state.progress * 2 - 1) : 0,
  }
}

const appliedLayerState = new WeakMap<HTMLElement, {
  opacity: string
  pointerEvents: 'auto' | 'none'
  ariaHidden: 'true' | 'false'
}>()

function applyLayerOpacity(element: HTMLElement | null, opacity: number) {
  if (!element) return
  const opacityText = opacity.toFixed(4)
  const pointerEvents = opacity > 0.52 ? 'auto' as const : 'none' as const
  const ariaHidden = opacity < 0.05 ? 'true' as const : 'false' as const
  let applied = appliedLayerState.get(element)
  if (!applied) {
    applied = { opacity: '', pointerEvents: 'none', ariaHidden: 'true' }
    appliedLayerState.set(element, applied)
  }
  if (applied.opacity !== opacityText) {
    element.style.opacity = opacityText
    applied.opacity = opacityText
  }
  if (applied.pointerEvents !== pointerEvents) {
    element.style.pointerEvents = pointerEvents
    applied.pointerEvents = pointerEvents
  }
  if (applied.ariaHidden !== ariaHidden) {
    element.setAttribute('aria-hidden', ariaHidden)
    applied.ariaHidden = ariaHidden
  }
}

function Layer({
  def,
  opacity,
  stateKey,
  layerRef,
}: {
  def: PageDef
  opacity: number
  stateKey: 'from' | 'to'
  layerRef: Ref<HTMLElement>
}) {
  if (def.closing) {
    return (
      <ClosingLayer
        def={def}
        opacity={opacity}
        stateKey={stateKey}
        layerRef={layerRef}
      />
    )
  }

  if (def.works?.length) {
    return (
      <ResearchPage
        key={`${def.id}:${stateKey}`}
        page={def}
        opacity={opacity}
        layerRef={layerRef}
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
      ref={layerRef as Ref<HTMLDivElement>}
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
  layerRef,
}: {
  def: PageDef
  opacity: number
  stateKey: 'from' | 'to'
  layerRef: Ref<HTMLElement>
}) {
  const closing = def.closing!
  const [index, title] = closing.eyebrow.split('/').map((part) => part.trim())
  return (
    <section
      key={`${def.id}:${stateKey}`}
      ref={layerRef}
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
