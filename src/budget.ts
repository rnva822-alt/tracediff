import type { Report } from './compare'

export const defaults = {
  spanMs: 250,
  transferKB: 150,
  largestSlowdownMs: 500,
  newFailures: 0,
}

export type Limits = typeof defaults
export type Metric = keyof Limits
export const metrics = Object.keys(defaults) as Metric[]
type Outcome = 'pass' | 'fail' | 'review'

export function validLimit(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 10_000_000
}

/** Compare all parsed requests, never the filtered rows currently visible in the UI. */
export function assess(summary: Report['summary'], limits: Limits) {
  const { baseline, comparison, counts } = summary
  const pairs = counts.Faster + counts.Slower + counts.Unchanged
  const unknownSizes = baseline.unknownSizes + comparison.unknownSizes
  const skipped = baseline.skipped + comparison.skipped
  const multiplePages = baseline.multiplePages || comparison.multiplePages

  // HAR times are expressed in ms. Round to microseconds before threshold tests
  // to avoid treating binary subtraction noise as a regression at equality.
  const ms = (value: number) => Math.round(value * 1000) / 1000
  const measured: Record<Metric, number | null> = {
    spanMs: ms(comparison.spanMs - baseline.spanMs),
    transferKB: unknownSizes ? null : (comparison.knownBytes - baseline.knownBytes) / 1000,
    largestSlowdownMs: pairs ? ms(summary.largestSlowdownMs ?? 0) : null,
    newFailures: summary.newFailures,
  }
  const checks = metrics.map((metric) => {
    const limit = limits[metric]
    if (!validLimit(limit)) throw new RangeError('Use a whole number between 0 and 10,000,000.')
    const actual = measured[metric]
    const outcome: Outcome = actual === null ? 'review' : actual > limit ? 'fail' : 'pass'
    return { metric, actual, limit, outcome }
  })
  const violations = checks.filter((check) => check.outcome === 'fail').length
  const incomplete = Boolean(skipped || multiplePages || checks.some((check) => check.outcome === 'review'))
  const verdict: Outcome = violations ? 'fail' : incomplete ? 'review' : 'pass'
  // This allowlist deliberately excludes request-level fields, filenames and URLs.
  return {
    type: 'tracediff-performance-budget',
    version: 1,
    verdict,
    violations,
    checks,
    coverage: { ignoreQuery: summary.ignoreQuery, pairs, skipped, unknownSizes, multiplePages },
  }
}

export type BudgetReport = ReturnType<typeof assess>
