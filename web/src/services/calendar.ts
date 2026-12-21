import { auth } from '@/lib/firebase'
import { eventKind } from '@/domain/calendarEvent'
import { canDeleteEvent, canEditEvent, type CalendarActor } from '@/domain/calendarPermissions'
import type { CalendarEvent } from '@/domain/calendarTypes'

export type { CalendarEvent, CalendarParticipant } from '@/domain/calendarTypes'

// Every read and write of the KBC calendar goes through the Worker (worker/),
// which holds the KBC admin account's Calendar credentials and never hands
// them out. The app sends the signed-in member's Firebase ID token and says
// what it wants; the Worker works out who that is and what they may do from
// their member record, applies the same rules this app shows (it imports
// web/src/domain/calendar*.ts), and makes the change itself.
//
// It used to give every signed-in member a short-lived admin Calendar token
// instead, and the app called Google directly. That token could write, so the
// permission checks were the app's own and a member could skip them by lifting
// the token out of their browser. The checks below are still made here first,
// so a refused action gets its answer without a round trip, but they are no
// longer what stops it.
//
// VITE_CLOUD_FUNCTIONS_BASE_URL is named after a Cloud Function that was never
// deployed; it points at the Worker.
const WORKER_BASE = import.meta.env.VITE_CLOUD_FUNCTIONS_BASE_URL

/** Ask the Worker to run one calendar operation; its refusals come back as the Error message. */
async function calendarOp<T>(op: string, args: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser
  if (!user) throw new Error('Not signed in.')
  const idToken = await user.getIdToken()
  const res = await fetch(`${WORKER_BASE}/calendar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...args }),
  })
  const body = (await res.json().catch(() => null)) as ({ error?: string } & T) | null
  if (!res.ok) {
    throw new Error(body?.error ?? `The calendar service answered ${res.status}. Try again.`)
  }
  return body as T
}

/** List calendar events in a window around now. Matches mobile's ScheduleProvider defaults. */
export async function listUpcomingEvents(days = 60, pastDays = 14): Promise<CalendarEvent[]> {
  const timeMin = new Date(Date.now() - pastDays * 24 * 60 * 60 * 1000).toISOString()
  const timeMax = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
  const { items } = await calendarOp<{ items?: CalendarEvent[] }>('list', { timeMin, timeMax })
  return items ?? []
}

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

/** Every admin counts as a supervisor — see domain/roles.ts#isPrivileged. */
function isPrivilegedUser(user: CalendarUser): boolean {
  return user.isAdmin || user.isSupervisor
}

function actorOf(user: CalendarUser): CalendarActor {
  return { uid: user.uid, name: user.name, privileged: isPrivilegedUser(user) }
}

function requirePrivileged(user: CalendarUser, action: string): void {
  if (!isPrivilegedUser(user)) {
    throw new Error(`Only supervisors and admins can ${action}.`)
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

export async function getEvent(eventId: string): Promise<CalendarEvent> {
  return (await calendarOp<{ event: CalendarEvent }>('get', { id: eventId })).event
}

/**
 * What a create or an edit left on the calendar: the entry, and the ids of any
 * of its owner's entries it absorbed — touching entries of one person's merge
 * into one (see worker/src/calendarOps.ts). Callers drop those from the
 * schedule cache, which would otherwise show them again for a few seconds.
 */
export type EntryWrite = { event: CalendarEvent; removed: string[] }

type EntryData = { start: string; end: string; description?: string; summary?: string }

/**
 * Open a supervised climbing session.
 *
 * `summary` is the title as typed; blank or the generated one means "name it
 * after me". Joining someone else's session at any hours comes here too, for a
 * supervisor: it adds their own session rather than their name to that one.
 */
export async function createSupervisorSession(
  data: EntryData,
  user: CalendarUser,
): Promise<EntryWrite> {
  requirePrivileged(user, 'open a climbing session')
  return calendarOp<EntryWrite>('createSession', data)
}

/**
 * Put yourself on the calendar to climb — what everyone who is not a
 * supervisor adds, and what joining a session adds for them. It does not open
 * the gym: only a supervised session does.
 */
export async function createClimbingTime(data: EntryData): Promise<EntryWrite> {
  return calendarOp<EntryWrite>('createClimbing', data)
}

/** Take yourself off a session's roster — only sessions from before entries were per person have one. */
export async function leaveSession(eventId: string): Promise<void> {
  await calendarOp('leave', { id: eventId })
}

/** Change an event's time, title or notes. */
export async function updateEvent(
  event: CalendarEvent,
  data: EntryData & { allDay?: boolean },
  user: CalendarUser,
): Promise<EntryWrite> {
  requireCanEdit(event, user, 'change')
  return calendarOp<EntryWrite>('update', { id: event.id, ...data })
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
  await calendarOp('delete', { id: event.id })
}

/** A named event — Ladies Night, a competition, a closure — rather than a session. */
export async function createSpecialEvent(
  data: { summary: string; start: string; end: string; allDay?: boolean; description?: string },
  user: CalendarUser,
): Promise<CalendarEvent> {
  requirePrivileged(user, 'create a special event')
  return (await calendarOp<{ event: CalendarEvent }>('createSpecial', data)).event
}
