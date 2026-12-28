# TraceDiff

Compare two HTTP Archive (HAR) files in your browser. See which requests slowed down, which assets grew and which calls started failing. Both recordings stay on your device.

**[Try TraceDiff in your browser](https://rnva822-alt.github.io/tracediff/)**

![TraceDiff comparing two checkout recordings, sorted by the largest increase in request duration](docs/waterfall.png)

## Try the checkout example

TraceDiff opens with two [synthetic recordings](src/example.ts). The second checkout takes **733 ms longer** to finish its network activity. Three actions narrow down what changed.

1. Open **Largest slowdown**. The shipping quote takes 948 ms, up from 328 ms. In the [timing breakdown](docs/request.png), waiting for the first byte accounts for 616 ms of the 620 ms difference. That’s a good reason to check server traces before optimizing the response body.
2. Select **Failed**. The new request to `/v2/coupons` returned HTTP 503. A filter based only on duration changes would have missed it.
3. Return to **All** and sort by **Transfer growth**. One product photo gained about 215 kB. Click the concurrency graph to see what else was in flight during its download.

These observations give you places to investigate. Requests overlap, so adding their individual delays won’t explain the change in total elapsed time.

## Set a performance budget

Click **Check budgets** to compare the complete captures against [editable limits](docs/budget.png). The example exceeds all four starting limits. Raise the network span allowance to 733 ms and the first check passes, since equality is allowed. Try swapping the recordings to see how the direction affects the result.

The other limits cover growth in decimal kB, the largest positive duration change among paired requests and newly failing calls. A new failed request counts even when another failure disappears. Filters leave the verdict unchanged. **Ignore query strings** changes request matching and can affect the result.

**Export budget JSON** downloads the verdict, four thresholds, aggregate measurements and coverage information. The report omits URLs, filenames and request rows. A known violation produces a failure. Otherwise missing byte counts, zero matched pairs, skipped entries or multiple pages trigger a review. Limits stay in this tab until you reload.

## Run locally

Use Node.js 24 and npm. The app needs no API keys, database or environment variables.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. To return to the example after importing recordings, choose **Compare HAR files → Use sample files**.

## Compare your own page

1. In your browser’s Network panel, clear the log and reload the page. Export a sanitized HAR if that option is available.
2. Repeat after the change, keeping the browser, cache state, network throttling and recording window consistent.
3. Choose **Compare HAR files**. Drop the earlier recording into **Baseline** and the later one into **Current**.
4. Press `/` to find a host, path, method or status code. Open a row to compare phases. Use **Export summary** for a small JSON attachment to a performance report.

Each uncompressed file can contain up to 20,000 entries and 32 MiB. The importer skips malformed entries and non-HTTP(S) URLs, and reports how many it excluded. A recording with multiple pages uses one timeline.

## How to read the results

| Measurement | Rule |
| --- | --- |
| Request match | Pair equal HTTP methods and normalized URLs in start order. Credentials and fragments are discarded. **Ignore query strings** can help with cache busters, but can also join distinct API calls. |
| Network span | Time from the first request to the final response in each recording. Long polls can extend this well past the browser’s load event. |
| Waterfall | Orange shows the baseline and blue shows the current run. Each run starts at zero. The delta is current minus baseline. |
| Concurrency | A request is in flight from its start up to, but excluding, its end. The graph covers both full recordings. Selecting a time narrows the list to requests active in either run. |
| Transfer | Use the browser’s `_transferSize` when available, then `headersSize + bodySize` if both are known. Missing sizes stay unknown. Totals use decimal kB and MB. |
| Failed | A status of zero or HTTP 4xx or 5xx in either recording. Each headline total counts failures in its own run. |

### What stays private

A Web Worker reads the files locally. The parser discards headers, cookies and bodies. It keeps query strings in memory for matching and hides them from the interface. The production build bundles the fonts and sets `connect-src 'none'`.

The JSON export covers the full comparison, including counts, timing and byte totals, import warnings and the largest slowdown. It leaves out file names, URLs and individual rows. File names, domains and paths **are visible on screen**, so check screenshots before sharing them.

## Development

React and TypeScript handle the interface. The comparison logic runs independently of the DOM.

- [HAR import](src/har.ts) validates unknown input and keeps only the fields used for comparison.
- [Request matching](src/compare.ts) uses a cursor per key to pair repeated requests in linear time after sorting.
- [Concurrency](src/concurrency.ts) sweeps ordered start and end events to find the exact peak. The chart compresses those events into 1,000 display bins to keep the SVG small.

```sh
npm test
npm run build
npm run preview
```

GitHub Actions runs the Vitest suite, TypeScript checks and production build on pushes and pull requests. To host TraceDiff, serve the contents of `dist/` from a static HTTP server. Relative asset paths also support a project subdirectory on GitHub Pages.

For a parsing or matching bug, include a minimal synthetic example that reproduces it. Real HAR exports can contain session credentials.

The static build includes [third-party notices](public/third-party-notices.txt) for the bundled fonts, icons and React packages.
