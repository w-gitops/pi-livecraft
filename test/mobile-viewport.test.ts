import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyMobileViewportFit,
  bindMobileViewport,
  mobileViewportFit,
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

test('closed keyboard at scale 1 leaves the stylesheet default', () => {
  assert.deepEqual(
    mobileViewportFit({ height: 844, offsetTop: 0, scale: 1, layoutHeight: 844 }),
    { height: null, offsetTop: 0, inset: false },
  )
})

test('subpixel visualViewport rounding does not count as an inset', () => {
  assert.equal(
    mobileViewportFit({ height: 843.5, offsetTop: 0, scale: 1, layoutHeight: 844 }).inset,
    false,
  )
})

test('keyboard shrinks height once and does not consume offsetTop', () => {
  assert.deepEqual(
    mobileViewportFit({ height: 480, offsetTop: 0, scale: 1, layoutHeight: 844 }),
    { height: 480, offsetTop: 0, inset: true },
  )
})

test('panning offset is applied as top, not subtracted from height', () => {
  const fit = mobileViewportFit({
    height: 500,
    offsetTop: 280,
    scale: 1,
    layoutHeight: 844,
  })
  assert.equal(fit.inset, true)
  assert.equal(fit.height, 500)
  assert.equal(fit.offsetTop, 280)
  assert.notEqual(fit.height, 500 - 280)
})

test('offset-only pan still fits without shrinking height twice', () => {
  const fit = mobileViewportFit({
    height: 844,
    offsetTop: 120,
    scale: 1,
    layoutHeight: 844,
  })
  assert.deepEqual(fit, { height: 844, offsetTop: 120, inset: true })
})

test('pinch-zoom leaves layout to the browser', () => {
  assert.deepEqual(
    mobileViewportFit({ height: 400, offsetTop: 80, scale: 1.25, layoutHeight: 844 }),
    { height: null, offsetTop: 0, inset: false },
  )
  assert.equal(
    mobileViewportFit({ height: 400, offsetTop: 0, scale: 0.98, layoutHeight: 844 }).inset,
    false,
  )
})

test('applyMobileViewportFit writes height and offset separately', () => {
  const target = fakeTarget()
  applyMobileViewportFit(target, { height: 500, offsetTop: 280, inset: true })
  assert.equal(target.props['--vv-height'], '500px')
  assert.equal(target.props['--vv-offset-top'], '280px')
  assert.equal(target.attrs['data-vv-fit'], '')
  applyMobileViewportFit(target, { height: null, offsetTop: 0, inset: false })
  assert.equal(target.props['--vv-height'], undefined)
  assert.equal(target.props['--vv-offset-top'], undefined)
  assert.equal(target.attrs['data-vv-fit'], undefined)
})

test('bindMobileViewport follows resize, scroll, focus, and close', () => {
  const target = fakeTarget()
  const viewportListeners = new Map<string, Set<() => void>>()
  const windowListeners = new Map<string, Set<() => void>>()
  const viewport = {
    height: 844,
    offsetTop: 0,
    scale: 1,
    addEventListener(type: string, listener: () => void) {
      const set = viewportListeners.get(type) ?? new Set()
      set.add(listener)
      viewportListeners.set(type, set)
    },
    removeEventListener(type: string, listener: () => void) {
      viewportListeners.get(type)?.delete(listener)
    },
  }
  const view: ViewportView = {
    visualViewport: viewport,
    innerHeight: 844,
    addEventListener(type, listener) {
      const set = windowListeners.get(type) ?? new Set()
      set.add(listener)
      windowListeners.set(type, set)
    },
    removeEventListener(type, listener) {
      windowListeners.get(type)?.delete(listener)
    },
  }
  const emit = (map: Map<string, Set<() => void>>, type: string) => {
    for (const listener of map.get(type) ?? []) listener()
  }

  const stop = bindMobileViewport(target, view)
  assert.equal(target.attrs['data-vv-fit'], undefined)

  viewport.height = 510
  emit(viewportListeners, 'resize')
  assert.equal(target.props['--vv-height'], '510px')
  assert.equal(target.props['--vv-offset-top'], '0px')

  viewport.offsetTop = 260
  emit(viewportListeners, 'scroll')
  assert.equal(target.props['--vv-height'], '510px')
  assert.equal(target.props['--vv-offset-top'], '260px')

  viewport.height = 844
  viewport.offsetTop = 0
  emit(windowListeners, 'focus')
  assert.equal(target.attrs['data-vv-fit'], undefined)

  viewport.height = 400
  viewport.scale = 1.4
  emit(viewportListeners, 'resize')
  assert.equal(target.attrs['data-vv-fit'], undefined)

  stop()
  assert.equal(viewportListeners.get('resize')?.size, 0)
  assert.equal(windowListeners.get('focus')?.size, 0)
})
