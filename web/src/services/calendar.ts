import { auth } from '@/lib/firebase'
import { eventKind, EVENT_TYPE_FOR_KIND, type EventKind } from '@/domain/calendarEvent'
import { canDeleteEvent, canEditEvent, type CalendarActor } from '@/domain/calendarPermissions'
import {
  classifyOverlap,
  defaultTitleFor,
  hasCustomTitle,
  hasSupervisor,
  participantsFor,
  planFulfil,
  planJoin,
  resolveTitle,
  subtractIntervals,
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
 * Only a climb session has a roster to be on. A special event is something the
 * gym is putting on, not a slot to sign up for, so there is nothing to join.
 */
function requireJoinable(event: CalendarEvent): void {
  if (eventKind(event) === 'special') {
    throw new Error('This is a special event, not a climbing session — there is nothing to join.')
  }
}

/**
 * Supervisors and admins may change anything on the calendar; everyone else may
 * only touch an entry they made — a request or a climber entry.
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
 * written by hand.
 *
 * Stamps the kind too. An event typed into Google Calendar has no `type`, and
 * is classified by its title; once the app has touched it, the title may stop
 * saying what it is, so the kind it had is written down first.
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

async function patchEventTimes(eventId: string, start: string, end: string, tz: string) {
  await calendarJson(
    `/events/${eventId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        start: { dateTime: start, timeZone: tz },
        end: { dateTime: end, timeZone: tz },
      }),
    },
    'adjust that request',
  )
}

async function deleteEventRaw(eventId: string): Promise<void> {
  const res = await calendarFetch(`/events/${eventId}`, { method: 'DELETE' })
  // 410 means it was already gone, which is the outcome we wanted anyway.
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Failed to delete event (${res.status}): ${await res.text()}`)
  }
}

/**
 * A copy of a request at other hours — title, roster and owner included.
 *
 * Calendar has no split, so cutting a request in two is a trim plus one of
 * these. It used to rebuild the copy from the title alone, which lost who made
 * the request (so they could no longer edit it) and any title they had chosen.
 */
async function cloneRequestAt(req: CalendarEvent, start: string, end: string, tz: string) {
  await calendarJson(
    '/events',
    {
      method: 'POST',
      body: JSON.stringify({
        summary: req.summary,
        start: { dateTime: start, timeZone: tz },
        end: { dateTime: end, timeZone: tz },
        extendedProperties: { private: { ...privateOf(req), type: 'request' } },
      }),
    },
    'create that request',
  )
}

function timedInterval(e: CalendarEvent): Interval | null {
  if (!e.start.dateTime || !e.end.dateTime) return null
  return { start: new Date(e.start.dateTime), end: new Date(e.end.dateTime) }
}

/** The hours supervisors cover among these events. */
function supervisedCoverage(events: CalendarEvent[]): Interval[] {
  return events
    .filter((e) => eventKind(e) === 'session' && hasSupervisor(participantsFor(e)))
    .map(timedInterval)
    .filter((iv): iv is Interval => iv !== null)
}

async function coverageAround(span: Interval): Promise<Interval[]> {
  return supervisedCoverage(
    await listEventsInRange(span.start.toISOString(), span.end.toISOString()),
  )
}

/**
 * Trim or drop member requests that a new supervisor slot now covers.
 *
 * Best-effort: the slot itself already exists by the time this runs, so a
 * failure here leaves a redundant request on the calendar rather than losing
 * the session. `except` names a request the caller is handling itself — the
 * one being fulfilled.
 */
async function reconcileRequestsWithSlot(
  slotStart: Date,
  slotEnd: Date,
  tz: string,
  except: string[] = [],
): Promise<void> {
  const buffer = 60 * 60 * 1000
  const events = await listEventsInRange(
    new Date(slotStart.getTime() - buffer).toISOString(),
    new Date(slotEnd.getTime() + buffer).toISOString(),
  )
  const requests = events.filter(
    (e) =>
      eventKind(e) === 'request' && !except.includes(e.id) && e.start.dateTime && e.end.dateTime,
  )

  for (const req of requests) {
    const reqStart = new Date(req.start.dateTime!)
    const reqEnd = new Date(req.end.dateTime!)
    const kind = classifyOverlap(
      { start: reqStart, end: reqEnd },
      { start: slotStart, end: slotEnd },
    )
    if (kind === 'none') continue

    const reqTz = req.start.timeZone ?? tz

    if (kind === 'contained') {
      await deleteEventRaw(req.id)
    } else if (kind === 'spans') {
      // The slot splits the request in two: keep the first half in place and
      // copy the second.
      await patchEventTimes(req.id, req.start.dateTime!, slotStart.toISOString(), reqTz)
      await cloneRequestAt(req, slotEnd.toISOString(), req.end.dateTime!, reqTz)
    } else if (kind === 'trim-end') {
      await patchEventTimes(req.id, req.start.dateTime!, slotStart.toISOString(), reqTz)
    } else {
      await patchEventTimes(req.id, slotEnd.toISOString(), req.end.dateTime!, reqTz)
    }
  }
}

function participantOf(user: CalendarUser): CalendarParticipant {
  return { uid: user.uid, name: user.name, role: roleOf(user) }
}

/** The private properties of a new entry the app writes. */
function newEntryProps(
  kind: EventKind,
  owner: { uid: string; role: string },
  participants: CalendarParticipant[],
  customTitle: boolean,
): Record<string, string> {
  return {
    type: EVENT_TYPE_FOR_KIND[kind],
    createdByRole: owner.role,
    createdByUserId: owner.uid,
    participants: JSON.stringify(participants),
    customTitle: customTitle ? 'true' : 'false',
  }
}

/**
 * Open a supervised climbing session.
 *
 * `summary` is the title as typed; blank or the generated one means "use the
 * roster". `except` is passed through to request reconciliation.
 */
export async function createSupervisorSession(
  data: { start: string; end: string; description?: string; summary?: string },
  user: CalendarUser,
  options: { except?: string[] } = {},
): Promise<CalendarEvent> {
  requirePrivileged(user, 'open a climbing session')
  const participant = participantOf(user)
  const title = resolveTitle(data.summary, 'session', [participant])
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
          private: newEntryProps(
            'session',
            { uid: user.uid, role: participant.role },
            [participant],
            title.custom,
          ),
        },
      }),
    },
    'open that session',
  )

  try {
    await reconcileRequestsWithSlot(
      new Date(data.start),
      new Date(data.end),
      TIME_ZONE,
      options.except,
    )
  } catch (e) {
    console.warn('[Calendar] Could not reconcile requests against the new slot:', e)
  }
  return created
}

