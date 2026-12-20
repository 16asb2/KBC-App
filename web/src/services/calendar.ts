import { auth } from '@/lib/firebase'
import { eventKind, EVENT_TYPE_FOR_KIND } from '@/domain/calendarEvent'
import { canDeleteEvent, canEditEvent, type CalendarActor } from '@/domain/calendarPermissions'
import {
  defaultTitleFor,
  hasCustomTitle,
  participantsFor,
  planMerge,
  resolveTitle,
  titleAfterRosterChange,
  type Interval,
} from '@/domain/calendarSession'

// Reads go through the same admin-mediated token service mobile/ uses for
// WRITES — a deliberate divergence from mobile@1cdfada/services/calendarService.ts,
// which reads with the signed-in user's own Google OAuth access token
// instead. That works for mobile because Google Sign-In already gives it a
// long-lived, refreshable access token for the calendar.events scope. Doing
// the same on web would mean requesting that scope during signInWithPopup
// and then re-implementing Google Identity Services' separate silent-refresh
// flow, since Firebase Auth's JS SDK only hands you a Google OAuth access
// token once, at sign-in, and never refreshes it. Reusing the admin-mediated
// path avoids all of that — the KBC calendar is shared read-only with any
// Google account, so the admin token can read it exactly as well as a
// member's own token could, with fewer moving parts.
//
// NOTE on which service that actually is: VITE_CLOUD_FUNCTIONS_BASE_URL is
// named after functions/getAdminCalendarToken, but both it and mobile's
// EXPO_PUBLIC_CLOUD_FUNCTIONS_BASE_URL point at the Cloudflare Worker in
// worker/ instead. That Cloud Function has never been deployed (the Cloud
// Functions API isn't enabled on the project) — worker/ is the live one.
// It accepts the Firebase ID token sent below; see worker/src/index.ts.
const CALENDAR_ID = import.meta.env.VITE_GOOGLE_CALENDAR_ID
const CLOUD_FN_BASE = import.meta.env.VITE_CLOUD_FUNCTIONS_BASE_URL
const BASE_URL = 'https://www.googleapis.com/calendar/v3'

export type CalendarParticipant = {
  uid: string
  name: string
  role: string // 'supervisor' | 'admin' | 'member'
}

export type CalendarEvent = {
  id: string
  summary?: string
  description?: string
  start: { dateTime?: string; date?: string; timeZone?: string }
  end: { dateTime?: string; date?: string; timeZone?: string }
  colorId?: string
  extendedProperties?: {
    private?: Record<string, string>
    shared?: Record<string, string>
  }
}

let cachedToken: string | null = null
let cachedExpiresAt = 0

async function getAdminCalendarToken(): Promise<string> {
  const now = Date.now()
  if (cachedToken && now < cachedExpiresAt) return cachedToken

  const user = auth.currentUser
  if (!user) throw new Error('Not authenticated')
  const idToken = await user.getIdToken()

  const res = await fetch(`${CLOUD_FN_BASE}/getAdminCalendarToken`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Admin calendar token error ${res.status}: ${body}`)
  }
  const data = (await res.json()) as { access_token: string; expires_in: number }
  cachedToken = data.access_token
  cachedExpiresAt = now + (data.expires_in - 60) * 1000
  return cachedToken
}

/** List calendar events in a window around now. Matches mobile's ScheduleProvider defaults. */
export async function listUpcomingEvents(days = 60, pastDays = 14): Promise<CalendarEvent[]> {
  const token = await getAdminCalendarToken()
  const timeMin = new Date(Date.now() - pastDays * 24 * 60 * 60 * 1000).toISOString()
  const timeMax = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
  const url =
    `${BASE_URL}/calendars/${encodeURIComponent(CALENDAR_ID)}/events` +
    `?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime`

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Calendar API error ${res.status}: ${body}`)
  }
  const data = await res.json()
  return data.items ?? []
}

