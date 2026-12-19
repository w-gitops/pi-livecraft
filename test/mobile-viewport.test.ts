import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyMobileViewportFit,
  bindMobileViewport,
  mobileViewportFit,
  readVisualViewportMetrics,
  resolveVisualPageTop,
  type ViewportTarget,
  type ViewportView,
} from '../src/features/composer/mobile-viewport.ts'

function fakeTarget(): ViewportTarget & {
  props: Record<string, string>
  attrs: Record<string, string>
} {
  const props: Record<string, string> = {}
  const attrs: Record<string, string> = {}
  return {
    props,
    attrs,
    style: {
      setProperty(name: string, value: string) {
        props[name] = value
      },
      removeProperty(name: string) {
        delete props[name]
      },
    },
    setAttribute(name: string, value: string) {
      attrs[name] = value
    },
    removeAttribute(name: string) {
      delete attrs[name]
    },
  }
}

function fakeView(options?: {
  height?: number
  offsetTop?: number
  pageTop?: number
  scale?: number
  innerHeight?: number
  innerWidth?: number
  scrollY?: number
}): {
  view: ViewportView
  viewport: NonNullable<ViewportView['visualViewport']> & {
    height: number
    offsetTop: number
    pageTop?: number
    scale: number
  }
  viewportListeners: Map<string, Set<() => void>>
  windowListeners: Map<string, Set<() => void>>
  documentListeners: Map<string, Set<() => void>>
  emitViewport: (type: string) => void
  emitWindow: (type: string) => void
  emitDocument: (type: string) => void
} {
  const viewportListeners = new Map<string, Set<() => void>>()
  const windowListeners = new Map<string, Set<() => void>>()
  const documentListeners = new Map<string, Set<() => void>>()
  const listen = (map: Map<string, Set<() => void>>) => ({
    addEventListener(type: string, listener: () => void) {
      const set = map.get(type) ?? new Set()
      set.add(listener)
      map.set(type, set)
    },
    removeEventListener(type: string, listener: () => void) {
      map.get(type)?.delete(listener)
    },
  })
  const viewport = {
    height: options?.height ?? 844,
    offsetTop: options?.offsetTop ?? 0,
    scale: options?.scale ?? 1,
    ...listen(viewportListeners),
  } as NonNullable<ViewportView['visualViewport']> & {
    height: number
    offsetTop: number
    pageTop?: number
    scale: number
  }
  if (options && 'pageTop' in options) viewport.pageTop = options.pageTop
  const view: ViewportView = {
    visualViewport: viewport,
    innerHeight: options?.innerHeight ?? 844,
    innerWidth: options?.innerWidth,
    scrollY: options?.scrollY ?? 0,
    scrollTo(_x, y) {
      view.scrollY = y
      viewport.pageTop = y + viewport.offsetTop
    },
    ...listen(windowListeners),
    document: listen(documentListeners),
  }
  const emit = (map: Map<string, Set<() => void>>, type: string) => {
    for (const listener of map.get(type) ?? []) listener()
  }
  return {
    view,
    viewport,
    viewportListeners,
    windowListeners,
    documentListeners,
    emitViewport: (type) => emit(viewportListeners, type),
    emitWindow: (type) => emit(windowListeners, type),
    emitDocument: (type) => emit(documentListeners, type),
  }
}

test('closed keyboard at scale 1 leaves the stylesheet default', () => {
  assert.deepEqual(
    mobileViewportFit({ height: 844, offsetTop: 0, pageTop: 0, scale: 1, layoutHeight: 844 }),
    { height: null, pageTop: 0, inset: false },
  )
})

test('subpixel visualViewport rounding does not count as an inset', () => {
  assert.equal(
    mobileViewportFit({
      height: 843.5,
      offsetTop: 0,
      pageTop: 0,
      scale: 1,
      layoutHeight: 844,
    })
      .inset,
    false,
  )
})

