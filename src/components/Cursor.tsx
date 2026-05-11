import { useEffect, useRef, useState } from 'react'
import styles from './Cursor.module.css'

/**
 * Custom cursor — a tiny rust dot with a context label.
 *
 *   - free                 : 6 px rust dot
 *   - hovering link / btn  : 20 px outlined ring, label visible to the right
 *   - hovering text body   : 6 px → vertical bar (reading cursor)
 *
 * Real pointer position is hidden via `cursor: none` on `body`. Touch
 * devices retain native handling (Cursor component is rendered but the
 * fine pointer media-query hides it).
 */
export default function Cursor() {
  const dotRef = useRef<HTMLDivElement>(null)
  const labelRef = useRef<HTMLDivElement>(null)
  const [label, setLabel] = useState<string>('')
  const [mode, setMode] = useState<'free' | 'hit' | 'text'>('free')

  useEffect(() => {
    let x = -100
    let y = -100
    let raf = 0

    const onMove = (e: MouseEvent) => {
      x = e.clientX
      y = e.clientY
      const el = (e.target as Element) ?? document.body
      const target = el.closest('a, button') as HTMLElement | null
      if (target) {
        setMode('hit')
        const labelAttr =
          target.dataset.cursor ||
          target.getAttribute('aria-label') ||
          target.textContent?.trim().slice(0, 28) ||
          'click'
        setLabel(labelAttr.toLowerCase())
      } else if (el.closest('p, h1, h2, h3, h4, li, em, span, strong')) {
        setMode('text')
        setLabel('')
      } else {
        setMode('free')
        setLabel('')
      }
    }

    const tick = () => {
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
      }
      if (labelRef.current) {
        labelRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    window.addEventListener('mousemove', onMove, { passive: true })

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('mousemove', onMove)
    }
  }, [])

  return (
    <>
      <div
        ref={dotRef}
        className={`${styles.dot} ${
          mode === 'hit' ? styles.dotHit :
          mode === 'text' ? styles.dotText : ''
        }`}
        aria-hidden="true"
      />
      <div
        ref={labelRef}
        className={`${styles.label} ${label ? styles.labelVisible : ''}`}
        aria-hidden="true"
      >
        <span>{label}</span>
      </div>
    </>
  )
}