// ─── Writes ──────────────────────────────────────────────────────────────────
//
// Ported from mobile@1cdfada/services/calendarService.ts. Every write goes through the
// admin token, so no member needs the KBC calendar shared with them and all
// changes appear under the KBC admin account.
//
// One divergence from mobile: it read individual events with the signed-in
// user's own Google OAuth token and only wrote with the admin one. This app
// never holds a user Calendar token at all (see the note at the top of this
// file), so reads here use the admin token too.
//
// NOTE ON SCOPE: these need the Worker's refresh token to carry
// `calendar.events`. It was narrowed to `calendar.readonly` while the app was
// read-only — under that scope every function below fails with 403
// insufficientPermissions. See worker/scripts/get-admin-token.js.

const TIME_ZONE = 'America/Toronto'

export type CalendarUser = {
  uid: string
  name: string
  isSupervisor: boolean
  /**
   * Already resolved through domain/roles.ts#isAdmin, so the hardcoded
   * super-admin counts here even without `isAdmin: true` on their profile.
   * Build one with hooks/useCalendarUser.ts rather than reading the raw field.
   */
  isAdmin: boolean
}

function roleOf(user: CalendarUser): CalendarParticipant['role'] {
  return user.isAdmin ? 'admin' : user.isSupervisor ? 'supervisor' : 'member'
}

/** Every admin counts as a supervisor — see domain/roles.ts#isPrivileged. */
function isPrivilegedUser(user: CalendarUser): boolean {
  return user.isAdmin || user.isSupervisor
}

function actorOf(user: CalendarUser): CalendarActor {
  return { uid: user.uid, name: user.name, privileged: isPrivilegedUser(user) }
}

// firestore.rules cannot guard Google Calendar, and the Worker hands the same
// token to anyone signed in — so the three guards below are the only checks
// there are. They are still client-side: a determined member could call the
// Calendar API directly with a token the Worker gave them. Moving writes behind
// the Worker is the fix, noted as an open question in DESIGN.md.

function requirePrivileged(user: CalendarUser, action: string): void {
  if (!isPrivilegedUser(user)) {
    throw new Error(`Only supervisors and admins can ${action}.`)
  }
}

/**
 * A special event is something the gym is putting on, not a slot to sign up
 * for, so there is nothing to join or leave.
 */
function requireJoinable(event: CalendarEvent): void {
  if (eventKind(event) === 'special') {
    throw new Error('This is a special event, not a climbing session — there is nothing to join.')
  }
}

/**
 * Supervisors and admins may change anything on the calendar; everyone else may
 * only touch climbing time they added.
 */
function requireCanEdit(event: CalendarEvent, user: CalendarUser, verb: 'change' | 'delete'): void {
  const allowed =
    verb === 'delete' ? canDeleteEvent(event, actorOf(user)) : canEditEvent(event, actorOf(user))
  if (allowed) return
  const what = eventKind(event) === 'special' ? 'special events' : 'sessions'
  throw new Error(
    `Only supervisors and admins can ${verb} ${what}. You can ${verb} the entries you made.`,
  )
}

