import { useEffect, useLayoutEffect, useState } from 'react'
import BackgroundScene from '../components/BackgroundScene'
import ResearchPage from '../components/ResearchPage'
import { pageController } from '../flow/pageController'
import { useStore } from '../flow/useStore'
import PaperMediaStack from './PaperMediaStack'
import {
  RESEARCH_LAB_PAGES,
  type ResearchLabPageId,
} from './researchLabData'
import styles from './ResearchLayoutPreview.module.css'

export interface ResearchPreviewConfig {
  pageId: ResearchLabPageId
  titleY: number
  imageWidth: number
}

type ResearchPreviewMessage = {
  type: 'keyan:research-lab-config'
  config: ResearchPreviewConfig
}

const DEFAULT_CONFIG: ResearchPreviewConfig = {
  pageId: 'multimodal',
  titleY: 20,
  imageWidth: 21,
}

const RESEARCH_TITLE_SCALE = 0.88

function bounded(value: unknown, min: number, max: number, fallback: number) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.max(min, Math.min(max, numeric))
}

function isResearchPageId(value: unknown): value is ResearchLabPageId {
  return value === 'multimodal' || value === 'earth-observation'
}

function readInitialConfig(): ResearchPreviewConfig {
  const query = new URLSearchParams(window.location.search)
  const pageId = query.get('page')
  return {
    pageId: isResearchPageId(pageId) ? pageId : DEFAULT_CONFIG.pageId,
    titleY: bounded(query.get('title-y'), 20, 36, DEFAULT_CONFIG.titleY),
    imageWidth: bounded(query.get('image-width'), 18, 40, DEFAULT_CONFIG.imageWidth),
  }
}

export default function ResearchLayoutPreview() {
  const [config, setConfig] = useState(readInitialConfig)
  const pageState = useStore(pageController.store)

  useLayoutEffect(() => {
    pageController.store.setState({
      currentId: config.pageId,
      toId: null,
      phase: 'idle',
      progress: 0,
      speedMultiplier: 1,
      eyeSessionId: 0,
    })
    // The iframe has a fresh controller; this is deliberately initial-only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onMessage = (event: MessageEvent<ResearchPreviewMessage>) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.type !== 'keyan:research-lab-config') return
      const next = event.data.config
      if (!isResearchPageId(next?.pageId)) return

      setConfig({
        pageId: next.pageId,
        titleY: bounded(next.titleY, 20, 36, DEFAULT_CONFIG.titleY),
        imageWidth: bounded(next.imageWidth, 18, 40, DEFAULT_CONFIG.imageWidth),
      })

      const state = pageController.getState()
      if (state.currentId !== next.pageId && state.toId !== next.pageId) {
        pageController.goTo(next.pageId, { speed: 2.25 })
      }
    }

    window.addEventListener('message', onMessage)
    window.parent.postMessage(
      { type: 'keyan:research-preview-ready' },
      window.location.origin,
    )
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const current = RESEARCH_LAB_PAGES[
    isResearchPageId(pageState.currentId) ? pageState.currentId : config.pageId
  ]
  const incoming = pageState.toId && isResearchPageId(pageState.toId)
    ? RESEARCH_LAB_PAGES[pageState.toId]
    : null
  const inFlight = pageState.phase === 'transitioning' && !!incoming
  const outOpacity = inFlight ? Math.max(0, 1 - pageState.progress * 2) : 1
  const inOpacity = inFlight ? Math.max(0, pageState.progress * 2 - 1) : 0

  return (
    <main className={styles.preview}>
      <BackgroundScene
        entered
        researchAnchorYRatio={config.titleY / 100}
        researchTitleScale={RESEARCH_TITLE_SCALE}
      />
      <ResearchPage
        key={`current:${current.id}`}
        page={current}
        opacity={outOpacity}
        titleY={config.titleY}
        imageWidth={config.imageWidth}
        renderFigure={(paper, eager) => (
          <PaperMediaStack paper={paper} eager={eager} />
        )}
        figureCaption={null}
        visualizeNoAdvanceZones
      />
      {inFlight && incoming && (
        <ResearchPage
          key={`incoming:${incoming.id}`}
          page={incoming}
          opacity={inOpacity}
          titleY={config.titleY}
          imageWidth={config.imageWidth}
          renderFigure={(paper, eager) => (
            <PaperMediaStack paper={paper} eager={eager} />
          )}
          figureCaption={null}
          visualizeNoAdvanceZones
        />
      )}
    </main>
  )
}
