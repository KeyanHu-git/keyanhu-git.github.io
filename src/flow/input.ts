import { pageController } from './pageController'

let suppressAdvanceClickUntil = 0

/**
 * Inputs that trigger a page transition.
 *
 * Lives in flow/ rather than scattered across components, next to the
 * page controller they drive. Each install returns its own teardown.
 *
 * Future inputs (keyboard arrows, hash-route deep links)
 * land here.
 */

/**
 * Click → advance one page, EXCEPT on interactive elements or the works
 * panel (which carries [data-no-advance]). So clicking the big name or
 * empty space moves forward, but clicking a paper lets you read / follow
 * its links without skipping ahead.
 */
export function installPageClick(): () => void {
  const onClick = (e: MouseEvent) => {
    if (performance.now() < suppressAdvanceClickUntil) return
    const t = e.target as HTMLElement
    if (t.closest('a, button, [data-no-advance]')) return
    pageController.next()
  }
  window.addEventListener('click', onClick)
  return () => window.removeEventListener('click', onClick)
}

/**
 * Wheel → next / prev with a magnitude-derived speed multiplier
 * (|deltaY|/60). A 600ms cooldown after each transition prevents
 * trackpad inertia from chaining several pages in one flick.
 */
export function installPageWheel(): () => void {
  let cooldownUntil = 0
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) return                          // let pinch-zoom through
    e.preventDefault()
    const now = performance.now()
    if (now < cooldownUntil) return
    if (Math.abs(e.deltaY) < 12) return
    const speed = Math.abs(e.deltaY) / 60         // clamped inside controller
    const accepted =
      e.deltaY > 0 ? pageController.next({ speed })
                   : pageController.prev({ speed })
    if (accepted) cooldownUntil = now + 600
  }
  window.addEventListener('wheel', onWheel, { passive: false })
  return () => window.removeEventListener('wheel', onWheel)
}

/**
 * Vertical swipe → next / previous. The page itself never scrolls, so the
 * gesture can stay deliberately conservative: a meaningful vertical move,
 * clear dominance over the horizontal axis, and a bounded gesture time.
 * Interactive paper/link surfaces remain untouched.
 */
export function installPageSwipe(): () => void {
  let start: {
    identifier: number
    x: number
    y: number
    at: number
    blocked: boolean
  } | null = null

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) {
      start = null
      return
    }
    const touch = e.touches[0]
    const target = e.target instanceof Element ? e.target : null
    start = {
      identifier: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      at: performance.now(),
      blocked: !!target?.closest('a, button, [data-no-advance]'),
    }
  }

  const onTouchEnd = (e: TouchEvent) => {
    if (!start || start.blocked) {
      start = null
      return
    }
    const touch = Array.from(e.changedTouches).find(
      (candidate) => candidate.identifier === start?.identifier,
    )
    if (!touch) {
      start = null
      return
    }

    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    const elapsed = performance.now() - start.at
    start = null
    if (elapsed > 1100 || Math.abs(dy) < 52 || Math.abs(dy) < Math.abs(dx) * 1.18) return

    const speed = Math.max(0.85, Math.min(1.35, Math.abs(dy) / 140))
    const accepted = dy < 0
      ? pageController.next({ speed })
      : pageController.prev({ speed })
    if (!accepted) return

    // Prevent the synthetic click following a completed swipe from advancing
    // a second page. preventDefault is legal because touchend is non-passive.
    suppressAdvanceClickUntil = performance.now() + 650
    e.preventDefault()
  }

  const onTouchCancel = () => { start = null }
  window.addEventListener('touchstart', onTouchStart, { passive: true })
  window.addEventListener('touchend', onTouchEnd, { passive: false })
  window.addEventListener('touchcancel', onTouchCancel, { passive: true })
  return () => {
    window.removeEventListener('touchstart', onTouchStart)
    window.removeEventListener('touchend', onTouchEnd)
    window.removeEventListener('touchcancel', onTouchCancel)
  }
}