test('keyboard shrinks height once and does not consume pageTop', () => {
  assert.deepEqual(
    mobileViewportFit({ height: 480, offsetTop: 0, pageTop: 0, scale: 1, layoutHeight: 844 }),
    { height: 480, pageTop: 0, inset: true },
  )
})

test('panning offset is applied as top, not subtracted from height', () => {
  const fit = mobileViewportFit({
    height: 500,
    offsetTop: 280,
    pageTop: 280,
    scale: 1,
    layoutHeight: 844,
  })
  assert.equal(fit.inset, true)
  assert.equal(fit.height, 500)
  assert.equal(fit.pageTop, 280)
  assert.notEqual(fit.height, 500 - 280)
})

test('offset-only pan still fits without shrinking height twice', () => {
  const fit = mobileViewportFit({
    height: 844,
    offsetTop: 120,
    pageTop: 120,
    scale: 1,
    layoutHeight: 844,
  })
  assert.deepEqual(fit, { height: 844, pageTop: 120, inset: true })
})

test('distinct pageTop is the pin; height stays the visual height', () => {
  const fit = mobileViewportFit({
    height: 510,
    offsetTop: 0,
    pageTop: 150,
    scale: 1,
    layoutHeight: 844,
  })
  assert.deepEqual(fit, { height: 510, pageTop: 150, inset: true })
  assert.notEqual(fit.pageTop, 0)
})

test('document scroll without a visual inset is not a keyboard', () => {
  assert.deepEqual(
    mobileViewportFit({
      height: 844,
      offsetTop: 0,
      pageTop: 150,
      scale: 1,
      layoutHeight: 844,
    }),
    { height: null, pageTop: 0, inset: false },
  )
})

test('pinch-zoom leaves layout to the browser', () => {
  assert.deepEqual(
    mobileViewportFit({
      height: 400,
      offsetTop: 80,
      pageTop: 230,
      scale: 1.25,
      layoutHeight: 844,
    }),
    { height: null, pageTop: 0, inset: false },
  )
  assert.equal(
    mobileViewportFit({
      height: 400,
      offsetTop: 0,
      pageTop: 150,
      scale: 0.98,
      layoutHeight: 844,
    })
      .inset,
    false,
  )
})

test('resolveVisualPageTop prefers pageTop and clamps overscroll', () => {
  assert.equal(resolveVisualPageTop(150, 0, 0), 150)
  assert.equal(resolveVisualPageTop(150, 40, 200), 150)
  assert.equal(resolveVisualPageTop(-24, 0, 0), 0)
  assert.equal(resolveVisualPageTop(undefined, 40, 110), 150)
  assert.equal(resolveVisualPageTop(null, 40, 110), 150)
  assert.equal(resolveVisualPageTop(Number.NaN, 40, 110), 150)
  assert.equal(resolveVisualPageTop(Number.POSITIVE_INFINITY, 12, 8), 20)
  assert.equal(resolveVisualPageTop(undefined, 0, -30), 0)
})

test('readVisualViewportMetrics falls back to scrollY+offsetTop', () => {
  const { view, viewport } = fakeView({
    height: 510,
    offsetTop: 20,
    innerHeight: 844,
    scrollY: 130,
  })
  assert.deepEqual(readVisualViewportMetrics(view), {
    height: 510,
    offsetTop: 20,
    pageTop: 150,
    scale: 1,
    layoutHeight: 844,
  })
  viewport.pageTop = Number.NaN
  view.scrollY = 90
  viewport.offsetTop = 10
  assert.equal(readVisualViewportMetrics(view)?.pageTop, 100)
  viewport.pageTop = 175
  assert.equal(readVisualViewportMetrics(view)?.pageTop, 175)
})

test('applyMobileViewportFit writes height and document-space pageTop separately', () => {
  const target = fakeTarget()
  applyMobileViewportFit(target, { height: 510, pageTop: 150, inset: true })
  assert.equal(target.props['--vv-height'], '510px')
  assert.equal(target.props['--vv-offset-top'], '150px')
  assert.equal(target.attrs['data-vv-fit'], '')
  applyMobileViewportFit(target, { height: null, pageTop: 0, inset: false })
  assert.equal(target.props['--vv-height'], undefined)
  assert.equal(target.props['--vv-offset-top'], undefined)
  assert.equal(target.attrs['data-vv-fit'], undefined)
})

