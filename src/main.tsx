import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/global.css'

const root = createRoot(document.getElementById('root')!)

async function renderEntry() {
  if (import.meta.env.DEV && window.location.pathname === '/mobile-lab') {
    const { default: MobileOptimizationLab } = await import('./mobile-lab/MobileOptimizationLab')
    root.render(
      <StrictMode>
        <MobileOptimizationLab />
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
