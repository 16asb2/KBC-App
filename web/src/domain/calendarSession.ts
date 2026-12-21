// Relative `.ts` imports on purpose: the Worker imports this file too. See
// domain/calendarTypes.ts.
import { isSupervisorEvent, stripRoleMarkers, type EventKind } from './calendarEvent.ts'
import type { CalendarEvent, CalendarParticipant } from './calendarTypes.ts'

// Pure logic behind calendar sessions, ported from the helpers embedded in
// mobile@1cdfada/services/calendarService.ts. Pulled out so the parts that are easy to
// get quietly wrong — who is on an event, what it is titled, and which of
// someone's entries merge — can be tested without touching Google.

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
  // A special event has no roster to name it by; its author always names it.
  return kind === 'special' ? '' : buildTitle(participants)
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

// ─── Merging someone's back-to-back entries ──────────────────────────────────
//
// Every session and climbing entry belongs to one person, so the same person
// adding 4–6pm and then 6–8pm would leave two blocks where they meant one.
// Whenever an entry is created or moved, any of its owner's entries of the same
// kind that it overlaps or touches are folded into it.

export type Interval = { start: Date; end: Date }

/** True when the two overlap or one ends exactly as the other starts. */
export function touches(a: Interval, b: Interval): boolean {
  return a.start <= b.end && b.start <= a.end
}

export type MergeCandidate = { id: string; interval: Interval }

/**
 * The span `target` should grow to, and which candidates it swallows.
 *
 * Repeats until nothing new touches, so a chain links up: 4–5, then 5–6, then
 * 6–7 all join a 4–5 target even though only the first touches it at the start.
 * `candidates` are assumed to be the owner's other entries of the same kind.
 */
export function planMerge(
  target: Interval,
  candidates: MergeCandidate[],
): { interval: Interval; absorbed: string[] } {
  let start = target.start
  let end = target.end
  const absorbed = new Set<string>()
  let grew = true
  while (grew) {
    grew = false
    for (const c of candidates) {
      if (absorbed.has(c.id) || !touches({ start, end }, c.interval)) continue
      absorbed.add(c.id)
      if (c.interval.start < start) start = c.interval.start
      if (c.interval.end > end) end = c.interval.end
      grew = true
    }
  }
  return { interval: { start, end }, absorbed: [...absorbed] }
}