test('bindMobileViewport follows resize, scroll, focus, and close', () => {
  const target = fakeTarget()
  const bound = fakeView()
  const { viewport, view } = bound

  const stop = bindMobileViewport(target, view)
  assert.equal(target.attrs['data-vv-fit'], undefined)

  viewport.height = 510
  bound.emitViewport('resize')
  assert.equal(target.props['--vv-height'], '510px')
  assert.equal(target.props['--vv-offset-top'], '0px')

  viewport.offsetTop = 260
  bound.emitViewport('scroll')
  assert.equal(target.props['--vv-height'], '510px')
  assert.equal(target.props['--vv-offset-top'], '260px')

  viewport.height = 844
  viewport.offsetTop = 0
  bound.emitWindow('focus')
  assert.equal(target.attrs['data-vv-fit'], undefined)

  viewport.height = 400
  viewport.scale = 1.4
  bound.emitViewport('resize')
  assert.equal(target.attrs['data-vv-fit'], undefined)

  stop()
  assert.equal(bound.viewportListeners.get('resize')?.size, 0)
  assert.equal(bound.windowListeners.get('focus')?.size, 0)
})

test('keyboard-driven scroll reported on window only still pins pageTop', () => {
  const target = fakeTarget()
  const bound = fakeView({ height: 844, offsetTop: 0, innerHeight: 844, scrollY: 0 })
  const { viewport, view } = bound
  bindMobileViewport(target, view)

  viewport.height = 510
  viewport.offsetTop = 0
  viewport.pageTop = 150
  view.scrollY = 150
  bound.emitWindow('scroll')

  assert.equal(target.attrs['data-vv-fit'], '')
  assert.equal(target.props['--vv-height'], '510px')
  assert.equal(target.props['--vv-offset-top'], '150px')
  assert.equal(bound.viewportListeners.get('scroll')?.size, 1)
})

test('document scroll is listened to separately from visualViewport', () => {
  const target = fakeTarget()
  const bound = fakeView({ height: 510, offsetTop: 0, pageTop: 80, innerHeight: 844, scrollY: 80 })
  const { viewport, view } = bound
  viewport.height = 510
  viewport.pageTop = 80
  view.scrollY = 80
  bindMobileViewport(target, view)

  viewport.pageTop = 150
  view.scrollY = 150
  bound.emitDocument('scroll')
  assert.equal(target.props['--vv-offset-top'], '150px')
  assert.equal(target.props['--vv-height'], '510px')
})

test('bindMobileViewport cleanup removes document and window scroll listeners', () => {
  const target = fakeTarget()
  const bound = fakeView({
    height: 510,
    offsetTop: 0,
    pageTop: 150,
    innerHeight: 844,
    scrollY: 150,
  })
  const { viewport, view } = bound
  viewport.height = 510
  viewport.pageTop = 150
  const stop = bindMobileViewport(target, view)
  assert.equal(target.attrs['data-vv-fit'], '')
  assert.equal(bound.windowListeners.get('scroll')?.size, 1)
  assert.equal(bound.documentListeners.get('scroll')?.size, 1)
  assert.equal(bound.viewportListeners.get('scroll')?.size, 1)
  stop()
  assert.equal(bound.windowListeners.get('scroll')?.size, 0)
  assert.equal(bound.documentListeners.get('scroll')?.size, 0)
  assert.equal(bound.viewportListeners.get('scroll')?.size, 0)
  assert.equal(bound.windowListeners.get('resize')?.size, 0)
  assert.equal(target.props['--vv-height'], undefined)
  assert.equal(target.props['--vv-offset-top'], undefined)
  assert.equal(target.attrs['data-vv-fit'], undefined)
})

