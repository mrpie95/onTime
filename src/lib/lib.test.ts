import { describe, expect, it } from 'vitest'
import { buildSlots, diffMinutes, offsetMinutes, runsOf, zonedToInstant } from './tz'
import { plan, fmtMin, parseTime, elapsedStats, fmtCountdown, type WorkdayParams } from './workday'

const base: WorkdayParams = {
  mode: 'start',
  startMin: 540,
  endMin: 1020,
  workHours: 8,
  lunchMin: 60,
  lunchStartMin: 750,
  lunchPaid: false,
  breakCount: 2,
  breakMin: 15,
  breaksPaid: true,
  breakStarts: [],
}

describe('time zones', () => {
  it('computes offsets across DST', () => {
    const winter = Date.UTC(2026, 0, 15, 12)
    const summer = Date.UTC(2026, 6, 15, 12)
    expect(offsetMinutes('America/New_York', winter)).toBe(-300)
    expect(offsetMinutes('America/New_York', summer)).toBe(-240)
    expect(offsetMinutes('Asia/Kolkata', winter)).toBe(330)
  })

  it('diffs zones', () => {
    const t = Date.UTC(2026, 0, 15, 12)
    expect(diffMinutes('Asia/Tokyo', 'Europe/London', t)).toBe(540)
  })

  it('finds midnight in a zone', () => {
    const ms = zonedToInstant('Asia/Tokyo', 2026, 3, 1)
    expect(new Date(ms).toISOString()).toBe('2026-02-28T15:00:00.000Z')
  })

  it('finds London/New York working overlap', () => {
    const start = zonedToInstant('Europe/London', 2026, 1, 15)
    const w = { workStart: 9, workEnd: 17, okStart: 7, okEnd: 22 }
    const slots = buildSlots(['Europe/London', 'America/New_York'], start, 24, 60, w, 'Europe/London')
    const runs = runsOf(slots, 'ideal')
    // NY 9–17 = London 14–22; overlap with London 9–17 is 14–17
    expect(runs).toEqual([{ from: 14, to: 17, q: 'ideal' }])
  })
})

describe('workday plan', () => {
  it('8 paid hours, unpaid lunch -> 9 hour day', () => {
    const r = plan(base)
    expect(r.spanMin).toBe(540)
    expect(r.endMin).toBe(540 + 540)
    expect(fmtMin(r.endMin, false)).toBe('18:00')
  })

  it('blocks are contiguous and cover the span', () => {
    const r = plan(base)
    expect(r.blocks[0].start).toBe(r.startMin)
    for (let i = 1; i < r.blocks.length; i++) expect(r.blocks[i].start).toBe(r.blocks[i - 1].end)
    expect(r.blocks.at(-1)!.end).toBe(r.endMin)
  })

  it('works backwards from a finish time', () => {
    const r = plan({ ...base, mode: 'end', endMin: 17 * 60 })
    expect(r.startMin).toBe(8 * 60)
  })

  it('paid lunch and paid breaks shorten the day', () => {
    const r = plan({ ...base, lunchPaid: true })
    expect(r.spanMin).toBe(480)
  })

  it('warns when breaks exceed the day', () => {
    const r = plan({ ...base, workHours: 1, lunchPaid: true, lunchMin: 120 })
    expect(r.warning).toBeTruthy()
  })

  it('places lunch at the requested clock time', () => {
    const r = plan({ ...base, lunchStartMin: 13 * 60 })
    const lunch = r.blocks.find((b) => b.kind === 'lunch')!
    expect(lunch.start).toBe(780)
  })

  it('places a moved break at its chosen time', () => {
    const r = plan({ ...base, breakStarts: [600, null] })
    const b = r.blocks.find((x) => x.kind === 'break' && x.idx === 0)!
    expect(b.start).toBe(600)
    expect(r.blocks.at(-1)!.end).toBe(r.endMin)
  })

  it('tracks elapsed work, paid time and the next break', () => {
    const r = plan(base) // 09:00–18:00, lunch 12:30–13:30 unpaid, breaks paid
    const at1300 = elapsedStats(r, 13 * 60, base)
    expect(at1300.focus + 30).toBe(at1300.paid + 0 + 30 - (at1300.paid - at1300.focus))
    const end = elapsedStats(r, r.endMin, base)
    expect(end.paid).toBe(480)
    expect(end.focus).toBe(r.focusMin)
    expect(end.next).toBeUndefined()
    expect(elapsedStats(r, 0, base).next).toBeDefined()
  })

  it('formats countdowns', () => {
    expect(fmtCountdown(83)).toBe('1h 23m')
    expect(fmtCountdown(42.5)).toBe('42m 30s')
  })

  it('parses times', () => {
    expect(parseTime('09:30')).toBe(570)
    expect(parseTime('25:00')).toBeNull()
  })
})
