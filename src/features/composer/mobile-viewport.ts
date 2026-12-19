/** Subpixel layout/visual differences that are not a keyboard or pan. */
const layoutEpsilonPx = 1
/** Treat scale as 1 so float noise does not look like pinch-zoom. */
const scaleEpsilon = 0.01
/** Matches the full-screen mobile shell in base.css. */
const mobileMaxWidth = 900
/**
 * One extra document-scroll restore after a prompt pan. iOS can re-apply the
 * pan while the keyboard is settling; this is not an ongoing root lock.
 */
const promptPanRestoreMs = 400
const composerPromptSelector = '.composer textarea'
const otherFieldSelector = 'input, textarea, select, [contenteditable]'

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
  /** Equal-height focused prompt pan. Distinct from height/offset insets. */
  promptPan?: true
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
  innerWidth?: number
  scrollY: number
  scrollTo?(x: number, y: number): void
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
  document?: {
    addEventListener(type: string, listener: () => void): void
    removeEventListener(type: string, listener: () => void): void
    activeElement?: { matches(selector: string): boolean } | null
  }
}

const idleFit: MobileViewportFit = { height: null, pageTop: 0, inset: false }

function isUnitScale(scale: number): boolean {
  return Number.isFinite(scale) && Math.abs(scale - 1) <= scaleEpsilon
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
 * while the prompt is focused. After that pan, restore document scroll when
 * the prompt blurs so the page does not stay panned after the keyboard closes.
 */
export function mobileViewportFit(
  metrics: VisualViewportMetrics,
  composerFocused = false,
): MobileViewportFit {
  const scale = metrics.scale
  if (!isUnitScale(scale)) return idleFit
  const height = metrics.height
  const layoutHeight = metrics.layoutHeight
  if (!Number.isFinite(height) || !Number.isFinite(layoutHeight) || height <= 0) {
    return idleFit
  }
  const offsetTop = Number.isFinite(metrics.offsetTop) ? Math.max(0, metrics.offsetTop) : 0
  const pageTop = resolveVisualPageTop(metrics.pageTop, offsetTop, 0)
  const heightInset = height < layoutHeight - layoutEpsilonPx
  const offsetInset = offsetTop > layoutEpsilonPx
  if (heightInset || offsetInset) return { height, pageTop, inset: true }
  if (
    composerFocused && pageTop > layoutEpsilonPx
    && Math.abs(height - layoutHeight) <= layoutEpsilonPx
  ) {
    return { height, pageTop, inset: true, promptPan: true }
  }
  return idleFit
}

export function applyMobileViewportFit(target: ViewportTarget, fit: MobileViewportFit): void {
  if (!fit.inset || fit.height === null) {
    target.style.removeProperty('--vv-height')
    target.style.removeProperty('--vv-offset-top')
    target.removeAttribute('data-vv-fit')
    target.removeAttribute('data-vv-prompt-pan')
    return
  }
  target.style.setProperty('--vv-height', `${fit.height}px`)
  target.style.setProperty('--vv-offset-top', `${fit.pageTop}px`)
  target.setAttribute('data-vv-fit', '')
  if (fit.promptPan) target.setAttribute('data-vv-prompt-pan', '')
  else target.removeAttribute('data-vv-prompt-pan')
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
const windowEvents = ['resize', 'focus', 'orientationchange', 'scroll', 'pageshow'] as const
const documentEvents = ['scroll', 'focusin', 'focusout'] as const

/** Keeps `target` synced to visualViewport, window, and document geometry. */
export function bindMobileViewport(target: ViewportTarget, view: ViewportView): () => void {
  const doc = view.document
  let focusTop: number | undefined
  let promptPanned = false
  let restoreTimer: ReturnType<typeof setTimeout> | undefined

  const sync = (): void => {
    const metrics = readVisualViewportMetrics(view)
    const active = doc?.activeElement
    const promptFocused = active?.matches(composerPromptSelector)
    const fit = metrics ? mobileViewportFit(metrics, promptFocused) : idleFit
    applyMobileViewportFit(target, fit)

    // Never compete with a new editing session or a browser zoom gesture.
    const mobile = view.innerWidth !== undefined && view.innerWidth <= mobileMaxWidth
    const skipRestore = !metrics || !isUnitScale(metrics.scale)
      || (!promptFocused && active?.matches(otherFieldSelector))
    if (promptFocused || skipRestore) clearTimeout(restoreTimer)
    if (promptFocused && !skipRestore) {
      // A drag immediately before focus must not become the keyboard's return position.
      focusTop ??= mobile ? 0 : Math.max(0, view.scrollY)
      if (fit.promptPan && view.scrollY > focusTop + layoutEpsilonPx) promptPanned = true
      return
    }

    const top = focusTop
    focusTop = undefined
    if (!promptPanned) {
      // iOS may restore a document offset even when CSS prevents user scrolling.
      if (mobile && !skipRestore && !fit.inset && view.scrollY > layoutEpsilonPx) {
        view.scrollTo?.(0, 0)
      }
      return
    }
    promptPanned = false
    if (skipRestore || top === undefined) return
    // Restore only the window, not the independently scrolled conversation.
    const restore = () => {
      if (view.scrollY > top + layoutEpsilonPx) view.scrollTo?.(0, top)
    }
    restore()
    restoreTimer = setTimeout(restore, promptPanRestoreMs)
  }

  sync()
  const viewport = view.visualViewport
  for (const type of viewportEvents) viewport?.addEventListener(type, sync)
  for (const type of windowEvents) view.addEventListener(type, sync)
  for (const type of documentEvents) doc?.addEventListener(type, sync)
  return () => {
    clearTimeout(restoreTimer)
    for (const type of viewportEvents) viewport?.removeEventListener(type, sync)
    for (const type of windowEvents) view.removeEventListener(type, sync)
    for (const type of documentEvents) doc?.removeEventListener(type, sync)
    applyMobileViewportFit(target, idleFit)
  }
}
