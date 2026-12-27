import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownWideNarrow,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CodeXml,
  File,
  FileCode2,
  FileJson2,
  Film,
  Filter,
  Image,
  ListFilter,
  Paintbrush,
  Search,
  Type,
  X,
} from 'lucide-react'
import { type Filter as FilterName, type Row, type Sort, failed, select } from './compare'
import { activeAt } from './concurrency'
import { Activity } from './Activity'
import { bytes, delta, direction, time } from './format'
import { categories, type Hit } from './har'

const pageSize = 50
const filters: FilterName[] = ['All', 'Slower', 'Faster', 'Added', 'Removed', 'Failed', 'Unchanged']
const sorts: Sort[] = ['Start time', 'Largest slowdown', 'Slowest', 'Transfer growth']
const icons = {
  Script: CodeXml,
  Stylesheet: Paintbrush,
  API: FileJson2,
  Document: FileCode2,
  Image,
  Font: Type,
  Media: Film,
  Other: File,
}

function Menu<T extends string>({
  label,
  children,
  value,
  choices,
  change,
}: {
  label: string
  children: ReactNode
  value: T
  choices: readonly T[]
  change: (value: T) => void
}) {
  return (
    <label className="menu">
      {children}
      <span>{value}</span>
      <ChevronDown size={14} />
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value as T)}>
        {choices.map((title) => (
          <option key={title}>{title}</option>
        ))}
      </select>
    </label>
  )
}

function Bar({ hit, total, color }: { hit?: Hit; total: number; color: string }) {
  if (!hit) return <span />
  return (
    <span
      className={color}
      style={{
        left: `min(calc(100% - 2px), ${(100 * hit.start) / total}%)`,
        width: `${(100 * hit.time) / total}%`,
      }}
      title={`${color === 'baseline' ? 'Baseline' : 'Current'} · starts at ${time(hit.start)} · lasts ${time(hit.time)}`}
    />
  )
}

function RequestRow({
  row,
  total,
  inspect,
  transfer,
}: {
  transfer: boolean
  row: Row
  total: number
  inspect: (row: Row) => void
}) {
  const { before, after, hit } = row
  const Icon = icons[hit.type]
  const format = transfer ? bytes : time
  const value = transfer ? after?.bytes : after?.time
  const change = transfer ? row.byteDelta : row.delta
  const problem = (before && failed(before)) || (after && failed(after))
  return (
    <button className="grid request" onClick={() => inspect(row)}>
      <span className="resource">
        <Icon size={17} data-type={hit.type} />
        <span className="resource-text">
          <b title={hit.endpoint}>{hit.path}</b>
          <small>
            {hit.method} · {hit.host} · {hit.type}
          </small>
        </span>
        {problem && <CircleAlert size={15} className="worse" aria-label="Failed in at least one recording" />}
      </span>

      <span className="plot" aria-hidden="true">
        <Bar hit={before} total={total} color="baseline" />
        <Bar hit={after} total={total} color="current" />
      </span>
      <span className="duration">{value != null ? format(value) : '—'}</span>
      <span className={`change ${direction(change)}`}>
        {row.delta === null ? <span className="tag">{row.change}</span> : delta(change, format)}
      </span>
      <ChevronRight className="open" size={15} />
    </button>
  )
}

function ticksFor(span: number) {
  const interval = Math.max(1, span / 4)
  const step = 10 ** Math.floor(Math.log10(interval))
  return Math.ceil(interval / step) * step
}

interface Props {
  rows: Row[]
  span: number
  inspect: (row: Row) => void
  ignoreQuery: boolean
  onIgnoreQuery: (value: boolean) => void
}