test('Brave equal-height keyboard fits only while the composer prompt is focused', () => {
  const target = fakeTarget()
  const bound = fakeView({ height: 741, innerHeight: 741 })
  const { viewport, view } = bound
  const doc = view.document
  assert.ok(doc)
  const prompt = { matches: (selector: string) => selector === '.composer textarea' }
  const stop = bindMobileViewport(target, view)
  doc.activeElement = prompt
  bound.emitDocument('focusin')
  assert.equal(target.attrs['data-vv-fit'], undefined)

  // Measured on Brave iOS: both heights shrink in sync; offsetTop stays zero.
  viewport.height = view.innerHeight = 464
  bound.emitViewport('resize')
  assert.equal(target.attrs['data-vv-fit'], undefined)
  viewport.pageTop = view.scrollY = 185
  bound.emitWindow('scroll')
  assert.equal(target.attrs['data-vv-fit'], '')
  assert.equal(target.props['--vv-height'], '464px')
  assert.equal(target.props['--vv-offset-top'], '185px')
  assert.equal(target.attrs['data-vv-prompt-pan'], '')

  doc.activeElement = null
  bound.emitDocument('focusout')
  assert.equal(target.attrs['data-vv-fit'], undefined)
  assert.equal(target.props['--vv-height'], undefined)
  assert.equal(target.props['--vv-offset-top'], undefined)
  assert.equal(target.attrs['data-vv-prompt-pan'], undefined)
  assert.equal(view.scrollY, 0)

  doc.activeElement = { matches: () => false }
  bound.emitDocument('focusin')
  assert.equal(target.attrs['data-vv-fit'], undefined)
  viewport.pageTop = view.scrollY = 185
  doc.activeElement = prompt
  bound.emitDocument('focusin')
  assert.equal(target.props['--vv-height'], '464px')

  viewport.scale = 1.25
  bound.emitViewport('resize')
  assert.equal(target.attrs['data-vv-fit'], undefined)
  viewport.scale = 1
  viewport.height = view.innerHeight = 741
  viewport.pageTop = view.scrollY = 0
  bound.emitViewport('resize')
  assert.equal(target.attrs['data-vv-fit'], undefined)

  stop()
  assert.equal(bound.documentListeners.get('focusin')?.size, 0)
  assert.equal(bound.documentListeners.get('focusout')?.size, 0)
  assert.equal(target.attrs['data-vv-fit'], undefined)
})

test('prompt dismissal restores only the keyboard pan, including one late iOS scroll', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const resizeFirst of [false, true]) {
    const bound = fakeView({ height: 741, innerHeight: 741, scrollY: 12 })
    const { view, viewport } = bound
    const doc = view.document
    assert.ok(doc)
    const stop = bindMobileViewport(fakeTarget(), view)
    doc.activeElement = { matches: (selector) => selector === '.composer textarea' }
    bound.emitDocument('focusin')
    viewport.height = view.innerHeight = 464
    viewport.pageTop = view.scrollY = 185
    bound.emitWindow('scroll')
    if (resizeFirst) {
      viewport.height = view.innerHeight = 741
      bound.emitViewport('resize')
    }
    doc.activeElement = null
    bound.emitDocument('focusout')
    assert.equal(view.scrollY, 12)
    viewport.height = view.innerHeight = 741
    viewport.pageTop = view.scrollY = 185
    bound.emitViewport('resize')
    t.mock.timers.tick(500)
    assert.equal(view.scrollY, 12)
    viewport.pageTop = view.scrollY = 55
    bound.emitWindow('scroll')
    t.mock.timers.tick(1000)
    assert.equal(view.scrollY, 55)
    stop()
  }
})

