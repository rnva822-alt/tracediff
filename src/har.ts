export const MAX_BYTES = 32 * 1024 * 1024
export const MAX_ENTRIES = 20_000

export const categories = [
  'Document',
  'Script',
  'Stylesheet',
  'API',
  'Image',
  'Font',
  'Media',
  'Other',
] as const
export type Category = (typeof categories)[number]

export const phases = ['blocked', 'dns', 'connect', 'send', 'wait', 'receive'] as const
export type Phase = (typeof phases)[number]

export interface Hit {
  method: string
  endpoint: string
  query: string
  host: string
  path: string
  type: Category
  start: number
  time: number
  status: number
  bytes: number | null
  timings: Record<Phase, number | null>
}

export interface Capture {
  label: string
  hits: Hit[]
  skipped: number
  multiPage: boolean
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function measurement(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
    ? value
    : null
}

function resourceKind(entry: Record<string, unknown>, mime: unknown): Category {
  switch (entry._resourceType) {
    case 'fetch':
    case 'xhr':
      return 'API'
    case 'script':
      return 'Script'
    case 'document':
      return 'Document'
    case 'image':
      return 'Image'
    case 'font':
      return 'Font'
    case 'stylesheet':
      return 'Stylesheet'
    case 'media':
      return 'Media'
  }
  const type = typeof mime === 'string' ? (mime.split(';')[0]?.trim().toLowerCase() ?? '') : ''
  if (type.includes('javascript') || type.includes('ecmascript')) return 'Script'
  if (type.includes('json') || type === 'text/event-stream') return 'API'
  if (type.startsWith('image/')) return 'Image'
  if (type.startsWith('font/') || type.includes('woff')) return 'Font'
  if (/^(audio|video)\//.test(type)) return 'Media'
  if (type === 'text/css') return 'Stylesheet'
  if (type === 'text/html') return 'Document'
  return 'Other'
}

/** Keep wire bytes separate from the often much larger, decoded content.size. */
function transfer(response: Record<string, unknown>): number | null {
  const total = measurement(response._transferSize)
  if (total !== null) return total
  const body = measurement(response.bodySize)
  const headers = measurement(response.headersSize)
  return body === null || headers === null ? null : body + headers
}

function parseHit(value: unknown): Hit | null {
  const entry = object(value)
  const request = object(entry.request)
  const response = object(entry.response)
  const timings = object(entry.timings)
  const { method, url } = request
  const { startedDateTime } = entry
  const time = measurement(entry.time)
  const status = measurement(response.status)

  if (
    typeof url !== 'string' ||
    url.length > 8192 ||
    typeof method !== 'string' ||
    !/^[A-Za-z0-9_-]{1,32}$/.test(method) ||
    typeof startedDateTime !== 'string' ||
    !/^\d{4}-\d\d-\d\dT/.test(startedDateTime) ||
    status === null ||
    !Number.isInteger(status) ||
    status > 599 ||
    (status > 0 && status < 100) ||
    time === null
  )
    return null

  const start = Date.parse(startedDateTime)
  if (!Number.isFinite(start)) return null

  let address: URL
  try {
    address = new URL(url)
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(address.protocol)) return null
  // Credentials, fragment, request/response bodies and headers never leave the parser.
  return {
    method: method.toUpperCase(),
    endpoint: address.origin + address.pathname,
    query: address.search,
    host: address.host,
    path: address.pathname,
    type: resourceKind(entry, object(response.content).mimeType),
    start,
    time,
    status,
    bytes: transfer(response),
    // HAR records SSL inside connect. Counting it again would overstate the request.
    timings: Object.fromEntries(
      phases.map((phase) => [phase, measurement(timings[phase])]),
    ) as Hit['timings'],
  }
}

export function parseHar(value: unknown, label: string): Capture {
  const log = object(object(value).log)
  if (!Array.isArray(log.entries)) throw new Error('Expected a HAR file with a log.entries array.')
  if (log.entries.length > MAX_ENTRIES)
    throw new Error('Export a smaller capture with at most 20,000 entries.')
  const hits: Hit[] = []
  for (const entry of log.entries) {
    const hit = parseHit(entry)
    if (hit) hits.push(hit)
  }
  if (!hits.length)
    throw new Error('No valid HTTP requests found. Reload the page with network recording on.')
  hits.sort((a, b) => a.start - b.start)
  const first = hits[0]!.start
  for (const hit of hits) hit.start -= first
  return {
    label,
    hits,
    skipped: log.entries.length - hits.length,
    multiPage: Array.isArray(log.pages) && log.pages.length > 1,
  }
}

export async function readHar(file: File): Promise<Capture> {
  if (file.size > MAX_BYTES) throw new Error('File is larger than 32 MiB. Export a shorter recording.')
  const text = await file.text()
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    // Browser syntax errors can include fragments of sensitive JSON.
    throw new Error('Invalid JSON. Choose a plain, uncompressed HAR export.')
  }
  return parseHar(value, file.name)
}
