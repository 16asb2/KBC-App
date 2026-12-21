// Relative `.ts` imports on purpose: the Worker imports this file too, and
// enforces these rules with it. See domain/calendarTypes.ts.
import { eventKind, isClimbSession } from './calendarEvent.ts'
import { participantsFor } from './calendarSession.ts'
import type { CalendarEvent } from './calendarTypes.ts'

/**
 * Who may do what to a calendar entry.
 *
 * The rules, in full:
 *
 *  - **Everyone** signed in can view every event on the calendar, open its
 *    details, and join a supervised session or someone's climbing time.
 *    Joining never changes the entry joined: it adds the joiner's own entry,
 *    at its hours unless they change them.
 *  - **Supervisors and admins** — `isPrivileged`, since every admin counts as a
 *    supervisor — create supervised sessions and special events, and can edit
 *    (title included) or delete anything on the calendar.
 *  - **Everyone else** adds their own climbing time, and can edit or delete the
 *    entries *they made*. Someone else's entry, a supervisor's session, and
 *    every special event are read-only to them.
 *
 * The app uses these to decide what to offer; the Worker (worker/src/) imports
 * this same file and refuses any change they don't allow, since every calendar
 * write goes through it and no member holds a Calendar token.
 */
export type CalendarActor = {
  uid: string
  name: string
  /** isPrivileged(): supervisor or admin. */
  privileged: boolean
}

/**
 * Did this actor put this event on the calendar?
 *
 * `createdByUserId` is what the app writes and the answer whenever it is there.
 * The name fallback covers the events already on the KBC calendar from before
 * extended properties: their reconstructed participants carry synthetic
 * `legacy_` uids, so a uid can never match one and the title is all there is.
 */
export function isOwnEvent(event: CalendarEvent, actor: CalendarActor): boolean {
  const createdBy = event.extendedProperties?.private?.createdByUserId
  if (createdBy) return createdBy === actor.uid

  const name = actor.name.trim().toLowerCase()
  if (!name) return false
  return participantsFor(event).some((p) => p.name.trim().toLowerCase() === name)
}

/** Sessions and climbing time are joinable; special events are not. */
export function canJoinEvent(event: CalendarEvent): boolean {
  return isClimbSession(event)
}

export function canEditEvent(event: CalendarEvent, actor: CalendarActor): boolean {
  if (actor.privileged) return true
  const kind = eventKind(event)
  return kind === 'climber' && isOwnEvent(event, actor)
}

export function canDeleteEvent(event: CalendarEvent, actor: CalendarActor): boolean {
  // Same surface as editing: a member's own entry is theirs to move or drop,
  // and everything else needs a supervisor.
  return canEditEvent(event, actor)
}

/** What this actor adds from a "+" button, an empty slot or "Join". */
export function defaultCreateKind(actor: CalendarActor): 'session' | 'climber' {
  return actor.privileged ? 'session' : 'climber'
}
