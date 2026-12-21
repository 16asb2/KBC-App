import { isPurchaseEntry } from '@/domain/signInBook'
import type { LogEntry } from '@/services/logbook'

// What a change is called in the activity log.
//
// Pure, so the wording — and above all what is left OUT of it — can be tested.
// The log is readable by admins only, but it is kept for good, so it names
// which private details changed and never what they changed to: a phone number
// copied here would outlive the member removing it from their profile.

export type Activity = { action: string; detail: string }

type Fields = Record<string, unknown>

/** Absent, null and '' all mean "nothing there" on a member's record. */
function blank(v: unknown): boolean {
  return v === undefined || v === null || v === ''
}

function same(a: unknown, b: unknown): boolean {
  if (blank(a) && blank(b)) return true
  return JSON.stringify(a) === JSON.stringify(b)
}

function show(v: unknown): string {
  if (blank(v)) return 'none'
  if (v === true) return 'yes'
  if (v === false) return 'no'
  if (Array.isArray(v)) return v.length ? v.join(', ') : 'none'
  const s = String(v)
  return /^\d{4}-\d{2}-\d{2}T/.test(s) ? s.slice(0, 10) : s
}

function changeText(label: string, before: Fields | null, after: unknown, key: string): string {
  return before ? `${label}: ${show(before[key])} → ${show(after)}` : `${label}: ${show(after)}`
}

// ─── Member records ──────────────────────────────────────────────────────────

const ROLE_FIELDS: Record<string, string> = { isAdmin: 'admin', isSupervisor: 'supervisor' }

const PASS_FIELDS: Record<string, string> = {
  membershipAccessPass: 'pass',
  membershipConfirmed: 'pass confirmed',
  membershipStart: 'starts',
  membershipExpiry: 'expires',
  punchPassRemaining: 'punches',
  pendingPunches: 'punches awaiting confirmation',
}

const NAME_FIELDS: Record<string, string> = {
  legalName: 'legal name',
  preferredName: 'preferred name',
}

/** Named, never quoted. */
const PRIVATE_LABELS: Record<string, string> = {
  email: 'email',
  additionalEmails: 'other emails',
  preferredEmail: 'contact email',
  phone: 'phone',
  emergencyContact: 'emergency contact',
  additionalComments: 'notes',
}

const WAIVER_FIELDS: Record<string, string> = {
  waiverMembership: 'membership agreement',
  waiverLiability: 'liability waiver',
}

const LOGGED_PROFILE_FIELDS = new Set([
  ...Object.keys(ROLE_FIELDS),
  ...Object.keys(PASS_FIELDS),
  ...Object.keys(NAME_FIELDS),
  ...Object.keys(PRIVATE_LABELS),
  ...Object.keys(WAIVER_FIELDS),
])

/**
 * Whether a member-record write is worth a row at all. Stamping `lastSignInAt`
 * is not: it accompanies a sign-in, which has a row of its own.
 */
export function isLoggableProfileUpdate(updates: Fields): boolean {
  return Object.keys(updates).some((k) => LOGGED_PROFILE_FIELDS.has(k))
}

/**
 * What a write to a member's record changed, or null if nothing did.
 *
 * `before` is the record as it stood, because the edit forms send every field
 * they show whether or not it was touched. Without it — the read failed — the
 * fields sent are listed as they are.
 */
export function describeProfileUpdate(before: Fields | null, updates: Fields): Activity | null {
  const changed = Object.keys(updates).filter(
    (k) => LOGGED_PROFILE_FIELDS.has(k) && (!before || !same(before[k], updates[k])),
  )
  if (changed.length === 0) return null

  const parts = changed.map((k) => {
    if (k in PRIVATE_LABELS) return PRIVATE_LABELS[k]
    if (k in WAIVER_FIELDS) return WAIVER_FIELDS[k]
    const label = ROLE_FIELDS[k] ?? PASS_FIELDS[k] ?? NAME_FIELDS[k]
    return changeText(label, before, updates[k], k)
  })

  const any = (group: Record<string, string>) => changed.some((k) => k in group)
  const action = any(ROLE_FIELDS)
    ? 'Changed a role'
    : any(PASS_FIELDS)
      ? 'Changed a pass or punches'
      : any(WAIVER_FIELDS)
        ? 'Signed a waiver'
        : 'Edited a profile'
  return { action, detail: parts.join(' · ') }
}

