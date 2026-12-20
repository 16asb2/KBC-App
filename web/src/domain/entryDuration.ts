// How long a new calendar entry runs unless its author says otherwise: two
// hours to start with, then whatever they last chose.
//
// Kept per device in localStorage rather than on the member's record. It is a
// convenience, not data anyone else needs, and `users/{uid}` is readable by
// every member — see DESIGN.md. Keyed by uid so a shared desk tablet does not
// hand one member's habit to the next.

export const DEFAULT_DURATION_MINUTES = 120
/** The duration picker's step, and the shortest entry it offers. */
export const DURATION_STEP_MINUTES = 15
export const MAX_DURATION_MINUTES = 12 * 60

const keyFor = (uid: string) => `kbc.entryDurationMinutes.${uid}`

/** The slice of Storage used here, so tests can hand in their own. */
export type DurationStore = Pick<Storage, 'getItem' | 'setItem'>

function browserStore(): DurationStore | undefined {
  return typeof localStorage === 'undefined' ? undefined : localStorage
}

/**
 * A duration the picker can show: rounded to its 15-minute step and held
 * between one step and twelve hours. Null for anything that is not a positive
 * number of minutes.
 */
export function normaliseDuration(minutes: number): number | null {
  if (!Number.isFinite(minutes) || minutes <= 0) return null
  const stepped = Math.round(minutes / DURATION_STEP_MINUTES) * DURATION_STEP_MINUTES
  return Math.min(MAX_DURATION_MINUTES, Math.max(DURATION_STEP_MINUTES, stepped))
}

export function readLastDuration(uid: string, store = browserStore()): number {
  try {
    const raw = store?.getItem(keyFor(uid))
    const stored = raw ? normaliseDuration(Number(raw)) : null
    return stored ?? DEFAULT_DURATION_MINUTES
  } catch {
    // Storage can be blocked (private browsing, a locked-down profile).
    return DEFAULT_DURATION_MINUTES
  }
}

export function rememberDuration(uid: string, minutes: number, store = browserStore()): void {
  const value = normaliseDuration(minutes)
  if (value === null) return
  try {
    store?.setItem(keyFor(uid), String(value))
  } catch {
    // Not remembering it is fine; the next entry just starts from the default.
  }
}

/** "2 h", "45 min", "1 h 30 min". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
