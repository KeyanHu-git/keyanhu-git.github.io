import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import type { WorkEntry } from '../content/pages'
import {
  researchLabMediaFor,
  type ResearchLabMediaFrame,
} from './researchLabData'
import styles from './PaperMediaStack.module.css'

type Direction = -1 | 1

type MotionState = {
  phase: 'idle' | 'dragging' | 'animating' | 'settling'
  direction: Direction
}

type PointerSession = {
  id: number
  type: string
  startX: number
  startY: number
  lastX: number
  axis: 'pending' | 'horizontal' | 'vertical'
} | null

const TRANSITION_MS = 540
const HOVER_DWELL_MS = 460
const HOVER_REARM_MS = 1100
const HOVER_FAR_MIN_MS = 320
const DIRECT_INTERACTION_COOLDOWN_MS = 900

function cycle(index: number, length: number) {
  return (index + length) % length
}

export default function PaperMediaStack({
  paper,
  eager,
}: {
  paper: WorkEntry
  eager: boolean
}) {
  const frames = useMemo(() => researchLabMediaFor(paper), [paper])
  const [activeIndex, setActiveIndex] = useState(0)
  const [motion, setMotion] = useState<MotionState>({
    phase: 'idle',
    direction: 1,
  })
  const stackRef = useRef<HTMLButtonElement>(null)
  const pointerRef = useRef<PointerSession>(null)
  const suppressSyntheticClickRef = useRef(false)
  const finishTimerRef = useRef<number | null>(null)
  const settleFrameRef = useRef<number | null>(null)
  const hoverTimerRef = useRef<number | null>(null)
  const hasHoverAdvancedRef = useRef(false)
  const pointerOutsideRef = useRef(true)
  const lastPointerLeaveRef = useRef<{
    at: number
    x: number
    y: number
  } | null>(null)
  const maxAwayDistanceRef = useRef(0)
  const lastDirectInteractionAtRef = useRef(Number.NEGATIVE_INFINITY)

  const activeFrame = frames[activeIndex]
  const incomingIndex = cycle(activeIndex + motion.direction, frames.length)
  const incomingFrame = frames[incomingIndex]

  const clearMotionProperties = useCallback(() => {
    const stack = stackRef.current
    if (!stack) return
    stack.style.removeProperty('--drag-x')
    stack.style.removeProperty('--peek')
  }, [])

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    const trackAwayDistance = (event: globalThis.PointerEvent) => {
      const leave = lastPointerLeaveRef.current
      if (!leave || !pointerOutsideRef.current || event.pointerType !== 'mouse') return

      maxAwayDistanceRef.current = Math.max(
        maxAwayDistanceRef.current,
        Math.hypot(event.clientX - leave.x, event.clientY - leave.y),
      )
    }

    window.addEventListener('pointermove', trackAwayDistance, { passive: true })
    return () => {
      window.removeEventListener('pointermove', trackAwayDistance)
      clearHoverTimer()
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current)
      }
      if (settleFrameRef.current !== null) {
        window.cancelAnimationFrame(settleFrameRef.current)
      }
    }
  }, [clearHoverTimer])

  const finishTransition = useCallback((direction: Direction) => {
    setActiveIndex((current) => cycle(current + direction, frames.length))
    // Commit through a transition-free handoff frame. Returning directly to
    // idle makes the full incoming layer animate backwards to its hover peek,
    // which reads as the selected image being pulled back.
    setMotion({ phase: 'settling', direction })
    clearMotionProperties()
  }, [clearMotionProperties, frames.length])

  useEffect(() => {
    if (motion.phase !== 'settling') return

    // This effect runs only after React has committed and painted the
    // transition-free handoff. One following frame is enough to re-enable the
    // hover preview without adding a perceptible hold at the end of the turn.
    settleFrameRef.current = window.requestAnimationFrame(() => {
      settleFrameRef.current = null
      setMotion({ phase: 'idle', direction: 1 })
    })

    return () => {
      if (settleFrameRef.current !== null) {
        window.cancelAnimationFrame(settleFrameRef.current)
        settleFrameRef.current = null
      }
    }
  }, [motion.phase])

  const transitionTo = useCallback((direction: Direction) => {
    if (motion.phase === 'animating' || motion.phase === 'settling') return

    clearMotionProperties()
    setMotion({ phase: 'animating', direction })

    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current)
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    finishTimerRef.current = window.setTimeout(
      () => finishTransition(direction),
      reducedMotion ? 20 : TRANSITION_MS,
    )
  }, [clearMotionProperties, finishTransition, motion.phase])

  const resetPointer = useCallback(() => {
    pointerRef.current = null
    clearMotionProperties()
    setMotion((current) => (
      current.phase === 'animating' || current.phase === 'settling'
        ? current
        : { phase: 'idle', direction: 1 }
    ))
  }, [clearMotionProperties])

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (import.meta.env.DEV) {
      console.debug('[paper-media:pointerdown]', paper.id, motion.phase, event.button)
      event.currentTarget.dataset.debugEvents = `${event.currentTarget.dataset.debugEvents ?? ''}|down:${motion.phase}`
    }
    if (
      event.button !== 0
      || motion.phase === 'animating'
      || motion.phase === 'settling'
    ) return
    clearHoverTimer()
    lastDirectInteractionAtRef.current = performance.now()
    // Clear a stale flag from browsers that do not dispatch a synthetic click.
    // A completed drag will arm it again for that gesture's click only.
    suppressSyntheticClickRef.current = false
    pointerRef.current = {
      id: event.pointerId,
      type: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      axis: 'pending',
    }
    setMotion({ phase: 'dragging', direction: 1 })

    if (event.pointerType === 'mouse') {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const stack = stackRef.current
    const session = pointerRef.current

    if (!stack || !session || session.id !== event.pointerId) {
      if (stack && motion.phase === 'idle' && event.pointerType === 'mouse') {
        const bounds = stack.getBoundingClientRect()
        const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2
        const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2
        stack.style.setProperty('--hover-x', `${(x * 2.8).toFixed(2)}px`)
        stack.style.setProperty('--hover-y', `${(y * 1.5).toFixed(2)}px`)
      }
      return
    }

    const deltaX = event.clientX - session.startX
    const deltaY = event.clientY - session.startY
    session.lastX = event.clientX

    if (session.axis === 'pending' && Math.max(Math.abs(deltaX), Math.abs(deltaY)) > 6) {
      if (session.type !== 'mouse' && Math.abs(deltaY) > Math.abs(deltaX) * 1.12) {
        session.axis = 'vertical'
        resetPointer()
        return
      }
      session.axis = 'horizontal'
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.setPointerCapture(event.pointerId)
      }
    }

    if (session.axis !== 'horizontal') return
    event.preventDefault()

    const bounds = stack.getBoundingClientRect()
    const direction: Direction = deltaX < 0 ? 1 : -1
    const travel = Math.min(Math.abs(deltaX), bounds.width * 0.42)
    const reveal = Math.min(58, 3.8 + (travel / bounds.width) * 128)
    const restrainedDrag = Math.max(-42, Math.min(42, deltaX * 0.22))

    stack.style.setProperty('--drag-x', `${restrainedDrag.toFixed(2)}px`)
    stack.style.setProperty('--peek', `${reveal.toFixed(2)}%`)
    setMotion((current) => (
      current.phase === 'dragging' && current.direction === direction
        ? current
        : { phase: 'dragging', direction }
    ))
  }

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const stack = stackRef.current
    const session = pointerRef.current
    if (import.meta.env.DEV) {
      console.debug('[paper-media:pointerup]', paper.id, motion.phase, session?.axis)
      event.currentTarget.dataset.debugEvents = `${event.currentTarget.dataset.debugEvents ?? ''}|up:${motion.phase}:${session?.axis}`
    }
    if (!stack || !session || session.id !== event.pointerId) return

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    const deltaX = event.clientX - session.startX
    const threshold = Math.min(46, stack.getBoundingClientRect().width * 0.12)
    const wasHorizontal = session.axis === 'horizontal'
    pointerRef.current = null

    if (wasHorizontal && Math.abs(deltaX) >= threshold) {
      // Pointer-up owns the swipe. Keep this armed until the exact synthetic
      // click arrives; a duration-based window can expire on slower devices.
      suppressSyntheticClickRef.current = true
      lastDirectInteractionAtRef.current = performance.now()
      transitionTo(deltaX < 0 ? 1 : -1)
      return
    }

    if (wasHorizontal) {
      suppressSyntheticClickRef.current = true
      lastDirectInteractionAtRef.current = performance.now()
      resetPointer()
      return
    }

    // Pointer-up owns a stationary mouse/touch activation as well as swipes.
    // Relying on the following synthetic click caused some browsers to keep
    // suppressing later clicks while the pointer stayed over the same stack.
    // Arm the guard only for that immediate synthetic click, then commit once.
    suppressSyntheticClickRef.current = true
    lastDirectInteractionAtRef.current = performance.now()
    transitionTo(1)
  }

  const handlePointerEnter = (event: PointerEvent<HTMLButtonElement>) => {
    pointerOutsideRef.current = false
    clearHoverTimer()

    if (event.pointerType !== 'mouse' || motion.phase !== 'idle') return

    const now = performance.now()
    if (now - lastDirectInteractionAtRef.current < DIRECT_INTERACTION_COOLDOWN_MS) return

    const leave = lastPointerLeaveRef.current
    const awayDuration = leave ? now - leave.at : 0
    const stackWidth = stackRef.current?.getBoundingClientRect().width ?? 240
    const farDistance = Math.min(180, Math.max(96, stackWidth * 0.45))
    const returnedAfterMeaningfulAway = Boolean(leave) && (
      awayDuration >= HOVER_REARM_MS
      || (
        awayDuration >= HOVER_FAR_MIN_MS
        && maxAwayDistanceRef.current >= farDistance
      )
    )

    if (hasHoverAdvancedRef.current && !returnedAfterMeaningfulAway) return

    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null
      if (pointerOutsideRef.current || pointerRef.current) return
      hasHoverAdvancedRef.current = true
      transitionTo(1)
    }, HOVER_DWELL_MS)
  }

  const handlePointerLeave = (event: PointerEvent<HTMLButtonElement>) => {
    clearHoverTimer()
    pointerOutsideRef.current = true
    lastPointerLeaveRef.current = {
      at: performance.now(),
      x: event.clientX,
      y: event.clientY,
    }
    maxAwayDistanceRef.current = 0

    if (!pointerRef.current) {
      stackRef.current?.style.removeProperty('--hover-x')
      stackRef.current?.style.removeProperty('--hover-y')
    }
  }

  const handlePointerCancel = () => {
    clearHoverTimer()
    if (pointerRef.current?.axis === 'horizontal') {
      suppressSyntheticClickRef.current = true
    }
    lastDirectInteractionAtRef.current = performance.now()
    resetPointer()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    clearHoverTimer()
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      transitionTo(1)
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      transitionTo(-1)
    }
  }

  const rootClassName = [
    styles.stack,
    motion.phase === 'dragging' ? styles.dragging : '',
    motion.phase === 'animating' ? styles.animating : '',
    motion.phase === 'settling' ? styles.settling : '',
    motion.direction === 1 ? styles.toNext : styles.toPrevious,
  ].filter(Boolean).join(' ')

  const frameStyle = (frame: ResearchLabMediaFrame) => ({
    '--frame-scale': frame.scale ?? 1,
    '--frame-saturation': frame.saturation ?? 1,
    '--frame-brightness': frame.brightness ?? 1,
    '--frame-background': frame.background ?? '#050514',
  }) as CSSProperties

  const activeStyle = frameStyle(activeFrame)
  const incomingStyle = frameStyle(incomingFrame)
  const imageStyle = (frame: ResearchLabMediaFrame) => ({
    objectFit: frame.fit ?? 'cover',
    objectPosition: frame.position ?? 'center center',
    ...(frame.tone === 'paper-on-dark'
      ? {
          filter: 'invert(1) hue-rotate(180deg) saturate(var(--frame-saturation)) brightness(var(--frame-brightness)) contrast(1.08)',
          mixBlendMode: 'screen',
        }
      : frame.tone === 'natural'
        ? {
            filter: 'none',
            mixBlendMode: 'normal',
          }
      : {}),
  }) as CSSProperties

  const frameClassName = (
    frame: ResearchLabMediaFrame,
    layerClassName: string,
  ) => [
    styles.frame,
    layerClassName,
    frame.surface === 'paper' ? styles.paperSurface : '',
  ].filter(Boolean).join(' ')

  return (
    <button
      type="button"
      ref={stackRef}
      className={rootClassName}
      aria-label={`${paper.title}. ${activeFrame.label}. Figure ${activeIndex + 1} of ${frames.length}. Activate or swipe horizontally for another view.`}
      data-paper-media-stack
      onPointerDown={handlePointerDown}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onClick={(event) => {
        if (import.meta.env.DEV) {
          console.debug('[paper-media:click]', paper.id, motion.phase, suppressSyntheticClickRef.current)
          event.currentTarget.dataset.debugEvents = `${event.currentTarget.dataset.debugEvents ?? ''}|click:${motion.phase}:${suppressSyntheticClickRef.current}`
        }
        event.stopPropagation()
        if (suppressSyntheticClickRef.current) {
          suppressSyntheticClickRef.current = false
          return
        }
        transitionTo(1)
      }}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
    >
      <div
        className={frameClassName(activeFrame, styles.currentFrame)}
        style={activeStyle}
      >
        <img
          className={styles.image}
          src={activeFrame.src}
          srcSet={activeFrame.srcSet}
          sizes="(max-width: 767px) min(78vw, 17rem), 21vw"
          alt={activeFrame.alt}
          style={imageStyle(activeFrame)}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={eager ? 'high' : 'auto'}
          draggable={false}
        />
      </div>

      <div
        className={frameClassName(incomingFrame, styles.incomingFrame)}
        style={incomingStyle}
        aria-hidden="true"
      >
        <img
          className={styles.image}
          src={incomingFrame.src}
          srcSet={incomingFrame.srcSet}
          sizes="(max-width: 767px) min(78vw, 17rem), 21vw"
          alt=""
          style={imageStyle(incomingFrame)}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority="low"
          draggable={false}
        />
      </div>

      <i className={styles.revealEdge} aria-hidden="true" />
      <span className={styles.srOnly} aria-live="polite">
        Showing {activeFrame.label}, figure {activeIndex + 1} of {frames.length}
      </span>
    </button>
  )
}
