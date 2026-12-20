import { isSupervisorEvent, stripRoleMarkers, type EventKind } from '@/domain/calendarEvent'
import type { CalendarEvent, CalendarParticipant } from '@/services/calendar'

// Pure logic behind calendar sessions, ported from the helpers embedded in
// mobile@1cdfada/services/calendarService.ts. Pulled out so the parts that are easy to
// get quietly wrong — who is on an event, and how a member's request is trimmed
// when a supervisor covers part of it — can be tested without touching Google.

// ─── Participants ────────────────────────────────────────────────────────────
//
// A session's roster lives in extendedProperties.private.participants as a JSON
// string, and the event title is derived from it. The title is what humans see
// in Google Calendar, so the two must be kept in step on every write.

export function parseParticipants(event: CalendarEvent): CalendarParticipant[] {
  try {
    const raw = event.extendedProperties?.private?.participants
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** "Artur (super) + Garry + Andy" — supervisors and admins are marked, members aren't. */
export function buildTitle(participants: CalendarParticipant[]): string {
  return participants
    .map((p) => (p.role === 'supervisor' || p.role === 'admin' ? `${p.name} (super)` : p.name))
    .join(' + ')
}

/**
 * Recover a roster from an event title alone.
 *
 * Events created before participants were tracked have no extendedProperties,
 * and the KBC calendar still holds them. Their uids are synthetic and prefixed
 * `legacy_`, so a member can't be matched against one by uid — joining such an
 * event appends rather than deduplicates, which is the safe direction.
 *
 * The marker is read the same loose way `isSupervisorEvent` reads it, and for
 * the same reason: a session typed into Google Calendar by hand says "Artur
 * super" or "Super - Artur" as often as "Artur (super)". Insisting on the
 * bracketed suffix here would classify such an event as a session and then put
 * an unsupervised roster on it, with "Artur super" as somebody's name.
 */
export function reconstructParticipantsFromTitle(summary: string): CalendarParticipant[] {
  return summary.split(' + ').map((part, i) => {
    const trimmed = part.trim()
    const isSup = isSupervisorEvent(trimmed)
    // "(requested)" comes off too — it is a status marker on the title, not
    // part of anyone's name, and leaving it on shows "Garry (requested)" as the
    // person in the roster.
    const name = stripRoleMarkers(trimmed)
    return {
      uid: `legacy_${i}_${name.toLowerCase().replace(/\s+/g, '_')}`,
      name,
      role: isSup ? 'supervisor' : 'member',
    }
  })
}

/** The roster for an event, falling back to its title for legacy events. */
export function participantsFor(event: CalendarEvent): CalendarParticipant[] {
  const tracked = parseParticipants(event)
  if (tracked.length > 0) return tracked
  return event.summary ? reconstructParticipantsFromTitle(event.summary) : []
}

export function isParticipant(event: CalendarEvent, uid: string): boolean {
  return participantsFor(event).some((p) => p.uid === uid)
}

// ─── Titles ──────────────────────────────────────────────────────────────────
//
// An entry's title is generated from its roster until someone edits it by hand.
// From then on `customTitle: 'true'` in its private properties says so, and a
// join or leave keeps the title as written: the roster is still shown in the
// app, and rebuilding the title would throw the edit away on the first join.
// Classification never depends on the title of an entry the app wrote — the
// stored `type` decides — so a title can say anything.

/** What the app would title an entry of this kind with this roster. */
export function defaultTitleFor(kind: EventKind, participants: CalendarParticipant[]): string {
  if (kind === 'request') {
    const names = participants.map((p) => p.name).join(' + ')
    return names ? `${names} (requested)` : '(requested)'
  }
  return buildTitle(participants)
}

export function hasCustomTitle(event: CalendarEvent): boolean {
  return event.extendedProperties?.private?.customTitle === 'true'
}

/**
 * The title to store, and whether it counts as custom.
 *
 * Blank means "use the default". A title equal to the default is not custom
 * either, so retyping the generated title hands it back to the roster.
 */
export function resolveTitle(
  typed: string | undefined,
  kind: EventKind,
  participants: CalendarParticipant[],
): { summary: string; custom: boolean } {
  const fallback = defaultTitleFor(kind, participants)
  const trimmed = typed?.trim() ?? ''
  if (!trimmed || trimmed === fallback) return { summary: fallback, custom: false }
  return { summary: trimmed, custom: true }
}

/** The title an entry should carry once its roster has changed. */
export function titleAfterRosterChange(
  event: CalendarEvent,
  kind: EventKind,
  participants: CalendarParticipant[],
): string {
  if (hasCustomTitle(event) && event.summary) return event.summary
  return defaultTitleFor(kind, participants)
}

/** True once nobody with supervisor or admin role is left on the event. */
export function hasSupervisor(participants: CalendarParticipant[]): boolean {
  return participants.some((p) => p.role === 'supervisor' || p.role === 'admin')
}

// ─── Interval arithmetic ─────────────────────────────────────────────────────

export type Interval = { start: Date; end: Date }

/**
 * `start`–`end` with every interval in `toSubtract` removed.
 *
 * Used when a member asks for a session: any stretch already covered by a
 * supervisor is dropped, and a request is only created for what's left. An
 * empty result means the whole span is already covered.
 */
export function subtractIntervals(start: Date, end: Date, toSubtract: Interval[]): Interval[] {
  const sorted = [...toSubtract].sort((a, b) => a.start.getTime() - b.start.getTime())
  let remaining: Interval[] = [{ start, end }]
  for (const sub of sorted) {
    const next: Interval[] = []
    for (const iv of remaining) {
      if (sub.end <= iv.start || sub.start >= iv.end) {
        next.push(iv) // disjoint — keep whole
      } else {
        if (iv.start < sub.start) next.push({ start: iv.start, end: sub.start })
        if (iv.end > sub.end) next.push({ start: sub.end, end: iv.end })
      }
    }
    remaining = next
  }
  return remaining
}

export type OverlapKind =
  /** Request and slot don't touch — leave the request alone. */
  | 'none'
  /** Slot swallows the request — the request is redundant, delete it. */
  | 'contained'
  /** Request extends past both ends — split into two around the slot. */
  | 'spans'
  /** Request starts first — trim its end back to the slot's start. */
  | 'trim-end'
  /** Request ends later — trim its start forward to the slot's end. */
  | 'trim-start'

/**
 * How a member's outstanding request should be reconciled against a supervisor
 * slot that now covers part of the same time.
 *
 * Split out from the network code so every branch is testable: the original
 * decided this inline while issuing deletes and patches, which meant the only
 * way to check a case was to run it against a real calendar.
 */
export function classifyOverlap(request: Interval, slot: Interval): OverlapKind {
  if (request.end <= slot.start || request.start >= slot.end) return 'none'
  if (request.start >= slot.start && request.end <= slot.end) return 'contained'
  if (request.start < slot.start && request.end > slot.end) return 'spans'
  if (request.start < slot.start) return 'trim-end'
  return 'trim-start'
}

export function sameInterval(a: Interval, b: Interval): boolean {
  return a.start.getTime() === b.start.getTime() && a.end.getTime() === b.end.getTime()
}

/** The stretch two intervals share, or null when they only touch or miss. */
export function intersect(a: Interval, b: Interval): Interval | null {
  const start = a.start > b.start ? a.start : b.start
  const end = a.end < b.end ? a.end : b.end
  return start < end ? { start, end } : null
}

/** `span` cut into the pieces `coverage` covers and the pieces it leaves bare. */
export function splitByCoverage(
  span: Interval,
  coverage: Interval[],
): { covered: Interval[]; uncovered: Interval[] } {
  const uncovered = subtractIntervals(span.start, span.end, coverage)
  const covered = subtractIntervals(span.start, span.end, uncovered)
  return { covered, uncovered }
}

// ─── Joining and fulfilling at different times ───────────────────────────────

export type JoinPlan =
  /** Same hours as the entry: go on its roster, as joining always did. */
  | { kind: 'roster' }
  /** A supervisor at other hours: open a supervised session of their own. */
  | { kind: 'newSession' }
  /**
   * A member at other hours: a climber entry for each stretch a supervisor
   * covers, and a request for each stretch nobody does.
   */
  | { kind: 'memberEntries'; climber: Interval[]; requests: Interval[] }

/**
 * What joining `entry` for `chosen` hours should create.
 *
 * `coverage` is every supervised session around those hours — not only the
 * one being joined, so time that runs on into the next supervisor's slot is
 * covered rather than requested.
 */
export function planJoin(
  entry: Interval,
  chosen: Interval,
  privileged: boolean,
  coverage: Interval[],
): JoinPlan {
  if (sameInterval(entry, chosen)) return { kind: 'roster' }
  if (privileged) return { kind: 'newSession' }
  const { covered, uncovered } = splitByCoverage(chosen, coverage)
  return { kind: 'memberEntries', climber: covered, requests: uncovered }
}

export type FulfilPlan =
  /** The supervisor takes the request's exact hours: it becomes their session. */
  | { kind: 'merge' }
  /** The supervisor's hours miss the request entirely — nothing to fulfil. */
  | { kind: 'disjoint' }
  /**
   * Two entries: the supervisor's session at their hours, and the requester's
   * climber entry for the stretch it shares with the request. Whatever of the
   * request the supervisor does not cover stays a request.
   */
  | { kind: 'split'; climber: Interval; remainders: Interval[] }

export function planFulfil(request: Interval, slot: Interval): FulfilPlan {
  if (sameInterval(request, slot)) return { kind: 'merge' }
  const shared = intersect(request, slot)
  if (!shared) return { kind: 'disjoint' }
  return {
    kind: 'split',
    climber: shared,
    remainders: subtractIntervals(request.start, request.end, [slot]),
  }
}
