import { type Capture, type Hit } from './har'

export type Change = 'Added' | 'Removed' | 'Slower' | 'Faster' | 'Unchanged'
export interface Row {
  id: number
  before?: Hit
  after?: Hit
  hit: Hit
  change: Change
  delta: number | null
  byteDelta: number | null
}

export function failed(hit: Hit) {
  return hit.status === 0 || hit.status >= 400
}

function difference(before?: number | null, after?: number | null) {
  return before == null || after == null ? null : after - before
}

function pair(id: number, before?: Hit, after?: Hit): Row {
  const delta = difference(before?.time, after?.time)
  return {
    id,
    before,
    after,
    hit: after ?? before!,
    delta,
    byteDelta: difference(before?.bytes, after?.bytes),
    change: !before
      ? 'Added'
      : !after
        ? 'Removed'
        : delta! > 0
          ? 'Slower'
          : delta! < 0
            ? 'Faster'
            : 'Unchanged',
  }
}

/**
 * Pair repeated requests by occurrence in start order. A cursor per key keeps
 * matching linear even if one endpoint is polled thousands of times.
 */
export function match(before: Capture, after: Capture, ignoreQuery = false): Row[] {
  const key = (hit: Hit) => hit.method + ' ' + hit.endpoint + (ignoreQuery ? '' : hit.query)
  const groups = new Map<string, { entries: Hit[]; next: number }>()
  for (const hit of after.hits) {
    const name = key(hit)
    let group = groups.get(name)
    if (!group) groups.set(name, (group = { entries: [], next: 0 }))
    group.entries.push(hit)
  }

  const rows = before.hits.map((hit, i) => {
    const group = groups.get(key(hit))
    return pair(i, hit, group?.entries[group.next++])
  })
  for (const { entries, next } of groups.values()) {
    for (let i = next; i < entries.length; i++) rows.push(pair(rows.length, undefined, entries[i]))
  }
  return rows
}

function metrics(capture: Capture) {
  let span = 0
  let knownBytes = 0
  let unknownSizes = 0
  let failures = 0
  for (const hit of capture.hits) {
    span = Math.max(span, hit.start + hit.time)
    if (hit.bytes === null) unknownSizes++
    else knownBytes += hit.bytes
    if (failed(hit)) failures++
  }
  return {
    spanMs: span,
    knownBytes,
    unknownSizes,
    requests: capture.hits.length,
    failures,
    skipped: capture.skipped,
    multiplePages: capture.multiPage,
  }
}

export function compare(before: Capture, after: Capture, ignoreQuery = false) {
  const rows = match(before, after, ignoreQuery)
  const counts = { Slower: 0, Faster: 0, Added: 0, Removed: 0, Unchanged: 0 }
  let slowest: Row | null = null
  let newFailures = 0
  for (const row of rows) {
    counts[row.change]++
    if (row.change === 'Slower' && row.delta! > (slowest?.delta ?? 0)) slowest = row
    if (row.after && failed(row.after) && (!row.before || !failed(row.before))) newFailures++
  }
  // Whitelist numeric metrics and fixed keys for export. Raw rows stay in the UI.
  const summary = {
    schemaVersion: 1,
    ignoreQuery,
    baseline: metrics(before),
    comparison: metrics(after),
    counts,
    newFailures,
    largestSlowdownMs: slowest?.delta ?? null,
  }
  return { rows, slowest, summary }
}

export type Report = ReturnType<typeof compare>
export type Filter = Change | 'All' | 'Failed'
export type Sort = 'Start time' | 'Slowest' | 'Largest slowdown' | 'Transfer growth'

export function select(rows: Row[], query: string, filter: Filter, type: string, sort: Sort) {
  const term = query.trim().toLowerCase()
  const visible = rows.filter((row) => {
    const { hit, before, after } = row
    if (type !== 'All types' && type !== hit.type) return false
    if (filter === 'Failed') {
      if (!(before && failed(before)) && !(after && failed(after))) return false
    } else if (filter !== 'All' && row.change !== filter) return false
    return (
      !term ||
      [hit.endpoint, hit.method, before?.status, after?.status].some(
        (value) => value !== undefined && String(value).toLowerCase().includes(term),
      )
    )
  })
  const score = (row: Row) => {
    switch (sort) {
      case 'Start time':
        return -(row.before ?? row.hit).start
      case 'Slowest':
        return row.after?.time ?? -Infinity
      case 'Largest slowdown':
        return row.delta ?? -Infinity
      case 'Transfer growth':
        return row.byteDelta ?? -Infinity
    }
  }
  return visible.sort((a, b) => score(b) - score(a))
}
