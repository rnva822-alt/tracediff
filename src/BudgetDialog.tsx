import { useState } from 'react'
import { CircleAlert, CircleCheck, Download, RotateCcw, TriangleAlert } from 'lucide-react'
import { Dialog } from './Dialogs'
import type { Report } from './compare'
import {
  assess,
  defaults,
  metrics,
  validLimit,
  type BudgetReport,
  type Limits,
  type Metric,
} from './budget'

const fields: Record<Metric, [string, string]> = {
  spanMs: ['Network span increase', 'ms'],
  transferKB: ['Transfer growth', 'kB'],
  largestSlowdownMs: ['Largest single slowdown', 'ms'],
  newFailures: ['New failures', 'requests'],
}

const messages = {
  pass: ['Within budget', CircleCheck],
  fail: ['Budget exceeded', CircleAlert],
  review: ['Needs review', TriangleAlert],
} as const

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })

interface Props {
  close: () => void
  summary: Report['summary']
  limits: Limits
  remember: (limits: Limits) => void
  download: (report: BudgetReport) => void
}

export function BudgetDialog({ close, summary, limits, remember, download }: Props) {
  const [draft, setDraft] = useState(limits)
  const valid = metrics.every((metric) => validLimit(draft[metric]))
  const report = valid ? assess(summary, draft) : null
  const [headline, Icon] = messages[report?.verdict ?? 'review']

  function update(next: Limits) {
    setDraft(next)
    if (metrics.every((metric) => validLimit(next[metric]))) remember(next)
  }

  return (
    <Dialog title="Performance budgets" close={close}>
      <p>
        Set the largest increases you’ll accept for this comparison. Limits apply to the full recordings,
        including requests outside your filters.
      </p>
      <div className="verdict" data-result={report?.verdict ?? 'review'} role="status">
        <Icon size={19} />
        <strong>{report ? headline : 'Check your limits'}</strong>
        {report && (
          <span>
            {report.violations} of {metrics.length} over
          </span>
        )}
      </div>
      <div className="budget-grid labels" aria-hidden="true">
        <span>Metric</span>
        <span>Observed</span>
        <span>Max allowed</span>
      </div>
      {metrics.map((metric, i) => {
        const [name, unit] = fields[metric]
        const check = report?.checks[i]
        const measured = check?.actual
        return (
          <div key={metric} className="budget-grid">
            <label htmlFor={metric}>
              {name}
              <small>{unit}</small>
            </label>
            <div className="reading" data-result={check?.outcome}>
              <b>{measured == null ? '—' : number.format(measured)}</b>
              <small>
                {check
                  ? check.outcome === 'fail'
                    ? 'Over'
                    : check.outcome === 'pass'
                      ? 'OK'
                      : 'Unknown'
                  : ''}
              </small>
            </div>
            <input
              id={metric}
              type="number"
              aria-label={`${name} limit in ${unit}`}
              min={0}
              max={10_000_000}
              step={1}
              inputMode="numeric"
              aria-invalid={!validLimit(draft[metric])}
              value={Number.isNaN(draft[metric]) ? '' : draft[metric]}
              onChange={(e) => update({ ...draft, [metric]: e.currentTarget.valueAsNumber })}
            />
          </div>
        )
      })}
      {!report ? (
        <p className="error" role="alert">
          Use whole numbers from 0 to 10,000,000.
        </p>
      ) : (
        <>
          <div className="coverage">
            {report.coverage.unknownSizes > 0 && <p>Missing transfer sizes make byte growth unknown.</p>}
            {!report.coverage.pairs && <p>No paired requests to measure individual slowdowns.</p>}
            {report.coverage.skipped > 0 && (
              <p>Skipped {report.coverage.skipped} entries. Check the original files.</p>
            )}
            {report.coverage.multiplePages && (
              <p>Several pages share one timeline. Check the recording window.</p>
            )}
          </div>
          <p className="hint">
            Matching {report.coverage.ignoreQuery ? 'ignores' : 'includes'} query strings. The JSON contains
            only thresholds, aggregate measurements and coverage. Limits reset on reload.
          </p>
        </>
      )}
      <div className="modal-actions budget-buttons">
        <button className="plain" onClick={() => update(defaults)}>
          <RotateCcw size={15} />
          Reset limits
        </button>
        <button className="button primary" disabled={!report} onClick={() => report && download(report)}>
          <Download size={16} />
          Export budget JSON
        </button>
      </div>
    </Dialog>
  )
}
