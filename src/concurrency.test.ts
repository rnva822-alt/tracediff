import { describe, expect, it } from 'vitest'
import { activeAt, activity, area } from './concurrency'
import { match } from './compare'
import { example } from './example'

describe('concurrency', () => {
  const rows = match(...example)
  it('treats request intervals as half open', () => {
    const hit = rows[0]!.before
    expect(activeAt(hit, 0)).toBe(true)
    expect(activeAt(hit, 247)).toBe(false)
    expect(activeAt(undefined, 0)).toBe(false)
  })

  it('uses the same scale for both recordings and counts overlapping requests', () => {
    for (const key of ['before', 'after'] as const) {
      const graph = activity(rows, key, 2400)
      expect(graph.peak).toBe(7)
      expect(graph.points.at(-1)?.count).toBe(0)
      expect(area(graph, graph.peak)).not.toContain('NaN')
    }
  })

  it('does not invent a peak for adjacent events or a zero-length response', () => {
    const adjusted = [0, 1, 2].map((i) => ({
      ...rows[0]!,
      before: { ...rows[0]!.before!, start: i, time: i === 2 ? 0 : 1 },
    }))
    const result = activity(adjusted, 'before', 4)
    expect(result).toEqual({
      peak: 1,
      points: [
        { x: 0, count: 1 },
        { x: 0.5, count: 0 },
      ],
    })
  })
})
