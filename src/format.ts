export function time(n: number) {
  if (n === 0) return '0 ms'
  if (n < 0.1) return '<0.1 ms'
  return n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${+n.toFixed(1)} ms`
}

export function bytes(n: number) {
  if (n < 1000) return `${n} B`
  if (n < 1_000_000) return `${+(n / 1000).toFixed(1)} kB`
  if (n < 1_000_000_000) return `${(n / 1_000_000).toFixed(2)} MB`
  return `${(n / 1_000_000_000).toFixed(2)} GB`
}

export function delta(n: number | null, format: (n: number) => string = String) {
  if (n === null) return '—'
  const sign = n > 0 ? '+' : n < 0 ? '−' : ''
  return sign + format(Math.abs(n))
}

export function direction(n: number | null) {
  return !n ? 'neutral' : n > 0 ? 'worse' : 'better'
}
