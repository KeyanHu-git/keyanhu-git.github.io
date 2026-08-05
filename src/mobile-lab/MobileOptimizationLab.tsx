import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { PAGES, type PageId } from '../content/pages'
import styles from './MobileOptimizationLab.module.css'

type DevicePreset = {
  id: string
  label: string
  width: number
  height: number
  safeTop: number
  safeBottom: number
}

type FrameMetrics = {
  fps: number
  p95: number
  viewportWidth: number
  viewportHeight: number
  devicePixelRatio: number
  canvasCount: number
  eyeRenderer: string
  eyeFps: number
  eyeRenderDpr: number
  eyeParticleScale: number
  eyeParticleCount: number
  page: string
}

type DiagnosticBox = {
  id: string
  kind: 'tap' | 'overflow'
  label: string
  left: number
  top: number
  width: number
  height: number
}

const DEVICE_PRESETS: DevicePreset[] = [
  { id: 'compact', label: 'Compact Android', width: 360, height: 780, safeTop: 24, safeBottom: 20 },
  { id: 'iphone-se', label: 'iPhone SE', width: 375, height: 667, safeTop: 20, safeBottom: 0 },
  { id: 'iphone-15', label: 'iPhone 15 Pro', width: 393, height: 852, safeTop: 59, safeBottom: 34 },
  { id: 'pixel-8', label: 'Pixel 8', width: 412, height: 915, safeTop: 24, safeBottom: 24 },
  { id: 'large', label: 'Large phone', width: 430, height: 932, safeTop: 59, safeBottom: 34 },
]

const INITIAL_METRICS: FrameMetrics = {
  fps: 0,
  p95: 0,
  viewportWidth: 0,
  viewportHeight: 0,
  devicePixelRatio: 1,
  canvasCount: 0,
  eyeRenderer: '—',
  eyeFps: 0,
  eyeRenderDpr: 1,
  eyeParticleScale: 1,
  eyeParticleCount: 0,
  page: 'loading',
}

const PAGE_SHORTCUTS: Record<string, PageId> = {
  '1': 'home',
  '2': 'multimodal',
  '3': 'earth-observation',
  '4': 'about',
}

function percentile95(values: number[]) {
  if (values.length === 0) return 0
  const ordered = [...values].sort((a, b) => a - b)
  return ordered[Math.min(ordered.length - 1, Math.floor(ordered.length * 0.95))] ?? 0
}

function frameContext(frame: HTMLIFrameElement | null) {
  if (!frame) return null
  try {
    const childWindow = frame.contentWindow
    const childDocument = frame.contentDocument
    if (!childWindow || !childDocument) return null
    if (childWindow.location.origin !== window.location.origin) return null
    return { childWindow, childDocument }
  } catch {
    // The initial about:blank load can briefly have an opaque origin.
    return null
  }
}

function elementLabel(element: HTMLElement) {
  const aria = element.getAttribute('aria-label')?.trim()
  if (aria) return aria.slice(0, 48)
  const text = element.textContent?.replace(/\s+/g, ' ').trim()
  if (text) return text.slice(0, 48)
  const className = typeof element.className === 'string'
    ? element.className.split(/\s+/)[0]?.replace(/^_/, '')
    : ''
  return `${element.tagName.toLowerCase()}${className ? `.${className}` : ''}`
}

