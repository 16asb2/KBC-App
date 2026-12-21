import { describe, expect, it } from 'vitest'
import {
  describeBoulderUpdate,
  describeClimb,
  describeEventTimes,
  describeLogEntry,
  describeProfileUpdate,
  isLoggableProfileUpdate,
} from '@/domain/activityLog'
import { PRIVATE_FIELDS } from '@/domain/memberPrivacy'

describe('describeProfileUpdate', () => {
  it('lists only what changed, since forms send every field', () => {
    const before = { preferredName: 'Bea', phone: '555-0100', legalName: 'Beatrice Hall' }
    const a = describeProfileUpdate(before, { ...before, preferredName: 'Bee' })
    expect(a).toEqual({ action: 'Edited a profile', detail: 'preferred name: Bea → Bee' })
  })

  it('is null when nothing changed, blank and absent being the same', () => {
    expect(describeProfileUpdate({}, { phone: '', emergencyContact: null })).toBeNull()
  })

  it('never quotes a private field, old value or new', () => {
    for (const key of PRIVATE_FIELDS) {
      for (const before of [{ [key]: 'OLDSECRET' }, null]) {
        const a = describeProfileUpdate(before, { [key]: 'NEWSECRET' })
        expect(a?.detail ?? '').not.toMatch(/SECRET/)
      }
    }
  })

  it('names roles and passes with their values', () => {
    expect(describeProfileUpdate({ isAdmin: false }, { isAdmin: true })).toEqual({
      action: 'Changed a role',
      detail: 'admin: no → yes',
    })
    expect(describeProfileUpdate({ punchPassRemaining: 5 }, { punchPassRemaining: 4.5 })).toEqual({
      action: 'Changed a pass or punches',
      detail: 'punches: 5 → 4.5',
    })
  })

  it('does not count the sign-in stamp, which has its own row', () => {
    expect(isLoggableProfileUpdate({ lastSignInAt: '2026-12-21T10:00:00.000Z' })).toBe(false)
    expect(isLoggableProfileUpdate({ lastSignInAt: 'x', punchPassRemaining: 4 })).toBe(true)
  })
})

describe('describeLogEntry', () => {
  const entry = { timestamp: '', userId: 'jane', userName: 'Jane', accessType: 'Annual pass' }

  it('tells signing in from being signed in', () => {
    expect(describeLogEntry(entry, 'jane').action).toBe('Signed in')
    expect(describeLogEntry(entry, 'artur').action).toBe('Signed a member in')
  })

  it('tells purchases and vouchers from visits', () => {
    expect(describeLogEntry({ ...entry, notes: 'Purchased: Annual $450' }, 'jane').action).toBe(
      'Recorded a purchase',
    )
    expect(describeLogEntry({ ...entry, notes: 'Voucher code: 12' }, 'jane').action).toBe(
      'Used a voucher',
    )
  })
})

describe('describeBoulderUpdate', () => {
  it('tells voting from removing a vote, yours or theirs', () => {
    const act = (was: object, now: object) =>
      describeBoulderUpdate({ gradeVotes: was }, { gradeVotes: now }, 'me')?.action
    expect(act({}, { me: 2 })).toBe('Voted on a grade')
    expect(act({ me: 2 }, {})).toBe('Removed their grade vote')
    expect(act({ me: 2, you: 1 }, { me: 2 })).toBe('Removed someone’s grade vote')
  })

  it('lists changed fields only', () => {
    const before = { name: 'Slab', tapeColor: 'Red', locations: ['Cave'] }
    expect(
      describeBoulderUpdate(before, { ...before, tapeColor: 'Blue', thumb: 'data:…' }, 'me'),
    ).toEqual({ action: 'Edited a boulder', detail: 'tape: Red → Blue' })
  })
})

describe('describeClimb', () => {
  it('names a climb at KBC and nothing about one elsewhere', () => {
    expect(describeClimb({ locationId: 'kbc', name: 'Slab', type: 'ascent' })).toBe('Slab · ascent')
    expect(describeClimb({ locationId: 'x1', name: 'Secret crag' })).not.toMatch(/Secret/)
    expect(describeClimb(null)).not.toMatch(/undefined|null/)
  })
})

describe('describeEventTimes', () => {
  it('gives the time in Kingston wherever it is read', () => {
    const text = describeEventTimes({
      start: { dateTime: '2026-12-21T22:00:00Z' },
      end: { dateTime: '2026-12-22T00:00:00Z' },
    })
    expect(text).toMatch(/21/)
    expect(text).toMatch(/5:00/)
    expect(text).toMatch(/7:00/)
  })

  it('handles all-day events', () => {
    expect(describeEventTimes({ start: { date: '2026-12-25' }, end: { date: '2026-12-26' } })).toBe(
      '2026-12-25, all day',
    )
  })
})
