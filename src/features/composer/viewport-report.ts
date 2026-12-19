import { createGeometrySampler } from './viewport-samples.ts'

function bounds(selector: string) {
  const element = document.querySelector(selector)
  if (!element) return null
  const { top, bottom } = element.getBoundingClientRect()
  return [Math.round(top), Math.round(bottom), Math.round(element.scrollTop)]
}

function capture() {
  const root = document.documentElement
  const shell = document.querySelector('.app-shell')
  const vv = window.visualViewport
  const cssPx = (name: string) => Number.parseFloat(root.style.getPropertyValue(name))
  return {
    window: [window.innerWidth, window.innerHeight],
    documentClientHeight: root.clientHeight,
    scrollY: window.scrollY,
    vv: vv && { height: vv.height, offsetTop: vv.offsetTop, pageTop: vv.pageTop, scale: vv.scale },
    fitActive: root.hasAttribute('data-vv-fit'),
    shellStrategy: shell && getComputedStyle(shell).position,
    cssFitHeight: cssPx('--vv-height'),
    cssFitTop: cssPx('--vv-offset-top'),
    shell: bounds('.app-shell'),
    workspace: bounds('.workspace'),
    conversation: bounds('.conversation'),
    composer: bounds('.composer'),
    rightTools: bounds('.right-sidebar'),
  }
}

/** Opt-in, in-memory measurements only. Never copy element contents or session data. */
export function bindKeyboardGeometryReport() {
  const sampler = createGeometrySampler<ReturnType<typeof capture>>()
  const panel = document.createElement('div')
  panel.style.cssText = `position:fixed;top:max(8px,env(safe-area-inset-top));right:8px;
    z-index:10000;max-width:calc(100% - 16px);color:var(--ink);background:var(--surface);
    border:1px solid var(--line);border-radius:10px;padding:6px;box-shadow:var(--shadow-soft)`
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Tap the prompt to measure'
  button.disabled = true
  button.style.cssText = `min-height:44px;padding:8px 12px;border:0;border-radius:8px;
    font-size:13px;color:var(--on-accent);background:var(--accent)`
  const fallback = document.createElement('textarea')
  fallback.hidden = true
  fallback.readOnly = true
  fallback.setAttribute('aria-label', 'Keyboard report text')
  fallback.style.cssText = 'width:100%;height:100px;font-size:16px;user-select:text'
  panel.append(button, fallback)
  document.body.append(panel)

  let active = false
  let frame = 0
  let timer = 0
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  const record = () => sampler.record(capture(), active)
  const schedule = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(record)
    clearTimeout(timer)
    timer = window.setTimeout(record, 500)
  }
  const isPrompt = (event: Event) =>
    event.target instanceof HTMLTextAreaElement
    && event.target.matches('.composer textarea')
  const copyLabel = 'Copy keyboard report'
  document.addEventListener('focusin', (event) => {
    if (!isPrompt(event)) return
    active = true
    fallback.hidden = true
    sampler.begin(capture())
    button.disabled = false
    button.textContent = copyLabel
    schedule()
  }, options)
  document.addEventListener('focusout', (event) => {
    if (!isPrompt(event)) return
    active = false
    schedule()
  }, options)
  for (const type of ['resize', 'scroll']) {
    window.addEventListener(type, schedule, options)
    window.visualViewport?.addEventListener(type, schedule, options)
  }
  button.addEventListener('click', async () => {
    const text = sampler.report()
    try {
      await navigator.clipboard.writeText(text)
      button.textContent = 'Copied'
      fallback.hidden = true
    } catch {
      fallback.value = text
      fallback.hidden = false
      fallback.select()
      button.textContent = 'Select and copy the report below'
    }
  })
  return () => {
    listeners.abort()
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    panel.remove()
  }
}
