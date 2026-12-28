import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, FileCheck2, FileUp, FlaskConical, LoaderCircle, LockKeyhole, X } from 'lucide-react'
import { type Row } from './compare'
import { example } from './example'
import { bytes, delta, direction, time } from './format'
import { type Capture, type Hit, type Phase, phases } from './har'

type Close = { close: () => void }

export function Dialog({
  title,
  children,
  close,
  drawer,
}: Close & { title: string; children: ReactNode; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={drawer ? 'drawer' : 'modal'}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-heading">
          <h2 id={titleId}>{title}</h2>
          <button onClick={close} aria-label="Close" className="icon-button">
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Slot({
  name,
  file,
  choose,
  busy,
}: {
  name: string
  file?: File
  choose: (file: File) => void
  busy: boolean
}) {
  const [over, setOver] = useState(false)
  return (
    <label
      className={'slot ' + (over ? 'dragging' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        if (!busy) setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const first = e.dataTransfer.files[0]
        if (first && !busy) choose(first)
      }}
    >
      <input
        type="file"
        accept=".har,.json,application/json"
        disabled={busy}
        aria-label={name + ' HAR file'}
        onChange={(e) => {
          const chosen = e.target.files?.[0]
          if (chosen) choose(chosen)
          e.target.value = ''
        }}
      />
      {file ? <FileCheck2 size={24} /> : <FileUp size={24} />}
      <b>{name}</b>
      <span>{file?.name || 'Drop a HAR or browse'}</span>
    </label>
  )
}

interface ImportProps extends Close {
  load: (captures: readonly [Capture, Capture], sample: boolean) => void
}

export function ImportDialog({ close, load }: ImportProps) {
  const [a, setA] = useState<File>()
  const [b, setB] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const workerRef = useRef<Worker | null>(null)

  useEffect(() => () => workerRef.current?.terminate(), [])

  function start() {
    if (!a || !b || busy) return
    setBusy(true)
    setError('')
    function fail() {
      workerRef.current?.terminate()
      setBusy(false)
      setError('Could not read the files. Try a shorter recording in a modern browser.')
    }
    try {
      const worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' })
      workerRef.current = worker
      worker.onerror = fail
      worker.onmessage = ({ data }: MessageEvent<{ captures: [Capture, Capture] } | { error: string }>) => {
        worker.terminate()
        setBusy(false)
        if ('error' in data) setError(data.error)
        else load(data.captures, false)
      }
      worker.postMessage([a, b])
    } catch {
      fail()
    }
  }

  return (
    <Dialog title="Compare HAR files" close={close}>
      <p>
        Choose recordings of the same page before and after a change. Export each from your browser’s Network
        panel.
      </p>
      <div className="slots">
        <Slot
          name="Baseline"
          file={a}
          busy={busy}
          choose={(file) => {
            setA(file)
            setError('')
          }}
        />
        <Slot
          name="Current"
          file={b}
          busy={busy}
          choose={(file) => {
            setB(file)
            setError('')
          }}
        />
      </div>
      <p className="hint">
        <LockKeyhole size={15} /> Local processing · Up to 32 MiB and 20,000 entries per file
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button className="plain" disabled={busy} onClick={() => load(example, true)}>
          <FlaskConical size={16} />
          Use sample files
        </button>
        <button className="button primary" disabled={busy || !a || !b} onClick={start}>
          {busy ? (
            <>
              Reading <LoaderCircle size={16} className="spinner" />
            </>
          ) : (
            <>
              Compare <ArrowRight size={16} />
            </>
          )}
        </button>
      </div>
    </Dialog>
  )
}

export function Guide({ close }: Close) {
  return (
    <Dialog title="How it works" close={close}>
      <h3>Record two comparable loads</h3>
      <p>
        Open DevTools → Network, clear the log and reload the page. Export a sanitized HAR. Repeat after the
        change with the same cache and throttling settings.
      </p>
      <h3>Read the waterfall</h3>
      <p>
        Each run starts at its first request. Orange bars show the baseline and blue bars show the current
        run. Select a point on the concurrency graph to show requests in flight at that time in either run.
        Network span ends at the last response. A long-running request can outlive the page load event.
      </p>
      <h3>Match requests</h3>
      <p>
        TraceDiff pairs requests by method and URL in start order. Query strings affect matching but stay
        hidden. Ignore them to group cache-busting URLs, keeping in mind that distinct API calls can then
        match.
      </p>
      <h3>Investigate changes</h3>
      <p>
        Open a row for phase timings. Search paths, hosts, methods or status codes with <kbd>/</kbd>. Failed
        includes network errors and HTTP 4xx or 5xx responses from either run.
      </p>
      <h3>Share totals safely</h3>
      <p>
        Files stay in memory. Export summary saves JSON for the entire comparison, regardless of filters. It
        omits file names, URLs and individual requests. Paths may still contain sensitive information in
        screenshots.
      </p>
    </Dialog>
  )
}

const phaseLabel: Record<Phase, string> = {
  blocked: 'Queued',
  dns: 'DNS',
  connect: 'Connect',
  send: 'Send',
  wait: 'Waiting',
  receive: 'Download',
}

function Timing({ hit, phase, scale }: { hit?: Hit; phase: Phase; scale: number }) {
  const n = hit?.timings[phase]
  return (
    <span className="phase-value">
      {n != null ? time(n) : '—'}
      <span className="track">
        <i style={{ width: `${(100 * (n ?? 0)) / scale}%` }} />
      </span>
    </span>
  )
}

function status(hit?: Hit) {
  if (!hit) return '—'
  return hit.status === 0 ? 'Network error' : hit.status
}

export function Details({ row, close }: Close & { row: Row }) {
  const { hit, before, after } = row
  const scale = Math.max(
    1,
    ...phases.flatMap((phase) => [before?.timings[phase] ?? 0, after?.timings[phase] ?? 0]),
  )
  const hasQuery = Boolean(before?.query || after?.query)
  return (
    <Dialog title="Request details" close={close} drawer>
      <div className="url">
        <b>{hit.method}</b> {hit.endpoint}
        {hasQuery && <small>Query values hidden</small>}
      </div>
      <div className="differences">
        <div>
          <span>Time change</span>
          <strong className={direction(row.delta)}>{delta(row.delta, time)}</strong>
        </div>
        <div>
          <span>Transfer change</span>
          <strong className={direction(row.byteDelta)}>{delta(row.byteDelta, bytes)}</strong>
        </div>
      </div>
      <div className="breakdown">
        <div className="detail-header">
          <b>{row.change}</b>
          <span className="baseline">Baseline</span>
          <span className="current">Current</span>
        </div>
        <div>
          <span>Status</span>
          <span>{status(before)}</span>
          <span>{status(after)}</span>
        </div>
        <div>
          <span>Type</span>
          <span>{before?.type ?? '—'}</span>
          <span>{after?.type ?? '—'}</span>
        </div>
        <div>
          <span>Start</span>
          <span>{before ? time(before.start) : '—'}</span>
          <span>{after ? time(after.start) : '—'}</span>
        </div>
        <div>
          <span>Time</span>
          <span>{before ? time(before.time) : '—'}</span>
          <span>{after ? time(after.time) : '—'}</span>
        </div>
        <div>
          <span>Transfer</span>
          <span>{before?.bytes == null ? '—' : bytes(before.bytes)}</span>
          <span>{after?.bytes == null ? '—' : bytes(after.bytes)}</span>
        </div>
        <h3>Timing breakdown</h3>
        {phases.map((phase) => (
          <div key={phase}>
            <span>{phaseLabel[phase]}</span>
            <Timing hit={before} phase={phase} scale={scale} />
            <Timing hit={after} phase={phase} scale={scale} />
          </div>
        ))}
      </div>
      <p className="hint">
        A dash means the request or measurement is missing. Connect includes TLS. Waiting measures time until
        the first response byte after sending.
      </p>
    </Dialog>
  )
}