async function calendarFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAdminCalendarToken()
  return fetch(`${BASE_URL}/calendars/${encodeURIComponent(CALENDAR_ID)}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  })
}

async function calendarJson<T>(path: string, init: RequestInit, what: string): Promise<T> {
  const res = await calendarFetch(path, init)
  if (!res.ok) {
    const body = await res.text()
    if (res.status === 403 && body.includes('insufficientPermissions')) {
      throw new Error(
        `Cannot ${what}: the KBC calendar token is read-only. Re-mint it with the ` +
          `calendar.events scope — see worker/scripts/get-admin-token.js.`,
      )
    }
    throw new Error(`Failed to ${what} (${res.status}): ${body}`)
  }
  return (await res.json()) as T
}

export async function getEvent(eventId: string): Promise<CalendarEvent> {
  return calendarJson<CalendarEvent>(`/events/${eventId}`, {}, 'load that event')
}

async function listEventsInRange(timeMin: string, timeMax: string): Promise<CalendarEvent[]> {
  const q =
    `?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}` +
    `&singleEvents=true&orderBy=startTime`
  const data = await calendarJson<{ items?: CalendarEvent[] }>(`/events${q}`, {}, 'load events')
  return data.items ?? []
}

/** The private properties an event carries, copied so they can be extended. */
function privateOf(event: CalendarEvent): Record<string, string> {
  return { ...(event.extendedProperties?.private ?? {}) }
}

/**
 * Replace an event's roster, and its title with it unless the title was
 * written by hand. Only leaving uses it now: joining adds an entry of your own
 * instead of a name on someone else's, but sessions from before that still
 * carry rosters, and the people on them still need a way off.
 */
async function patchParticipants(
  event: CalendarEvent,
  participants: CalendarParticipant[],
): Promise<void> {
  const kind = eventKind(event)
  await calendarJson(
    `/events/${event.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        summary: titleAfterRosterChange(event, kind, participants),
        extendedProperties: {
          private: {
            ...privateOf(event),
            type: EVENT_TYPE_FOR_KIND[kind],
            participants: JSON.stringify(participants),
          },
        },
      }),
    },
    'update that session',
  )
}

async function deleteEventRaw(eventId: string): Promise<void> {
  const res = await calendarFetch(`/events/${eventId}`, { method: 'DELETE' })
  // 410 means it was already gone, which is the outcome we wanted anyway.
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Failed to delete event (${res.status}): ${await res.text()}`)
  }
}

function timedInterval(e: CalendarEvent): Interval | null {
  if (!e.start.dateTime || !e.end.dateTime) return null
  return { start: new Date(e.start.dateTime), end: new Date(e.end.dateTime) }
}

function participantOf(user: CalendarUser): CalendarParticipant {
  return { uid: user.uid, name: user.name, role: roleOf(user) }
}

/**
 * What a create or an edit left on the calendar: the entry, and the ids of any
 * of its owner's entries it absorbed. Callers drop those from the schedule
 * cache, which would otherwise show them again for a few seconds.
 */
export type EntryWrite = { event: CalendarEvent; removed: string[] }

const DAY_MS = 24 * 60 * 60 * 1000

/** An entry with one person on it at most — the only kind that merges. */
function isSoloEntry(e: CalendarEvent): boolean {
  return participantsFor(e).length <= 1
}

/**
 * Fold the owner's touching entries of the same kind into `entry`.
 *
 * Only entries the app wrote take part, since `createdByUserId` is how one
 * person's entries are told apart; and only solo ones, so a session from before
 * entries were per person, with several names on it, is never swallowed.
 *
 * Best-effort, like the request trimming it replaces: the entry itself is
 * already saved, so a failure leaves two blocks side by side and loses nothing.
 */
async function mergeWithNeighbours(entry: CalendarEvent): Promise<EntryWrite> {
  const none = { event: entry, removed: [] }
  const kind = eventKind(entry)
  const owner = entry.extendedProperties?.private?.createdByUserId
  const target = timedInterval(entry)
  if (kind === 'special' || !owner || !target || !isSoloEntry(entry)) return none
  try {
    const around = await listEventsInRange(
      new Date(target.start.getTime() - DAY_MS).toISOString(),
      new Date(target.end.getTime() + DAY_MS).toISOString(),
    )
    const mine = around.filter(
      (e) =>
        e.id !== entry.id &&
        eventKind(e) === kind &&
        e.extendedProperties?.private?.createdByUserId === owner &&
        isSoloEntry(e),
    )
    const plan = planMerge(
      target,
      mine.flatMap((e) => {
        const interval = timedInterval(e)
        return interval ? [{ id: e.id, interval }] : []
      }),
    )
    if (plan.absorbed.length === 0) return none

    const absorbed = mine.filter((e) => plan.absorbed.includes(e.id))
    const description = entry.description || absorbed.find((e) => e.description)?.description
    // The kept piece may be an old request, still titled "Brooke (requested)"
    // and typed as one: the merged entry is climbing time, named as such,
    // unless its title was written by hand.
    const participants = participantsFor(entry)
    const summary = hasCustomTitle(entry) ? entry.summary : defaultTitleFor(kind, participants)
    const merged = await calendarJson<CalendarEvent>(
      `/events/${entry.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          ...timesPatch(plan.interval.start.toISOString(), plan.interval.end.toISOString(), false),
          ...(description && !entry.description ? { description } : {}),
          ...(summary ? { summary } : {}),
          extendedProperties: {
            private: {
              ...privateOf(entry),
              type: EVENT_TYPE_FOR_KIND[kind],
              participants: JSON.stringify(participants),
            },
          },
        }),
      },
      'merge your entries',
    )
    for (const e of absorbed) await deleteEventRaw(e.id)
    return { event: merged, removed: plan.absorbed }
  } catch (e) {
    console.warn('[Calendar] Could not merge the entry with its neighbours:', e)
    return none
  }
}