function collectDiagnostics(frame: HTMLIFrameElement) {
  const context = frameContext(frame)
  if (!context) return { boxes: [] as DiagnosticBox[], metrics: INITIAL_METRICS }
  const { childWindow, childDocument } = context

  const viewportWidth = childWindow.innerWidth
  const viewportHeight = childWindow.innerHeight
  const boxes: DiagnosticBox[] = []
  const interactive = childDocument.querySelectorAll<HTMLElement>(
    'a, button, input, select, textarea, [role="button"]',
  )

  interactive.forEach((element, index) => {
    const rect = element.getBoundingClientRect()
    const computed = childWindow.getComputedStyle(element)
    const visible = rect.width > 0 && rect.height > 0
      && computed.visibility !== 'hidden'
      && computed.display !== 'none'
      && Number(computed.opacity || 1) > 0.05
    if (!visible || (rect.width >= 44 && rect.height >= 44)) return
    boxes.push({
      id: `tap-${index}`,
      kind: 'tap',
      label: elementLabel(element),
      left: Math.max(0, rect.left),
      top: Math.max(0, rect.top),
      width: Math.min(rect.width, viewportWidth),
      height: Math.min(rect.height, viewportHeight),
    })
  })

  const elements = childDocument.querySelectorAll<HTMLElement>('body *:not(script):not(style)')
  let overflowIndex = 0
  elements.forEach((element) => {
    if (boxes.length >= 48) return
    const readingSurface = element.closest<HTMLElement>('[data-native-scroll]')
    if (
      readingSurface && readingSurface !== element
      && readingSurface.scrollHeight > readingSurface.clientHeight + 1
    ) return
    const rect = element.getBoundingClientRect()
    if (rect.width <= 1 || rect.height <= 1) return
    const computed = childWindow.getComputedStyle(element)
    if (computed.display === 'none' || computed.visibility === 'hidden') return
    const horizontalOverflow = rect.left < -1 || rect.right > viewportWidth + 1
    const verticalOverflow = rect.top < -1 || rect.bottom > viewportHeight + 1
    if (!horizontalOverflow && !verticalOverflow) return
    if (computed.position === 'fixed' && rect.width >= viewportWidth - 2 && rect.height >= viewportHeight - 2) return
    boxes.push({
      id: `overflow-${overflowIndex++}`,
      kind: 'overflow',
      label: elementLabel(element),
      left: Math.max(0, rect.left),
      top: Math.max(0, rect.top),
      width: Math.min(rect.right, viewportWidth) - Math.max(0, rect.left),
      height: Math.min(rect.bottom, viewportHeight) - Math.max(0, rect.top),
    })
  })

  const eye = childDocument.querySelector<HTMLCanvasElement>('.final-eye-canvas')
  const activeButton = childDocument.querySelector<HTMLButtonElement>('nav[aria-label="Pages"] button[class*="active"]')
  return {
    boxes,
    metrics: {
      ...INITIAL_METRICS,
      viewportWidth,
      viewportHeight,
      devicePixelRatio: childWindow.devicePixelRatio || 1,
      canvasCount: childDocument.querySelectorAll('canvas').length,
      eyeRenderer: eye?.dataset.renderer ?? '—',
      eyeFps: Number(eye?.dataset.fps ?? 0),
      eyeRenderDpr: Number(eye?.dataset.renderDpr ?? 1),
      eyeParticleScale: Number(eye?.dataset.particleScale ?? 1),
      eyeParticleCount: Number(eye?.dataset.particleCount ?? 0),
      page: activeButton?.getAttribute('aria-label') ?? 'transitioning',
    },
  }
}

