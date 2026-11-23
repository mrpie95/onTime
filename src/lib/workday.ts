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
  /** commute to work: typical minutes, and how many extra minutes it can run over */
  commuteToMin: number
  commuteToVar: number
  /** commute home */
  commuteHomeMin: number
  commuteHomeVar: number
  /** per-break clock start overrides (minutes from midnight); null/missing = auto-spaced */
  breakStarts: (number | null)[]
}

export type BlockKind = 'work' | 'break' | 'lunch' | 'commute' | 'delay'

export interface Block {
  kind: BlockKind
  /** index of the break, for kind === 'break' */
  idx?: number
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
  /** full visible range, including commutes and their uncertainty buffers */
  viewStart: number
  viewEnd: number
  /** when to leave home (typical / to be safe) and when you'll be home (typical / latest) */
  leaveAt: number
  leaveSafeAt: number
  homeAt: number
  homeLatest: number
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

  const events: { kind: 'break' | 'lunch'; idx?: number; target: number; dur: number }[] = []
  for (let i = 0; i < breakCount; i++) {
    const auto = snap(startMin + (spanMin * (i + 1)) / (breakCount + 1) - breakMin / 2)
    events.push({ kind: 'break', idx: i, target: p.breakStarts?.[i] ?? auto, dur: breakMin })
  }
  if (lunch > 0) events.push({ kind: 'lunch', target: p.lunchStartMin, dur: lunch })
  events.sort((a, b) => a.target - b.target)

  // Place every break/lunch at its clock time (pushed later if it would overlap the previous one).
  const blocks: Block[] = []
  let t = startMin
  for (const e of events) {
    if (e.dur <= 0) continue
    const s = Math.max(t, Math.min(e.target, endMin - e.dur))
    if (s > t) blocks.push({ kind: 'work', start: t, end: s })
    blocks.push({ kind: e.kind, idx: e.idx, start: s, end: s + e.dur })
    t = s + e.dur
  }
  if (t < endMin) blocks.push({ kind: 'work', start: t, end: endMin })

  const toMin = Math.max(0, p.commuteToMin ?? 0)
  const toVar = toMin > 0 ? Math.max(0, p.commuteToVar ?? 0) : 0
  const homeMin = Math.max(0, p.commuteHomeMin ?? 0)
  const homeVar = homeMin > 0 ? Math.max(0, p.commuteHomeVar ?? 0) : 0
  const leaveAt = startMin - toMin
  const leaveSafeAt = leaveAt - toVar
  const homeAt = endMin + homeMin
  const homeLatest = homeAt + homeVar
  const before: Block[] = []
  if (toVar > 0) before.push({ kind: 'delay', start: leaveSafeAt, end: leaveAt })
  if (toMin > 0) before.push({ kind: 'commute', start: leaveAt, end: startMin })
  const after: Block[] = []
  if (homeMin > 0) after.push({ kind: 'commute', start: endMin, end: homeAt })
  if (homeVar > 0) after.push({ kind: 'delay', start: homeAt, end: homeLatest })

  return {
    blocks: [...before, ...blocks, ...after],
    startMin,
    endMin,
    spanMin,
    focusMin: Math.max(0, focusMin),
    paidMin: workMin,
    unpaidMin,
    warning,
    viewStart: leaveSafeAt,
    viewEnd: homeLatest,
    leaveAt,
    leaveSafeAt,
    homeAt,
    homeLatest,
  }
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

export interface ElapsedStats {
  /** minutes of heads-down work done so far */
  focus: number
  /** minutes of paid time done so far */
  paid: number
  /** next break/lunch that has not started yet */
  next?: Block
}

export function elapsedStats(pl: Plan, now: number, p: Pick<WorkdayParams, 'lunchPaid' | 'breaksPaid'>): ElapsedStats {
  let focus = 0
  let paid = 0
  for (const b of pl.blocks) {
    const done = Math.max(0, Math.min(now, b.end) - b.start)
    if (b.kind === 'work') {
      focus += done
      paid += done
    } else if ((b.kind === 'lunch' && p.lunchPaid) || (b.kind === 'break' && p.breaksPaid)) {
      paid += done
    }
  }
  const next = pl.blocks.find((b) => (b.kind === 'break' || b.kind === 'lunch') && b.start > now)
  return { focus, paid, next }
}

/** "1h 23m" above an hour, "42m 07s" below. */
export function fmtCountdown(min: number): string {
  const secs = Math.max(0, Math.round(min * 60))
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  if (h > 0) return `${h}h ${m}m`
  return `${m}m ${String(s).padStart(2, '0')}s`
}
