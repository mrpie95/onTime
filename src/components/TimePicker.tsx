import { useEffect, useRef, useState } from 'react'

const pad = (n: number) => String(n).padStart(2, '0')
const norm = (m: number) => ((Math.round(m) % 1440) + 1440) % 1440

/** Parse loose typed times: "9", "930", "9:30", "9.30", "9:30pm", "930p". */
export function parseLoose(text: string): number | null {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?(a|p|am|pm)?$/.exec(text.trim().toLowerCase().replace(/\s+/g, ''))
  if (!m) return null
  let h = Number(m[1])
  const mi = m[2] ? Number(m[2]) : 0
  if (mi > 59) return null
  if (m[3]) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (m[3][0] === 'p' ? 12 : 0)
  }
  if (h > 23) return null
  return h * 60 + mi
}

export function fmtPick(min: number, h12: boolean): string {
  const m = norm(min)
  const h = Math.floor(m / 60)
  const mi = m % 60
  if (!h12) return `${pad(h)}:${pad(mi)}`
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(mi)} ${h >= 12 ? 'PM' : 'AM'}`
}

interface Props {
  /** minutes from midnight (values outside 0–1439 wrap) */
  value: number
  onChange: (min: number) => void
  h12?: boolean
  /** arrow-key step in minutes */
  step?: number
  label?: string
}

export default function TimePicker({ value, onChange, h12 = false, step = 5, label }: Props) {
  const m = norm(value)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  function commit() {
    if (draft !== null) {
      const parsed = parseLoose(draft)
      if (parsed !== null) onChange(parsed)
      setDraft(null)
    }
  }

  const hour = Math.floor(m / 60)
  const minute = m % 60
  const nudge = (d: number) => onChange(norm(m + d))

  return (
    <div className="tp" ref={root}>
      <div className="tp-box">
        <input
          className="tp-input"
          aria-label={label}
          inputMode="numeric"
          value={draft ?? fmtPick(m, h12)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit()
              setOpen(false)
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              setDraft(null)
              nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 60 : step))
            } else if (e.key === 'Escape') {
              setDraft(null)
            }
          }}
        />
        <button
          type="button"
          className="tp-toggle"
          aria-label="Open time picker"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          🕑
        </button>
      </div>
      {open && (
        <div className="tp-pop" role="dialog" aria-label="Pick a time">
          <div className="tp-title">Hour</div>
          <div className="tp-grid hours">
            {Array.from({ length: 24 }, (_, h) => (
              <button
                type="button"
                key={h}
                className={h === hour ? 'on' : ''}
                onClick={() => onChange(h * 60 + minute)}
              >
                {h12 ? `${h % 12 === 0 ? 12 : h % 12}${h >= 12 ? 'p' : 'a'}` : pad(h)}
              </button>
            ))}
          </div>
          <div className="tp-title">Minute</div>
          <div className="tp-grid mins">
            {Array.from({ length: 12 }, (_, i) => i * 5).map((mm) => (
              <button
                type="button"
                key={mm}
                className={mm === minute ? 'on' : ''}
                onClick={() => onChange(hour * 60 + mm)}
              >
                :{pad(mm)}
              </button>
            ))}
          </div>
          <div className="tp-nudge">
            {[-15, -5, -1, 1, 5, 15].map((d) => (
              <button type="button" key={d} onClick={() => nudge(d)}>
                {d > 0 ? '+' : '−'}
                {Math.abs(d)}m
              </button>
            ))}
          </div>
          <div className="tp-foot">
            <span className="muted">Type “930”, “9:30pm”… or use ↑↓ keys</span>
            <button type="button" className="primary" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
