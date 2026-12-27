import { describe, expect, it } from 'vitest'
import { MAX_ENTRIES, parseHar, readHar } from './har'

const valid = {
  startedDateTime: '2026-08-17T19:30:00.005Z',
  request: { method: 'GET', url: 'https://example.org/index.js' },
  response: { status: 200, content: { mimeType: 'text/javascript', size: 123456 } },
  time: 14.56,
}

function capture(...entries: unknown[]) {
  return parseHar({ log: { entries } }, 'capture.har')
}

describe('HAR import', () => {
  it('orders requests by absolute time before normalizing to the earliest request', () => {
    const first = { ...valid, startedDateTime: '2026-08-17T11:29:59.990-08:00' }
    const { hits } = capture(valid, first)
    expect(hits.map((hit) => hit.start)).toEqual([0, 15])
    expect(hits[0]).toMatchObject({ type: 'Script', time: 14.56, bytes: null })
  })

  it('skips malformed and unsupported entries but keeps a failed request', () => {
    const result = capture(
      null,
      [],
      { ...valid, time: -1 },
      { ...valid, startedDateTime: 'not a date' },
      { ...valid, request: { method: 'GET', url: 'data:text/plain,abc' } },
      { ...valid, request: { method: 'GET', url: '/relative' } },
      { ...valid, response: { status: 0, _transferSize: 0 } },
    )
    expect(result.skipped).toBe(6)
    expect(result.hits[0]).toMatchObject({ status: 0, bytes: 0 })
  })

  it('uses a reported transfer size before header + body sizes and preserves unknown timing phases', () => {
    const result = capture(
      { ...valid, response: { status: 200, _transferSize: 0, headersSize: 80, bodySize: 500 } },
      { ...valid, response: { status: 200, _transferSize: -1, headersSize: 80, bodySize: 500 } },
      {
        ...valid,
        response: { status: 200, headersSize: -1, bodySize: 500 },
        timings: { dns: -1, wait: 0, connect: 8, ssl: 5 },
      },
    )
    expect(result.hits.map((hit) => hit.bytes)).toEqual([0, 580, null])
    expect(result.hits[2]?.timings).toEqual({
      blocked: null,
      dns: null,
      connect: 8,
      send: null,
      wait: 0,
      receive: null,
    })
  })

  it('discards credentials, fragments, headers, bodies and cookies', () => {
    const hit = capture({
      ...valid,
      request: {
        method: 'get',
        url: 'https://secret:password@EXAMPLE.org:443/api?q=abc#secret',
        cookies: ['secret'],
        postData: 'secret',
      },
      response: {
        ...valid.response,
        headers: ['secret'],
        content: { text: 'secret', mimeType: 'application/json' },
      },
    }).hits[0]
    expect(hit).toMatchObject({
      method: 'GET',
      endpoint: 'https://example.org/api',
      query: '?q=abc',
      type: 'API',
    })
    expect(JSON.stringify(hit)).not.toMatch(/secret|password/)
  })

  it('surfaces multiple pages and prefers the browser resource type for fetches', () => {
    const log = { entries: [{ ...valid, _resourceType: 'fetch' }], pages: [{}, {}] }
    const result = parseHar({ log }, 'multiple.har')
    expect(result.multiPage).toBe(true)
    expect(result.hits[0]?.type).toBe('API')
  })

  it('rejects empty, oversized and non-HAR captures', () => {
    expect(() => parseHar([], 'empty')).toThrow(/log.entries/)
    expect(() => capture()).toThrow(/No valid HTTP/)
    expect(() => parseHar({ log: { entries: new Array(MAX_ENTRIES + 1) } }, 'large')).toThrow(/20,000/)
  })

  it('never includes the invalid JSON in the error', async () => {
    const file = new File(['token=secret'], 'broken.har')
    await expect(readHar(file)).rejects.toThrow(/^Invalid JSON\. Choose a plain, uncompressed HAR export\.$/)
  })
})
