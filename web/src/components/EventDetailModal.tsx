import { useState } from 'react'
import { Modal } from '@/components/Modal'
import { KBC, tint } from '@/constants/theme'
import { eventColor, eventKind, EVENT_KIND_LABEL, isAllDayEvent } from '@/domain/calendarEvent'
import {
  canDeleteEvent,
  canEditEvent,
  canJoinEvent,
  primaryJoinAction,
  type CalendarActor,
} from '@/domain/calendarPermissions'
import {
  defaultTitleFor,
  hasCustomTitle,
  hasSupervisor,
  participantsFor,
  planFulfil,
  sameInterval,
  type Interval,
} from '@/domain/calendarSession'
import {
  deleteEvent,
  fulfilRequest,
  joinSession,
  joinSessionAt,
  leaveSession,
  type CalendarEvent,
  type CalendarParticipant,
  type CalendarUser,
} from '@/services/calendar'
import { formatLongDate, formatTime } from '@/utils/datetime'

// Tapping an event on the Schedule — or a row in the Calendar tab's Upcoming
// Events list — opens this. Everyone can open it and read what is on: what a
// viewer may then *do* is the only thing that varies, and it varies by
// domain/calendarPermissions.ts.

function formatRange(e: CalendarEvent): string {
  if (isAllDayEvent(e)) return 'All day'
  const s = e.start.dateTime ? formatTime(e.start.dateTime) : '?'
  const t = e.end.dateTime ? formatTime(e.end.dateTime) : '?'
  return `${s} – ${t}`
}

function formatDay(e: CalendarEvent): string {
  const iso = e.start.dateTime ?? e.start.date
  if (!iso) return ''
  return formatLongDate(e.start.dateTime ? new Date(iso) : new Date(`${iso}T00:00`))
}

