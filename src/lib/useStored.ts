import { useEffect, useState } from 'react'

/** useState that persists to localStorage (safe if storage is unavailable). */
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem('ontime:' + key)
      if (raw !== null) {
        const parsed = JSON.parse(raw)
        const isObj = (x: unknown) => typeof x === 'object' && x !== null && !Array.isArray(x)
        // Merge so newly added settings keep their defaults.
        return isObj(initial) && isObj(parsed) ? ({ ...initial, ...parsed } as T) : (parsed as T)
      }
    } catch {
      /* ignore */
    }
    return initial
  })
  useEffect(() => {
    try {
      localStorage.setItem('ontime:' + key, JSON.stringify(value))
    } catch {
      /* ignore */
    }
  }, [key, value])
  return [value, setValue] as const
}
