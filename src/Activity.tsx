import { useMemo } from 'react'
import { MousePointer2, X } from 'lucide-react'
import { activeAt, activity, area } from './concurrency'
import type { Row } from './compare'
import { time } from './format'

interface ActivityProps {
  rows: Row[]
  total: number
  selected: number | null
  onSelect: (ms: number | null) => void
}

export function Activity({ rows, total, selected, onSelect }: ActivityProps) {
  const chart = useMemo(() => {
    const before = activity(rows, 'before', total)
    const after = activity(rows, 'after', total)
    const scale = Math.max(before.peak, after.peak)
    return {
      before: { peak: before.peak, path: area(before, scale) },
      after: { peak: after.peak, path: area(after, scale) },
    }
  }, [rows, total])
  const count = (side: 'before' | 'after') =>
    selected === null
      ? chart[side].peak
      : rows.reduce((n, row) => n + Number(activeAt(row[side], selected)), 0)

  const beforeCount = count('before')
  const afterCount = count('after')

  return (
    <div className="grid activity">
      <div className="activity-title">
        <b>{selected === null ? 'Peak concurrency' : `Active at ${time(selected)}`}</b>
        <div className="activity-counts">
          <span className="baseline" role="img" aria-label={`Baseline ${beforeCount}`} title="Baseline">
            {beforeCount}
          </span>
          <span className="current" role="img" aria-label={`Current ${afterCount}`} title="Current">
            {afterCount}
          </span>
        </div>
      </div>
      <div className="graph">
        <svg viewBox="0 0 1000 50" preserveAspectRatio="none" aria-hidden="true">
          <path d={chart.before.path} className="baseline" />
          <path d={chart.after.path} className="current" />
        </svg>
        {selected !== null && <i style={{ left: `${(100 * selected) / total}%` }} />}
        <input
          type="range"
          aria-label="Filter requests active at a point in time"
          min={0}
          max={1000}
          value={Math.round(((selected ?? 0) / total) * 1000)}
          aria-valuetext={selected === null ? 'All times' : time(selected)}
          onChange={(e) => onSelect((Number(e.target.value) * total) / 1000)}
          onPointerDown={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            onSelect((Math.round(((e.clientX - rect.left) / rect.width) * 1000) * total) / 1000)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onSelect(null)
          }}
        />
      </div>
      {selected === null ? (
        <span className="activity-hint">
          <MousePointer2 size={14} />
          Select a time to filter
        </span>
      ) : (
        <button className="plain" onClick={() => onSelect(null)}>
          <X size={14} />
          Clear time filter
        </button>
      )}
    </div>
  )
}
