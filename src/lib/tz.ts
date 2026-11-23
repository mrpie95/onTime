export interface Zone {
  /** IANA time zone id, e.g. "Europe/London" */
  tz: string
  /** Display label */
  label: string
}

export const CITIES: Zone[] = [
  { tz: 'Pacific/Honolulu', label: 'Honolulu' },
  { tz: 'America/Anchorage', label: 'Anchorage' },
  { tz: 'America/Los_Angeles', label: 'Los Angeles' },
  { tz: 'America/Vancouver', label: 'Vancouver' },
  { tz: 'America/Denver', label: 'Denver' },
  { tz: 'America/Phoenix', label: 'Phoenix' },
  { tz: 'America/Chicago', label: 'Chicago' },
  { tz: 'America/Mexico_City', label: 'Mexico City' },
  { tz: 'America/New_York', label: 'New York' },
  { tz: 'America/Toronto', label: 'Toronto' },
  { tz: 'America/Bogota', label: 'Bogotá' },
  { tz: 'America/Lima', label: 'Lima' },
  { tz: 'America/Halifax', label: 'Halifax' },
  { tz: 'America/Santiago', label: 'Santiago' },
  { tz: 'America/Sao_Paulo', label: 'São Paulo' },
  { tz: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires' },
  { tz: 'Atlantic/Reykjavik', label: 'Reykjavik' },
  { tz: 'Europe/London', label: 'London' },
  { tz: 'Europe/Dublin', label: 'Dublin' },
  { tz: 'Europe/Lisbon', label: 'Lisbon' },
  { tz: 'Europe/Paris', label: 'Paris' },
  { tz: 'Europe/Madrid', label: 'Madrid' },
  { tz: 'Europe/Berlin', label: 'Berlin' },
  { tz: 'Europe/Amsterdam', label: 'Amsterdam' },
  { tz: 'Europe/Rome', label: 'Rome' },
  { tz: 'Europe/Zurich', label: 'Zurich' },
  { tz: 'Europe/Stockholm', label: 'Stockholm' },
  { tz: 'Europe/Warsaw', label: 'Warsaw' },
  { tz: 'Europe/Athens', label: 'Athens' },
  { tz: 'Europe/Kyiv', label: 'Kyiv' },
  { tz: 'Europe/Istanbul', label: 'Istanbul' },
  { tz: 'Europe/Moscow', label: 'Moscow' },
  { tz: 'Africa/Casablanca', label: 'Casablanca' },
  { tz: 'Africa/Lagos', label: 'Lagos' },
  { tz: 'Africa/Cairo', label: 'Cairo' },
  { tz: 'Africa/Nairobi', label: 'Nairobi' },
  { tz: 'Africa/Johannesburg', label: 'Johannesburg' },
  { tz: 'Asia/Jerusalem', label: 'Jerusalem' },
  { tz: 'Asia/Dubai', label: 'Dubai' },
  { tz: 'Asia/Riyadh', label: 'Riyadh' },
  { tz: 'Asia/Tehran', label: 'Tehran' },
  { tz: 'Asia/Karachi', label: 'Karachi' },
  { tz: 'Asia/Kolkata', label: 'Mumbai / Delhi' },
  { tz: 'Asia/Kathmandu', label: 'Kathmandu' },
  { tz: 'Asia/Dhaka', label: 'Dhaka' },
  { tz: 'Asia/Bangkok', label: 'Bangkok' },
  { tz: 'Asia/Jakarta', label: 'Jakarta' },
  { tz: 'Asia/Singapore', label: 'Singapore' },
  { tz: 'Asia/Hong_Kong', label: 'Hong Kong' },
  { tz: 'Asia/Shanghai', label: 'Shanghai' },
  { tz: 'Asia/Manila', label: 'Manila' },
  { tz: 'Asia/Seoul', label: 'Seoul' },
  { tz: 'Asia/Tokyo', label: 'Tokyo' },
  { tz: 'Australia/Perth', label: 'Perth' },
  { tz: 'Australia/Adelaide', label: 'Adelaide' },
  { tz: 'Australia/Brisbane', label: 'Brisbane' },
  { tz: 'Australia/Sydney', label: 'Sydney' },
  { tz: 'Pacific/Auckland', label: 'Auckland' },
]

export function labelFor(tz: string): string {
  const known = CITIES.find((c) => c.tz === tz)
  if (known) return known.label
  return (tz.split('/').pop() ?? tz).replace(/_/g, ' ')
}

export function allZoneIds(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone')
  } catch {
    return CITIES.map((c) => c.tz)
  }
}

export function isValidZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export function localZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

const fmtCache = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    fmtCache.set(tz, f)
  }
  return f
}

export interface LocalParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

export function partsIn(tz: string, ms: number): LocalParts {
  const out: Record<string, number> = {}
  for (const p of fmt(tz).formatToParts(new Date(ms))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value)
  }
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute }
}

