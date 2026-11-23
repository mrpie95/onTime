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
import TimePicker from '../components/TimePicker'
import { useStored } from '../lib/useStored'
import {
  DEFAULT_PROFILE_STORE,
  DEFAULT_WINDOWS,
  allProfiles,
  deleteProfile,
  findProfile,
  isBuiltin,
  isModified,
  labelsOf,
  makeProfile,
  normalizeWindows,
  updateProfile,
  type TzProfileStore,
} from '../lib/tzProfiles'

function defaultZones(): string[] {
  const list = [localZone(), 'Europe/London', 'America/New_York', 'Asia/Tokyo']
  return list.filter((z, i) => list.indexOf(z) === i)
}


const pad = (n: number) => String(n).padStart(2, '0')
const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

function cellLabel(hour: number, minute: number, h12: boolean): string {
  if (h12) {
    const h = hour % 12 === 0 ? 12 : hour % 12
    return (minute ? `${h}:${pad(minute)}` : String(h)) + (hour >= 12 ? 'p' : 'a')
  }
  return minute ? `${hour}:${pad(minute)}` : String(hour)
}

function TimeField({ value, onChange, h12 }: { value: number; onChange: (v: number) => void; h12: boolean }) {
  // value is hours (e.g. 9.5); 24 means end of day
  return (
    <TimePicker
      value={Math.round(value * 60)}
      h12={h12}
      onChange={(m) => onChange(m === 0 && value >= 12 ? 24 : m / 60)}
    />
  )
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
  const [rawWin, setWin] = useStored<Windows>('windows', DEFAULT_WINDOWS)
  const win = normalizeWindows(rawWin)
  const [store, setStore] = useStored<TzProfileStore>('tz-profiles', DEFAULT_PROFILE_STORE)
  const [newName, setNewName] = useState('')
  const active = findProfile(store, store.activeId)
  const dirty = isModified(active, win, zones)
  const L = labelsOf(active)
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
    () => buildSlots(zones, startMs, 96, 15, win, base),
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

  function loadProfile(id: string) {
    const prof = findProfile(store, id)
    if (prof) {
      setWin({ ...prof.win })
      if (prof.zones && prof.zones.length) {
        const p = partsIn(prof.zones[0], selMs)
        setDate(isoDate(p.year, p.month, p.day))
        setSelMin(p.hour * 60 + p.minute)
        setZones([...prof.zones])
      }
    }
    setStore({ ...store, activeId: prof ? prof.id : null })
  }
  function saveNew() {
    const name = newName.trim()
    if (!name) return
    const id = Date.now().toString(36)
    setStore({ profiles: [...store.profiles, makeProfile(id, name, win, zones, L)], activeId: id })
    setNewName('')
  }
  function saveChanges() {
    if (active) setStore(updateProfile(store, active.id, win, zones))
  }
  function removeActive() {
    if (!active || isBuiltin(active.id) || !window.confirm(`Delete profile “${active.name}”?`)) return
    setStore(deleteProfile(store, active.id))
  }

  const setW = (k: keyof Windows, v: number) => setWin({ ...win, [k]: v })
  const frac = selMin / 1440
  const fmtRun = (from: number, to: number, zi: number) => {
    const a = slots[from].cells[zi]
    const endMs = slots[to - 1].ms + 900000
    const tz = zones[zi]
    return `${fmtClock(a.hour, a.minute, h12)}–${fmtInstant(tz, endMs, h12)}`
  }

  return (
    <div className="stack">
      <section className="card toolbar">
        <div className="tb-profile">
          <label htmlFor="tzprof">Profile</label>
          <select id="tzprof" value={store.activeId ?? ''} onChange={(e) => loadProfile(e.target.value)}>
            <option value="">Unsaved settings</option>
            {allProfiles(store).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          {dirty && <span className="dirty">modified</span>}
          {active && !isBuiltin(active.id) && (
            <>
              <button onClick={saveChanges} disabled={!dirty}>
                Save changes
              </button>
              <button className="link" onClick={removeActive}>
                Delete
              </button>
            </>
          )}
        </div>
        <form
          className="tb-save"
          onSubmit={(e) => {
            e.preventDefault()
            saveNew()
          }}
        >
          <input placeholder="Name this setup, e.g. Calls with Mum" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button disabled={!newName.trim()}>Save as new profile</button>
        </form>
      </section>

      <section className="groups two">
        <fieldset className="group">
          <legend>1 · Pick a moment</legend>
          <p className="desc">See what that time is everywhere. Click the timeline to set it too.</p>
          <div className="pair2">
            <div className="field">
              <label>Date</label>
              <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </div>
            <div className="field">
              <label>Time in {labelFor(base)}</label>
              <TimePicker value={selMin} h12={h12} onChange={setSelMin} />
            </div>
          </div>
          <button onClick={now} className="start">Jump to now</button>
        </fieldset>

        <fieldset className="group">
          <legend>2 · What counts as a good time</legend>
          <p className="desc">Used to colour the timeline and find the best overlap.</p>
          <div className="field">
            <label>{L.idealField} <i className="sw ideal" /></label>
            <span className="pair">
              <TimeField h12={h12} value={win.workStart} onChange={(v) => setW('workStart', v)} />
              –
              <TimeField h12={h12} value={win.workEnd} onChange={(v) => setW('workEnd', v)} />
            </span>
          </div>
          <div className="field">
            <label>{L.okField} <i className="sw ok" /></label>
            <span className="pair">
              <TimeField h12={h12} value={win.okStart} onChange={(v) => setW('okStart', v)} />
              –
              <TimeField h12={h12} value={win.okEnd} onChange={(v) => setW('okEnd', v)} />
            </span>
            <small>Outside this is night.</small>
          </div>
        </fieldset>
      </section>

      <section className="card">
        <div className="legend">
          <span><i className="sw ideal" /> {L.ideal}</span>
          <span><i className="sw ok" /> {L.ok}</span>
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
                    const four = [0, 1, 2, 3].map((j) => slots[4 * k + j].cells[zi])
                    const c = four[0]
                    const midnight = c.hour === 0 && c.minute === 0
                    const bg = (q: string) => `var(--${q}-bg)`
                    const stops = four.map((x, j) => `${bg(x.q)} ${j * 25}% ${(j + 1) * 25}%`).join(', ')
                    const same = four.every((x) => x.q === c.q)
                    return (
                      <button
                        key={k}
                        className={`cell ${same ? c.q : 'mixed'}${midnight ? ' midnight' : ''}`}
                        style={{ background: `linear-gradient(to right, ${stops})` }}
                        onClick={() => setSelMin(k * 60)}
                        title={`${labelFor(tz)}: ${fmtDate(tz, slots[4 * k].ms)} ${fmtClock(c.hour, c.minute, h12)}`}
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
                style={{ left: `${(r.from / 96) * 100}%`, width: `${((r.to - r.from) / 96) * 100}%` }}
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
              <p className="muted">No time falls inside everyone’s {L.idealNoun}; these are the windows when everyone is at least awake.</p>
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