/** A new one-person entry: a supervised session, or someone's climbing time. */
async function createEntry(
  kind: 'session' | 'climber',
  data: { start: string; end: string; description?: string; summary?: string },
  user: CalendarUser,
): Promise<EntryWrite> {
  if (!(new Date(data.end) > new Date(data.start))) {
    throw new Error('The end time has to be after the start time.')
  }
  const me = participantOf(user)
  const title = resolveTitle(data.summary, kind, [me])
  const created = await calendarJson<CalendarEvent>(
    '/events',
    {
      method: 'POST',
      body: JSON.stringify({
        summary: title.summary,
        ...(data.description ? { description: data.description } : {}),
        start: { dateTime: data.start, timeZone: TIME_ZONE },
        end: { dateTime: data.end, timeZone: TIME_ZONE },
        extendedProperties: {
          private: {
            type: EVENT_TYPE_FOR_KIND[kind],
            createdByRole: me.role,
            createdByUserId: user.uid,
            participants: JSON.stringify([me]),
            customTitle: title.custom ? 'true' : 'false',
          },
        },
      }),
    },
    kind === 'session' ? 'open that session' : 'add your climbing time',
  )
  return mergeWithNeighbours(created)
}

/**
 * Open a supervised climbing session.
 *
 * `summary` is the title as typed; blank or the generated one means "name it
 * after me". Joining someone else's session at any hours comes here too, for a
 * supervisor: it adds their own session rather than their name to that one.
 */
export async function createSupervisorSession(
  data: { start: string; end: string; description?: string; summary?: string },
  user: CalendarUser,
): Promise<EntryWrite> {
  requirePrivileged(user, 'open a climbing session')
  return createEntry('session', data, user)
}

/**
 * Put yourself on the calendar to climb — what everyone who is not a
 * supervisor adds, and what joining a session adds for them. It does not open
 * the gym: only a supervised session does.
 */
export async function createClimbingTime(
  data: { start: string; end: string; summary?: string },
  user: CalendarUser,
): Promise<EntryWrite> {
  return createEntry('climber', data, user)
}

/** Take yourself off a session's roster — only sessions from before entries were per person have one. */
export async function leaveSession(eventId: string, user: CalendarUser): Promise<void> {
  const existing = await getEvent(eventId)
  requireJoinable(existing)
  const participants = participantsFor(existing)
  if (participants.length === 0) {
    throw new Error('Cannot leave this session — its participant list is unavailable.')
  }

  const name = user.name.toLowerCase()
  const remaining = participants.filter((p) => p.uid !== user.uid && p.name.toLowerCase() !== name)
  if (remaining.length === participants.length) return // wasn't on it
  if (remaining.length === 0) {
    throw new Error('You are the only person on this session — delete it instead of leaving.')
  }
  await patchParticipants(existing, remaining)
}