/** One request per interval, all with the same roster and title. */
async function createRequests(
  intervals: Interval[],
  user: CalendarUser,
  summary: string | undefined,
): Promise<CalendarEvent[]> {
  const participant = participantOf(user)
  const title = resolveTitle(summary, 'request', [participant])
  const created: CalendarEvent[] = []
  for (const gap of intervals) {
    created.push(
      await calendarJson<CalendarEvent>(
        '/events',
        {
          method: 'POST',
          body: JSON.stringify({
            summary: title.summary,
            start: { dateTime: gap.start.toISOString(), timeZone: TIME_ZONE },
            end: { dateTime: gap.end.toISOString(), timeZone: TIME_ZONE },
            extendedProperties: {
              private: newEntryProps(
                'request',
                { uid: user.uid, role: participant.role },
                [participant],
                title.custom,
              ),
            },
          }),
        },
        'send that request',
      ),
    )
  }
  return created
}

/**
 * A climber entry per interval: someone's own stretch inside supervised time.
 *
 * `owner` is who may edit it afterwards — the member it belongs to, even when
 * a supervisor's fulfilment is what created it.
 */
async function createClimberEntries(
  intervals: Interval[],
  participants: CalendarParticipant[],
  owner: { uid: string; role: string },
  title: { summary: string; custom: boolean },
): Promise<void> {
  for (const iv of intervals) {
    await calendarJson(
      '/events',
      {
        method: 'POST',
        body: JSON.stringify({
          summary: title.summary,
          start: { dateTime: iv.start.toISOString(), timeZone: TIME_ZONE },
          end: { dateTime: iv.end.toISOString(), timeZone: TIME_ZONE },
          extendedProperties: {
            private: newEntryProps('climber', owner, participants, title.custom),
          },
        }),
      },
      'add your climbing time',
    )
  }
}

/**
 * Ask for a session at a time no supervisor has covered.
 *
 * Any part already covered is dropped, so asking for 4–8pm when a supervisor
 * has 5–6pm creates two requests either side rather than one overlapping block.
 * Throws if the whole span is already covered — there is nothing to ask for.
 */
export async function createSessionRequest(
  data: { start: string; end: string; summary?: string },
  user: CalendarUser,
): Promise<CalendarEvent[]> {
  const start = new Date(data.start)
  const end = new Date(data.end)
  const gaps = subtractIntervals(start, end, await coverageAround({ start, end }))
  if (gaps.length === 0) {
    throw new Error('A supervisor already covers that whole time — join their session instead.')
  }
  return createRequests(gaps, user, data.summary)
}

/**
 * Add yourself to an existing session. Idempotent, and open to every member —
 * joining is the one calendar write that needs no supervisor status.
 */
export async function joinSession(eventId: string, user: CalendarUser): Promise<void> {
  const existing = await getEvent(eventId)
  requireJoinable(existing)
  const participants = participantsFor(existing)

  // Match on name as well as uid: legacy events carry synthetic uids, so the
  // name is the only way to recognise someone already listed on one.
  const name = user.name.toLowerCase()
  if (participants.some((p) => p.uid === user.uid || p.name.toLowerCase() === name)) return

  await patchParticipants(existing, [...participants, participantOf(user)])
}

/**
 * Join a session or request for the hours you choose.
 *
 * At the entry's own hours this is joinSession. At others it leaves the entry
 * alone and adds your own beside it: a supervised session if you are a
 * supervisor, otherwise climber entries for the stretches a supervisor covers
 * and requests for the rest. See domain/calendarSession.ts#planJoin.
 */
