import { useMemo, useState } from 'react'
import {
  CITIES,
  allZoneIds,
  buildSlots,
  diffMinutes,
  fmtClock,
  fmtDate,
  fmtInstant,
  formatDiff,
  formatOffset,
  isValidZone,
  labelFor,
  localZone,
  offsetMinutes,
  partsIn,
  runsOf,
  zonedToInstant,
  type Windows,
} from '../lib/tz'
import { parseTime, toTimeInput } from '../lib/workday'
import { useStored } from '../lib/useStored'

function defaultZones(): string[] {
  const list = [localZone(), 'Europe/London', 'America/New_York', 'Asia/Tokyo']
  return list.filter((z, i) => list.indexOf(z) === i)
}

const DEFAULT_WINDOWS: Windows = { workStart: 9, workEnd: 17, okStart: 7, okEnd: 22 }

const pad = (n: number) => String(n).padStart(2, '0')
const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

function cellLabel(hour: number, minute: number, h12: boolean): string {
  if (h12) {
    const h = hour % 12 === 0 ? 12 : hour % 12
    return (minute ? `${h}:${pad(minute)}` : String(h)) + (hour >= 12 ? 'p' : 'a')
  }
  return minute ? `${hour}:${pad(minute)}` : String(hour)
}

function resolveZone(input: string): string | null {
  const q = input.trim().toLowerCase()
  if (!q) return null
  const city = CITIES.find((c) => c.label.toLowerCase() === q || c.tz.toLowerCase() === q)
  if (city) return city.tz
  const id = allZoneIds().find((z) => z.toLowerCase() === q)
  if (id) return id
  return isValidZone(input.trim()) ? input.trim() : null
}

