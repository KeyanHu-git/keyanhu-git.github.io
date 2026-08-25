import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { startDisplayRefreshMonitor } from './performance/refreshRate'
import './styles/global.css'

startDisplayRefreshMonitor()
const root = createRoot(document.getElementById('root')!)

async function renderEntry() {
  if (import.meta.env.DEV && window.location.pathname === '/research-lab') {
    const { default: ResearchLayoutLab } = await import('./research-lab/ResearchLayoutLab')
    root.render(
      <StrictMode>
        <ResearchLayoutLab />
      </StrictMode>,
    )
    return
  }

  if (import.meta.env.DEV && window.location.pathname === '/research-preview') {
    const { default: ResearchLayoutPreview } = await import('./research-lab/ResearchLayoutPreview')
    root.render(
      <StrictMode>
        <ResearchLayoutPreview />
      </StrictMode>,
    )
    return
  }

  if (import.meta.env.DEV && window.location.pathname === '/mobile-lab') {
    const { default: MobileOptimizationLab } = await import('./mobile-lab/MobileOptimizationLab')
    root.render(
      <StrictMode>
        <MobileOptimizationLab />
      </StrictMode>,
    )
    return
  }

  if (import.meta.env.DEV && window.location.pathname === '/transition-lab') {
    const { default: TransitionLab } = await import('./transition-lab/TransitionLab')
    root.render(
      <StrictMode>
        <TransitionLab />
      </StrictMode>,
    )
    return
  }

  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void renderEntry()