export function Waterfall({ rows, span, inspect, ignoreQuery, onIgnoreQuery }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterName>('All')
  const [type, setType] = useState('All types')
  const [sort, setSort] = useState<Sort>('Start time')
  const transfer = sort === 'Transfer growth'
  const [page, setPage] = useState(0)
  const [instant, setInstant] = useState<number | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const section = useRef<HTMLElement>(null)
  const interval = ticksFor(span)
  const filtered = useMemo(() => select(rows, query, filter, type, sort), [rows, query, filter, type, sort])
  const visible = useMemo(
    () =>
      instant === null
        ? filtered
        : filtered.filter((row) => activeAt(row.before, instant) || activeAt(row.after, instant)),
    [filtered, instant],
  )
  const pages = Math.ceil(visible.length / pageSize)
  const activePage = Math.min(page, Math.max(0, pages - 1))
  const start = activePage * pageSize

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return
      event.preventDefault()
      field.current?.focus()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  function paginate(n: number) {
    setPage(n)
    section.current?.scrollIntoView({ block: 'start' })
    section.current?.focus({ preventScroll: true })
  }

  return (
    <section className="waterfall" ref={section} tabIndex={-1} aria-labelledby="request-title">
      <div className="tools">
        <h2 id="request-title">
          Request waterfall <span aria-live="polite">{visible.length}</span>
        </h2>
        <div className="inputs">
          <div className="search">
            <Search size={16} />
            <input
              ref={field}
              type="text"
              value={query}
              placeholder="Search requests"
              aria-label="Search by host, path, method or status"
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(0)
              }}
            />
            {query ? (
              <button
                aria-label="Clear search"
                onClick={() => {
                  setQuery('')
                  setPage(0)
                  field.current?.focus()
                }}
              >
                <X size={14} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <Menu
            label="Resource type"
            value={type}
            choices={['All types', ...categories]}
            change={(v) => {
              setType(v)
              setPage(0)
            }}
          >
            <Filter size={15} />
          </Menu>
          <Menu
            label="Sort requests"
            value={sort}
            choices={sorts}
            change={(v) => {
              setSort(v)
              setPage(0)
            }}
          >
            <ArrowDownWideNarrow size={16} />
          </Menu>
        </div>
      </div>
      <div className="filters">
        <div className="tabs" role="group" aria-label="Filter by change">
          {filters.map((name) => (
            <button
              key={name}
              aria-pressed={filter === name}
              onClick={() => {
                setFilter(name)
                setPage(0)
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="mobile-filter">
          <Menu
            label="Filter by change"
            value={filter}
            choices={filters}
            change={(v) => {
              setFilter(v)
              setPage(0)
            }}
          >
            <ListFilter size={15} />
          </Menu>
        </div>
        <label className="matching" title="Match by method, origin and path even if query strings differ">
          <input
            type="checkbox"
            checked={ignoreQuery}
            onChange={(e) => {
              onIgnoreQuery(e.target.checked)
              setPage(0)
            }}
          />
          Ignore query strings
        </label>
      </div>
      <Activity
        rows={rows}
        total={interval * 4}
        selected={instant}
        onSelect={(v) => {
          setInstant(v)
          setPage(0)
        }}
      />
      <div className="table">
        <div className="grid column-titles" aria-hidden="true">
          <span>Request</span>

          <div className="axis">
            {[0, 1, 2, 3, 4].map((t) => {
              const ms = interval * t
              return (
                <span key={t} style={{ left: `${t * 25}%` }}>
                  {ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`}
                </span>
              )
            })}
          </div>
          <span className="duration">Current</span>
          <span className="change">{transfer ? 'Δ Size' : 'Δ Time'}</span>
        </div>
        {visible.slice(start, start + pageSize).map((row) => (
          <RequestRow transfer={transfer} key={row.id} row={row} total={interval * 4} inspect={inspect} />
        ))}
        {!visible.length && (
          <div className="empty">
            <p>No requests match these filters.</p>
            <button
              className="button outlined"
              onClick={() => {
                setQuery('')
                setFilter('All')
                setType('All types')
                setInstant(null)
                setPage(0)
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
      {pages > 1 && (
        <div className="pagination">
          <span>
            {start + 1}–{Math.min(start + pageSize, visible.length)} of {visible.length}
          </span>
          <button className="button outlined" disabled={!activePage} onClick={() => paginate(activePage - 1)}>
            <ChevronLeft size={16} />
            Previous
          </button>
          <button
            className="button outlined"
            disabled={activePage + 1 === pages}
            onClick={() => paginate(activePage + 1)}
          >
            Next
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </section>
  )
}
