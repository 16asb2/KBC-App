import { describe, expect, it } from 'vitest'
import type { CalendarEvent, CalendarParticipant } from '@/services/calendar'
import {
  buildTitle,
  defaultTitleFor,
  hasSupervisor,
  planMerge,
  resolveTitle,
  titleAfterRosterChange,
  touches,
  isParticipant,
  parseParticipants,
  participantsFor,
  reconstructParticipantsFromTitle,
} from './calendarSession'

const sup: CalendarParticipant = { uid: 'u1', name: 'Artur', role: 'supervisor' }
const mem: CalendarParticipant = { uid: 'u2', name: 'Garry', role: 'member' }
const adm: CalendarParticipant = { uid: 'u3', name: 'Pat', role: 'admin' }

function event(over: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'e1',
    summary: 'Artur (super)',
    start: { dateTime: '2026-08-23T16:00:00-04:00' },
    end: { dateTime: '2026-08-23T18:00:00-04:00' },
    ...over,
  }
}

function withParticipants(list: CalendarParticipant[], summary?: string): CalendarEvent {
  return event({
    summary: summary ?? buildTitle(list),
    extendedProperties: { private: { participants: JSON.stringify(list) } },
  })
}

describe('buildTitle', () => {
  it('marks supervisors and admins, but not members', () => {
    expect(buildTitle([sup, mem, adm])).toBe('Artur (super) + Garry + Pat (super)')
  })

  it('handles a lone member', () => {
    expect(buildTitle([mem])).toBe('Garry')
  })

  it('produces an empty title for an empty roster', () => {
    expect(buildTitle([])).toBe('')
  })
})

describe('parseParticipants', () => {
  it('reads a tracked roster', () => {
    expect(parseParticipants(withParticipants([sup, mem]))).toEqual([sup, mem])
  })

  it('returns nothing when the event has no extendedProperties', () => {
    expect(parseParticipants(event())).toEqual([])
  })

  it('survives malformed JSON rather than throwing', () => {
    const bad = event({ extendedProperties: { private: { participants: '{not json' } } })
    expect(parseParticipants(bad)).toEqual([])
  })

  it('ignores a non-array payload', () => {
    const odd = event({ extendedProperties: { private: { participants: '{"uid":"x"}' } } })
    expect(parseParticipants(odd)).toEqual([])
  })
})

describe('reconstructParticipantsFromTitle', () => {
  it('splits a multi-person title and detects (super)', () => {
    const got = reconstructParticipantsFromTitle('Artur (super) + Garry')
    expect(got.map((p) => [p.name, p.role])).toEqual([
      ['Artur', 'supervisor'],
      ['Garry', 'member'],
    ])
  })

  it('accepts the legacy (sup) spelling', () => {
    expect(reconstructParticipantsFromTitle('Chad (sup)')[0].role).toBe('supervisor')
  })

  // A session typed into Google Calendar by hand rarely uses the app's format.
  // The classifier reads those as sessions, so the roster has to read them the
  // same way — otherwise the event is joinable but nobody on it is supervising,
  // and the supervisor's name is "Artur super".
  it('reads a hand-typed marker, bracketed or not', () => {
    expect(reconstructParticipantsFromTitle('Artur super')).toEqual([
      { uid: 'legacy_0_artur', name: 'Artur', role: 'supervisor' },
    ])
    expect(reconstructParticipantsFromTitle('Super - Bea')[0]).toEqual({
      uid: 'legacy_0_bea',
      name: 'Bea',
      role: 'supervisor',
    })
    expect(reconstructParticipantsFromTitle('Artur super + Garry').map((p) => [p.name, p.role])).toEqual([
      ['Artur', 'supervisor'],
      ['Garry', 'member'],
    ])
  })

  it('marks reconstructed uids as legacy so they cannot collide with real ones', () => {
    const got = reconstructParticipantsFromTitle('Artur (super) + Garry')
    expect(got.every((p) => p.uid.startsWith('legacy_'))).toBe(true)
    expect(got[1].uid).toBe('legacy_1_garry')
  })
})

describe('participantsFor', () => {
  it('prefers the tracked roster over the title', () => {
    const e = withParticipants([sup, mem], 'Stale Title')
    expect(participantsFor(e).map((p) => p.name)).toEqual(['Artur', 'Garry'])
  })

  it('falls back to the title for a legacy event', () => {
    expect(participantsFor(event({ summary: 'Chris (super) + Elis' })).map((p) => p.name)).toEqual([
      'Chris',
      'Elis',
    ])
  })

  it('returns nothing for an event with neither', () => {
    expect(participantsFor(event({ summary: undefined }))).toEqual([])
  })
})

