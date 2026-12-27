import type { Row } from './compare'
import type { Hit } from './har'

export function activeAt(hit: Hit | undefined, ms: number): boolean {
  return !!hit && hit.start <= ms && ms < hit.start + hit.time
}

interface Event {
  ms: number
  change: number
}

/**
 * Use a sweep over start/end events, so short requests still contribute to
 * the peak even when the graph is narrower than the length of the capture.
 */
export function activity(rows: Row[], side: 'before' | 'after', span: number) {
  const events: Event[] = []
  for (const row of rows) {
    const hit = row[side]
    if (hit?.time) {
      events.push({ ms: hit.start, change: 1 }, { ms: hit.start + hit.time, change: -1 })
    }
  }
  events.sort((a, b) => a.ms - b.ms)

  let count = 0
  let peak = 0
  const points: { x: number; count: number }[] = []
  for (let i = 0; i < events.length; ) {
    const ms = events[i]!.ms
    while (i < events.length && events[i]!.ms === ms) count += events[i++]!.change
    if (points.at(-1)?.count === count) continue
    peak = Math.max(peak, count)
    points.push({ x: ms / span, count })
  }
  return { peak, points }
}

/** Retain the peak in each small display bin to bound SVG path size. */
export function area({ points }: ReturnType<typeof activity>, peak: number) {
  const bins = 1000
  const values = new Array<number>(bins + 1).fill(0)
  let last = 0,
    count = 0
  for (const point of points) {
    const bin = Math.min(bins, Math.floor(point.x * bins))
    values.fill(count, last + 1, bin)
    values[bin] = Math.max(values[bin]!, point.count)
    last = bin
    count = point.count
  }
  let path = 'M0 50'
  for (let i = 0; i < bins; i++) {
    if (values[i] === (values[i - 1] ?? 0)) continue
    const y = 50 - (48 * values[i]!) / Math.max(1, peak)
    path += `H${i}V${+y.toFixed(2)}`
  }
  return path + 'H1000V50'
}
