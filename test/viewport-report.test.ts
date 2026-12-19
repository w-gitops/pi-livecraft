import assert from 'node:assert/strict'
import test from 'node:test'
import { createGeometrySampler } from '../src/features/composer/viewport-samples.ts'

const frame = (height: number, pageTop: number) => ({ vv: { height, pageTop } })

test('keyboard report preserves the open viewport through noisy dismissal and delayed scrolling', () => {
  const sampler = createGeometrySampler<ReturnType<typeof frame>>()
  sampler.begin(frame(844, 0))
  sampler.record(frame(471, 0), true)
  sampler.record(frame(471, 164), true)
  sampler.record(frame(520, 150), true)
  for (let top = 150; top >= 0; top--) sampler.record(frame(844, top), false)
  const report = JSON.parse(sampler.report())
  assert.deepEqual(report.baseline, frame(844, 0))
  assert.deepEqual(report.smallest, frame(471, 164))
  assert.deepEqual(report.focused, frame(520, 150))
  assert.deepEqual(report.dismissed, frame(844, 0))
})

test('a new focus discards the previous interaction even without a visual viewport', () => {
  const sampler = createGeometrySampler()
  sampler.begin(frame(844, 0))
  sampler.record(frame(480, 200), true)
  sampler.record(frame(844, 0), false)
  sampler.begin({ vv: null })
  const report = JSON.parse(sampler.report())
  assert.equal(report.dismissed, undefined)
  assert.equal(report.smallest.vv, null)
  assert.equal(report.focused.vv, null)
})