export default function MobileOptimizationLab() {
  const [presetId, setPresetId] = useState('iphone-15')
  const preset = useMemo(
    () => DEVICE_PRESETS.find((entry) => entry.id === presetId) ?? DEVICE_PRESETS[2]!,
    [presetId],
  )
  const [viewport, setViewport] = useState({ width: preset.width, height: preset.height })
  const [safeArea, setSafeArea] = useState({ top: preset.safeTop, bottom: preset.safeBottom })
  const [selectedPage, setSelectedPage] = useState<PageId>('home')
  const [showSafeArea, setShowSafeArea] = useState(true)
  const [showGrid, setShowGrid] = useState(false)
  const [showTapTargets, setShowTapTargets] = useState(false)
  const [showOverflow, setShowOverflow] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [frameReady, setFrameReady] = useState(0)
  const [fitScale, setFitScale] = useState(1)
  const [metrics, setMetrics] = useState(INITIAL_METRICS)
  const [diagnostics, setDiagnostics] = useState<DiagnosticBox[]>([])
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const previewAreaRef = useRef<HTMLDivElement>(null)

  const selectPageInFrame = useCallback((pageId: PageId) => {
    const context = frameContext(iframeRef.current)
    if (!context) return
    const { childDocument } = context
    const pageIndex = PAGES.findIndex((page) => page.id === pageId) + 1
    const button = [...childDocument.querySelectorAll<HTMLButtonElement>('nav[aria-label="Pages"] button')]
      .find((entry) => entry.getAttribute('aria-label')?.startsWith(`0${pageIndex}`))
    button?.click()
  }, [])

  const primePreview = useCallback(() => {
    const context = frameContext(iframeRef.current)
    if (!context) return
    const { childWindow, childDocument } = context

    childWindow.dispatchEvent(new CustomEvent('keyan:intro-done'))
    childWindow.setTimeout(() => {
      childDocument.body.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        view: childWindow,
      }))
    }, 70)
    childWindow.setTimeout(() => selectPageInFrame(selectedPage), 220)
    childWindow.setTimeout(() => selectPageInFrame(selectedPage), 720)
  }, [selectPageInFrame, selectedPage])

  useEffect(() => {
    setViewport({ width: preset.width, height: preset.height })
    setSafeArea({ top: preset.safeTop, bottom: preset.safeBottom })
  }, [preset])

  useEffect(() => {
    const area = previewAreaRef.current
    if (!area) return
    const updateScale = () => {
      const rect = area.getBoundingClientRect()
      const nextScale = Math.min(
        1,
        Math.max(0.35, (rect.width - 56) / viewport.width),
        Math.max(0.35, (rect.height - 56) / viewport.height),
      )
      setFitScale(Number(nextScale.toFixed(4)))
    }
    const observer = new ResizeObserver(updateScale)
    observer.observe(area)
    updateScale()
    return () => observer.disconnect()
  }, [viewport.height, viewport.width])

  useEffect(() => {
    if (!frameReady) return
    primePreview()
  }, [frameReady, primePreview])

  useEffect(() => {
    selectPageInFrame(selectedPage)
  }, [selectedPage, selectPageInFrame])

  useEffect(() => {
    if (!frameReady) return
    const frame = iframeRef.current
    const context = frameContext(frame)
    if (!frame || !context) return
    const { childWindow } = context

    let raf = 0
    let lastFrameAt = 0
    let lastPublishAt = 0
    const intervals: number[] = []

    const sample = (now: number) => {
      if (lastFrameAt > 0) {
        const interval = now - lastFrameAt
        if (interval > 0 && interval < 1000) {
          intervals.push(interval)
          if (intervals.length > 240) intervals.shift()
        }
      }
      lastFrameAt = now

      if (now - lastPublishAt >= 500) {
        const audit = collectDiagnostics(frame)
        const recent = intervals.slice(-120)
        const mean = recent.reduce((total, value) => total + value, 0) / Math.max(1, recent.length)
        setMetrics({
          ...audit.metrics,
          fps: mean > 0 ? 1000 / mean : 0,
          p95: percentile95(recent),
        })
        setDiagnostics(audit.boxes)
        lastPublishAt = now
      }

      raf = childWindow.requestAnimationFrame(sample)
    }

    raf = childWindow.requestAnimationFrame(sample)
    return () => childWindow.cancelAnimationFrame(raf)
  }, [frameReady, reloadKey, viewport.height, viewport.width])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      const pageId = PAGE_SHORTCUTS[event.key]
      if (pageId) {
        event.preventDefault()
        setSelectedPage(pageId)
      } else if (event.key.toLowerCase() === 'g') {
        setShowGrid((value) => !value)
      } else if (event.key.toLowerCase() === 'r') {
        setReloadKey((value) => value + 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const setDevice = (id: string) => setPresetId(id)
  const rotate = () => setViewport(({ width, height }) => ({ width: height, height: width }))
  const visibleDiagnostics = diagnostics.filter((box) => (
    (box.kind === 'tap' && showTapTargets) || (box.kind === 'overflow' && showOverflow)
  ))
  const tapIssueCount = diagnostics.filter((box) => box.kind === 'tap').length
  const overflowIssueCount = diagnostics.filter((box) => box.kind === 'overflow').length
  const performanceState = metrics.p95 === 0
    ? 'sampling'
    : metrics.p95 <= 8.4
      ? '120 Hz ready'
      : metrics.p95 <= 16.8
        ? '60 Hz stable'
        : 'frame pressure'

  const holderStyle: CSSProperties = {
    width: viewport.width * fitScale,
    height: viewport.height * fitScale,
  }
  const deviceStyle: CSSProperties = {
    width: viewport.width,
    height: viewport.height,
    transform: `scale(${fitScale})`,
  }
  const isLandscape = viewport.width > viewport.height

  return (
    <main className={styles.lab}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>LOCAL / EXPERIMENT ONLY</p>
          <h1>Mobile Optimization Lab</h1>
        </div>
        <div className={styles.headerReadout} aria-live="polite">
          <span>{viewport.width} × {viewport.height}</span>
          <i aria-hidden="true" />
          <span>{Math.round(fitScale * 100)}% view</span>
          <i aria-hidden="true" />
          <span>{performanceState}</span>
        </div>
      </header>

      <section className={styles.workspace}>
        <div className={styles.previewArea} ref={previewAreaRef}>
          <div className={styles.rulerX} aria-hidden="true" />
          <div className={styles.rulerY} aria-hidden="true" />
          <div className={styles.deviceHolder} style={holderStyle}>
            <div className={styles.device} style={deviceStyle}>
              <iframe
                key={`${reloadKey}-${viewport.width}-${viewport.height}`}
                ref={iframeRef}
                className={styles.preview}
                src="/?mobile-preview=1"
                title="Live mobile website preview"
                onLoad={() => setFrameReady((value) => value + 1)}
              />
              {showGrid && <div className={styles.gridOverlay} aria-hidden="true" />}
              {showSafeArea && (
                <div className={styles.safeOverlay} aria-hidden="true">
                  {isLandscape ? (
                    <>
                      <span className={styles.safeLeft} style={{ width: safeArea.top }} />
                      <span className={styles.safeRight} style={{ width: safeArea.top }} />
                      <span className={styles.safeBottom} style={{ height: Math.min(safeArea.bottom, 21) }} />
                    </>
                  ) : (
                    <>
                      <span className={styles.safeTop} style={{ height: safeArea.top }} />
                      <span className={styles.safeBottom} style={{ height: safeArea.bottom }} />
                    </>
                  )}
                </div>
              )}
              <div className={styles.diagnosticOverlay} aria-hidden="true">
                {visibleDiagnostics.slice(0, 32).map((box) => (
                  <span
                    key={box.id}
                    className={box.kind === 'tap' ? styles.tapBox : styles.overflowBox}
                    style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
                  >
                    <b>{box.label}</b>
                  </span>
                ))}
              </div>
            </div>
          </div>
          <p className={styles.viewportCaption}>
            CSS viewport {metrics.viewportWidth || viewport.width} × {metrics.viewportHeight || viewport.height}
            {' · '}DPR {metrics.devicePixelRatio.toFixed(1)}
          </p>
        </div>

        <aside className={styles.console} aria-label="Mobile optimization controls">
          <section className={styles.controlSection}>
            <div className={styles.sectionHeading}>
              <h2>Device</h2>
              <button type="button" onClick={rotate}>rotate</button>
            </div>
            <label className={styles.field}>
              <span>preset</span>
              <select value={presetId} onChange={(event) => setDevice(event.target.value)}>
                {DEVICE_PRESETS.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.label} · {device.width}×{device.height}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.dimensionRow}>
              <label className={styles.field}>
                <span>width</span>
                <input
                  type="number"
                  min="320"
                  max="1024"
                  value={viewport.width}
                  onChange={(event) => setViewport((value) => ({ ...value, width: Number(event.target.value) || 320 }))}
                />
              </label>
              <label className={styles.field}>
                <span>height</span>
                <input
                  type="number"
                  min="320"
                  max="1200"
                  value={viewport.height}
                  onChange={(event) => setViewport((value) => ({ ...value, height: Number(event.target.value) || 320 }))}
                />
              </label>
            </div>
          </section>

          <section className={styles.controlSection}>
            <div className={styles.sectionHeading}>
              <h2>Scene</h2>
              <button type="button" onClick={() => setReloadKey((value) => value + 1)}>restart</button>
            </div>
            <div className={styles.pageButtons}>
              {PAGES.map((page, index) => (
                <button
                  key={page.id}
                  type="button"
                  className={selectedPage === page.id ? styles.selectedButton : undefined}
                  aria-pressed={selectedPage === page.id}
                  onClick={() => setSelectedPage(page.id)}
                >
                  0{index + 1}
                </button>
              ))}
            </div>
            <p className={styles.hint}>keys 1–4 select a page · R restarts · G toggles grid</p>
          </section>

          <section className={styles.controlSection}>
            <div className={styles.sectionHeading}>
              <h2>Inspection</h2>
              <span>{tapIssueCount + overflowIssueCount} signals</span>
            </div>
            <label className={styles.switchRow}>
              <input type="checkbox" checked={showSafeArea} onChange={(event) => setShowSafeArea(event.target.checked)} />
              <span>safe-area masks</span>
            </label>
            <label className={styles.switchRow}>
              <input type="checkbox" checked={showGrid} onChange={(event) => setShowGrid(event.target.checked)} />
              <span>8 px rhythm grid</span>
            </label>
            <label className={styles.switchRow}>
              <input type="checkbox" checked={showTapTargets} onChange={(event) => setShowTapTargets(event.target.checked)} />
              <span>tap targets below 44 px</span>
              <b>{tapIssueCount}</b>
            </label>
            <label className={styles.switchRow}>
              <input type="checkbox" checked={showOverflow} onChange={(event) => setShowOverflow(event.target.checked)} />
              <span>viewport overflow</span>
              <b>{overflowIssueCount}</b>
            </label>
            <div className={styles.safeInputs}>
              <label className={styles.field}>
                <span>{isLandscape ? 'safe sides' : 'safe top'}</span>
                <input
                  type="number"
                  min="0"
                  max="80"
                  value={safeArea.top}
                  onChange={(event) => setSafeArea((value) => ({ ...value, top: Number(event.target.value) || 0 }))}
                />
              </label>
              <label className={styles.field}>
                <span>safe bottom</span>
                <input
                  type="number"
                  min="0"
                  max="80"
                  value={safeArea.bottom}
                  onChange={(event) => setSafeArea((value) => ({ ...value, bottom: Number(event.target.value) || 0 }))}
                />
              </label>
            </div>
          </section>

          <section className={styles.metricsSection} aria-label="Live rendering metrics">
            <div>
              <span>preview fps</span>
              <strong>{metrics.fps ? Math.round(metrics.fps) : '—'}</strong>
            </div>
            <div>
              <span>p95 frame</span>
              <strong>{metrics.p95 ? `${metrics.p95.toFixed(1)} ms` : '—'}</strong>
            </div>
            <div>
              <span>eye fps</span>
              <strong>{metrics.eyeFps ? Math.round(metrics.eyeFps) : '—'}</strong>
            </div>
            <div>
              <span>particles</span>
              <strong>{metrics.eyeParticleCount ? metrics.eyeParticleCount.toLocaleString() : '—'}</strong>
            </div>
            <div>
              <span>particle scale</span>
              <strong>{metrics.eyeParticleCount ? `${Math.round(metrics.eyeParticleScale * 100)}%` : '—'}</strong>
            </div>
            <div>
              <span>eye renderer</span>
              <strong>{metrics.eyeParticleCount ? `${metrics.eyeRenderer} · ${(metrics.eyeRenderDpr || 1).toFixed(1)}×` : metrics.eyeRenderer}</strong>
            </div>
          </section>

          <section className={styles.issueSection}>
            <div className={styles.sectionHeading}>
              <h2>Live signals</h2>
              <span>{metrics.page}</span>
            </div>
            {diagnostics.length === 0 ? (
              <p className={styles.emptyState}>No DOM boundary signals in the current frame.</p>
            ) : (
              <ul>
                {diagnostics.slice(0, 6).map((box) => (
                  <li key={`list-${box.id}`}>
                    <i className={box.kind === 'tap' ? styles.tapSignal : styles.overflowSignal} aria-hidden="true" />
                    <span>{box.label}</span>
                    <em>{box.kind === 'tap' ? 'tap' : 'overflow'}</em>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </section>
    </main>
  )
}
