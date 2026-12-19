import assert from 'node:assert/strict'
import test from 'node:test'
import { toolCallSummary } from '../src/features/conversation/tool-summary.ts'

test('read uses the path and omits output and character counts', () => {
  const summary = toolCallSummary({
    name: 'read',
    args: { path: 'src/App.tsx' },
    hasResult: true,
    resultError: false,
  })
  assert.equal(summary.text, 'Read src/App.tsx')
  assert.equal(summary.action, 'Read')
  assert.equal(summary.target, 'src/App.tsx')
  assert.equal(summary.outcome, 'completed')
  assert.equal(summary.known, true)
  assert.doesNotMatch(summary.text, /car\.|↘|↗/)
})

test('search uses the pattern and does not dump surrounding files', () => {
  const summary = toolCallSummary({
    name: 'grep',
    args: { pattern: 'viewport', path: 'src' },
    hasResult: true,
  })
  assert.equal(summary.text, 'Searched files for \'viewport\'')
  assert.equal(summary.outcome, 'completed')
})

test('find shares the search wording', () => {
  const summary = toolCallSummary({
    name: 'find',
    args: { pattern: '*.tsx' },
    hasResult: true,
  })
  assert.equal(summary.text, 'Searched files for \'*.tsx\'')
})

test('edit and write report an updated path', () => {
  assert.equal(
    toolCallSummary({
      name: 'edit',
      args: { path: 'src/main.tsx', edits: [] },
      hasResult: true,
    })
      .text,
    'Updated src/main.tsx',
  )
  assert.equal(
    toolCallSummary({
      name: 'write',
      args: { path: '/repo/src/main.tsx', content: 'secret file body' },
      hasResult: true,
      repositoryRoot: '/repo',
    })
      .text,
    'Updated src/main.tsx',
  )
})

test('bash keeps a safe program token and never dumps argv or output', () => {
  const summary = toolCallSummary({
    name: 'bash',
    args: { command: 'FOO=1 npm test -- --run src/App.tsx' },
    hasResult: true,
  })
  assert.equal(summary.text, 'Ran npm')
  assert.doesNotMatch(summary.text, /test|--run|FOO|App\.tsx/)
})

test('bash with a path or flags-only command stays generic', () => {
  assert.equal(
    toolCallSummary({
      name: 'bash',
      args: { command: './scripts/deploy.sh --prod /etc/passwd' },
      hasResult: true,
    })
      .text,
    'Ran command',
  )
  assert.equal(
    toolCallSummary({
      name: 'bash',
      args: { command: '-c echo hi' },
      hasResult: true,
    })
      .text,
    'Ran command',
  )
})

test('unknown tools report only the name and accurate outcome', () => {
  assert.equal(
    toolCallSummary({ name: 'mystery', args: { goal: 'ship it' }, hasResult: true }).text,
    'mystery completed',
  )
  assert.equal(
    toolCallSummary({
      name: 'mystery',
      args: { goal: 'ship it' },
      hasResult: true,
      resultError: true,
    })
      .text,
    'mystery failed',
  )
  const unknown = toolCallSummary({
    name: 'mystery',
    args: { goal: 'ship it' },
    hasResult: true,
  })
  assert.equal(unknown.known, false)
  assert.doesNotMatch(unknown.text, /ship it/)
})

test('failed known tools keep the action and mark failed', () => {
  assert.equal(
    toolCallSummary({
      name: 'read',
      args: { path: 'src/App.tsx' },
      hasResult: true,
      resultError: true,
    })
      .text,
    'Read src/App.tsx failed',
  )
})

test('pending streaming and interrupted calls do not claim completion', () => {
  const pending = toolCallSummary({
    name: 'read',
    args: { path: 'src/App.tsx' },
    hasResult: false,
  })
  assert.equal(pending.outcome, null)
  assert.doesNotMatch(pending.text, /completed|failed/)

  const streaming = toolCallSummary({
    name: 'bash',
    args: { command: 'npm test' },
    hasResult: false,
    streaming: true,
  })
  assert.equal(streaming.outcome, null)
  assert.equal(streaming.text, 'Ran npm')

  const interrupted = toolCallSummary({
    name: 'grep',
    args: { pattern: 'viewport' },
    hasResult: false,
    interrupted: true,
  })
  assert.equal(interrupted.outcome, null)
  assert.doesNotMatch(interrupted.text, /completed/)
})

test('summaries never include tool output even when it is sitting in args-like fields', () => {
  const summary = toolCallSummary({
    name: 'read',
    args: { path: 'src/App.tsx', content: 'export function App() { return 1 }' },
    hasResult: true,
  })
  assert.equal(summary.text, 'Read src/App.tsx')
  assert.doesNotMatch(summary.text, /export function/)
})

test('missing safe targets do not invent a file or query', () => {
  assert.equal(toolCallSummary({ name: 'read', args: {}, hasResult: true }).text, 'Read')
  assert.equal(toolCallSummary({ name: 'grep', args: {}, hasResult: true }).text, 'Searched files')
  assert.equal(
    toolCallSummary({ name: 'update_plan', args: { plan: [] }, hasResult: true }).text,
    'Updated plan',
  )
})
