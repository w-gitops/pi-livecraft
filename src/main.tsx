import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { bindMobileViewport } from './features/composer/mobile-viewport.ts'

bindMobileViewport(document.documentElement, window)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Opt-in diagnostic: keep the flag check here so the reporter is not in the default graph.
if (new URLSearchParams(window.location.search).get('keyboard-report') === '1') {
  void import('./features/composer/viewport-report.ts').then(({ bindKeyboardGeometryReport }) => {
    const dispose = bindKeyboardGeometryReport()
    import.meta.hot?.dispose(dispose)
  })
}
