export interface WorkdayParams {
  mode: 'start' | 'end'
  /** minutes from midnight */
  startMin: number
  endMin: number
  /** target paid working hours */
  workHours: number
  lunchMin: number
  /** lunch start as a clock time, minutes from midnight */
  lunchStartMin: number
  lunchPaid: boolean
  breakCount: number
  breakMin: number
  breaksPaid: boolean
}

export type BlockKind = 'work' | 'break' | 'lunch'

export interface Block {
  kind: BlockKind
  /** minutes from midnight of the start day; may exceed 1440 or be negative */
  start: number
  end: number
}

export interface Plan {
  blocks: Block[]
  startMin: number
  endMin: number
  spanMin: number
  focusMin: number
  paidMin: number
  unpaidMin: number
  warning?: string
}

const snap = (n: number) => Math.round(n / 5) * 5

export function plan(p: WorkdayParams): Plan {
  const workMin = Math.max(0, Math.round(p.workHours * 60))
  const lunch = Math.max(0, p.lunchMin)
  const breakCount = Math.max(0, Math.floor(p.breakCount))
  const breakMin = Math.max(0, p.breakMin)
  const breakTotal = breakCount * breakMin

  const unpaidMin = (p.lunchPaid ? 0 : lunch) + (p.breaksPaid ? 0 : breakTotal)
  const spanMin = workMin + unpaidMin
  const focusMin = spanMin - lunch - breakTotal

  const startMin = p.mode === 'start' ? p.startMin : p.endMin - spanMin
  const endMin = startMin + spanMin

  let warning: string | undefined
  if (focusMin < 0) warning = 'Breaks and lunch are longer than the working day.'

  const focus = Math.max(0, focusMin)
  const events: { at: number; kind: 'break' | 'lunch'; dur: number }[] = []
  const breakAts: number[] = []
  for (let i = 1; i <= breakCount; i++) breakAts.push(snap((focus * i) / (breakCount + 1)))
  for (const at of breakAts) events.push({ at, kind: 'break', dur: breakMin })
  if (lunch > 0) {
    // Choose the focus offset whose resulting clock start is closest to the requested lunch time.
    let best = 0
    let bestDiff = Infinity
    for (let f = 0; f <= focus; f += 5) {
      const clock = startMin + f + breakAts.filter((a) => a < f).length * breakMin
      const diff = Math.abs(clock - p.lunchStartMin)
      if (diff < bestDiff) {
        bestDiff = diff
        best = f
      }
    }
    events.push({ at: best, kind: 'lunch', dur: lunch })
  }
  events.sort((a, b) => a.at - b.at || (a.kind === 'lunch' ? -1 : 1))

  const blocks: Block[] = []
  let t = startMin
  let f = 0
  for (const e of events) {
    if (e.at > f) {
      blocks.push({ kind: 'work', start: t, end: t + (e.at - f) })
      t += e.at - f
      f = e.at
    }
    if (e.dur > 0) {
      blocks.push({ kind: e.kind, start: t, end: t + e.dur })
      t += e.dur
    }
  }
  if (f < focus) blocks.push({ kind: 'work', start: t, end: t + (focus - f) })

  return { blocks, startMin, endMin, spanMin, focusMin: focus, paidMin: workMin, unpaidMin, warning }
}

export function parseTime(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v)
  if (!m) return null
  const h = Number(m[1])
  const mi = Number(m[2])
  if (h > 23 || mi > 59) return null
  return h * 60 + mi
}

export function toTimeInput(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Format minutes-from-midnight, with a day marker when it falls outside 0–24h. */
export function fmtMin(min: number, h12: boolean): string {
  const r = Math.round(min)
  const day = Math.floor(r / 1440)
  const m = ((r % 1440) + 1440) % 1440
  const hour = Math.floor(m / 60)
  const minute = m % 60
  let s: string
  if (h12) {
    const h = hour % 12 === 0 ? 12 : hour % 12
    s = `${h}:${String(minute).padStart(2, '0')}${hour >= 12 ? 'pm' : 'am'}`
  } else {
    s = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  }
  if (day > 0) s += ` +${day}d`
  if (day < 0) s += ` ${day}d`
  return s
}

export function fmtDuration(min: number): string {
  const r = Math.round(min)
  const h = Math.floor(r / 60)
  const m = r % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}
