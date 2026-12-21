import { useState } from 'react'
import { Modal } from '@/components/Modal'
import { KBC } from '@/constants/theme'
import { describeEventTimes } from '@/domain/activityLog'
import { eventKind, isAllDayEvent, isRequestedEvent, type EventKind } from '@/domain/calendarEvent'
import { canDeleteEvent, type CalendarActor } from '@/domain/calendarPermissions'
import { defaultTitleFor, hasCustomTitle, participantsFor } from '@/domain/calendarSession'
import {
  DURATION_STEP_MINUTES,
  MAX_DURATION_MINUTES,
  formatDuration,
  normaliseDuration,
  readLastDuration,
  rememberDuration,
} from '@/domain/entryDuration'
import { logActivity } from '@/services/activityLog'
import {
  createClimbingTime,
  createSpecialEvent,
  createSupervisorSession,
  deleteEvent,
  updateEvent,
  type CalendarEvent,
  type CalendarUser,
  type EntryWrite,
} from '@/services/calendar'

// Ported from mobile's add-session.tsx, edit-session.tsx and add-event.tsx,
// which were three routes; one modal here, since this app has no navigation
// stack and the three share almost all of their form.

export type SessionFormMode =
  /**
   * Supervisor opens a slot they will cover. `joining` is the entry whose
   * "Join" opened the form: its hours come prefilled, and the result is still
   * an entry of the joiner's own.
   */
  | { kind: 'session'; joining?: CalendarEvent }
  /** Anyone else puts themselves on the calendar to climb. */
  | { kind: 'climber'; joining?: CalendarEvent }
  /** A named event rather than a climbing session. */
  | { kind: 'special' }
  /** Change or delete something already on the calendar. */
  | { kind: 'edit'; event: CalendarEvent }

/**
 * `<input type="datetime-local">` wants "YYYY-MM-DDTHH:mm" in local time, which
 * is not what toISOString() produces — that is UTC. Build it from the local
 * parts instead, or every prefilled time is off by the UTC offset.
 */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Move a "YYYY-MM-DD" string by whole days, staying in local time. */
