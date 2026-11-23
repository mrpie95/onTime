import { useEffect, useRef, useState, type InputHTMLAttributes, type PointerEvent as RPointerEvent } from 'react'
import {
  elapsedStats,
  fmtCountdown,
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
  commuteToMin: 0,
  commuteToVar: 0,
  commuteHomeMin: 0,
  commuteHomeVar: 0,
  lunchMin: 60,
  lunchStartMin: 12 * 60 + 30,
  lunchPaid: false,
  breakCount: 2,
  breakMin: 15,
  breaksPaid: true,
  breakStarts: [],
}

interface Profile {
  id: string
  name: string
  params: WorkdayParams
}
interface ProfileStore {
  profiles: Profile[]
  activeId: string | null
}

const VIEW_PAD = 60

const LABEL: Record<BlockKind, string> = { work: 'Work', break: 'Break', lunch: 'Lunch', commute: 'Commute', delay: 'Possible delay' }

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
    const id = setInterval(() => setNowMin(minutesNow()), 1000)
    return () => clearInterval(id)
  }, [])

  // Saved profiles
  const [store, setStore] = useStored<ProfileStore>('workday-profiles', { profiles: [], activeId: null })
  const [locked, setLocked] = useStored<boolean>('workday-locked', false)
  const [newName, setNewName] = useState('')
  const [col, setCol] = useStored<{ lunch: boolean; breaks: boolean }>('workday-collapsed', { lunch: false, breaks: false })
  const toggleCol = (k: 'lunch' | 'breaks') => setCol({ ...col, [k]: !col[k] })
  const active = store.profiles.find((x) => x.id === store.activeId)
  const dirty = !!active && JSON.stringify({ ...DEFAULTS, ...active.params }) !== JSON.stringify(p)

  function loadProfile(id: string) {
    const prof = store.profiles.find((x) => x.id === id)
    if (prof) setP({ ...DEFAULTS, ...prof.params })
    setStore({ ...store, activeId: prof ? prof.id : null })
  }
  function saveNew() {
    const name = newName.trim()
    if (!name) return
    const id = Date.now().toString(36)
    setStore({ profiles: [...store.profiles, { id, name, params: p }], activeId: id })
    setNewName('')
  }
  function updateActive() {
    if (!active) return
    setStore({ ...store, profiles: store.profiles.map((x) => (x.id === active.id ? { ...x, params: p } : x)) })
  }
  function deleteActive() {
    if (!active || !window.confirm(`Delete profile “${active.name}”?`)) return
    setStore({ profiles: store.profiles.filter((x) => x.id !== active.id), activeId: null })
  }

  const r = plan(p)
  const barRef = useRef<HTMLDivElement>(null)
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
  const snapMin = 5

  function setBreakStart(i: number, v: number | null) {
    setP((prev) => {
      const arr = [...(prev.breakStarts ?? [])]
      while (arr.length <= i) arr.push(null)
      arr[i] = v
      return { ...prev, breakStarts: arr }
    })
  }

  function startDrag(e: RPointerEvent, b: Block) {
    if (b.kind === 'work' || b.kind === 'commute' || b.kind === 'delay' || !barRef.current) return
    e.preventDefault()
    const width = barRef.current.getBoundingClientRect().width
    const x0 = e.clientX
    const dur = b.end - b.start
    const move = (ev: PointerEvent) => {
      const raw = b.start + ((ev.clientX - x0) / width) * viewSpan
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

  // Pixels per minute decides how dense the ruler can be while staying readable.
  // Show an hour of empty timeline either side of the commutes for context.
  const viewStart = r.viewStart - VIEW_PAD
  const viewEnd = r.viewEnd + VIEW_PAD
  const viewSpan = viewEnd - viewStart
  const ppm = graphW / viewSpan
  const minorStep = [5, 15, 30, 60].find((st) => st * ppm >= 7) ?? 60
  // Labels: hours always; minute labels (:15, :30…) at the finest step that fits.
  const minuteLabelStep = [5, 15, 30].find((st) => st * ppm >= 15) ?? 0
  const ticks: { m: number; major: boolean }[] = []
  for (let m = Math.ceil(viewStart / minorStep) * minorStep; m <= viewEnd; m += minorStep) {
    ticks.push({ m, major: m % 60 === 0 || (minuteLabelStep > 0 && m % minuteLabelStep === 0) })
  }
  const total = viewSpan
  const dayTotal = Math.max(r.spanMin, 1)
  const current = r.blocks.find((b) => nowMin >= b.start && nowMin < b.end)
  const started = nowMin >= r.startMin
  const finished = nowMin >= r.endMin
  const progress = Math.min(1, Math.max(0, (nowMin - r.startMin) / dayTotal))
  const stats = elapsedStats(r, nowMin, p)
  const remaining = r.endMin - nowMin

  return (
    <div className="stack">
      <section className="card toolbar">
        <div className="tb-profile">
          <label htmlFor="prof">Profile</label>
          <select id="prof" value={store.activeId ?? ''} onChange={(e) => loadProfile(e.target.value)}>
            <option value="">{store.profiles.length ? 'Unsaved settings' : 'No saved profiles yet'}</option>
            {store.profiles.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          {dirty && <span className="dirty">modified</span>}
          {active && (
            <>
              <button onClick={updateActive} disabled={!dirty}>
                Save changes
              </button>
              <button className="link" onClick={deleteActive}>
                Delete
              </button>
            </>
          )}
        </div>
        {!locked && (
          <form
            className="tb-save"
            onSubmit={(e) => {
              e.preventDefault()
              saveNew()
            }}
          >
            <input placeholder="Name this setup, e.g. Office day" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <button disabled={!newName.trim()}>Save as new profile</button>
          </form>
        )}
        <button className={locked ? '' : 'primary'} onClick={() => setLocked(!locked)}>
          {locked ? '✎ Edit settings' : '🔒 Lock in'}
        </button>
        {locked && (
          <div className="tb-sum muted">
            {fmtMin(r.startMin, h12)} → {fmtMin(r.endMin, h12)} · {fmtDuration(r.paidMin)} paid · lunch {p.lunchMin ? fmtDuration(p.lunchMin) : 'none'} · {p.breakCount}× {fmtDuration(p.breakMin)} breaks
          </div>
        )}
      </section>

      <section className="card">
        <h2>Your day</h2>
        <div className="graph" ref={graphRef}>
          <div className="graph-in">
            <div className="ruler" aria-hidden="true">
              {ticks.map((t) => (
                <div
                  key={t.m}
                  className={`tick${t.major ? ' major' : ''}${t.m % 60 === 0 ? ' hour' : ''}`}
                  style={{ left: `${((t.m - viewStart) / total) * 100}%` }}
                >
                  {t.major && <span>{t.m % 60 === 0 ? fmtMin(t.m, h12) : ':' + String(((t.m % 60) + 60) % 60).padStart(2, '0')}</span>}
                </div>
              ))}
            </div>
            <div className="bar" ref={barRef} role="img" aria-label="Day schedule">
              {r.blocks.map((b, i) => {
                const wide = ((b.end - b.start) / total)
                return (
                  <div
                    key={i}
                    className={`seg-block ${b.kind}${b.kind !== 'work' ? ' drag' : ''}`}
                    onPointerDown={(e) => startDrag(e, b)}
                    style={{ left: `${((b.start - viewStart) / total) * 100}%`, width: `${((b.end - b.start) / total) * 100}%` }}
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
              {started && !finished && <div className="now" style={{ left: `${((nowMin - viewStart) / total) * 100}%` }} />}
            </div>
          </div>
        </div>

        <p className="muted hint">Drag a break or lunch on the bar to move it, or set its time above.</p>
      </section>

      <section className="cards">
        <div className="stat range summary">
          <span className="k">Your day</span>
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
          <span className="s">
            <b>{fmtDuration(r.spanMin)}</b> at work · <b>{fmtDuration(r.paidMin)}</b> paid · <b>{fmtDuration(r.unpaidMin)}</b> unpaid
          </span>
          {(p.commuteToMin > 0 || p.commuteHomeMin > 0) && (
            <span className="s">
              {p.commuteToMin > 0 && (
                <>
                  Leave home <b>{fmtMin(r.leaveAt, h12)}</b>
                  {p.commuteToVar > 0 && <> (<b>{fmtMin(r.leaveSafeAt, h12)}</b> to be safe)</>}
                </>
              )}
              {p.commuteToMin > 0 && p.commuteHomeMin > 0 && ' · '}
              {p.commuteHomeMin > 0 && (
                <>
                  Home <b>{fmtMin(r.homeAt, h12)}</b>
                  {p.commuteHomeVar > 0 && <> (up to <b>{fmtMin(r.homeLatest, h12)}</b>)</>}
                </>
              )}
            </span>
          )}
          {r.warning && <p className="error">{r.warning}</p>}
        </div>
        <div className="stat main">
          <span className="k">{!started ? 'Starts in' : finished ? 'Day complete' : 'Time remaining'}</span>
          <strong>{!started ? fmtCountdown(r.startMin - nowMin) : finished ? '🎉 Done' : fmtCountdown(remaining)}</strong>
          <span className="s">Finish at {fmtMin(r.endMin, h12)}</span>
          <div className="meter">
            <i style={{ width: `${progress * 100}%` }} />
          </div>
          <span className="s">{Math.round(progress * 100)}% of the day</span>
        </div>
        <div className="stat">
          <span className="k">Heads-down done</span>
          <strong>{fmtDuration(stats.focus)}</strong>
          <span className="s">of {fmtDuration(r.focusMin)}</span>
          <div className="meter">
            <i style={{ width: `${Math.min(100, (stats.focus / Math.max(r.focusMin, 1)) * 100)}%` }} />
          </div>
        </div>
      </section>

      <details className="card sched">
        <summary>Full schedule</summary>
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
      </details>

      {!locked && (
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
          <legend>2 · Commute</legend>
          <p className="desc">Travel either side of work, with how much longer it can run on a bad day.</p>
          {([
            ['To work', 'commuteToMin', 'commuteToVar'],
            ['Home', 'commuteHomeMin', 'commuteHomeVar'],
          ] as const).map(([label, kMin, kVar]) => (
            <div className="field" key={kMin}>
              <label>{label}</label>
              <div className="unit">
                <NumField min={0} step={5} value={p[kMin]} onValue={(n) => set(kMin, n)} />
                <span>min, up to +</span>
                <NumField min={0} step={5} value={p[kVar]} onValue={(n) => set(kVar, n)} disabled={p[kMin] <= 0} />
                <span>min</span>
              </div>
            </div>
          ))}
          <small className="note">Set a commute to 0 to leave it out. The striped part of the bar is the possible delay.</small>
        </fieldset>

        <fieldset className={`group${col.lunch ? ' collapsed' : ''}`}>
          <legend>
            <button className="gtoggle" aria-expanded={!col.lunch} onClick={() => toggleCol('lunch')}>
              {col.lunch ? '▸' : '▾'} 3 · Lunch
            </button>
          </legend>
          {col.lunch ? (
            <p className="desc summary-line">{p.lunchMin ? `${fmtMin(p.lunchStartMin, h12)} · ${fmtDuration(p.lunchMin)} · ${p.lunchPaid ? 'paid' : 'unpaid'}` : 'No lunch'}</p>
          ) : (
            <>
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
                    </>
          )}
        </fieldset>

        <fieldset className={`group${col.breaks ? ' collapsed' : ''}`}>
          <legend>
            <button className="gtoggle" aria-expanded={!col.breaks} onClick={() => toggleCol('breaks')}>
              {col.breaks ? '▸' : '▾'} 4 · Short breaks
            </button>
          </legend>
          {col.breaks ? (
            <p className="desc summary-line">{p.breakCount ? `${p.breakCount}× ${fmtDuration(p.breakMin)} · ${p.breaksPaid ? 'paid' : 'unpaid'}` : 'No short breaks'}</p>
          ) : (
            <>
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
                    </>
          )}
        </fieldset>
        <button className="link reset-all" onClick={() => setP(DEFAULTS)}>
          Reset everything to defaults
        </button>
      </section>
      )}
    </div>
  )
}

function minutesNow() {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60
}