// ─── Sign-in book ────────────────────────────────────────────────────────────

export function describeLogEntry(entry: Omit<LogEntry, 'id'>, actorUid: string): Activity {
  const detail = [
    entry.accessType,
    entry.notes,
    entry.status === 'pending' ? 'awaiting confirmation' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  if (isPurchaseEntry(entry as LogEntry)) return { action: 'Recorded a purchase', detail }
  // The purchase flow writes a voucher as its own row beside the sign-in.
  if (entry.notes?.startsWith('Voucher')) return { action: 'Used a voucher', detail }
  return {
    action: entry.userId === actorUid ? 'Signed in' : 'Signed a member in',
    detail,
  }
}

// ─── Boulders ────────────────────────────────────────────────────────────────

const BOULDER_FIELDS: Record<string, string> = {
  name: 'name',
  number: 'number',
  tapeColor: 'tape',
  setter: 'setter',
  locations: 'walls',
}

const BOULDER_UNQUOTED: Record<string, string> = {
  setterGradeVote: 'setter grade',
  setterBadges: 'badges',
}

function votesOf(d: Fields | null): Fields {
  const v = d?.gradeVotes
  return typeof v === 'object' && v !== null ? (v as Fields) : {}
}

export function describeBoulderUpdate(
  before: Fields | null,
  updates: Fields,
  actorUid: string,
): Activity | null {
  if (Object.keys(updates).length === 1 && 'gradeVotes' in updates) {
    const was = votesOf(before)
    const now = votesOf(updates)
    const own = !before || !same(was[actorUid], now[actorUid])
    if (!own) {
      return Object.keys(was).length > Object.keys(now).length
        ? { action: 'Removed someone’s grade vote', detail: '' }
        : null
    }
    return actorUid in now
      ? { action: 'Voted on a grade', detail: '' }
      : { action: 'Removed their grade vote', detail: '' }
  }
  const parts = Object.keys(updates)
    .filter((k) => k in BOULDER_FIELDS || k in BOULDER_UNQUOTED)
    .filter((k) => !before || !same(before[k], updates[k]))
    .map((k) => BOULDER_UNQUOTED[k] ?? changeText(BOULDER_FIELDS[k], before, updates[k], k))
  return parts.length ? { action: 'Edited a boulder', detail: parts.join(' · ') } : null
}

// ─── Climbs ──────────────────────────────────────────────────────────────────

/**
 * A climb at KBC is named, since every member can read those already. One
 * anywhere else is private to the climber — firestore.rules refuses it to
 * everyone, admins included — so only the fact of it is recorded.
 */
export function describeClimb(climb: Fields | null): string {
  if (climb?.locationId !== 'kbc') return 'outside KBC (private)'
  return [climb.name, climb.type].filter((v) => !blank(v)).join(' · ')
}

// ─── Calendar ────────────────────────────────────────────────────────────────

type CalendarTimes = {
  start: { dateTime?: string; date?: string }
  end: { dateTime?: string; date?: string }
}

/** "Sun, Dec 21, 5:00 PM – 7:00 PM", in the gym's own time zone. */
export function describeEventTimes({ start, end }: CalendarTimes): string {
  if (!start.dateTime || !end.dateTime) return start.date ? `${start.date}, all day` : ''
  const zone = { timeZone: 'America/Toronto' } as const
  const from = new Date(start.dateTime).toLocaleString('en-CA', {
    ...zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  const to = new Date(end.dateTime).toLocaleTimeString('en-CA', {
    ...zone,
    hour: 'numeric',
    minute: '2-digit',
  })
  return `${from} – ${to}`
}
