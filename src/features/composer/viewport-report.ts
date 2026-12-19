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

function connectedComposerPrompt(element: HTMLTextAreaElement | null) {
  return element?.isConnected && element.matches('.composer textarea') ? element : null
}

/** Opt-in, in-memory measurements only. Never copy element contents or session data. */
export function bindKeyboardGeometryReport() {
  const sampler = createGeometrySampler<ReturnType<typeof capture>>()
  const panel = document.createElement('div')
  panel.style.cssText = `position:fixed;top:max(8px,env(safe-area-inset-top));right:8px;
    z-index:10000;max-width:calc(100% - 16px);color:var(--ink);background:var(--surface);
    border:1px solid var(--line);border-radius:10px;padding:6px;box-shadow:var(--shadow-soft)`
  const styles = document.createElement('style')
  styles.textContent =
    `.keyboard-report-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.keyboard-report-actions button{min-height:44px;padding:8px 12px;border-radius:8px;font-size:13px;
transition:background 180ms ease,border-color 180ms ease,transform 180ms ease,opacity 180ms ease}
.keyboard-report-actions button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.keyboard-report-actions button:active:not(:disabled){transform:scale(0.97)}
.keyboard-report-actions button:disabled{opacity:.5;cursor:not-allowed;box-shadow:none;transform:none}
.keyboard-report-primary{border:0;color:var(--on-accent);background:var(--accent)}
.keyboard-report-primary:hover:not(:disabled){background:var(--accent-hover)}
.keyboard-report-secondary{border:1px solid var(--line);color:var(--ink);background:var(--surface)}
.keyboard-report-secondary:hover:not(:disabled){border-color:var(--accent);background:var(--accent-soft)}
@media (prefers-reduced-motion:reduce){.keyboard-report-actions button{transition:none}}`
  const actions = document.createElement('div')
  actions.className = 'keyboard-report-actions'
  const insert = document.createElement('button')
  insert.type = 'button'
  insert.className = 'keyboard-report-primary'
  insert.textContent = 'Insert report'
  insert.disabled = true
  insert.setAttribute('aria-label', 'Insert report')
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'keyboard-report-secondary'
  button.textContent = 'Tap the prompt to measure'
  button.disabled = true
  const status = document.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  status.style.cssText = 'margin:6px 0 0;font-size:12px;color:var(--ink)'
  const fallback = document.createElement('textarea')
  fallback.hidden = true
  fallback.readOnly = true
  fallback.setAttribute('aria-label', 'Keyboard report text')
  fallback.style.cssText = 'width:100%;height:100px;font-size:16px;user-select:text'
  actions.append(insert, button)
  panel.append(styles, actions, status, fallback)
  document.body.append(panel)

  let measured: HTMLTextAreaElement | null = null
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
  const setStatus = (message: string) => {
    status.textContent = message
  }
  document.addEventListener('focusin', (event) => {
    if (!isPrompt(event) || !(event.target instanceof HTMLTextAreaElement)) return
    measured = event.target
    active = true
    fallback.hidden = true
    sampler.begin(capture())
    button.disabled = false
    button.textContent = copyLabel
    insert.disabled = false
    setStatus('')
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
  insert.addEventListener('click', () => {
    const text = sampler.report()
    const prompt = connectedComposerPrompt(measured)
    if (!prompt) {
      setStatus('Composer is no longer connected')
      return
    }
    if (prompt.disabled || prompt.readOnly) {
      setStatus('Composer is disabled')
      return
    }
    if (prompt.value !== '') {
      setStatus('Composer is not empty')
      return
    }
    prompt.setRangeText(text, 0, 0, 'end')
    prompt.dispatchEvent(new InputEvent('input', { bubbles: true }))
    setStatus('Inserted')
  })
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