describe('isParticipant', () => {
  it('finds a tracked member by uid', () => {
    expect(isParticipant(withParticipants([sup, mem]), 'u2')).toBe(true)
  })

  it('is false for someone not on the event', () => {
    expect(isParticipant(withParticipants([sup]), 'u2')).toBe(false)
  })

  it('never matches a legacy event, whose uids are synthetic', () => {
    // Joining a legacy event appends rather than deduplicating — the safe way
    // to be wrong, since it can't silently drop someone.
    expect(isParticipant(event({ summary: 'Garry' }), 'u2')).toBe(false)
  })
})

describe('hasSupervisor', () => {
  it('is true for a supervisor', () => {
    expect(hasSupervisor([sup, mem])).toBe(true)
  })

  it('is true for an admin', () => {
    expect(hasSupervisor([adm, mem])).toBe(true)
  })

  it('is false once only members remain', () => {
    expect(hasSupervisor([mem])).toBe(false)
  })

  it('is false for an empty roster', () => {
    expect(hasSupervisor([])).toBe(false)
  })
})

// Interval helpers work in plain hours on a fixed day; the logic is
// timezone-agnostic because it compares Date instants.
const at = (h: number) => new Date(`2026-08-23T${String(h).padStart(2, '0')}:00:00Z`)
const iv = (a: number, b: number) => ({ start: at(a), end: at(b) })

describe('titles', () => {
  it('generates session and climber titles from the roster', () => {
    expect(defaultTitleFor('session', [sup, mem])).toBe('Artur (super) + Garry')
    expect(defaultTitleFor('climber', [mem])).toBe('Garry')
  })

  it('leaves a special event to be named by its author', () => {
    expect(defaultTitleFor('special', [sup])).toBe('')
  })

  it('treats a blank or generated title as not custom', () => {
    expect(resolveTitle('', 'session', [sup])).toEqual({ summary: 'Artur (super)', custom: false })
    expect(resolveTitle('  Artur (super) ', 'session', [sup])).toEqual({
      summary: 'Artur (super)',
      custom: false,
    })
    expect(resolveTitle(undefined, 'climber', [mem])).toEqual({ summary: 'Garry', custom: false })
  })

  it('keeps a typed title, trimmed, as custom', () => {
    expect(resolveTitle(' Bouldering night ', 'session', [sup])).toEqual({
      summary: 'Bouldering night',
      custom: true,
    })
  })

  it('keeps a custom title when the roster changes, and rebuilds a generated one', () => {
    const custom = event({
      summary: 'Bouldering night',
      extendedProperties: { private: { customTitle: 'true' } },
    })
    expect(titleAfterRosterChange(custom, 'session', [sup, mem])).toBe('Bouldering night')
    const generated = event({ extendedProperties: { private: { customTitle: 'false' } } })
    expect(titleAfterRosterChange(generated, 'session', [sup, mem])).toBe('Artur (super) + Garry')
  })
})

describe('touches', () => {
  it('counts overlapping and back-to-back intervals, not ones with a gap', () => {
    expect(touches(iv(12, 14), iv(13, 15))).toBe(true)
    expect(touches(iv(12, 13), iv(13, 15))).toBe(true)
    expect(touches(iv(12, 13), iv(14, 15))).toBe(false)
  })
})

describe('planMerge', () => {
  const c = (id: string, a: number, b: number) => ({ id, interval: iv(a, b) })

  it('leaves an entry alone when nothing of its owner touches it', () => {
    expect(planMerge(iv(12, 13), [c('x', 15, 16)])).toEqual({ interval: iv(12, 13), absorbed: [] })
  })

  it('joins back-to-back entries into one, either side', () => {
    // Brooke at 12–1, 1–3 and 3–4 is one stretch of climbing, not three.
    const got = planMerge(iv(13, 15), [c('a', 12, 13), c('b', 15, 16)])
    expect(got.interval).toEqual(iv(12, 16))
    expect(got.absorbed.sort()).toEqual(['a', 'b'])
  })

  it('swallows an overlapping entry and keeps the wider span', () => {
    expect(planMerge(iv(12, 14), [c('a', 11, 13)])).toEqual({
      interval: iv(11, 14),
      absorbed: ['a'],
    })
  })

  it('follows a chain that only touches once the span has grown', () => {
    // 15–16 only touches 14–15, which only touches the target once 13–14 joins.
    const got = planMerge(iv(12, 13), [c('far', 15, 16), c('mid', 14, 15), c('near', 13, 14)])
    expect(got.interval).toEqual(iv(12, 16))
    expect(got.absorbed.sort()).toEqual(['far', 'mid', 'near'])
  })
})
