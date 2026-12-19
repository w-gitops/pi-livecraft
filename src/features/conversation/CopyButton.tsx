import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Tooltip } from '../../components/Tooltip.tsx'
import { copyText } from './copy-text.ts'

interface CopyButtonProps {
  code?: boolean
  direction?: 'input' | 'output'
  label: string
  onError?: (cause: unknown) => void
  value: string | (() => string)
}

/** Supply plain text in the tap's own copy event, without focusing a hidden input. */
function nativeCopy(text: string): boolean {
  let handled = false
  const write = (event: ClipboardEvent) => {
    if (!event.isTrusted || !event.clipboardData) return
    event.clipboardData.setData('text/plain', text)
    event.preventDefault()
    handled = event.defaultPrevented
  }
  document.addEventListener('copy', write, { once: true })
  try {
    // WebKit can return false when our handler supplied the clipboard data itself.
    document.execCommand('copy')
    return handled
  } finally {
    document.removeEventListener('copy', write)
  }
}

function ManualCopy({ text, onClose }: { text: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  function selectAll() {
    const input = field.current
    if (!input) return
    input.focus({ preventScroll: true })
    input.setSelectionRange(0, input.value.length)
    input.scrollTop = 0
  }
  useEffect(() => {
    dialog.current?.showModal()
    selectAll()
  }, [])
  return createPortal(
    <dialog
      aria-label='Select code'
      aria-modal='true'
      className='manual-code-copy'
      onClose={onClose}
      onKeyDown={(event) => event.stopPropagation()}
      ref={dialog}
    >
      <p>All code selected. Press and hold the selection, then tap Copy.</p>
      <textarea aria-label='Code to copy' readOnly ref={field} spellCheck={false} value={text} />
      <div className='modal-actions'>
        <button onClick={selectAll} type='button'>Select all</button>
        <button className='primary' onClick={() => dialog.current?.close()} type='button'>
          Done
        </button>
      </div>
    </dialog>,
    document.body,
  )
}

/** Show success even on touchscreens where a tooltip is not visible. */
export function CopyButton({ code, direction, label, onError, value }: CopyButtonProps) {
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [manualText, setManualText] = useState('')
  const getText = () => typeof value === 'function' ? value() : value

  useEffect(() => {
    if (!copied) return
    const timeout = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timeout)
  }, [copied])

  /** Copies the supplied value without changing the surrounding conversation state. */
  async function copyValue(): Promise<void> {
    setBusy(true)
    setCopied(false)
    let text = ''
    try {
      text = getText()
      await copyText(
        text,
        () => nativeCopy(text),
        (value) => navigator.clipboard.writeText(value),
        window.matchMedia('(hover: none), (pointer: coarse)').matches,
      )
      setCopied(true)
    } catch (cause) {
      if (code && text) setManualText(text)
      onError?.(cause)
    } finally {
      setBusy(false)
    }
  }

  const accessibleLabel = copied ? 'Copied' : label
  return (
    <>
      {code && (
        <button
          aria-label='Select all code'
          className='conversation-action-button select-code'
          onClick={() => setManualText(getText())}
          type='button'
        >
          Select all
        </button>
      )}
      {manualText && <ManualCopy text={manualText} onClose={() => setManualText('')} />}
      <Tooltip label={accessibleLabel}>
        <button
          aria-label={accessibleLabel}
          className='conversation-action-button'
          disabled={busy}
          onClick={() => void copyValue()}
          type='button'
        >
          {copied
            ? (
              <svg aria-hidden='true' className='copy-success' viewBox='0 0 16 16'>
                <path
                  d='M2 8l4 4 8-8'
                  fill='none'
                  stroke='currentColor'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  strokeWidth='2'
                />
              </svg>
            )
            : (
              <svg aria-hidden='true' viewBox='0 0 16 16'>
                <rect
                  fill='none'
                  height='9'
                  rx='1.5'
                  stroke='currentColor'
                  width='8'
                  x='5.5'
                  y='4.5'
                />
                <path
                  d='M3.5 11.5h-1A1.5 1.5 0 0 1 1 10V2.5A1.5 1.5 0 0 1 2.5 1h7A1.5 1.5 0 0 1 11 2.5v1'
                  fill='none'
                  stroke='currentColor'
                />
                {direction && (
                  <path
                    d={direction === 'input'
                      ? 'M8.5 9.5 11 12m0 0v-2m0 2H9'
                      : 'M8.5 11.5 11 9m0 0v2m0-2H9'}
                    fill='none'
                    stroke='currentColor'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    strokeWidth='1.25'
                  />
                )}
              </svg>
            )}
          {code && <span className='code-copy-label'>{copied ? 'Copied' : 'Copy'}</span>}
        </button>
      </Tooltip>
    </>
  )
}