export default function TimeZones({ h12 }: { h12: boolean }) {
  const [zones, setZones] = useStored<string[]>('zones', defaultZones())
  const [win, setWin] = useStored<Windows>('windows', DEFAULT_WINDOWS)
  const base = zones[0] ?? localZone()

  const nowBase = partsIn(base, Date.now())
  const [date, setDate] = useState(isoDate(nowBase.year, nowBase.month, nowBase.day))
  // Selected time as minutes after midnight in the home zone.
  const [selMin, setSelMin] = useState(nowBase.hour * 60 + nowBase.minute)
  const [adding, setAdding] = useState('')
  const [error, setError] = useState('')

  const [y, mo, d] = date.split('-').map(Number)
  const startMs = zonedToInstant(base, y, mo, d)
  const selMs = startMs + selMin * 60000

  const slots = useMemo(
    () => buildSlots(zones, startMs, 48, 30, win, base),
    [zones, startMs, win, base],
  )
  const ideal = runsOf(slots, 'ideal')
  const ok = runsOf(slots, 'ok')
  const shown = ideal.length ? ideal : ok

  const options = useMemo(() => {
    const labels = new Set(CITIES.map((c) => c.tz))
    return [
      ...CITIES.map((c) => c.label),
      ...allZoneIds().filter((z) => !labels.has(z)),
    ]
  }, [])

  function addZone() {
    const tz = resolveZone(adding)
    if (!tz) return setError(`Couldn't find “${adding}”. Try a city or an IANA id like Europe/Paris.`)
    if (zones.includes(tz)) return setError(`${labelFor(tz)} is already on the list.`)
    setZones([...zones, tz])
    setAdding('')
    setError('')
  }

  function makeHome(tz: string) {
    // Keep the same instant selected when the home zone changes.
    const next = [tz, ...zones.filter((z) => z !== tz)]
    const p = partsIn(tz, selMs)
    setDate(isoDate(p.year, p.month, p.day))
    setSelMin(p.hour * 60 + p.minute)
    setZones(next)
  }

  function removeZone(tz: string) {
    const rest = zones.filter((z) => z !== tz)
    if (tz === base && rest.length) {
      const p = partsIn(rest[0], selMs)
      setDate(isoDate(p.year, p.month, p.day))
      setSelMin(p.hour * 60 + p.minute)
    }
    setZones(rest)
  }

  function now() {
    const p = partsIn(base, Date.now())
    setDate(isoDate(p.year, p.month, p.day))
    setSelMin(p.hour * 60 + p.minute)
  }

  const setW = (k: keyof Windows, v: number) => setWin({ ...win, [k]: v })
  const hourOpts = (from: number, to: number) =>
    Array.from({ length: Math.round((to - from) * 2) + 1 }, (_, i) => from + i / 2).map((h) => (
      <option key={h} value={h}>
        {fmtClock(Math.floor(h) % 24, (h % 1) * 60, h12)}
        {h === 24 ? ' (end)' : ''}
      </option>
    ))

  const frac = selMin / 1440
  const fmtRun = (from: number, to: number, zi: number) => {
    const a = slots[from].cells[zi]
    const endMs = slots[to - 1].ms + 1800000
    const tz = zones[zi]
    return `${fmtClock(a.hour, a.minute, h12)}–${fmtInstant(tz, endMs, h12)}`
  }

  return (
    <div className="stack">
      <section className="card controls">
        <div className="field">
          <label>Date</label>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
        <div className="field">
          <label>Time in {labelFor(base)}</label>
          <input
            type="time"
            value={toTimeInput(selMin)}
            onChange={(e) => {
              const m = parseTime(e.target.value)
              if (m !== null) setSelMin(m)
            }}
          />
        </div>
        <button onClick={now}>Now</button>
        <div className="spacer" />
        <div className="field">
          <label>Work hours</label>
          <span className="pair">
            <select value={win.workStart} onChange={(e) => setW('workStart', +e.target.value)}>
              {hourOpts(0, win.workEnd - 0.5)}
            </select>
            –
            <select value={win.workEnd} onChange={(e) => setW('workEnd', +e.target.value)}>
              {hourOpts(win.workStart + 0.5, 24)}
            </select>
          </span>
        </div>
        <div className="field">
          <label>Still OK (awake)</label>
          <span className="pair">
            <select value={win.okStart} onChange={(e) => setW('okStart', +e.target.value)}>
              {hourOpts(0, win.workStart)}
            </select>
            –
            <select value={win.okEnd} onChange={(e) => setW('okEnd', +e.target.value)}>
              {hourOpts(win.workEnd, 24)}
            </select>
          </span>
        </div>
      </section>

      <section className="card">
        <div className="legend">
          <span><i className="sw ideal" /> Working hours</span>
          <span><i className="sw ok" /> Awake, outside work</span>
          <span><i className="sw night" /> Night</span>
          <span><i className="sw overlap" /> Everyone free</span>
        </div>

        <div className="tl" style={{ ['--f' as string]: frac }}>
          {zones.map((tz, zi) => {
            const p = partsIn(tz, selMs)
            const dm = diffMinutes(tz, base, selMs)
            return (
              <div className="row" key={tz}>
                <div className="label">
                  <div className="name">
                    {labelFor(tz)}
                    {zi === 0 && <span className="home">home</span>}
                  </div>
                  <div className="time">{fmtClock(p.hour, p.minute, h12)}</div>
                  <div className="sub">
                    {fmtDate(tz, selMs)} · {zi === 0 ? formatOffset(offsetMinutes(tz, selMs)) : formatDiff(dm)}
                  </div>
                  <div className="actions">
                    {zi !== 0 && (
                      <button className="link" onClick={() => makeHome(tz)} title="Use as home zone">
                        make home
                      </button>
                    )}
                    {zones.length > 1 && (
                      <button
                        className="link"
                        onClick={() => removeZone(tz)}
                        title="Remove"
                      >
                        remove
                      </button>
                    )}
                  </div>
                </div>
                <div className="cells">
                  {Array.from({ length: 24 }, (_, k) => {
                    const s1 = slots[2 * k]
                    const s2 = slots[2 * k + 1]
                    const c = s1.cells[zi]
                    const c2 = s2.cells[zi]
                    const midnight = c.hour === 0 && c.minute === 0
                    const bg = (q: string) => `var(--${q}-bg)`
                    return (
                      <button
                        key={k}
                        className={`cell ${c.q === c2.q ? c.q : 'mixed'}${midnight ? ' midnight' : ''}`}
                        style={{ background: `linear-gradient(to right, ${bg(c.q)} 50%, ${bg(c2.q)} 50%)` }}
                        onClick={() => setSelMin(k * 60)}
                        title={`${labelFor(tz)}: ${fmtDate(tz, s1.ms)} ${fmtClock(c.hour, c.minute, h12)}`}
                      >
                        {cellLabel(c.hour, c.minute, h12)}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <div className="overlay">
            {shown.map((r) => (
              <div
                key={r.from}
                className={`band ${r.q}`}
                style={{ left: `${(r.from / 48) * 100}%`, width: `${((r.to - r.from) / 48) * 100}%` }}
              />
            ))}
            <div className="marker" />
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Best times to talk</h2>
        {shown.length === 0 ? (
          <p className="muted">No overlap where everyone is awake on this day. Try widening the “still OK” hours or removing a zone.</p>
        ) : (
          <>
            {!ideal.length && (
              <p className="muted">No time falls inside everyone’s working hours; these are the windows when everyone is at least awake.</p>
            )}
            <ul className="windows">
              {shown.map((r) => (
                <li key={r.from} className={r.q}>
                  {zones.map((tz, zi) => (
                    <span key={tz} className="chip">
                      <b>{labelFor(tz)}</b> {fmtRun(r.from, r.to, zi)}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card add">
        <label htmlFor="addzone">Add a city or time zone</label>
        <div className="addrow">
          <input
            id="addzone"
            list="zonelist"
            value={adding}
            placeholder="e.g. Singapore or Europe/Paris"
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addZone()}
          />
          <datalist id="zonelist">
            {options.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
          <button className="primary" onClick={addZone}>
            Add
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </section>
    </div>
  )
}
