import { useEffect, useRef, useState, type InputHTMLAttributes, type PointerEvent as RPointerEvent } from 'react'
import {
  fmtDuration,
  fmtMin,
  parseTime,
  plan,
  toTimeInput,
  type Block,
  type BlockKind,
  type WorkdayParams,
} from '../lib/workday'
import { useStored } from '../lib/useStored'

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
      const ns = Math.min(r.endMin - dur, Math.max(r.startMin, Math.round(raw / 5) * 5))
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

  const firstHour = Math.ceil(r.startMin / 60)
  const lastHour = Math.floor(r.endMin / 60)
  const tickStep = r.spanMin > 600 ? 2 : 1
  const ticks: number[] = []
  for (let h = firstHour; h <= lastHour; h += tickStep) ticks.push(h * 60)
  const total = Math.max(r.spanMin, 1)
  const current = r.blocks.find((b) => nowMin >= b.start && nowMin < b.end)
  const started = nowMin >= r.startMin
  const finished = nowMin >= r.endMin
  const progress = Math.min(1, Math.max(0, (nowMin - r.startMin) / total))

  return (
    <div className="stack">
      <section className="card controls grid">
        <div className="field wide">
          <label>Plan around</label>
          <div className="seg">
            <button aria-pressed={p.mode === 'start'} onClick={() => set('mode', 'start')}>
              When I start
            </button>
            <button aria-pressed={p.mode === 'end'} onClick={() => set('mode', 'end')}>
              When I finish
            </button>
          </div>
        </div>

        {p.mode === 'start' ? (
          <div className="field">
            <label>Start time</label>
            <input
              type="time"
              value={toTimeInput(p.startMin)}
              onChange={(e) => {
                const m = parseTime(e.target.value)
                if (m !== null) set('startMin', m)
              }}
            />
          </div>
        ) : (
          <div className="field">
            <label>Finish time</label>
            <input
              type="time"
              value={toTimeInput(p.endMin)}
              onChange={(e) => {
                const m = parseTime(e.target.value)
                if (m !== null) set('endMin', m)
              }}
            />
          </div>
        )}

        <div className="field">
          <label>Working hours</label>
          <NumField min={0} max={24} step={0.25} value={p.workHours} onValue={(n) => set('workHours', n)} />
        </div>

        <div className="field">
          <label>Lunch (min)</label>
          <NumField min={0} step={5} value={p.lunchMin} onValue={(n) => set('lunchMin', n)} />
        </div>
        <div className="field">
          <label>Lunch starts at</label>
          <input
            type="time"
            value={toTimeInput(p.lunchStartMin)}
            onChange={(e) => {
              const m = parseTime(e.target.value)
              if (m !== null) set('lunchStartMin', m)
            }}
          />
        </div>
        <label className="check">
          <input type="checkbox" checked={p.lunchPaid} onChange={(e) => set('lunchPaid', e.target.checked)} />
          Lunch is paid
        </label>

        <div className="field">
          <label>Short breaks</label>
          <NumField min={0} max={12} step={1} value={p.breakCount} onValue={(n) => set('breakCount', Math.floor(n))} />
        </div>
        <div className="field">
          <label>Break length (min)</label>
          <NumField min={0} step={5} value={p.breakMin} onValue={(n) => set('breakMin', n)} />
        </div>
        <label className="check">
          <input type="checkbox" checked={p.breaksPaid} onChange={(e) => set('breaksPaid', e.target.checked)} />
          Breaks are paid
        </label>

        {Array.from({ length: p.breakCount }, (_, i) => {
          const blk = r.blocks.find((b) => b.kind === 'break' && b.idx === i)
          const custom = p.breakStarts?.[i] != null
          return (
            <div className="field" key={i}>
              <label>
                Break {i + 1} starts{' '}
                {custom && (
                  <button className="link" onClick={() => setBreakStart(i, null)}>
                    auto
                  </button>
                )}
              </label>
              <input
                type="time"
                value={blk ? toTimeInput(blk.start) : ''}
                onChange={(e) => {
                  const m = parseTime(e.target.value)
                  if (m === null) return
                  // keep the same day as the plan (handles plans running past midnight)
                  const base = Math.floor(r.startMin / 1440) * 1440
                  setBreakStart(i, base + m + (base + m < r.startMin ? 1440 : 0))
                }}
              />
            </div>
          )
        })}

        <button className="link reset" onClick={() => setP(DEFAULTS)}>
          Reset to defaults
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
        <div className="ruler" aria-hidden="true">
          {ticks.map((m) => (
            <div key={m} className="tick" style={{ left: `${((m - r.startMin) / total) * 100}%` }}>
              <span>{fmtMin(m, h12)}</span>
            </div>
          ))}
        </div>
        <div className="bar" ref={barRef} role="img" aria-label="Day schedule">
          {r.blocks.map((b, i) => (
            <div
              key={i}
              className={`seg-block ${b.kind}${b.kind !== 'work' ? ' drag' : ''}`}
              onPointerDown={(e) => startDrag(e, b)}
              style={{ flexGrow: b.end - b.start }}
              title={`${LABEL[b.kind]} ${fmtMin(b.start, h12)}–${fmtMin(b.end, h12)}`}
            >
              {b.end - b.start >= total * 0.06 ? LABEL[b.kind] : ''}
            </div>
          ))}
          {started && !finished && <div className="now" style={{ left: `${progress * 100}%` }} />}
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
