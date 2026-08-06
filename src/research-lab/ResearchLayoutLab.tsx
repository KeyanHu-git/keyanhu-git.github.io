import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import type { ResearchPreviewConfig } from './ResearchLayoutPreview'
import type { ResearchLabPageId } from './researchLabData'
import styles from './ResearchLayoutLab.module.css'

type ViewportPreset = {
  id: string
  label: string
  width: number
  height: number
}

const VIEWPORT_PRESETS: ViewportPreset[] = [
  { id: 'studio', label: 'Studio desktop', width: 1440, height: 900 },
  { id: 'laptop', label: 'Laptop', width: 1280, height: 720 },
  { id: 'compact', label: 'Compact desktop', width: 1024, height: 768 },
  { id: 'phone', label: 'Phone portrait', width: 393, height: 852 },
]

const DEFAULT_CONFIG: ResearchPreviewConfig = {
  pageId: 'multimodal',
  titleY: 20,
  imageWidth: 24,
}

export default function ResearchLayoutLab() {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [presetId, setPresetId] = useState('laptop')
  const [viewport, setViewport] = useState({ width: 1280, height: 720 })
  const [fitScale, setFitScale] = useState(1)
  const [frameKey, setFrameKey] = useState(0)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const previewAreaRef = useRef<HTMLDivElement>(null)

  const sendConfig = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      { type: 'keyan:research-lab-config', config },
      window.location.origin,
    )
  }, [config])

  useEffect(() => {
    sendConfig()
  }, [sendConfig])

  useEffect(() => {
    const onMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.type === 'keyan:research-preview-ready') sendConfig()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [sendConfig])

  useEffect(() => {
    const area = previewAreaRef.current
    if (!area) return
    const updateScale = () => {
      const rect = area.getBoundingClientRect()
      const next = Math.min(
        1,
        Math.max(0.35, (rect.width - 72) / viewport.width),
        Math.max(0.35, (rect.height - 72) / viewport.height),
      )
      setFitScale(Number(next.toFixed(4)))
    }
    const observer = new ResizeObserver(updateScale)
    observer.observe(area)
    updateScale()
    return () => observer.disconnect()
  }, [viewport.height, viewport.width])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      if (event.key === '2') selectPage('multimodal')
      if (event.key === '3') selectPage('earth-observation')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const selectPage = (pageId: ResearchLabPageId) => {
    setConfig((value) => ({ ...value, pageId }))
  }

  const selectPreset = (id: string) => {
    const next = VIEWPORT_PRESETS.find((entry) => entry.id === id)
    if (!next) return
    setPresetId(id)
    setViewport({ width: next.width, height: next.height })
    setFrameKey((value) => value + 1)
  }

  const reset = () => setConfig(DEFAULT_CONFIG)
  const holderStyle: CSSProperties = {
    width: viewport.width * fitScale,
    height: viewport.height * fitScale,
  }
  const frameStyle: CSSProperties = {
    width: viewport.width,
    height: viewport.height,
    transform: `scale(${fitScale})`,
  }

  return (
    <main className={styles.lab}>
      <header className={styles.header}>
        <div>
          <p>LOCAL / EXPERIMENT ONLY</p>
          <h1>Research Layout Lab</h1>
        </div>
        <div className={styles.readout} aria-live="polite">
          <span>{viewport.width} × {viewport.height}</span>
          <i aria-hidden="true" />
          <span>{Math.round(fitScale * 100)}% view</span>
          <i aria-hidden="true" />
          <span>single frame / layered media</span>
        </div>
      </header>

      <section className={styles.workspace}>
        <div className={styles.previewArea} ref={previewAreaRef}>
          <div className={styles.rulerX} aria-hidden="true" />
          <div className={styles.rulerY} aria-hidden="true" />
          <div className={styles.frameHolder} style={holderStyle}>
            <iframe
              key={`${frameKey}-${viewport.width}-${viewport.height}`}
              ref={frameRef}
              className={styles.previewFrame}
              style={frameStyle}
              src={`/research-preview?page=${config.pageId}&title-y=${config.titleY}&image-width=${config.imageWidth}`}
              title="Research page layout preview"
              onLoad={sendConfig}
            />
          </div>
          <p className={styles.viewportCaption}>
            CSS viewport {viewport.width} × {viewport.height}
          </p>
        </div>

        <aside className={styles.console} aria-label="Research layout controls">
          <section>
            <div className={styles.sectionHeading}>
              <h2>Direction</h2>
              <button type="button" onClick={reset}>reset</button>
            </div>
            <div className={styles.pageButtons}>
              <button
                type="button"
                className={config.pageId === 'multimodal' ? styles.selected : undefined}
                aria-pressed={config.pageId === 'multimodal'}
                onClick={() => selectPage('multimodal')}
              >
                <span>02</span>
                Multimodal
              </button>
              <button
                type="button"
                className={config.pageId === 'earth-observation' ? styles.selected : undefined}
                aria-pressed={config.pageId === 'earth-observation'}
                onClick={() => selectPage('earth-observation')}
              >
                <span>03</span>
                Earth Observation
              </button>
            </div>
            <p className={styles.hint}>keys 2–3 switch direction · preview keeps the real particle field</p>
          </section>

          <section>
            <div className={styles.sectionHeading}>
              <h2>Viewport</h2>
            </div>
            <label className={styles.field}>
              <span>preset</span>
              <select value={presetId} onChange={(event) => selectPreset(event.target.value)}>
                {VIEWPORT_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label} · {preset.width}×{preset.height}
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section>
            <div className={styles.sectionHeading}>
              <h2>Composition</h2>
            </div>
            <label className={styles.rangeField}>
              <span>title centre <b>{config.titleY}%</b></span>
              <input
                type="range"
                min="20"
                max="36"
                step="1"
                value={config.titleY}
                onChange={(event) => setConfig((value) => ({
                  ...value,
                  titleY: Number(event.target.value),
                }))}
              />
            </label>
            <label className={styles.rangeField}>
              <span>figure column <b>{config.imageWidth}%</b></span>
              <input
                type="range"
                min="24"
                max="40"
                step="1"
                value={config.imageWidth}
                onChange={(event) => setConfig((value) => ({
                  ...value,
                  imageWidth: Number(event.target.value),
                }))}
              />
            </label>
          </section>

          <section className={styles.noteSection}>
            <div className={styles.sectionHeading}>
              <h2>Current rule</h2>
            </div>
            <p>
              One frame remains visible at a time. A deliberate first hover, or a return after moving well away, advances once; small re-entries do nothing. Click or a short horizontal swipe commits exactly one change. The selected image persists, with no arrows, dots, counters or helper copy inside the paper row.
            </p>
          </section>
        </aside>
      </section>
    </main>
  )
}
