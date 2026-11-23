import { useEffect, useRef, useState, type InputHTMLAttributes, type PointerEvent as RPointerEvent } from 'react'
import {
  fmtDuration,
  fmtMin,
  plan,
  type Block,
  type BlockKind,
  type WorkdayParams,
} from '../lib/workday'
import { useStored } from '../lib/useStored'
import TimePicker from '../components/TimePicker'

const DEFAULTS: WorkdayParams = {
  mode: 'start',
  startMin: 9 * 60,
  endMin: 17 * 60,
  workHours: 8,
  lunchMin: 60,
  lunchStartMin: 12 * 60 + 30,
  lunchPaid: false,
  breakCount: 2,
  breakMin: 15,
  breaksPaid: true,
  breakStarts: [],
}

const LABEL: Record<BlockKind, string> = { work: 'Work', break: 'Break', lunch: 'Lunch' }

/** Number input that keeps what you type (e.g. "7.") instead of snapping to the parsed value. */
function NumField({
  value,
  onValue,
  ...rest
}: { value: number; onValue: (n: number) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value)
        const n = parseFloat(e.target.value)
        if (Number.isFinite(n)) onValue(Math.max(0, n))
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

export default function Workday({ h12 }: { h12: boolean }) {
  const [p, setP] = useStored<WorkdayParams>('workday', DEFAULTS)
  const set = <K extends keyof WorkdayParams>(k: K, v: WorkdayParams[K]) => setP({ ...p, [k]: v })

  const [nowMin, setNowMin] = useState(() => minutesNow())
  useEffect(() => {
    const id = setInterval(() => setNowMin(minutesNow()), 15000)
    return () => clearInterval(id)
  }, [])

  const r = plan(p)
  const barRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const graphRef = useRef<HTMLDivElement>(null)
  const [graphW, setGraphW] = useState(800)
  useEffect(() => {
    const el = graphRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setGraphW(el.clientWidth))
    ro.observe(el)
    setGraphW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const snapMin = zoom >= 4 ? 1 : 5

  function setBreakStart(i: number, v: number | null) {
    setP((prev) => {
      const arr = [...(prev.breakStarts ?? [])]
      while (arr.length <= i) arr.push(null)
      arr[i] = v
      return { ...prev, breakStarts: arr }
    })
  }

  function startDrag(e: RPointerEvent, b: Block) {
    if (b.kind === 'work' || !barRef.current) return
    e.preventDefault()
    const width = barRef.current.getBoundingClientRect().width
    const x0 = e.clientX
    const dur = b.end - b.start
    const move = (ev: PointerEvent) => {
      const raw = b.start + ((ev.clientX - x0) / width) * r.spanMin
      const ns = Math.min(r.endMin - dur, Math.max(r.startMin, Math.round(raw / snapMin) * snapMin))
      if (b.kind === 'lunch') setP((prev) => ({ ...prev, lunchStartMin: ns }))
      else setBreakStart(b.idx!, ns)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // Ruler resolution grows with zoom: finer ticks, more labels.
  // Pixels per minute decides how dense the ruler can be while staying readable.
  const ppm = (graphW * zoom) / Math.max(r.spanMin, 1)
  const minorStep = [5, 15, 30, 60].find((st) => st * ppm >= 7) ?? 60
  // Labels: hours always; minute labels (:15, :30…) at the finest step that fits.
  const minuteLabelStep = [5, 15, 30].find((st) => st * ppm >= 15) ?? 0
  const ticks: { m: number; major: boolean }[] = []
  for (let m = Math.ceil(r.startMin / minorStep) * minorStep; m <= r.endMin; m += minorStep) {
    ticks.push({ m, major: m % 60 === 0 || (minuteLabelStep > 0 && m % minuteLabelStep === 0) })
  }
  const total = Math.max(r.spanMin, 1)
  const current = r.blocks.find((b) => nowMin >= b.start && nowMin < b.end)
  const started = nowMin >= r.startMin
  const finished = nowMin >= r.endMin
  const progress = Math.min(1, Math.max(0, (nowMin - r.startMin) / total))

  return (
    <div className="stack">
      <section className="groups">
        <fieldset className="group">
          <legend>1 · Workday</legend>
          <p className="desc">When you start (or finish) and how many hours you’re paid for.</p>
          <div className="field">
            <label>Plan around</label>
            <div className="seg">
              <button aria-pressed={p.mode === 'start'} onClick={() => set('mode', 'start')}>
                My start time
              </button>
              <button aria-pressed={p.mode === 'end'} onClick={() => set('mode', 'end')}>
                My finish time
              </button>
            </div>
          </div>
          <div className="field">
            <label>{p.mode === 'start' ? 'Start time' : 'Finish time'}</label>
            {p.mode === 'start' ? (
              <TimePicker value={p.startMin} h12={h12} onChange={(m) => set('startMin', m)} />
            ) : (
              <TimePicker value={p.endMin} h12={h12} onChange={(m) => set('endMin', m)} />
            )}
            <small>{p.mode === 'start' ? 'The finish time is worked out for you.' : 'The start time is worked out for you.'}</small>
          </div>
          <div className="field">
            <label>Paid working hours</label>
            <div className="unit">
              <NumField min={0} max={24} step={0.25} value={p.workHours} onValue={(n) => set('workHours', n)} />
              <span>hours</span>
            </div>
            <small>Unpaid lunch/breaks are added on top.</small>
          </div>
        </fieldset>

        <fieldset className="group">
          <legend>2 · Lunch</legend>
          <p className="desc">One longer break at a fixed time of day.</p>
          <div className="field">
            <label>Starts at</label>
            <TimePicker value={p.lunchStartMin} h12={h12} onChange={(m) => set('lunchStartMin', m)} />
          </div>
          <div className="field">
            <label>Length</label>
            <div className="unit">
              <NumField min={0} step={5} value={p.lunchMin} onValue={(n) => set('lunchMin', n)} />
              <span>min</span>
            </div>
            <small>Set to 0 for no lunch.</small>
          </div>
          <label className="check">
            <input type="checkbox" checked={p.lunchPaid} onChange={(e) => set('lunchPaid', e.target.checked)} />
            Lunch is paid
          </label>
        </fieldset>

        <fieldset className="group">
          <legend>3 · Short breaks</legend>
          <p className="desc">Spread evenly through the day. Move any one by setting its time or dragging it.</p>
          <div className="pair2">
            <div className="field">
              <label>How many</label>
              <NumField min={0} max={12} step={1} value={p.breakCount} onValue={(n) => set('breakCount', Math.floor(n))} />
            </div>
            <div className="field">
              <label>Each lasts</label>
              <div className="unit">
                <NumField min={0} step={5} value={p.breakMin} onValue={(n) => set('breakMin', n)} />
                <span>min</span>
              </div>
            </div>
          </div>
          <label className="check">
            <input type="checkbox" checked={p.breaksPaid} onChange={(e) => set('breaksPaid', e.target.checked)} />
            Breaks are paid
          </label>
          {p.breakCount > 0 && (
            <div className="breaklist">
              <div className="sub-title">Break times</div>
              {Array.from({ length: p.breakCount }, (_, i) => {
                const blk = r.blocks.find((b) => b.kind === 'break' && b.idx === i)
                const custom = p.breakStarts?.[i] != null
                return (
                  <div className="brow" key={i}>
                    <span className="bn">Break {i + 1}</span>
                    <TimePicker
                      value={blk ? blk.start : 0}
                      h12={h12}
                      onChange={(m) => {
                        // keep the same day as the plan (handles plans running past midnight)
                        const base = Math.floor(r.startMin / 1440) * 1440
                        setBreakStart(i, base + m + (base + m < r.startMin ? 1440 : 0))
                      }}
                    />
                    {custom ? (
                      <button className="link" onClick={() => setBreakStart(i, null)}>
                        reset
                      </button>
                    ) : (
                      <span className="auto">auto</span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </fieldset>
        <button className="link reset-all" onClick={() => setP(DEFAULTS)}>
          Reset everything to defaults
        </button>
      </section>

      <section className="card summary">
        <div className="big">
          <div>
            <span className="muted">Start</span>
            <strong>{fmtMin(r.startMin, h12)}</strong>
          </div>
          <div className="arrow">→</div>
          <div>
            <span className="muted">Finish</span>
            <strong>{fmtMin(r.endMin, h12)}</strong>
          </div>
        </div>
        <div className="stats">
          <span>
            <b>{fmtDuration(r.spanMin)}</b> at work
          </span>
          <span>
            <b>{fmtDuration(r.paidMin)}</b> paid
          </span>
          <span>
            <b>{fmtDuration(r.focusMin)}</b> heads-down
          </span>
          <span>
            <b>{fmtDuration(r.unpaidMin)}</b> unpaid
          </span>
        </div>
        {r.warning && <p className="error">{r.warning}</p>}
      </section>

      <section className="card">
        <h2>Your day</h2>
        <div className="zoom">
          <span className="muted">Zoom</span>
          <div className="seg">
            {[1, 2, 4, 8].map((z) => (
              <button key={z} aria-pressed={zoom === z} onClick={() => setZoom(z)}>
                {z === 1 ? 'Fit' : `${z}×`}
              </button>
            ))}
          </div>
        </div>
        <div className="graph" ref={graphRef}>
          <div className="graph-in" style={{ width: `${zoom * 100}%` }}>
            <div className="ruler" aria-hidden="true">
              {ticks.map((t) => (
                <div
                  key={t.m}
                  className={`tick${t.major ? ' major' : ''}${t.m % 60 === 0 ? ' hour' : ''}`}
                  style={{ left: `${((t.m - r.startMin) / total) * 100}%` }}
                >
                  {t.major && <span>{t.m % 60 === 0 ? fmtMin(t.m, h12) : ':' + String(((t.m % 60) + 60) % 60).padStart(2, '0')}</span>}
                </div>
              ))}
            </div>
            <div className="bar" ref={barRef} role="img" aria-label="Day schedule">
              {r.blocks.map((b, i) => {
                const wide = ((b.end - b.start) / total) * zoom
                return (
                  <div
                    key={i}
                    className={`seg-block ${b.kind}${b.kind !== 'work' ? ' drag' : ''}`}
                    onPointerDown={(e) => startDrag(e, b)}
                    style={{ flexGrow: b.end - b.start }}
                    title={`${LABEL[b.kind]} ${fmtMin(b.start, h12)}–${fmtMin(b.end, h12)}`}
                  >
                    {wide >= 0.06 && <span>{LABEL[b.kind]}</span>}
                    {wide >= 0.14 && (
                      <small>
                        {fmtMin(b.start, h12)}–{fmtMin(b.end, h12)}
                      </small>
                    )}
                  </div>
                )
              })}
              {started && !finished && <div className="now" style={{ left: `${progress * 100}%` }} />}
            </div>
          </div>
        </div>

        {started && !finished && current && (
          <p className="nowline">
            Right now: <b>{LABEL[current.kind]}</b> until {fmtMin(current.end, h12)} (
            {fmtDuration(current.end - nowMin)} left) · day ends in {fmtDuration(r.endMin - nowMin)}
          </p>
        )}

        <p className="muted hint">Drag a break or lunch on the bar to move it, or set its time above.</p>
        <ol className="schedule">
          {r.blocks.map((b, i) => (
            <li key={i} className={b.kind + (current === b ? ' active' : '')}>
              <span className="when">
                {fmtMin(b.start, h12)} – {fmtMin(b.end, h12)}
              </span>
              <span className="what">
                <i className={`sw ${b.kind}`} /> {LABEL[b.kind]}
              </span>
              <span className="dur">{fmtDuration(b.end - b.start)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

function minutesNow() {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}