/** "HH:mm" in local time, for an `<input type="time">`. */
function toTimeInput(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** The local day of `dayIso` at the clock time "HH:mm". */
function atTime(dayIso: string, hhmm: string): Date {
  const d = new Date(dayIso)
  const [h, m] = hhmm.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return d
}

export function EventDetailModal({
  event,
  user,
  actor,
  onEdit,
  onChanged,
  onDeleted,
  onClose,
}: {
  event: CalendarEvent
  user: CalendarUser
  actor: CalendarActor
  onEdit: () => void
  onChanged: () => void
  /** Called with the id once it is gone from Google, so the cache can drop it. */
  onDeleted: (eventId: string) => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const kind = eventKind(event)
  const participants = participantsFor(event)
  const onIt = participants.some(
    (p) => p.uid === user.uid || p.name.toLowerCase() === user.name.toLowerCase(),
  )
  const supervised = hasSupervisor(participants)

  const joinable = canJoinEvent(event)
  const joinAction = primaryJoinAction(event, actor)
  const editable = canEditEvent(event, actor)
  const deletable = canDeleteEvent(event, actor)
  const deleteLabel =
    kind === 'special' ? 'Delete Event' : kind === 'climber' ? 'Delete Entry' : 'Delete Session'

  // The join / fulfil step: pick your hours before anything is written.
  const [step, setStep] = useState<'join' | 'fulfil' | null>(null)
  const timed = !!(event.start.dateTime && event.end.dateTime)
  const [startTime, setStartTime] = useState(timed ? toTimeInput(event.start.dateTime!) : '')
  const [endTime, setEndTime] = useState(timed ? toTimeInput(event.end.dateTime!) : '')
  /** Only sent when edited: otherwise each new entry takes its own default title. */
  const [title, setTitle] = useState<string | null>(null)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setErr(null)
    try {
      await fn()
      onChanged()
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong.')
      setBusy(false)
    }
  }

  const entryInterval: Interval | null = timed
    ? { start: new Date(event.start.dateTime!), end: new Date(event.end.dateTime!) }
    : null
  const chosen: Interval | null = timed
    ? {
        start: atTime(event.start.dateTime!, startTime),
        end: atTime(event.start.dateTime!, endTime),
      }
    : null
  const chosenValid = !!chosen && chosen.end > chosen.start
  const differs = !!entryInterval && !!chosen && !sameInterval(entryInterval, chosen)

  const me: CalendarParticipant = {
    uid: user.uid,
    name: user.name,
    role: user.isAdmin ? 'admin' : user.isSupervisor ? 'supervisor' : 'member',
  }
  const requesters = participants.filter(
    (p) => p.uid !== user.uid && p.name.toLowerCase() !== user.name.toLowerCase(),
  )

  /** What confirming will do, in a sentence, and the title it will use. */
  function describeStep(): { text: string; defaultTitle: string | null } {
    if (step === 'fulfil') {
      const plan = entryInterval && chosen ? planFulfil(entryInterval, chosen) : null
      const who = requesters.map((p) => p.name).join(' + ') || 'The requester'
      if (!plan || plan.kind === 'merge') {
        return {
          text: 'This request becomes your supervised session, with everyone on it kept.',
          defaultTitle:
            hasCustomTitle(event) && event.summary
              ? event.summary
              : defaultTitleFor('session', [me, ...requesters]),
        }
      }
      if (plan.kind === 'disjoint') {
        return {
          text: "These hours don't overlap the request — pick hours that share some of it.",
          defaultTitle: null,
        }
      }
      return {
        text:
          `Your session is created for these hours, and ${who} keeps the time it shares ` +
          `with theirs as their own entry.` +
          (plan.remainders.length > 0 ? ' The rest of their request stays open.' : ''),
        defaultTitle: defaultTitleFor('session', [me]),
      }
    }
    if (!differs) {
      return {
        text:
          kind === 'request'
            ? "You'll be added to this request."
            : "You'll be added to this session.",
        defaultTitle: null,
      }
    }
    if (actor.privileged) {
      return {
        text: 'Different hours: this opens your own supervised session beside this one.',
        defaultTitle: defaultTitleFor('session', [me]),
      }
    }
    return {
      text:
        'Different hours: you get your own entry for them. Any part no supervisor covers ' +
        'becomes a request.',
      defaultTitle: defaultTitleFor('climber', [me]),
    }
  }
  const described = step ? describeStep() : null

  function confirmStep() {
    if (!chosen || !chosenValid) {
      setErr('The end time has to be after the start time.')
      return
    }
    const data = {
      start: chosen.start.toISOString(),
      end: chosen.end.toISOString(),
      ...(title !== null ? { summary: title } : {}),
    }
    void run(() =>
      step === 'fulfil' ? fulfilRequest(event.id, data, user) : joinSessionAt(event.id, data, user),
    )
  }

  function remove() {
    if (!window.confirm(`Delete "${event.summary ?? 'this event'}" from the calendar?`)) return
    void run(async () => {
      await deleteEvent(event, user)
      onDeleted(event.id)
    })
  }

  return (
    <Modal onClose={onClose}>
      <span
        className="inline-block rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wide uppercase"
        style={{ backgroundColor: tint(eventColor(event)), color: eventColor(event) }}
      >
        {EVENT_KIND_LABEL[kind]}
      </span>
      <h2 className="mt-2 text-lg font-black text-neutral-900">
        {event.summary ?? 'Untitled event'}
      </h2>
      <p className="mt-0.5 text-sm text-neutral-500">
        {formatDay(event)} · {formatRange(event)}
      </p>
      {event.description && <p className="mt-2 text-sm text-neutral-600">{event.description}</p>}

      {kind === 'special' && (
        <p className="mt-3 rounded-lg bg-neutral-100 p-3 text-xs text-neutral-500">
          A special event, not a climbing session — there is no sign-up list to join. Check the
          schedule for a supervised session around it.
        </p>
      )}

      {kind !== 'special' && participants.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 text-[11px] font-bold tracking-wide text-neutral-500 uppercase">
            Who is coming
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {participants.map((p) => (
              <li
                key={p.uid}
                className="rounded-full px-2.5 py-1 text-xs font-bold"
                style={
                  p.role === 'member'
                    ? { backgroundColor: '#eee', color: '#555' }
                    : { backgroundColor: tint(KBC.pink), color: KBC.pink }
                }
              >
                {p.name}
                {p.role !== 'member' && ' (super)'}
              </li>
            ))}
          </ul>
          {!supervised && (
            <p className="mt-2 text-xs font-semibold" style={{ color: KBC.orange }}>
              No supervisor on this session yet — it is a request until one joins.
            </p>
          )}
        </>
      )}

      {err && <p className="mt-4 text-sm font-semibold text-red-600">{err}</p>}

      {kind === 'climber' && (
        <p className="mt-3 rounded-lg bg-neutral-100 p-3 text-xs text-neutral-500">
          Someone's own climbing time inside a supervised session. To come along, join the
          supervisor's session instead.
        </p>
      )}

      {step && described && (
        <div className="mt-4 rounded-xl border border-neutral-200 p-3">
          <h3 className="text-[11px] font-bold tracking-wide text-neutral-500 uppercase">
            {step === 'fulfil' ? 'Your hours' : 'When are you coming?'}
          </h3>
          <div className="mt-2 flex gap-2">
            <label className="flex-1 text-xs font-semibold text-neutral-500">
              From
              <input
                className="kbc-input mt-1"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </label>
            <label className="flex-1 text-xs font-semibold text-neutral-500">
              To
              <input
                className="kbc-input mt-1"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </label>
          </div>
          <p className="mt-2 text-xs text-neutral-500">{described.text}</p>
          {described.defaultTitle !== null && (
            <label className="mt-3 block text-xs font-semibold text-neutral-500">
              Title
              <input
                className="kbc-input mt-1"
                value={title ?? described.defaultTitle}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={described.defaultTitle}
              />
            </label>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setStep(null)
                setErr(null)
              }}
              disabled={busy}
              className="flex-1 rounded-xl border border-neutral-300 p-3 text-center text-sm font-bold text-neutral-600 disabled:opacity-60"
            >
              Back
            </button>
            <button
              type="button"
              onClick={confirmStep}
              disabled={
                busy || !chosenValid || (step === 'fulfil' && described.defaultTitle === null)
              }
              className="flex-1 rounded-xl p-3 text-center text-sm font-extrabold text-white disabled:opacity-60"
              style={{ backgroundColor: KBC.cyan }}
            >
              {busy ? 'Working…' : 'Confirm'}
            </button>
          </div>
        </div>
      )}

      <div className="mt-5 space-y-2">
        {joinable && onIt && !step && (
          <button
            type="button"
            onClick={() => void run(() => leaveSession(event.id, user))}
            disabled={busy}
            className="w-full rounded-xl border p-3 text-center text-sm font-bold disabled:opacity-60"
            style={{ borderColor: KBC.pink, color: KBC.pink }}
          >
            Leave this session
          </button>
        )}
        {joinAction && !onIt && !step && (
          <button
            type="button"
            onClick={() => {
              // A request or session without clock times (typed into Google as
              // all-day) has no hours to adjust: join it as it is.
              if (!timed) {
                void run(() =>
                  joinAction === 'fulfil'
                    ? Promise.reject(new Error('That request has no start and end time to fulfil.'))
                    : joinSession(event.id, user),
                )
                return
              }
              setStep(joinAction)
            }}
            disabled={busy}
            className="w-full rounded-xl p-3 text-center text-sm font-extrabold text-white disabled:opacity-60"
            style={{ backgroundColor: KBC.cyan }}
          >
            {joinAction === 'fulfil' ? 'Fulfil this request' : 'Join this session'}
          </button>
        )}

        {editable && !step && (
          <button
            type="button"
            onClick={onEdit}
            disabled={busy}
            className="w-full rounded-xl border border-neutral-300 p-3 text-center text-sm font-semibold text-neutral-600 disabled:opacity-60"
          >
            Edit {kind === 'special' ? 'event' : 'session'}
          </button>
        )}

        {deletable && !step && (
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="w-full rounded-xl border p-3 text-center text-sm font-bold disabled:opacity-60"
            style={{ borderColor: KBC.pink, color: KBC.pink }}
          >
            {busy ? 'Working…' : deleteLabel}
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl p-3 text-center text-sm font-semibold text-neutral-500"
        >
          Close
        </button>
      </div>
    </Modal>
  )
}
