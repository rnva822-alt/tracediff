import { parseHar } from './har'

type Sample = [startMs: number, timeMs: number, bytes: number, waitMs: number, status?: number]
type Resource = [path: string, mime: string, baseline: Sample | null, comparison: Sample | null]

// Synthetic checkout navigation. Each row represents an independent network
// request, so overlap is meaningful and the two columns can be swapped.
const resources: Resource[] = [
  ['/checkout', 'text/html', [0, 247, 15342, 201], [0, 215, 14904, 173]],
  ['/assets/checkout.css', 'text/css', [258, 172, 42672, 130], [228, 141, 38563, 101]],
  ['/assets/runtime.js', 'text/javascript', [266, 138, 21501, 85], [236, 162, 25014, 94]],
  ['/assets/storefront.js', 'text/javascript', [268, 390, 258015, 185], [238, 570, 411021, 224]],
  ['/fonts/inter-latin.woff2', 'font/woff2', [324, 273, 78546, 176], [286, 272, 78546, 180]],
  ['/assets/cart-icon.svg', 'image/svg+xml', [439, 98, 1928, 75], [378, 85, 1928, 61]],
  ['/images/weekender.webp', 'image/webp', [454, 394, 265372, 145], [395, 526, 480281, 182]],
  ['/images/wallet.webp', 'image/webp', [456, 312, 147926, 113], [399, 290, 142926, 101]],
  ['/assets/loyalty.js', 'text/javascript', [552, 268, 120040, 168], null],
  ['/assets/express-pay.js', 'text/javascript', null, [623, 344, 148601, 176]],
  ['/v2/cart', 'application/json', [680, 219, 4790, 167], [829, 246, 4590, 203]],
  ['/v2/account', 'application/json', [695, 260, 9432, 201], [844, 142, 8985, 102]],
  ['/v2/addresses', 'application/json', [700, 188, 2071, 149], [848, 152, 2071, 114]],
  ['/v2/payment-methods', 'application/json', [709, 322, 4031, 284], [852, 280, 4574, 228]],
  ['/v2/coupons', 'application/json', null, [861, 330, 789, 293, 503]],
  ['/images/card-logos.svg', 'image/svg+xml', [896, 169, 9505, 103], [1009, 162, 9505, 99]],
  ['/v2/shipping/quote', 'application/json', [926, 328, 2121, 285], [1082, 948, 2463, 901]],
  ['/assets/payments.js', 'text/javascript', [1066, 376, 147581, 181], [1142, 398, 165858, 194]],
  ['/v2/cart/suggestions', 'application/json', null, [1267, 465, 9462, 411]],
  ['/v2/tax', 'application/json', [1263, 196, 1249, 160], [2045, 175, 1249, 130]],
  ['/v2/total', 'application/json', [1468, 159, 1398, 128], [2225, 135, 1502, 107]],
]

function checkout(index: 2 | 3) {
  const entries = resources.flatMap((resource) => {
    const sample = resource[index]
    if (!sample) return []
    const [path, mimeType] = resource
    const [start, time, bytes, wait, status = 200] = sample
    const host = path.startsWith('/v2') ? 'api' : path === '/checkout' ? 'shop' : 'cdn'
    const method = path.endsWith('/quote') || path.endsWith('/tax') ? 'POST' : 'GET'
    const setup = start === 0 ? 30 : 0
    return [
      {
        startedDateTime: new Date(Date.UTC(2026, 4, index) + start).toISOString(),
        time,
        request: { method, url: `https://${host}.example.com${path}` },
        response: { status, _transferSize: bytes, content: { mimeType } },
        timings: {
          blocked: 2,
          dns: setup / 3,
          connect: (2 * setup) / 3,
          send: 1,
          wait,
          receive: time - wait - setup - 3,
        },
      },
    ]
  })
  return parseHar({ log: { entries } }, index === 2 ? 'checkout-v1.har' : 'checkout-v2.har')
}

export const example = [checkout(2), checkout(3)] as const
