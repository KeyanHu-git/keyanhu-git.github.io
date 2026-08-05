import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { pageController } from '../flow/pageController'
import { useStore } from '../flow/useStore'
import { PAGES, type PageDef } from '../content/pages'
import { bigWordWidthPx, workTitleWidthPx } from '../engine/presets/text'
import styles from './PageStage.module.css'

/**
 * HTML overlay above the particle canvas.
 *
 * During a transition we render *both* the outgoing page and the
 * incoming page as separate layers. The outgoing layer fades out over
 * the first half of progress; the incoming layer fades in over the
 * second half — a clean crossfade synced with the particle flow.
 *
 * The works "display surface" (the publication rows under a research
 * direction) rides in with the page itself — it crossfades in alongside
 * the title so the papers appear immediately on arrival, not after a
 * delayed reveal. A rust thread drops from the big-word to the first
 * work to say "these belong to this direction."
 *
 * Work titles are full paper names and run long. They are sized to fit
 * ONE line within ~0.8 × the big word's width: a single shared font size
 * is picked (so every paper title matches), chosen from the most
 * constrained title so all of them fit. Only when even the floor size
 * can't fit does a title wrap. Everything recomputes on resize.
 */

const TITLE_MIN_PX = 12
const TITLE_MAX_PX = 20

/** Max width a page's work titles may occupy: 0.9 × big word, capped. */
function pageTargetWidth(def: PageDef, vw: number, vh: number): number {
  const bw = bigWordWidthPx(def.title + (def.italicSuffix ?? ''), vw, def.italic, vh)
  return Math.min(bw * 0.9, vw * 0.88)
}

/**
 * Largest size in [MIN, MAX] at which `text` fits one line in `target`.
 * Measured at the actual candidate size, not extrapolated from a
 * reference — Fraunces is optically sized (opsz), so it gets relatively
 * wider as it shrinks and linear scaling would under-measure. Binary
 * search keeps it accurate. Returns MIN if it can't fit even there.
 */
function maxOneLinePx(text: string, target: number): number {
  if (workTitleWidthPx(text, TITLE_MIN_PX) > target) return TITLE_MIN_PX
  let lo = TITLE_MIN_PX
  let hi = TITLE_MAX_PX
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2
    if (workTitleWidthPx(text, mid) <= target) lo = mid
    else hi = mid
  }
  return lo
}

/**
 * One shared font size (px) for every work title on the site — the
 * largest at which the *most constrained* title still fits one line in
 * its target width. Shorter titles then sit at the same size, so paper
 * titles match across pages.
 */
function computeWorkTitlePx(vw: number, vh: number): number {
  let px = TITLE_MAX_PX
  for (const page of PAGES) {
    if (!page.works?.length) continue
    const target = pageTargetWidth(page, vw, vh)
    for (const w of page.works) {
      px = Math.min(px, maxOneLinePx(w.title, target))
    }
  }
  return Math.max(TITLE_MIN_PX, Math.min(TITLE_MAX_PX, px))
}

/** Viewport width + a fonts-ready tick, both of which re-drive title sizing. */
function useTitleMetrics() {
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window === 'undefined' ? 1440 : window.innerWidth,
    vh: typeof window === 'undefined' ? 900 : window.innerHeight,
  }))
  const [fontsReady, setFontsReady] = useState(false)
  useEffect(() => {
    let raf = 0
    const onResize = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => setViewport({
        vw: window.innerWidth,
        vh: window.innerHeight,
      }))
    }
    window.addEventListener('resize', onResize)
    let alive = true
    // Fraunces metrics differ from the fallback; recompute once it loads.
    document.fonts?.ready.then(() => { if (alive) setFontsReady(true) })
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [])
  const titlePx = useMemo(
    () => computeWorkTitlePx(viewport.vw, viewport.vh),
    [viewport.vw, viewport.vh, fontsReady],
  )
  return { ...viewport, titlePx }
}

export default function PageStage() {
  const state = useStore(pageController.store)
  const { vw, vh, titlePx } = useTitleMetrics()
  const from = PAGES.find((p) => p.id === state.currentId)!
  const to = state.toId ? PAGES.find((p) => p.id === state.toId)! : null

  const inFlight = state.phase === 'transitioning' && !!to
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

      <Layer def={from} opacity={outOp} stateKey="from" vw={vw} vh={vh} titlePx={titlePx} />
      {inFlight && to && (
        <Layer def={to} opacity={inOp} stateKey="to" vw={vw} vh={vh} titlePx={titlePx} />
      )}
    </div>
  )
}

function Layer({ def, opacity, stateKey, vw, vh, titlePx }: {
  def: PageDef
  opacity: number
  stateKey: 'from' | 'to'
  vw: number
  vh: number
  titlePx: number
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

  const hasWorks = !!(def.works && def.works.length)
  const target = hasWorks ? pageTargetWidth(def, vw, vh) : 0
  return (
    <div
      key={def.id + ':' + stateKey}
      className={`${styles.body} ${hasWorks ? styles.bodyResearch : styles.bodyPlain}`}
      style={{ opacity }}
      aria-hidden={opacity < 0.05}
    >
      <p
        className={styles.subtitle}
        dangerouslySetInnerHTML={{ __html: def.subtitle }}
      />

      {hasWorks ? (
        <div
          className={styles.surface}
          data-no-advance
          data-native-scroll
          data-page-id={def.id}
        >
          <span className={styles.thread} aria-hidden="true" />
          <ul className={styles.works}>
            {def.works!.map((w, i) => {
              const oneLine = workTitleWidthPx(w.title, titlePx) <= target
              const titleStyle: CSSProperties = {
                fontSize: `${titlePx}px`,
                maxWidth: `${Math.round(target)}px`,
                whiteSpace: oneLine ? 'nowrap' : 'normal',
              }
              return (
                <li key={i} className={styles.work}>
                  <span className={styles.dot} aria-hidden="true" />
                  <p className={styles.workTitle} style={titleStyle}>{w.title}</p>
                  <div className={styles.workMeta}>
                    <span className={styles.meta}>{w.meta}</span>
                    {w.links && w.links.length > 0 && <LinkRow links={w.links} />}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        def.meta && <p className={styles.meta}>{def.meta}</p>
      )}
    </div>
  )
}

function ClosingLayer({ def, opacity, stateKey }: {
  def: PageDef
  opacity: number
  stateKey: 'from' | 'to'
}) {
  const closing = def.closing!
  const [index, title] = closing.eyebrow.split('/').map((part) => part.trim())
  return (
    <section
      key={def.id + ':' + stateKey}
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

function LinkRow({ links }: { links: { label: string; href: string }[] }) {
  return (
    <ul className={styles.links}>
      {links.map((l) => (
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
  )
}
