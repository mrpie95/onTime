import type { Windows } from './tz'

export interface ProfileLabels {
  /** Legend text for the "ideal" band. */
  ideal: string
  /** Legend text for the "ok" band. */
  ok: string
  /** Title of the settings fields. */
  idealField: string
  okField: string
  /** Text used in the empty-state hints. */
  idealNoun: string
}

export interface TzProfile {
  id: string
  name: string
  win: Windows
  /** Zone list, home first. null = leave the current zones untouched (built-ins). */
  zones: string[] | null
  labels: ProfileLabels
}

export interface TzProfileStore {
  /** User-saved profiles (built-ins live in code). */
  profiles: TzProfile[]
  activeId: string | null
}

export const WORK_LABELS: ProfileLabels = {
  ideal: 'Working hours',
  ok: 'Awake, outside work',
  idealField: 'Working hours',
  okField: 'Still OK (awake)',
  idealNoun: 'working hours',
}

export const SOCIAL_LABELS: ProfileLabels = {
  ideal: 'Good for a call',
  ok: 'Awake, not ideal',
  idealField: 'Good for a call',
  okField: 'Still OK (awake)',
  idealNoun: 'call hours',
}

export const DEFAULT_WINDOWS: Windows = { workStart: 9, workEnd: 17, okStart: 7, okEnd: 22 }

export const BUILTIN_PROFILES: TzProfile[] = [
  { id: 'builtin-work', name: 'Work day', win: DEFAULT_WINDOWS, zones: null, labels: WORK_LABELS },
  {
    id: 'builtin-out-of-hours',
    name: 'Out of hours',
    win: { workStart: 18, workEnd: 21.5, okStart: 8, okEnd: 22.5 },
    zones: null,
    labels: SOCIAL_LABELS,
  },
]

export const DEFAULT_PROFILE_STORE: TzProfileStore = { profiles: [], activeId: 'builtin-work' }

export const isBuiltin = (id: string | null | undefined) => !!id && BUILTIN_PROFILES.some((p) => p.id === id)

export function allProfiles(store: TzProfileStore): TzProfile[] {
  return [...BUILTIN_PROFILES, ...(Array.isArray(store.profiles) ? store.profiles : [])]
}

export function findProfile(store: TzProfileStore, id: string | null): TzProfile | undefined {
  return id ? allProfiles(store).find((p) => p.id === id) : undefined
}

/** Fill in anything missing (e.g. data saved by an older version). */
export function normalizeWindows(w: Partial<Windows> | null | undefined): Windows {
  return { ...DEFAULT_WINDOWS, ...(w ?? {}) }
}

export function sameWindows(a: Windows, b: Windows): boolean {
  return a.workStart === b.workStart && a.workEnd === b.workEnd && a.okStart === b.okStart && a.okEnd === b.okEnd
}

/** Has the live state drifted from the profile? Built-ins don't own zones. */
export function isModified(profile: TzProfile | undefined, win: Windows, zones: string[]): boolean {
  if (!profile) return false
  if (!sameWindows(profile.win, normalizeWindows(win))) return true
  return !!profile.zones && JSON.stringify(profile.zones) !== JSON.stringify(zones)
}

/** Profile labels with a safe fallback for unknown/legacy data. */
export function labelsOf(profile: TzProfile | undefined): ProfileLabels {
  return { ...WORK_LABELS, ...(profile?.labels ?? {}) }
}

export function makeProfile(id: string, name: string, win: Windows, zones: string[], labels: ProfileLabels): TzProfile {
  return { id, name: name.trim(), win: { ...win }, zones: [...zones], labels }
}

/** Saving changes: custom profiles are updated in place; built-ins are never touched. */
export function updateProfile(store: TzProfileStore, id: string, win: Windows, zones: string[]): TzProfileStore {
  if (isBuiltin(id)) return store
  return {
    ...store,
    profiles: store.profiles.map((p) => (p.id === id ? { ...p, win: { ...win }, zones: [...zones] } : p)),
  }
}

export function deleteProfile(store: TzProfileStore, id: string): TzProfileStore {
  if (isBuiltin(id)) return store
  return { profiles: store.profiles.filter((p) => p.id !== id), activeId: store.activeId === id ? null : store.activeId }
}