test('a new focus, zoom or unbind cancels the pending window restore', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const action of ['prompt', 'other field', 'zoom', 'unbind']) {
    const bound = fakeView({ height: 464, innerHeight: 464 })
    const { view, viewport } = bound
    const doc = view.document
    assert.ok(doc)
    const stop = bindMobileViewport(fakeTarget(), view)
    const prompt = { matches: (s: string) => s === '.composer textarea' }
    doc.activeElement = prompt
    bound.emitDocument('focusin')
    viewport.pageTop = view.scrollY = 185
    bound.emitWindow('scroll')
    doc.activeElement = null
    bound.emitDocument('focusout')
    assert.equal(view.scrollY, 0)
    if (action === 'unbind') stop()
    else if (action === 'zoom') {
      viewport.scale = 1.25
      bound.emitViewport('resize')
    } else {
      doc.activeElement = action === 'prompt' ? prompt : { matches: (s) => s.includes('input') }
      bound.emitDocument('focusin')
    }
    viewport.pageTop = view.scrollY = 120
    t.mock.timers.tick(500)
    assert.equal(view.scrollY, 120, action)
    if (action !== 'unbind') stop()
  }
})

test('phone stale root pan is cleared before prompt focus and dismissal', () => {
  for (const innerWidth of [390, 900]) {
    const bound = fakeView({
      innerWidth,
      height: 741,
      innerHeight: 741,
      scrollY: 185,
    })
    const { view, viewport } = bound
    const doc = view.document
    assert.ok(doc)
    const prompt = { matches: (selector: string) => selector === '.composer textarea' }
    const stop = bindMobileViewport(fakeTarget(), view)
    assert.equal(view.scrollY, 0, `init ${innerWidth}`)

    viewport.pageTop = view.scrollY = 185
    bound.emitWindow('scroll')
    assert.equal(view.scrollY, 0, `scroll ${innerWidth}`)

    viewport.pageTop = view.scrollY = 185
    bound.emitWindow('pageshow')
    assert.equal(view.scrollY, 0, `pageshow ${innerWidth}`)

    viewport.pageTop = view.scrollY = 185
    doc.activeElement = prompt
    bound.emitDocument('focusin')
    viewport.height = view.innerHeight = 464
    bound.emitViewport('resize')
    viewport.pageTop = view.scrollY = 185
    bound.emitWindow('scroll')
    doc.activeElement = null
    bound.emitDocument('focusout')
    assert.equal(view.scrollY, 0, `dismiss ${innerWidth}`)
    stop()
  }
})

test('phone idle root offset is left alone while another field is focused', () => {
  for (const field of ['input', 'select', 'contenteditable']) {
    const bound = fakeView({ innerWidth: 390, scrollY: 185 })
    const { view } = bound
    const doc = view.document
    assert.ok(doc)
    doc.activeElement = { matches: (selector: string) => selector.includes(field) }
    bindMobileViewport(fakeTarget(), view)
    assert.equal(view.scrollY, 185, field)
    bound.emitWindow('scroll')
    assert.equal(view.scrollY, 185, field)
  }
})

test('desktop or unknown width keeps a closed-keyboard document scroll', () => {
  for (const innerWidth of [undefined, 901, 1280]) {
    const bound = fakeView({ innerWidth, height: 844, innerHeight: 844, scrollY: 185 })
    bindMobileViewport(fakeTarget(), bound.view)
    assert.equal(bound.view.scrollY, 185, String(innerWidth))
    bound.emitWindow('scroll')
    assert.equal(bound.view.scrollY, 185, String(innerWidth))
  }
})

test('phone pinch-zoom does not reset a closed-keyboard document scroll', () => {
  const bound = fakeView({
    innerWidth: 390,
    height: 400,
    innerHeight: 844,
    scale: 1.25,
    scrollY: 185,
  })
  const { view, viewport } = bound
  bindMobileViewport(fakeTarget(), view)
  assert.equal(view.scrollY, 185)
  viewport.pageTop = view.scrollY = 120
  bound.emitViewport('resize')
  assert.equal(view.scrollY, 120)
})

test('phone keyboard inset leaves window scroll in place', () => {
  const bound = fakeView({
    innerWidth: 390,
    height: 510,
    offsetTop: 0,
    pageTop: 150,
    innerHeight: 844,
    scrollY: 150,
  })
  bindMobileViewport(fakeTarget(), bound.view)
  assert.equal(bound.view.scrollY, 150)
  bound.emitWindow('scroll')
  assert.equal(bound.view.scrollY, 150)
})
