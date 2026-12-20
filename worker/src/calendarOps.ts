// Every change to the KBC calendar, made on the server.
//
// This used to live in web/src/services/calendar.ts and run in the browser,
// with the Worker handing every signed-in member a Calendar token that could
// write — so the permission checks below were the app's own, and a member who
// lifted the token out of their browser could skip them and edit or delete
// anything. Now the token never leaves the Worker: the app asks for a change,
// and it is made here only if the rules allow it.
//
// The rules are not restated: they are web/'s calendar domain modules,
// imported as they are, so the app's offers and the Worker's answers cannot
// drift apart. See web/src/domain/calendarTypes.ts for why those files import
// each other by relative `.ts` path.

import type { CalendarEvent, CalendarParticipant } from '../../web/src/domain/calendarTypes.ts';
import { eventKind, EVENT_TYPE_FOR_KIND } from '../../web/src/domain/calendarEvent.ts';
import {
  canDeleteEvent,
  canEditEvent,
  type CalendarActor,
} from '../../web/src/domain/calendarPermissions.ts';
import {
  defaultTitleFor,
  hasCustomTitle,
  participantsFor,
  planMerge,
  resolveTitle,
  titleAfterRosterChange,
  type Interval,
} from '../../web/src/domain/calendarSession.ts';
import { HttpError, type CalendarCaller } from './caller.ts';

const TIME_ZONE = 'America/Toronto';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// Bounds on what a request may ask for. Generous next to anything the app
// sends; they exist so a hand-made request can't write a novel into a title or
// a year-long "session".
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 4000;
const MAX_ENTRY_MS = 16 * HOUR_MS;
const MAX_SPECIAL_MS = 62 * DAY_MS;
const MAX_LIST_MS = 400 * DAY_MS;

/** The KBC calendar's events API, already authorised with the admin token. */
export interface Gcal {
  /** `path` is relative to /calendars/{calendarId}, e.g. `/events/abc`. */
  request(path: string, init?: { method?: string; body?: unknown }): Promise<Response>;
}

/** What a create or an edit left on the calendar; see web/'s EntryWrite. */
export type EntryWrite = { event: CalendarEvent; removed: string[] };

// ─── Calling Google ──────────────────────────────────────────────────────────

async function gjson<T>(
  gcal: Gcal,
  path: string,
  init: { method?: string; body?: unknown },
  what: string,
): Promise<T> {
  const res = await gcal.request(path, init);
  if (res.ok) return (await res.json()) as T;
  const body = await res.text();
  if (res.status === 404 || res.status === 410) {
    throw new HttpError(404, 'That entry is no longer on the calendar. Refresh the schedule.');
  }
  console.error(`Calendar API: failed to ${what}:`, res.status, body);
  if (res.status === 403 && body.includes('insufficientPermissions')) {
    throw new HttpError(
      502,
      `Cannot ${what}: the KBC calendar token is read-only. Re-mint it with the ` +
        'calendar.events scope — see worker/scripts/get-admin-token.js.',
    );
  }
  throw new HttpError(502, `Google Calendar would not ${what} (${res.status}). Try again.`);
}

function eventPath(id: string): string {
  return `/events/${encodeURIComponent(id)}`;
}

async function fetchEvent(gcal: Gcal, id: string): Promise<CalendarEvent> {
  const event = await gjson<CalendarEvent & { status?: string }>(gcal, eventPath(id), {}, 'load that entry');
  // Google still answers for a deleted event for a while, marked cancelled.
  if (event.status === 'cancelled') {
    throw new HttpError(404, 'That entry is no longer on the calendar. Refresh the schedule.');
  }
  return event;
}

async function listRange(gcal: Gcal, timeMin: string, timeMax: string): Promise<CalendarEvent[]> {
  const q =
    `?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}` +
    '&singleEvents=true&orderBy=startTime&maxResults=2500';
  const data = await gjson<{ items?: CalendarEvent[] }>(gcal, `/events${q}`, {}, 'load the schedule');
  return data.items ?? [];
}

async function deleteRaw(gcal: Gcal, id: string): Promise<void> {
  const res = await gcal.request(eventPath(id), { method: 'DELETE' });
  // Already gone is the outcome we wanted anyway.
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    console.error('Calendar API: delete failed:', res.status, await res.text());
    throw new HttpError(502, `Google Calendar would not delete that entry (${res.status}). Try again.`);
  }
}

// ─── Who is asking ───────────────────────────────────────────────────────────

function isPrivileged(c: CalendarCaller): boolean {
  return c.isAdmin || c.isSupervisor;
}

function roleOf(c: CalendarCaller): CalendarParticipant['role'] {
  return c.isAdmin ? 'admin' : c.isSupervisor ? 'supervisor' : 'member';
}

