/** Keep the most constrained and last focused layouts even when dismissal fires many events. */
export function createGeometrySampler<T extends { vv: { height: number } | null }>() {
  let baseline: T | undefined
  let smallest: T | undefined
  let focused: T | undefined
  let dismissed: T | undefined
  return {
    begin(sample: T) {
      baseline = focused = smallest = sample
      dismissed = undefined
    },
    record(sample: T, hasFocus: boolean) {
      if (!hasFocus) {
        dismissed = sample
        return
      }
      focused = sample
      if (sample.vv && sample.vv.height <= (smallest?.vv?.height ?? Infinity)) smallest = sample
    },
    report() {
      return JSON.stringify({
        version: 'keyboard-geometry-1',
        bounds: 'top, bottom, scrollTop (CSS pixels)',
        baseline,
        smallest,
        focused,
        dismissed,
      })
    },
  }
}
