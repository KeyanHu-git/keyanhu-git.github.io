import { pageController } from './pageController'

/**
 * Inputs that trigger a page transition.
 *
 * Lives in flow/ rather than scattered across components, next to the
 * page controller they drive. Each install returns its own teardown.
 *
 * Future inputs (keyboard arrows, touch swipe, hash-route deep links)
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