function actorOf(c: CalendarCaller): CalendarActor {
  return { uid: c.uid, name: c.name, privileged: isPrivileged(c) };
}

function participantOf(c: CalendarCaller): CalendarParticipant {
  return { uid: c.uid, name: c.name, role: roleOf(c) };
}

function requirePrivileged(c: CalendarCaller, action: string): void {
  if (!isPrivileged(c)) throw new HttpError(403, `Only supervisors and admins can ${action}.`);
}

function requireCanEdit(event: CalendarEvent, c: CalendarCaller, verb: 'change' | 'delete'): void {
  const allowed = verb === 'delete' ? canDeleteEvent(event, actorOf(c)) : canEditEvent(event, actorOf(c));
  if (allowed) return;
  const what = eventKind(event) === 'special' ? 'special events' : 'sessions';
  throw new HttpError(
    403,
    `Only supervisors and admins can ${verb} ${what}. You can ${verb} the entries you made.`,
  );
}

// ─── Reading a request ───────────────────────────────────────────────────────

type Input = Record<string, unknown>;

function asInput(body: unknown): Input {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Malformed request.');
  }
  return body as Input;
}

function text(input: Input, key: string, max: number): string | undefined {
  const v = input[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new HttpError(400, `"${key}" must be text.`);
  if (v.length > max) throw new HttpError(400, `"${key}" is too long (at most ${max} characters).`);
  return v;
}

function eventId(input: Input): string {
  const id = input.id;
  // Google's ids are base32hex, with `_` and a timestamp for a recurring
  // event's instances. Anything else is not one of ours.
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(id)) {
    throw new HttpError(400, 'Malformed entry id.');
  }
  return id;
}

function dateTime(input: Input, key: string): string {
  const v = input[key];
  if (typeof v !== 'string' || v.length > 40 || !/^\d{4}-\d{2}-\d{2}T/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new HttpError(400, `"${key}" must be a date and time.`);
  }
  return v;
}

function dateOnly(input: Input, key: string): string {
  const v = input[key];
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new HttpError(400, `"${key}" must be a date.`);
  }
  return v;
}

/** The start/end of a request, checked for order and length. */
function times(
  input: Input,
  opts: { allDay: boolean; maxMs: number },
): { start: string; end: string } {
  const start = opts.allDay ? dateOnly(input, 'start') : dateTime(input, 'start');
  const end = opts.allDay ? dateOnly(input, 'end') : dateTime(input, 'end');
  const span = Date.parse(end) - Date.parse(start);
  if (!(span > 0)) throw new HttpError(400, 'The end time has to be after the start time.');
  if (span > opts.maxMs) throw new HttpError(400, 'That is longer than a calendar entry can be.');
  return { start, end };
}

/**
 * The `start`/`end` pair for a PATCH, with the shape being replaced explicitly
 * nulled: Google merges a patched `start` into the stored one rather than
 * swapping it out, so a timed event turned all-day would otherwise keep its old
 * `dateTime` beside the new `date` and the request would be rejected.
 */
function timesPatch(start: string, end: string, allDay: boolean) {
  return allDay
    ? { start: { date: start, dateTime: null }, end: { date: end, dateTime: null } }
    : {
        start: { dateTime: start, timeZone: TIME_ZONE, date: null },
        end: { dateTime: end, timeZone: TIME_ZONE, date: null },
      };
}

function privateOf(event: CalendarEvent): Record<string, string> {
  return { ...(event.extendedProperties?.private ?? {}) };
}

function timedInterval(e: CalendarEvent): Interval | null {
  if (!e.start.dateTime || !e.end.dateTime) return null;
  return { start: new Date(e.start.dateTime), end: new Date(e.end.dateTime) };
}

function isSoloEntry(e: CalendarEvent): boolean {
  return participantsFor(e).length <= 1;
}

// ─── Operations ──────────────────────────────────────────────────────────────

/**
 * Fold the owner's touching entries of the same kind into `entry`.
 *
 * Only entries the app wrote take part, since `createdByUserId` is how one
 * person's entries are told apart; and only solo ones, so a session from before
 * entries were per person, with several names on it, is never swallowed.
 *
 * Best-effort: the entry itself is already saved, so a failure leaves two
 * blocks side by side and loses nothing.
 */
