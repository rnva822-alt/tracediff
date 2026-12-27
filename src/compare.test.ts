import { describe, expect, it } from 'vitest'
import { compare, match, select } from './compare'
import { example } from './example'
import { parseHar } from './har'

function run(...requests: [string, number, number?, string?][]) {
  const entries = requests.map(([path, time, status = 200, method = 'GET'], i) => ({
    request: { url: 'https://secret.example.com' + path, method },
    response: { status },
    time,
    startedDateTime: new Date(i * 100).toISOString(),
  }))
  return parseHar({ log: { entries } }, 'secret.har')
}

describe('matching', () => {
  it('pairs repeated URLs in start order without reusing a response', () => {
    const a = run(['/x', 19], ['/x', 60], ['/x', 40])
    const b = run(['/x', 27], ['/x', 40])
    const result = match(a, b)
    expect(result.map((row) => row.delta)).toEqual([8, -20, null])
    expect(result.map((row) => row.change)).toEqual(['Slower', 'Faster', 'Removed'])
    expect(match(b, a).map((row) => row.change)).toEqual(['Faster', 'Slower', 'Added'])
  })

  it('retains the method, origin and path with query matching switched off', () => {
    const a = run(['/orders?a=1', 10], ['/orders?a=2', 30, 200, 'POST'], ['/orders/1', 55])
    const b = run(['/orders?a=2', 10])
    expect(match(a, b).map((row) => row.change)).toEqual(['Removed', 'Removed', 'Removed', 'Added'])
    expect(match(a, b, true).map((row) => row.change)).toEqual(['Unchanged', 'Removed', 'Removed'])
    b.hits[0]!.endpoint = 'https://other.example.com/orders'
    expect(match(a, b, true)).toHaveLength(4)
  })

  it('computes elapsed span with overlapping requests and counts only newly failing responses', () => {
    const a = run(['/long', 512], ['/x', 10, 403], ['/y', 50, 0])
    const b = run(['/long', 400, 503], ['/x', 20, 500], ['/y', 10], ['/z', 150, 0])
    const { summary } = compare(a, b)
    expect(summary.baseline).toMatchObject({ spanMs: 512, failures: 2, unknownSizes: 3 })
    expect(summary.comparison).toMatchObject({ spanMs: 450, failures: 3, unknownSizes: 4 })
    expect(summary.newFailures).toBe(2)
    expect(summary.largestSlowdownMs).toBe(10)
  })

  it('exports only metrics even when filenames, domains, paths and queries contain secrets', () => {
    const a = run(['/secret?token=abc', 12])
    const { summary } = compare(a, a)
    expect(summary.largestSlowdownMs).toBeNull()
    expect(JSON.stringify(summary)).not.toMatch(/secret|token|abc|GET|https|\.har/)
  })

  it('filters both statuses and sorts without changing the source order', () => {
    const { rows } = compare(run(['/x', 3, 400], ['/y', 1]), run(['/x', 1], ['/y', 13]))
    expect(select(rows, '400', 'Failed', 'All types', 'Start time')[0]?.hit.path).toBe('/x')
    expect(select(rows, '/', 'All', 'Other', 'Largest slowdown').map((row) => row.hit.path)).toEqual([
      '/y',
      '/x',
    ])
    expect(select(rows, 'GET', 'Slower', 'All types', 'Start time')).toHaveLength(1)
    expect(rows[0]?.hit.path).toBe('/x')
  })

  it('reproduces the checkout regression and isolates the new failed call', () => {
    const { rows, slowest, summary } = compare(...example)
    expect(slowest?.hit.path).toBe('/v2/shipping/quote')
    expect(summary.largestSlowdownMs).toBe(620)
    expect(summary.comparison.spanMs - summary.baseline.spanMs).toBe(733)
    expect(select(rows, '', 'Failed', 'API', 'Start time').map((row) => row.hit.path)).toEqual([
      '/v2/coupons',
    ])
  })
})
