import assert from 'node:assert/strict'
import test from 'node:test'
import { copyText } from '../src/features/conversation/copy-text.ts'

const source = 'function example() {\n\treturn "Hello 👋"\n}\n'

test('touch uses native copy during the tap even when writeText is available', async () => {
  const calls: string[] = []
  const pending = copyText(source, () => {
    calls.push('native')
    return true
  }, async () => {
    calls.push('write')
  }, true)
  assert.deepEqual(calls, ['native'])
  await pending
  assert.deepEqual(calls, ['native'])
})

test('unsupported native copy falls back to exact text before yielding the gesture', async () => {
  for (
    const native of [() => false, () => {
      throw new Error('unsupported')
    }]
  ) {
    let written: string | undefined
    const pending = copyText(source, native, async (text) => {
      written = text
    }, true)
    assert.equal(written, source)
    await pending
  }
})

test('desktop tries writeText first and only falls back on failure or absence', async () => {
  let attempts = 0
  const native = () => {
    attempts++
    return true
  }
  await copyText(source, native, async () => {}, false)
  assert.equal(attempts, 0)
  await copyText(source, native, async () => {
    throw new Error('blocked')
  }, false)
  await copyText(source, native, undefined, false)
  assert.equal(attempts, 2)
})

test('empty text never replaces clipboard contents; two failed routes signal manual copy', async () => {
  for (const touch of [true, false]) {
    let touched = false
    await assert.rejects(copyText('', () => {
      touched = true
      return true
    }, async () => {
      touched = true
    }, touch))
    assert.equal(touched, false)
    await assert.rejects(copyText(source, () => false, undefined, touch))
    await assert.rejects(copyText(source, () => false, async () => {
      throw new Error('denied')
    }, touch))
  }
})