async function mergeWithNeighbours(gcal: Gcal, entry: CalendarEvent): Promise<EntryWrite> {
  const none = { event: entry, removed: [] };
  const kind = eventKind(entry);
  const owner = entry.extendedProperties?.private?.createdByUserId;
  const target = timedInterval(entry);
  if (kind === 'special' || !owner || !target || !isSoloEntry(entry)) return none;
  try {
    const around = await listRange(
      gcal,
      new Date(target.start.getTime() - DAY_MS).toISOString(),
      new Date(target.end.getTime() + DAY_MS).toISOString(),
    );
    const mine = around.filter(
      (e) =>
        e.id !== entry.id &&
        eventKind(e) === kind &&
        e.extendedProperties?.private?.createdByUserId === owner &&
        isSoloEntry(e),
    );
    const plan = planMerge(
      target,
      mine.flatMap((e) => {
        const interval = timedInterval(e);
        return interval ? [{ id: e.id, interval }] : [];
      }),
    );
    if (plan.absorbed.length === 0) return none;

    const absorbed = mine.filter((e) => plan.absorbed.includes(e.id));
    const description = entry.description || absorbed.find((e) => e.description)?.description;
    // The kept piece may be an old request, still titled "Brooke (requested)":
    // the merged entry is climbing time, named as such, unless its title was
    // written by hand.
    const participants = participantsFor(entry);
    const summary = hasCustomTitle(entry) ? entry.summary : defaultTitleFor(kind, participants);
    const merged = await gjson<CalendarEvent>(
      gcal,
      eventPath(entry.id),
      {
        method: 'PATCH',
        body: {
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
        },
      },
      'merge your entries',
    );
    for (const e of absorbed) await deleteRaw(gcal, e.id);
    return { event: merged, removed: plan.absorbed };
  } catch (e) {
    console.warn('Could not merge the entry with its neighbours:', e);
    return none;
  }
}

/** A new one-person entry: a supervised session, or someone's climbing time. */
async function createEntry(
  gcal: Gcal,
  kind: 'session' | 'climber',
  input: Input,
  caller: CalendarCaller,
): Promise<EntryWrite> {
  const { start, end } = times(input, { allDay: false, maxMs: MAX_ENTRY_MS });
  const description = text(input, 'description', MAX_DESCRIPTION);
  const me = participantOf(caller);
  const title = resolveTitle(text(input, 'summary', MAX_TITLE), kind, [me]);
  const created = await gjson<CalendarEvent>(
    gcal,
    '/events',
    {
      method: 'POST',
      body: {
        summary: title.summary,
        ...(description ? { description } : {}),
        start: { dateTime: start, timeZone: TIME_ZONE },
        end: { dateTime: end, timeZone: TIME_ZONE },
        extendedProperties: {
          private: {
            type: EVENT_TYPE_FOR_KIND[kind],
            createdByRole: me.role,
            createdByUserId: caller.uid,
            participants: JSON.stringify([me]),
            customTitle: title.custom ? 'true' : 'false',
          },
        },
      },
    },
    kind === 'session' ? 'open that session' : 'add your climbing time',
  );
  return mergeWithNeighbours(gcal, created);
}

async function createSpecial(gcal: Gcal, input: Input, caller: CalendarCaller): Promise<CalendarEvent> {
  requirePrivileged(caller, 'create a special event');
  const allDay = input.allDay === true;
  const summary = (text(input, 'summary', MAX_TITLE) ?? '').trim();
  if (!summary) throw new HttpError(400, 'A special event needs a name.');
  const description = text(input, 'description', MAX_DESCRIPTION);
  const { start, end } = times(input, { allDay, maxMs: MAX_SPECIAL_MS });
  return gjson<CalendarEvent>(
    gcal,
    '/events',
    {
      method: 'POST',
      body: {
        summary,
        ...(description ? { description } : {}),
        ...(allDay
          ? { start: { date: start }, end: { date: end } }
          : {
              start: { dateTime: start, timeZone: TIME_ZONE },
              end: { dateTime: end, timeZone: TIME_ZONE },
            }),
        extendedProperties: {
          private: { createdByRole: roleOf(caller), createdByUserId: caller.uid, type: 'specialEvent' },
        },
      },
    },
    'create that event',
  );
}

/**
 * Change an entry's time, title or notes. The entry is read fresh from Google
 * rather than taken from the request, so its kind and owner are the stored
 * ones, and the kind and roster are written down before the title changes —
 * renaming "Artur (super)" must not turn a session into a special event.
 */