function shiftDay(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const date = new Date(y, m - 1, d + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function defaultStart(seed?: Date): Date {
  const d = seed ? new Date(seed) : new Date()
  if (!seed) d.setHours(d.getHours() + 1)
  d.setMinutes(0, 0, 0)
  return d
}

export function SessionFormModal({
  mode,
  user,
  actor,
  seedDate,
  seedStart,
  onDone,
  onDeleted,
  onClose,
}: {
  mode: SessionFormMode
  user: CalendarUser
  actor: CalendarActor
  /** Day the schedule is showing, so a new session starts on it. */
  seedDate?: Date
  /** Exact time tapped on the timeline — takes precedence over seedDate. */
  seedStart?: Date
  onDone: () => void
  /**
   * Called with an id once it is gone from Google, so the cache can drop it —
   * the entry deleted here, or one of the author's that a save merged away.
   */
  onDeleted: (eventId: string) => void
  onClose: () => void
}) {
  const editing = mode.kind === 'edit' ? mode.event : null
  const joining = mode.kind === 'session' || mode.kind === 'climber' ? mode.joining : undefined
  // What is being edited decides the form, not how the modal was opened: a
  // special event needs its name and its all-day switch, a session does not.
  const kind: EventKind = mode.kind === 'edit' ? eventKind(mode.event) : mode.kind
  const isSpecial = kind === 'special'
  const isClimber = kind === 'climber'
  /** What a new entry is called unless its author renames it. */
  const generatedTitle = isSpecial
    ? ''
    : defaultTitleFor(
        kind,
        editing
          ? participantsFor(editing)
          : [
              {
                uid: user.uid,
                name: user.name,
                role: user.isAdmin ? 'admin' : user.isSupervisor ? 'supervisor' : 'member',
              },
            ],
      )

  // Hours to prefill: the entry being edited, else the one being joined.
  const source = editing ?? joining
  const sourceTimed = !!(source?.start.dateTime && source.end.dateTime)
  const initialAllDay = editing ? isAllDayEvent(editing) : false
  const initialStart = sourceTimed
    ? new Date(source!.start.dateTime!)
    : defaultStart(seedStart ?? seedDate)
  const lastDuration = readLastDuration(user.uid)
  const initialEnd = sourceTimed
    ? new Date(source!.end.dateTime!)
    : new Date(initialStart.getTime() + lastDuration * 60 * 1000)

  const [start, setStart] = useState(
    initialAllDay && editing?.start.date ? `${editing.start.date}T00:00` : toLocalInput(initialStart),
  )
  const [end, setEnd] = useState(() => {
    // Google stores an all-day end date as *exclusive*; the field asks for the
    // last day the event runs, so it comes back a day.
    if (initialAllDay && editing?.end.date) return `${shiftDay(editing.end.date, -1)}T00:00`
    return toLocalInput(initialEnd)
  })
  // A new entry is set by how long it runs; an existing one, or one copying a
  // session's hours, by when it ends — those hours are the point of it.
  const [byDuration, setByDuration] = useState(!sourceTimed)
  const [duration, setDuration] = useState(
    () =>
      normaliseDuration((initialEnd.getTime() - initialStart.getTime()) / 60000) ?? lastDuration,
  )
  // Every kind's title is shown and editable. A new entry starts with the one
  // the app would generate, so leaving it alone changes nothing.
  // An old request still says "(requested)", which it no longer is: it opens
  // with the plain name instead, unless someone had written that title by hand.
  const staleRequestTitle =
    !!editing && !hasCustomTitle(editing) && isRequestedEvent(editing.summary)
  const [summary, setSummary] = useState(
    editing && !staleRequestTitle ? (editing.summary ?? '') : generatedTitle,
  )
  const [description, setDescription] = useState(editing?.description ?? '')
  const [allDay, setAllDay] = useState(initialAllDay)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  /** The end the form will save: typed, or the start plus the duration. */
  const effectiveEnd =
    byDuration && !allDay ? addMinutes(start, duration) : end

  function switchTiming(toDuration: boolean) {
    if (toDuration === byDuration) return
    if (toDuration) {
      const span = (new Date(end).getTime() - new Date(start).getTime()) / 60000
      setDuration(normaliseDuration(span) ?? duration)
    } else {
      setEnd(addMinutes(start, duration))
    }
    setByDuration(toDuration)
  }

  const title = editing
    ? isSpecial
      ? 'Edit special event'
      : isClimber
        ? 'Edit climbing time'
        : 'Edit climbing session'
    : joining
      ? `Join ${joining.summary ?? 'this session'}`
      : mode.kind === 'session'
        ? 'Open a climbing session'
        : mode.kind === 'climber'
          ? 'Add your climbing time'
          : 'Add a special event'

  const deleteLabel = isSpecial ? 'Delete Event' : isClimber ? 'Delete Entry' : 'Delete Session'
  const canDelete = editing ? canDeleteEvent(editing, actor) : false

  async function submit() {
    setErr(null)
    const endInput = effectiveEnd
    const startDay = start.slice(0, 10)
    const endDay = endInput.slice(0, 10)

    if (allDay) {
      if (!startDay || !endDay) return setErr('Please pick a first and last day.')
      if (endDay < startDay) return setErr('The last day has to be on or after the first day.')
    } else {
      const startDate = new Date(start)
      const endDate = new Date(endInput)
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        return setErr('Please pick a valid start and end time.')
      }
      if (endDate <= startDate) return setErr('The end time has to be after the start time.')
    }
    if (isSpecial && !summary.trim()) return setErr('Please give the event a name.')

    // All-day events take plain dates, and Google wants the end date exclusive.
    const startValue = allDay ? startDay : new Date(start).toISOString()
    const endValue = allDay ? shiftDay(endDay, 1) : new Date(endInput).toISOString()

    setSaving(true)
    try {
      let written: EntryWrite | null = null
      if (editing) {
        written = await updateEvent(
          editing,
          {
            start: startValue,
            end: endValue,
            allDay,
            description,
            summary: summary.trim(),
          },
          user,
        )
      } else if (mode.kind === 'session') {
        written = await createSupervisorSession(
          { start: startValue, end: endValue, description, summary: summary.trim() },
          user,
        )
      } else if (mode.kind === 'climber') {
        written = await createClimbingTime(
          { start: startValue, end: endValue, summary: summary.trim() },
          user,
        )
      } else {
        await createSpecialEvent(
          { summary: summary.trim(), start: startValue, end: endValue, allDay, description },
          user,
        )
      }
      if (!editing && !allDay) {
        rememberDuration(user.uid, (new Date(endValue).getTime() - new Date(startValue).getTime()) / 60000)
      }
      written?.removed.forEach(onDeleted)
      void logActivity({
        action: editing
          ? 'Edited a calendar entry'
          : mode.kind === 'session'
            ? 'Added a supervised session'
            : mode.kind === 'climber'
              ? 'Added climbing time'
              : 'Added a special event',
        target: written?.event.summary ?? summary.trim(),
        detail: [
          describeEventTimes(
            written?.event ??
              (allDay
                ? { start: { date: startValue }, end: { date: endValue } }
                : { start: { dateTime: startValue }, end: { dateTime: endValue } }),
          ),
          editing ? `was ${editing.summary ?? 'untitled'}, ${describeEventTimes(editing)}` : '',
          written?.removed.length ? `merged with ${written.removed.length} other` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      })
      onDone()
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong.')
      setSaving(false)
    }
  }

  async function remove() {
    if (!editing) return
    if (!window.confirm(`Delete "${editing.summary ?? 'this event'}" from the calendar?`)) return
    setSaving(true)
    setErr(null)
    try {
      await deleteEvent(editing, user)
      void logActivity({
        action: 'Deleted a calendar entry',
        target: editing.summary ?? 'untitled',
        detail: describeEventTimes(editing),
      })
      onDeleted(editing.id)
      onDone()
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not delete that event.')
      setSaving(false)
    }
  }

  return (
    <Modal onClose={onClose}>
      <h2 className="text-lg font-black text-neutral-900">{title}</h2>
      {joining && (
        <p className="mt-1 text-sm text-neutral-500">
          Adds your own entry beside it, at its hours unless you change them.
        </p>
      )}

      <Label>{isSpecial ? 'Event name' : 'Title'}</Label>
      <input
        className="kbc-input"
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        placeholder={isSpecial ? 'e.g. Ladies Night' : generatedTitle}
      />
      {!isSpecial && (
        <p className="mt-1 text-xs text-neutral-400">
          Shown on the schedule. Leave it blank to use your name.
        </p>
      )}

      {isSpecial && (
        <>
          <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-neutral-700">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            All-day event
          </label>
        </>
      )}

      <Label>{allDay ? 'First day' : 'Starts'}</Label>
      <input
        className="kbc-input"
        type={allDay ? 'date' : 'datetime-local'}
        value={allDay ? start.slice(0, 10) : start}
        onChange={(e) => setStart(allDay ? `${e.target.value}T00:00` : e.target.value)}
      />

      {!allDay && (
        <div className="mt-3 flex rounded-lg bg-neutral-100 p-0.5 text-xs font-bold">
          <TimingTab active={byDuration} onClick={() => switchTiming(true)}>
            Duration
          </TimingTab>
          <TimingTab active={!byDuration} onClick={() => switchTiming(false)}>
            End time
          </TimingTab>
        </div>
      )}

      {!allDay && byDuration ? (
        <>
          <Label>Duration</Label>
          <select
            className="kbc-input"
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          >
            {DURATION_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {formatDuration(m)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-neutral-400">
            Ends {formatEnd(effectiveEnd)}. New entries start from the last duration you used.
          </p>
        </>
      ) : (
        <>
          <Label>{allDay ? 'Last day' : 'Ends'}</Label>
          <input
            className="kbc-input"
            type={allDay ? 'date' : 'datetime-local'}
            value={allDay ? end.slice(0, 10) : end}
            onChange={(e) => setEnd(allDay ? `${e.target.value}T00:00` : e.target.value)}
          />
        </>
      )}
      {allDay && (
        <p className="mt-1 text-xs text-neutral-400">
          The last day is included — set it to the first day for a single-day event.
        </p>
      )}

      {!isClimber && (
        <>
          <Label>Notes (optional)</Label>
          <input
            className="kbc-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Anything members should know"
          />
        </>
      )}

      {err && <p className="mt-4 text-sm font-semibold text-red-600">{err}</p>}

      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 rounded-xl border border-neutral-300 p-3 text-center text-sm font-bold text-neutral-600"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={saving}
          className="flex-1 rounded-xl p-3 text-center text-sm font-extrabold text-white disabled:opacity-60"
          style={{ backgroundColor: KBC.cyan }}
        >
          {saving ? 'Saving…' : editing ? 'Save changes' : joining ? 'Join' : 'Confirm'}
        </button>
      </div>

      {canDelete && (
        <button
          type="button"
          onClick={() => void remove()}
          disabled={saving}
          className="mt-2 w-full rounded-xl border p-3 text-center text-sm font-bold disabled:opacity-60"
          style={{ borderColor: KBC.pink, color: KBC.pink }}
        >
          {deleteLabel}
        </button>
      )}
    </Modal>
  )
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="mt-3 mb-1 block text-[11px] font-bold tracking-wide text-neutral-500 uppercase">
      {children}
    </label>
  )
}

function TimingTab({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 rounded-md py-1.5 ${active ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500'}`}
    >
      {children}
    </button>
  )
}

/** Every duration the picker offers, in its 15-minute steps. */
const DURATION_OPTIONS = Array.from(
  { length: MAX_DURATION_MINUTES / DURATION_STEP_MINUTES },
  (_, i) => (i + 1) * DURATION_STEP_MINUTES,
)

/** A datetime-local value moved on by some minutes, still as a datetime-local value. */
function addMinutes(local: string, minutes: number): string {
  const d = new Date(local)
  if (Number.isNaN(d.getTime())) return local
  return toLocalInput(new Date(d.getTime() + minutes * 60000))
}

function formatEnd(local: string): string {
  const d = new Date(local)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}