/** Offset from UTC in minutes for `tz` at instant `ms` (positive = east of UTC). */
export function offsetMinutes(tz: string, ms: number): number {
  const sec = Math.floor(ms / 1000) * 1000
  const p: Record<string, number> = {}
  for (const x of fmt(tz).formatToParts(new Date(sec))) {
    if (x.type !== 'literal') p[x.type] = Number(x.value)
  }
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second)
  return Math.round((asUtc - sec) / 60000)
}

/** The instant at which the wall clock in `tz` reads the given date and time. */
export function zonedToInstant(tz: string, y: number, mo: number, d: number, h = 0, mi = 0): number {
  const naive = Date.UTC(y, mo - 1, d, h, mi)
  let guess = naive - offsetMinutes(tz, naive) * 60000
  guess = naive - offsetMinutes(tz, guess) * 60000
  return guess
}

export function formatOffset(mins: number): string {
  const sign = mins < 0 ? '-' : '+'
  const a = Math.abs(mins)
  const h = Math.floor(a / 60)
  const m = a % 60
  return `UTC${sign}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`
}

/** Hours the zone is ahead of (+) or behind (−) another at an instant. */
export function diffMinutes(tz: string, base: string, ms: number): number {
  return offsetMinutes(tz, ms) - offsetMinutes(base, ms)
}

export function formatDiff(mins: number): string {
  if (mins === 0) return 'same time'
  const a = Math.abs(mins)
  const h = Math.floor(a / 60)
  const m = a % 60
  const s = `${h}${m ? ':' + String(m).padStart(2, '0') : ''}h`
  return mins > 0 ? `${s} ahead` : `${s} behind`
}

export function fmtClock(hour: number, minute: number, h12: boolean): string {
  if (!h12) return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  const suffix = hour >= 12 ? 'pm' : 'am'
  const h = hour % 12 === 0 ? 12 : hour % 12
  return `${h}:${String(minute).padStart(2, '0')}${suffix}`
}

export function fmtInstant(tz: string, ms: number, h12: boolean): string {
  const p = partsIn(tz, ms)
  return fmtClock(p.hour, p.minute, h12)
}

export function fmtDate(tz: string, ms: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(ms))
}

export type Quality = 'ideal' | 'ok' | 'night'

export interface Windows {
  /** ideal: fully inside working hours. ok: awake but outside work hours. */
  workStart: number
  workEnd: number
  okStart: number
  okEnd: number
}

export function classify(hourFrac: number, w: Windows): Quality {
  if (hourFrac >= w.workStart && hourFrac < w.workEnd) return 'ideal'
  if (hourFrac >= w.okStart && hourFrac < w.okEnd) return 'ok'
  return 'night'
}

export interface Slot {
  ms: number
  /** Per-zone local info, same order as zones */
  cells: { hour: number; minute: number; dayShift: number; q: Quality }[]
  overall: Quality
}

/**
 * Build `count` slots from `startMs`, stepping by `stepMin` minutes,
 * annotated for every zone. Overall quality is the worst across zones.
 */
export function buildSlots(
  zones: string[],
  startMs: number,
  count: number,
  stepMin: number,
  w: Windows,
  baseTz: string,
): Slot[] {
  const baseDay = partsIn(baseTz, startMs)
  const baseDayNum = Date.UTC(baseDay.year, baseDay.month - 1, baseDay.day) / 86400000
  const slots: Slot[] = []
  for (let i = 0; i < count; i++) {
    const ms = startMs + i * stepMin * 60000
    const cells = zones.map((tz) => {
      const p = partsIn(tz, ms)
      const dayNum = Date.UTC(p.year, p.month - 1, p.day) / 86400000
      return {
        hour: p.hour,
        minute: p.minute,
        dayShift: dayNum - baseDayNum,
        q: classify(p.hour + p.minute / 60, w),
      }
    })
    const overall: Quality = cells.some((c) => c.q === 'night')
      ? 'night'
      : cells.some((c) => c.q === 'ok')
        ? 'ok'
        : 'ideal'
    slots.push({ ms, cells, overall })
  }
  return slots
}

export interface Run {
  from: number
  to: number
  q: Quality
}

/** Contiguous runs (slot index ranges, `to` exclusive) of a given overall quality. */
export function runsOf(slots: Slot[], q: 'ideal' | 'ok'): Run[] {
  const runs: Run[] = []
  let start = -1
  const hit = (s: Slot) => (q === 'ideal' ? s.overall === 'ideal' : s.overall !== 'night')
  for (let i = 0; i <= slots.length; i++) {
    const on = i < slots.length && hit(slots[i])
    if (on && start < 0) start = i
    if (!on && start >= 0) {
      runs.push({ from: start, to: i, q })
      start = -1
    }
  }
  return runs
}
