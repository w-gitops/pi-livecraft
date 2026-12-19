/** Subpixel layout/visual differences that are not a keyboard or pan. */
const layoutEpsilonPx = 1
/** Treat scale as 1 so float noise does not look like pinch-zoom. */
const scaleEpsilon = 0.01

export interface VisualViewportMetrics {
  height: number
  offsetTop: number
  scale: number
  layoutHeight: number
}

export interface MobileViewportFit {
  /** Visible height in CSS pixels, or null to keep the stylesheet `100dvh`. */
  height: number | null
  /** Layout-viewport offset of the visual viewport. Applied as `top` only. */
  offsetTop: number
  inset: boolean
}

export interface ViewportTarget {
  style: {
    setProperty(name: string, value: string): void
    removeProperty(name: string): void
  }
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
}

export interface ViewportView {
  visualViewport: {
    height: number
    offsetTop: number
    scale: number
    addEventListener(type: string, listener: () => void): void
    removeEventListener(type: string, listener: () => void): void
  } | null
  innerHeight: number
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
}

/**
 * Fits the shell to the visual viewport in one step.
 *
 * iOS can shrink `visualViewport.height` and shift `offsetTop` without changing
 * `100dvh`. The visible rectangle is `(offsetTop, height)`; subtracting offset
 * from height would inset twice. Pinch-zoom (`scale !== 1`) is left to the browser.
 */
export function mobileViewportFit(metrics: VisualViewportMetrics): MobileViewportFit {
  const scale = metrics.scale
  if (!Number.isFinite(scale) || Math.abs(scale - 1) > scaleEpsilon) {
    return { height: null, offsetTop: 0, inset: false }
  }
  const height = metrics.height
  const layoutHeight = metrics.layoutHeight
  if (!Number.isFinite(height) || !Number.isFinite(layoutHeight) || height <= 0) {
    return { height: null, offsetTop: 0, inset: false }
  }
  const offsetTop = Number.isFinite(metrics.offsetTop) ? Math.max(0, metrics.offsetTop) : 0
  const heightInset = height < layoutHeight - layoutEpsilonPx
  const offsetInset = offsetTop > layoutEpsilonPx
  if (!heightInset && !offsetInset) {
    return { height: null, offsetTop: 0, inset: false }
  }
  return { height, offsetTop, inset: true }
}

export function applyMobileViewportFit(target: ViewportTarget, fit: MobileViewportFit): void {
  if (!fit.inset || fit.height === null) {
    target.style.removeProperty('--vv-height')
    target.style.removeProperty('--vv-offset-top')
    target.removeAttribute('data-vv-fit')
    return
  }
  target.style.setProperty('--vv-height', `${fit.height}px`)
  target.style.setProperty('--vv-offset-top', `${fit.offsetTop}px`)
  target.setAttribute('data-vv-fit', '')
}

export function readVisualViewportMetrics(view: ViewportView): VisualViewportMetrics | null {
  const viewport = view?.visualViewport
  if (!viewport) return null
  return {
    height: viewport.height,
    offsetTop: viewport.offsetTop,
    scale: viewport.scale,
    layoutHeight: view.innerHeight,
  }
}

const viewportEvents = ['resize', 'scroll'] as const
const windowEvents = ['resize', 'focus', 'orientationchange'] as const

/** Keeps `target` synced to visualViewport resize, pan, close, and focus. */
export function bindMobileViewport(target: ViewportTarget, view: ViewportView): () => void {
  const sync = (): void => {
    const metrics = readVisualViewportMetrics(view)
    applyMobileViewportFit(
      target,
      metrics ? mobileViewportFit(metrics) : { height: null, offsetTop: 0, inset: false },
    )
  }
  sync()
  const viewport = view.visualViewport
  for (const type of viewportEvents) viewport?.addEventListener(type, sync)
  for (const type of windowEvents) view.addEventListener(type, sync)
  return () => {
    for (const type of viewportEvents) viewport?.removeEventListener(type, sync)
    for (const type of windowEvents) view.removeEventListener(type, sync)
    applyMobileViewportFit(target, { height: null, offsetTop: 0, inset: false })
  }
}
