import { pageController } from './pageController'

let suppressAdvanceClickUntil = 0

/** A reading surface participates in scrolling only when it actually
 * overflows. This keeps the original page-wheel behaviour for short lists. */
function overflowingReadingSurface(
  target: EventTarget | null,
  clientX?: number,
  clientY?: number,
): HTMLElement | null {
  if (target instanceof Element) {
    const direct = target.closest<HTMLElement>('[data-native-scroll]')
    if (direct && direct.scrollHeight > direct.clientHeight + 1) return direct
  }

  // Synthetic wheels and a few embedded-browser paths can report the frame
  // root as their target. Resolve the visible reading surface geometrically
  // so the same on-screen gesture still has one unambiguous owner.
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null
  for (const surface of document.querySelectorAll<HTMLElement>('[data-native-scroll]')) {
    if (surface.scrollHeight <= surface.clientHeight + 1) continue
    const rect = surface.getBoundingClientRect()
    if (
      clientX! >= rect.left && clientX! <= rect.right
      && clientY! >= rect.top && clientY! <= rect.bottom
    ) return surface
  }
  return null
}

/** The lab scales its preview iframe, and some wheel paths then report the
 * document root instead of the element below the pointer. The controller is
 * the authoritative source of the visible page, so an overflowing list on
 * that page still owns vertical input even when hit-testing is imprecise. */
function currentOverflowingReadingSurface(): HTMLElement | null {
  const currentId = pageController.getState().currentId
  for (const surface of document.querySelectorAll<HTMLElement>('[data-native-scroll]')) {
    if (
      surface.dataset.pageId === currentId
      && surface.scrollHeight > surface.clientHeight + 1
    ) return surface
  }
  return null
}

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
 * Click → advance one page, EXCEPT on interactive elements or an
 * individual paper row (which carries [data-no-advance]). The gaps around
 * and between rows remain chapter-turn surfaces, while the complete paper
 * rectangle stays safe for reading and its own media interaction.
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
    // On a long research page the bibliography owns vertical input across the
    // whole scene. It keeps that ownership at both boundaries, so an ordinary
    // reading gesture can never turn into an accidental page transition.
    const readingSurface = currentOverflowingReadingSurface()
      ?? overflowingReadingSurface(e.target, e.clientX, e.clientY)
    if (readingSurface) {
      // Own the event completely. Relying on the browser's target-based native
      // scroll is unreliable inside the scaled lab iframe: it can identify a
      // descendant correctly yet still route the default action to the page.
      // Applying the wheel's raw delta preserves trackpad momentum without
      // adding easing, snapping, or any authored motion.
      e.preventDefault()
      const deltaUnit = e.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? readingSurface.clientHeight
          : 1
      readingSurface.scrollTop += e.deltaY * deltaUnit
      return
    }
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
