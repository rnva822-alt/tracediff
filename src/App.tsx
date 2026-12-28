import { useMemo, useState } from 'react'
import {
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  CircleHelp,
  Clock3,
  Download,
  FileDown,
  Gauge,
  HardDrive,
  Layers,
  LockKeyhole,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import { compare, type Report, type Row } from './compare'
import { example } from './example'
import { bytes, delta, direction, time } from './format'
import type { Capture } from './har'
import { Details, Guide, ImportDialog } from './Dialogs'
import { Waterfall } from './Waterfall'
import { BudgetDialog } from './BudgetDialog'
import { defaults, type BudgetReport } from './budget'

type Pair = readonly [Capture, Capture]

function download(summary: Report['summary'] | BudgetReport) {
  const json = new Blob([JSON.stringify(summary, null, 2) + '\n'], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(json)
  link.download = 'checks' in summary ? 'tracediff-budget.json' : 'tracediff-summary.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

function Metrics({ summary }: { summary: Report['summary'] }) {
  const { baseline: a, comparison: b } = summary
  const partial = a.unknownSizes > 0 || b.unknownSizes > 0
  const metrics = [
    { title: 'Network span', icon: Clock3, from: a.spanMs, to: b.spanMs, format: time },
    {
      title: partial ? 'Known transfer' : 'Transferred',
      icon: HardDrive,
      from: a.knownBytes,
      to: b.knownBytes,
      format: bytes,
      partial,
    },
    { title: 'Requests', icon: Layers, from: a.requests, to: b.requests, format: String },
    { title: 'Failed requests', icon: TriangleAlert, from: a.failures, to: b.failures, format: String },
  ]
  return (
    <dl className="metrics">
      {metrics.map(({ title, icon: Icon, from, to, format, partial }) => (
        <div key={title}>
          <dt>
            <Icon size={16} />
            {title}
          </dt>
          <dd>
            <strong>{format(to)}</strong>
            <span className={'badge ' + direction(partial ? null : to - from)}>
              {partial ? 'Partial' : to === from ? 'No change' : delta(to - from, format)}
            </span>
          </dd>
          <dd className="compared">from {format(from)}</dd>
        </div>
      ))}
    </dl>
  )
}

function Warnings({ captures }: { captures: Pair }) {
  const skipped = captures[0].skipped + captures[1].skipped
  const multiPage = captures.some((capture) => capture.multiPage)
  const partial = captures.some((capture) => capture.hits.some((hit) => hit.bytes === null))
  if (!partial && !multiPage && !skipped) return null
  return (
    <div className="warning" role="status">
      <TriangleAlert size={16} />
      <div>
        {skipped > 0 && `Excluded ${skipped} malformed or non-HTTP entries. `}
        {multiPage && 'At least one file includes multiple pages. All requests share one timeline. '}
        {partial && 'Some transfer sizes are unknown. Totals include only known sizes.'}
      </div>
    </div>
  )
}

export default function App() {
  const [captures, setCaptures] = useState<Pair>(example)
  const [sample, setSample] = useState(true)
  const [revision, setRevision] = useState(0)
  const [ignoreQuery, setIgnoreQuery] = useState(false)
  const [dialog, setDialog] = useState<'import' | 'guide' | 'budget' | Row | null>(null)
  const [limits, setLimits] = useState(defaults)
  const [before, after] = captures
  const { rows, summary, slowest } = useMemo(
    () => compare(before, after, ignoreQuery),
    [before, after, ignoreQuery],
  )
  function load(pair: Pair, isSample: boolean) {
    setCaptures(pair)
    setSample(isSample)
    setRevision((n) => n + 1)
    setIgnoreQuery(false)
    setDialog(null)
  }
  function close() {
    setDialog(null)
  }

  return (
    <>
      <header className="topbar">
        <div className="container">
          <div className="brand">
            <img src="./mark.svg" width="34" height="34" alt="" />
            TraceDiff
          </div>
          <div className="top-actions">
            <span className="local">
              <LockKeyhole size={14} /> Local only
            </span>
            <button className="plain" onClick={() => setDialog('guide')} aria-label="How it works">
              <CircleHelp size={17} />
              <span>How it works</span>
            </button>
            <button
              className="button outlined"
              onClick={() => download(summary)}
              title="Download aggregate metrics only, without file names or request data"
              aria-label="Export summary"
            >
              <Download size={16} />
              <span>Export summary</span>
            </button>
          </div>
        </div>
      </header>
      <main className="container">
        <section className="overview" aria-labelledby="page-title">
          <div className="heading">
            <div className="title">
              <h1 id="page-title">Network comparison</h1>
              {sample && <span className="sample">Sample data</span>}
            </div>
            <div className="comparison-actions">
              <button className="button outlined" onClick={() => setDialog('budget')}>
                <Gauge size={17} />
                Check budgets
              </button>
              <button className="button primary" onClick={() => setDialog('import')}>
                <Upload size={17} />
                <span>Compare HAR files</span>
              </button>
            </div>
          </div>
          <div className="legend">
            <div className="capture baseline">
              <b>Baseline</b>
              <span title={before.label}>{before.label}</span>
            </div>
            <button
              className="swap"
              onClick={() => setCaptures([after, before])}
              title="Swap recordings"
              aria-label="Swap recordings"
            >
              <ArrowRightLeft size={15} />
            </button>
            <div className="capture current">
              <b>Current</b>
              <span title={after.label}>{after.label}</span>
            </div>
          </div>
          <Warnings captures={captures} />
          <Metrics summary={summary} />
          {slowest && (
            <button className="insight" onClick={() => setDialog(slowest)}>
              <span className="insight-label">
                <ArrowUpRight size={18} />
                Largest slowdown
              </span>
              <span className="endpoint">{slowest.hit.path}</span>
              <strong>{delta(slowest.delta, time)}</strong>
              <span className="inspect">
                Inspect request <ArrowRight size={15} />
              </span>
            </button>
          )}
        </section>
        <Waterfall
          key={revision}
          rows={rows}
          span={Math.max(summary.baseline.spanMs, summary.comparison.spanMs)}
          inspect={setDialog}
          ignoreQuery={ignoreQuery}
          onIgnoreQuery={setIgnoreQuery}
        />
        <footer>
          <span>
            <LockKeyhole size={14} /> Files stay in this tab.
          </span>
          <button className="plain" onClick={() => download(summary)}>
            <FileDown size={15} /> Export summary JSON
          </button>
        </footer>
      </main>
      {dialog === 'import' && <ImportDialog close={close} load={load} />}
      {dialog === 'guide' && <Guide close={close} />}
      {dialog === 'budget' && (
        <BudgetDialog
          close={close}
          summary={summary}
          limits={limits}
          remember={setLimits}
          download={download}
        />
      )}
      {typeof dialog === 'object' && dialog && <Details row={dialog} close={close} />}
    </>
  )
}
