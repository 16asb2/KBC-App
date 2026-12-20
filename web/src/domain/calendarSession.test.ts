import { describe, expect, it } from 'vitest'
import type { CalendarEvent, CalendarParticipant } from '@/services/calendar'
import {
  buildTitle,
  classifyOverlap,
  defaultTitleFor,
  hasSupervisor,
  intersect,
  planFulfil,
  planJoin,
  resolveTitle,
  splitByCoverage,
  titleAfterRosterChange,
  isParticipant,
  parseParticipants,
  participantsFor,
  reconstructParticipantsFromTitle,
  subtractIntervals,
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
const hours = (list: { start: Date; end: Date }[]) =>
  list.map((i) => [i.start.getUTCHours(), i.end.getUTCHours()])

describe('subtractIntervals', () => {
  it('returns the whole span when nothing overlaps', () => {
    expect(hours(subtractIntervals(at(10), at(14), [iv(16, 18)]))).toEqual([[10, 14]])
  })

  it('removes a covered middle, leaving two pieces', () => {
    expect(hours(subtractIntervals(at(10), at(18), [iv(12, 14)]))).toEqual([
      [10, 12],
      [14, 18],
    ])
  })

  it('trims the front when the overlap starts earlier', () => {
    expect(hours(subtractIntervals(at(10), at(14), [iv(8, 12)]))).toEqual([[12, 14]])
  })

  it('trims the back when the overlap runs later', () => {
    expect(hours(subtractIntervals(at(10), at(14), [iv(12, 16)]))).toEqual([[10, 12]])
  })

  it('returns nothing when fully covered', () => {
    expect(subtractIntervals(at(10), at(14), [iv(8, 18)])).toEqual([])
  })

  it('handles several overlaps at once, regardless of the order given', () => {
    const got = subtractIntervals(at(8), at(20), [iv(16, 18), iv(10, 12)])
    expect(hours(got)).toEqual([
      [8, 10],
      [12, 16],
      [18, 20],
    ])
  })

  it('treats touching-but-not-overlapping as no overlap', () => {
    expect(hours(subtractIntervals(at(10), at(14), [iv(14, 16)]))).toEqual([[10, 14]])
  })
})

describe('classifyOverlap', () => {
  const slot = iv(12, 16)

  it('leaves a request that ends before the slot', () => {
    expect(classifyOverlap(iv(8, 12), slot)).toBe('none')
  })

  it('leaves a request that starts after the slot', () => {
    expect(classifyOverlap(iv(16, 20), slot)).toBe('none')
  })

  it('deletes a request the slot swallows', () => {
    expect(classifyOverlap(iv(13, 15), slot)).toBe('contained')
  })

  it('treats an exactly-equal request as contained', () => {
    expect(classifyOverlap(iv(12, 16), slot)).toBe('contained')
  })

  it('splits a request that extends past both ends', () => {
    expect(classifyOverlap(iv(10, 18), slot)).toBe('spans')
  })

  it('trims the end of a request that started first', () => {
    expect(classifyOverlap(iv(10, 14), slot)).toBe('trim-end')
  })

  it('trims the start of a request that runs later', () => {
    expect(classifyOverlap(iv(14, 18), slot)).toBe('trim-start')
  })
})

describe('titles', () => {
  it('generates a request title with the marker once, after every name', () => {
    expect(defaultTitleFor('request', [mem])).toBe('Garry (requested)')
    expect(defaultTitleFor('request', [mem, { ...mem, uid: 'u9', name: 'Andy' }])).toBe(
      'Garry + Andy (requested)',
    )
  })

  it('generates session and climber titles from the roster', () => {
    expect(defaultTitleFor('session', [sup, mem])).toBe('Artur (super) + Garry')
    expect(defaultTitleFor('climber', [mem])).toBe('Garry')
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

describe('intersect / splitByCoverage', () => {
  it('finds the shared stretch, and nothing for intervals that only touch', () => {
    expect(intersect(iv(12, 16), iv(14, 18))).toEqual(iv(14, 16))
    expect(intersect(iv(12, 14), iv(14, 18))).toBeNull()
  })

  it('cuts a span into covered and uncovered pieces', () => {
    expect(splitByCoverage(iv(12, 18), [iv(14, 16)])).toEqual({
      covered: [iv(14, 16)],
      uncovered: [iv(12, 14), iv(16, 18)],
    })
  })

  it('merges coverage from back-to-back sessions into one covered piece', () => {
    expect(splitByCoverage(iv(13, 17), [iv(12, 15), iv(15, 18)])).toEqual({
      covered: [iv(13, 17)],
      uncovered: [],
    })
  })
})

describe('planJoin', () => {
  const session = iv(16, 20)

  it('joins the roster at the same hours, whoever you are', () => {
    expect(planJoin(session, iv(16, 20), false, [session])).toEqual({ kind: 'roster' })
    expect(planJoin(session, iv(16, 20), true, [session])).toEqual({ kind: 'roster' })
  })

  it('opens a new supervised session for a supervisor at other hours', () => {
    expect(planJoin(session, iv(17, 19), true, [session])).toEqual({ kind: 'newSession' })
  })

  it('gives a member a climber entry inside supervised hours', () => {
    expect(planJoin(session, iv(17, 19), false, [session])).toEqual({
      kind: 'memberEntries',
      climber: [iv(17, 19)],
      requests: [],
    })
  })

  it('turns the part of a member\'s hours no supervisor covers into a request', () => {
    expect(planJoin(session, iv(15, 19), false, [session])).toEqual({
      kind: 'memberEntries',
      climber: [iv(16, 19)],
      requests: [iv(15, 16)],
    })
  })
})

describe('planFulfil', () => {
  const request = iv(16, 20)

  it('merges when the supervisor takes the exact hours', () => {
    expect(planFulfil(request, iv(16, 20))).toEqual({ kind: 'merge' })
  })

  it('refuses hours that miss the request', () => {
    expect(planFulfil(request, iv(10, 12))).toEqual({ kind: 'disjoint' })
    expect(planFulfil(request, iv(20, 22))).toEqual({ kind: 'disjoint' })
  })

  it('keeps the shared stretch as the requester\'s entry and the rest as requests', () => {
    expect(planFulfil(request, iv(17, 19))).toEqual({
      kind: 'split',
      climber: iv(17, 19),
      remainders: [iv(16, 17), iv(19, 20)],
    })
  })

  it('leaves no request when the supervisor covers all of it and more', () => {
    expect(planFulfil(request, iv(15, 21))).toEqual({
      kind: 'split',
      climber: iv(16, 20),
      remainders: [],
    })
  })
})
