/** Subpixel layout/visual differences that are not a keyboard or pan. */
const layoutEpsilonPx = 1
/** Treat scale as 1 so float noise does not look like pinch-zoom. */
const scaleEpsilon = 0.01

export interface VisualViewportMetrics {
  height: number
  offsetTop: number
  pageTop: number
  scale: number
  layoutHeight: number
}

export interface MobileViewportFit {
  /** Visible height in CSS pixels, or null to keep the stylesheet `100dvh`. */
  height: number | null
  /** Document-space visual viewport top. Applied as `top` on the absolute shell. */
  pageTop: number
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
    pageTop?: number
    scale: number
    addEventListener(type: string, listener: () => void): void
    removeEventListener(type: string, listener: () => void): void
  } | null
  innerHeight: number
  scrollY: number
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
  document?: {
    addEventListener(type: string, listener: () => void): void
    removeEventListener(type: string, listener: () => void): void
    activeElement?: { matches(selector: string): boolean } | null
  }
}

/**
 * Document-space visual viewport top.
 *
 * Prefer `visualViewport.pageTop`. When it is missing or not finite, fall back to
 * `scrollY + offsetTop`. Rubber-band overscroll is clamped to 0.
 */
export function resolveVisualPageTop(
  pageTop: number | undefined | null,
  offsetTop: number,
  scrollY: number,
): number {
  if (Number.isFinite(pageTop)) return Math.max(0, pageTop as number)
  const offset = Number.isFinite(offsetTop) ? offsetTop : 0
  const scroll = Number.isFinite(scrollY) ? scrollY : 0
  return Math.max(0, offset + scroll)
}

/**
 * Fits the shell to the visual viewport in one step.
 *
 * iOS can shrink `visualViewport.height`, shift layout-space `offsetTop`, and
 * scroll the document so `pageTop !== offsetTop`. The shell is pinned at
 * document-space `pageTop` with the unmodified visual height. Pinch-zoom
 * (`scale !== 1`) is left to the browser. Brave iOS can shrink both heights
 * together and scroll the page to reveal the prompt. Only follow that scroll
 * while the prompt is focused.
 */
export function mobileViewportFit(
  metrics: VisualViewportMetrics,
  composerFocused = false,
): MobileViewportFit {
  const scale = metrics.scale
  if (!Number.isFinite(scale) || Math.abs(scale - 1) > scaleEpsilon) {
    return { height: null, pageTop: 0, inset: false }
  }
  const height = metrics.height
  const layoutHeight = metrics.layoutHeight
  if (!Number.isFinite(height) || !Number.isFinite(layoutHeight) || height <= 0) {
    return { height: null, pageTop: 0, inset: false }
  }
  const offsetTop = Number.isFinite(metrics.offsetTop) ? Math.max(0, metrics.offsetTop) : 0
  const pageTop = resolveVisualPageTop(metrics.pageTop, offsetTop, 0)
  const heightInset = height < layoutHeight - layoutEpsilonPx
  const offsetInset = offsetTop > layoutEpsilonPx
  const promptPan = composerFocused && pageTop > layoutEpsilonPx
    && Math.abs(height - layoutHeight) <= layoutEpsilonPx
  if (!heightInset && !offsetInset && !promptPan) {
    return { height: null, pageTop: 0, inset: false }
  }
  return { height, pageTop, inset: true }
}

export function applyMobileViewportFit(target: ViewportTarget, fit: MobileViewportFit): void {
  if (!fit.inset || fit.height === null) {
    target.style.removeProperty('--vv-height')
    target.style.removeProperty('--vv-offset-top')
    target.removeAttribute('data-vv-fit')
    return
  }
  target.style.setProperty('--vv-height', `${fit.height}px`)
  target.style.setProperty('--vv-offset-top', `${fit.pageTop}px`)
  target.setAttribute('data-vv-fit', '')
}

export function readVisualViewportMetrics(view: ViewportView): VisualViewportMetrics | null {
  const viewport = view?.visualViewport
  if (!viewport) return null
  const offsetTop = viewport.offsetTop
  return {
    height: viewport.height,
    offsetTop,
    pageTop: resolveVisualPageTop(viewport.pageTop, offsetTop, view.scrollY),
    scale: viewport.scale,
    layoutHeight: view.innerHeight,
  }
}

const viewportEvents = ['resize', 'scroll'] as const
const windowEvents = ['resize', 'focus', 'orientationchange', 'scroll'] as const
const documentEvents = ['scroll', 'focusin', 'focusout'] as const

const idleFit: MobileViewportFit = { height: null, pageTop: 0, inset: false }

/** Keeps `target` synced to visualViewport, window, and document geometry. */
export function bindMobileViewport(target: ViewportTarget, view: ViewportView): () => void {
  const doc = view.document
  const sync = (): void => {
    const metrics = readVisualViewportMetrics(view)
    const promptFocused = doc?.activeElement?.matches('.composer textarea')
    applyMobileViewportFit(target, metrics ? mobileViewportFit(metrics, promptFocused) : idleFit)
  }
  sync()
  const viewport = view.visualViewport
  for (const type of viewportEvents) viewport?.addEventListener(type, sync)
  for (const type of windowEvents) view.addEventListener(type, sync)
  for (const type of documentEvents) doc?.addEventListener(type, sync)
  return () => {
    for (const type of viewportEvents) viewport?.removeEventListener(type, sync)
    for (const type of windowEvents) view.removeEventListener(type, sync)
    for (const type of documentEvents) doc?.removeEventListener(type, sync)
    applyMobileViewportFit(target, idleFit)
  }
}