async function updateEntry(gcal: Gcal, input: Input, caller: CalendarCaller): Promise<EntryWrite> {
  const event = await fetchEvent(gcal, eventId(input));
  requireCanEdit(event, caller, 'change');
  const kind = eventKind(event);
  const allDay = input.allDay === true;
  if (allDay && kind !== 'special') {
    throw new HttpError(400, 'Only special events can last all day.');
  }
  const { start, end } = times(input, {
    allDay,
    maxMs: kind === 'special' ? MAX_SPECIAL_MS : MAX_ENTRY_MS,
  });
  const typed = text(input, 'summary', MAX_TITLE);
  const description = text(input, 'description', MAX_DESCRIPTION);

  const props: Record<string, string> = { ...privateOf(event), type: EVENT_TYPE_FOR_KIND[kind] };
  let summary = typed;
  if (kind === 'special') {
    if (typed !== undefined && !typed.trim()) throw new HttpError(400, 'A special event needs a name.');
  } else {
    const participants = participantsFor(event);
    if (!props.participants && participants.length > 0) {
      props.participants = JSON.stringify(participants);
    }
    if (typed !== undefined) {
      const title = resolveTitle(typed, kind, participants);
      summary = title.summary;
      props.customTitle = title.custom ? 'true' : 'false';
    }
  }
  const updated = await gjson<CalendarEvent>(
    gcal,
    eventPath(event.id),
    {
      method: 'PATCH',
      body: {
        ...timesPatch(start, end, allDay),
        ...(summary !== undefined ? { summary } : {}),
        ...(description !== undefined ? { description } : {}),
        extendedProperties: { private: props },
      },
    },
    'change that entry',
  );
  // Moved next to another of the same person's entries, it becomes one with it.
  return mergeWithNeighbours(gcal, updated);
}

async function deleteEntry(gcal: Gcal, input: Input, caller: CalendarCaller): Promise<void> {
  let event: CalendarEvent;
  try {
    event = await fetchEvent(gcal, eventId(input));
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return; // already gone
    throw e;
  }
  requireCanEdit(event, caller, 'delete');
  await deleteRaw(gcal, event.id);
}

/** Take yourself off a session's roster — only sessions from before entries were per person have one. */
async function leaveSession(gcal: Gcal, input: Input, caller: CalendarCaller): Promise<void> {
  const event = await fetchEvent(gcal, eventId(input));
  const kind = eventKind(event);
  if (kind === 'special') {
    throw new HttpError(400, 'This is a special event, not a climbing session — there is nothing to leave.');
  }
  const participants = participantsFor(event);
  if (participants.length === 0) {
    throw new HttpError(400, 'Cannot leave this session — its participant list is unavailable.');
  }
  const name = caller.name.trim().toLowerCase();
  const remaining = participants.filter(
    (p) => p.uid !== caller.uid && (name === '' || p.name.trim().toLowerCase() !== name),
  );
  if (remaining.length === participants.length) return; // wasn't on it
  if (remaining.length === 0) {
    throw new HttpError(400, 'You are the only person on this session — delete it instead of leaving.');
  }
  await gjson(
    gcal,
    eventPath(event.id),
    {
      method: 'PATCH',
      body: {
        summary: titleAfterRosterChange(event, kind, remaining),
        extendedProperties: {
          private: {
            ...privateOf(event),
            type: EVENT_TYPE_FOR_KIND[kind],
            participants: JSON.stringify(remaining),
          },
        },
      },
    },
    'update that session',
  );
}

async function listEvents(gcal: Gcal, input: Input): Promise<CalendarEvent[]> {
  const timeMin = dateTime(input, 'timeMin');
  const timeMax = dateTime(input, 'timeMax');
  const span = Date.parse(timeMax) - Date.parse(timeMin);
  if (!(span > 0) || span > MAX_LIST_MS) throw new HttpError(400, 'That date range is not allowed.');
  return listRange(gcal, timeMin, timeMax);
}

/**
 * Run one calendar operation and return what to send back. Throws HttpError
 * for anything the caller should be told about.
 *
 * `who` is called only for operations that change the calendar: reading needs
 * nothing but a valid sign-in, as before, so someone halfway through setup
 * still sees the schedule, and a read costs no Firestore lookup.
 */
export async function runCalendarOp(
  op: string,
  body: unknown,
  gcal: Gcal,
  who: () => Promise<CalendarCaller>,
): Promise<unknown> {
  const input = asInput(body);
  switch (op) {
    case 'list':
      return { items: await listEvents(gcal, input) };
    case 'get':
      return { event: await fetchEvent(gcal, eventId(input)) };
  }
  const caller = await who();
  switch (op) {
    case 'createSession':
      requirePrivileged(caller, 'open a climbing session');
      return createEntry(gcal, 'session', input, caller);
    case 'createClimbing':
      return createEntry(gcal, 'climber', input, caller);
    case 'createSpecial':
      return { event: await createSpecial(gcal, input, caller) };
    case 'update':
      return updateEntry(gcal, input, caller);
    case 'delete':
      await deleteEntry(gcal, input, caller);
      return { ok: true };
    case 'leave':
      await leaveSession(gcal, input, caller);
      return { ok: true };
    default:
      throw new HttpError(404, `Unknown calendar operation "${op}".`);
  }
}