export async function joinSessionAt(
  eventId: string,
  data: { start: string; end: string; summary?: string },
  user: CalendarUser,
): Promise<void> {
  const existing = await getEvent(eventId)
  requireJoinable(existing)
  const entry = timedInterval(existing)
  const chosen = { start: new Date(data.start), end: new Date(data.end) }
  if (!(chosen.end > chosen.start)) throw new Error('The end time has to be after the start time.')
  if (!entry) return joinSession(eventId, user)

  const plan = planJoin(entry, chosen, isPrivilegedUser(user), await coverageAround(chosen))
  if (plan.kind === 'roster') return joinSession(eventId, user)
  if (plan.kind === 'newSession') {
    await createSupervisorSession({ start: data.start, end: data.end, summary: data.summary }, user)
    return
  }

  const me = participantOf(user)
  if (plan.climber.length > 0) {
    await createClimberEntries(
      plan.climber,
      [me],
      { uid: user.uid, role: me.role },
      resolveTitle(data.summary, 'climber', [me]),
    )
  }
  if (plan.requests.length > 0) await createRequests(plan.requests, user, data.summary)
}

/**
 * A supervisor takes on a member's request, at its hours or their own.
 *
 * Same hours: the request becomes the supervisor's session, with the requester
 * on it. Other hours: the supervisor gets a session at theirs; the requester
 * keeps the stretch it shares with the request as a climber entry; anything of
 * the request outside the supervisor's hours stays a request. See
 * domain/calendarSession.ts#planFulfil.
 */
export async function fulfilRequest(
  eventId: string,
  data: { start: string; end: string; summary?: string; description?: string },
  user: CalendarUser,
): Promise<void> {
  requirePrivileged(user, 'fulfil a session request')
  const req = await getEvent(eventId)
  if (eventKind(req) !== 'request') throw new Error('That entry is not a session request.')
  const reqInterval = timedInterval(req)
  if (!reqInterval) throw new Error('That request has no start and end time to fulfil.')
  const slot = { start: new Date(data.start), end: new Date(data.end) }
  if (!(slot.end > slot.start)) throw new Error('The end time has to be after the start time.')

  const me = participantOf(user)
  const requesters = participantsFor(req).filter(
    (p) => p.uid !== user.uid && p.name.toLowerCase() !== user.name.toLowerCase(),
  )
  const plan = planFulfil(reqInterval, slot)

  if (plan.kind === 'disjoint') {
    throw new Error(
      "Those hours don't overlap the request. Pick hours that share some of it, or open a separate session.",
    )
  }

  if (plan.kind === 'merge') {
    const roster = [me, ...requesters]
    // A title typed now wins; otherwise a request someone had named keeps its
    // name, and a generated one is regenerated as a session's.
    const title =
      data.summary !== undefined
        ? resolveTitle(data.summary, 'session', roster)
        : hasCustomTitle(req) && req.summary
          ? { summary: req.summary, custom: true }
          : { summary: defaultTitleFor('session', roster), custom: false }
    const props = privateOf(req)
    await calendarJson(
      `/events/${req.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          summary: title.summary,
          ...(data.description ? { description: data.description } : {}),
          extendedProperties: {
            private: {
              ...props,
              type: 'session',
              createdByRole: me.role,
              createdByUserId: user.uid,
              ...(props.createdByUserId ? { requestedByUserId: props.createdByUserId } : {}),
              participants: JSON.stringify(roster),
              customTitle: title.custom ? 'true' : 'false',
            },
          },
        }),
      },
      'fulfil that request',
    )
    try {
      await reconcileRequestsWithSlot(slot.start, slot.end, TIME_ZONE, [req.id])
    } catch (e) {
      console.warn('[Calendar] Could not reconcile requests against the fulfilled slot:', e)
    }
    return
  }

  await createSupervisorSession(
    { start: data.start, end: data.end, summary: data.summary, description: data.description },
    user,
    { except: [req.id] },
  )

  const props = privateOf(req)
  const owner = {
    uid: props.createdByUserId ?? requesters[0]?.uid ?? '',
    role: props.createdByRole ?? 'member',
  }
  const climberTitle =
    hasCustomTitle(req) && req.summary
      ? { summary: req.summary, custom: true }
      : { summary: defaultTitleFor('climber', requesters), custom: false }
  // A request with nobody but this supervisor on it has no one to keep time for.
  if (requesters.length > 0) {
    await createClimberEntries([plan.climber], requesters, owner, climberTitle)
  }

  const tz = req.start.timeZone ?? TIME_ZONE
  const [first, ...rest] = plan.remainders
  if (!first) {
    await deleteEventRaw(req.id)
    return
  }
  await patchEventTimes(req.id, first.start.toISOString(), first.end.toISOString(), tz)
  for (const piece of rest) {
    await cloneRequestAt(req, piece.start.toISOString(), piece.end.toISOString(), tz)
  }
}

/** Remove yourself from a session. */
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
): Promise<void> {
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
  await calendarJson(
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