/**
 * The `start`/`end` pair for a PATCH, with the shape being replaced explicitly
 * nulled.
 *
 * Google merges a patched `start` into the stored one rather than swapping it
 * out, so leaving the counterpart alone means a timed event retitled all-day
 * keeps its old `dateTime` alongside the new `date` and the API rejects the
 * whole request. Sending `null` for the field that no longer applies clears it.
 */
function timesPatch(start: string, end: string, allDay: boolean) {
  return allDay
    ? { start: { date: start, dateTime: null }, end: { date: end, dateTime: null } }
    : {
        start: { dateTime: start, timeZone: TIME_ZONE, date: null },
        end: { dateTime: end, timeZone: TIME_ZONE, date: null },
      }
}

/**
 * Change an event's time, title or notes.
 *
 * Covers every kind — the two used to have only the session path, so editing a
 * special event rewrote it as a timed event and silently dropped an all-day one
 * onto midnight.
 *
 * The kind and roster are written down before the title changes, for events
 * that only had their title to say what they were: renaming "Artur (super)"
 * would otherwise turn a session into a special event, and drop Artur from it.
 */
export async function updateEvent(
  event: CalendarEvent,
  data: { start: string; end: string; description?: string; summary?: string; allDay?: boolean },
  user: CalendarUser,
): Promise<EntryWrite> {
  requireCanEdit(event, user, 'change')
  const kind = eventKind(event)
  const props: Record<string, string> = { ...privateOf(event), type: EVENT_TYPE_FOR_KIND[kind] }
  let summary = data.summary
  if (kind !== 'special') {
    const participants = participantsFor(event)
    if (!props.participants && participants.length > 0) {
      props.participants = JSON.stringify(participants)
    }
    if (data.summary !== undefined) {
      const title = resolveTitle(data.summary, kind, participants)
      summary = title.summary
      props.customTitle = title.custom ? 'true' : 'false'
    }
  }
  const updated = await calendarJson<CalendarEvent>(
    `/events/${event.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        ...timesPatch(data.start, data.end, data.allDay ?? false),
        ...(summary !== undefined ? { summary } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        extendedProperties: { private: props },
      }),
    },
    'change that event',
  )
  // Moved next to another of the same person's entries, it becomes one with it.
  return mergeWithNeighbours(updated)
}

/**
 * Remove an event from the Google Calendar for good.
 *
 * Callers should also drop the id from the ScheduleContext cache: Google's list
 * endpoint is eventually consistent and will happily hand back an event it has
 * already deleted for a few seconds afterwards, which is what made a deleted
 * session reappear on the next refresh.
 */
export async function deleteEvent(event: CalendarEvent, user: CalendarUser): Promise<void> {
  requireCanEdit(event, user, 'delete')
  await deleteEventRaw(event.id)
}

/** A named event — Ladies Night, a competition, a closure — rather than a session. */
export async function createSpecialEvent(
  data: { summary: string; start: string; end: string; allDay?: boolean; description?: string },
  user: CalendarUser,
): Promise<CalendarEvent> {
  requirePrivileged(user, 'create a special event')
  const times = data.allDay
    ? { start: { date: data.start }, end: { date: data.end } }
    : {
        start: { dateTime: data.start, timeZone: TIME_ZONE },
        end: { dateTime: data.end, timeZone: TIME_ZONE },
      }
  return calendarJson<CalendarEvent>(
    '/events',
    {
      method: 'POST',
      body: JSON.stringify({
        summary: data.summary,
        ...(data.description ? { description: data.description } : {}),
        ...times,
        extendedProperties: {
          private: {
            createdByRole: roleOf(user),
            createdByUserId: user.uid,
            type: 'specialEvent',
          },
        },
      }),
    },
    'create that event',
  )
}
