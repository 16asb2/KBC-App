import { describe, expect, it } from 'vitest'
import {
  PRIVATE_FIELDS,
  emailKeyOf,
  isPrivateField,
  lastUpdatedByFor,
  mergePrivateFields,
  splitProfileFields,
  withEmailKey,
  withoutPrivateFields,
} from './memberPrivacy'

describe('PRIVATE_FIELDS', () => {
  it('covers contact details, emergency contact, notes and waivers', () => {
    for (const key of [
      'email',
      'phone',
      'preferredEmail',
      'additionalEmails',
      'emergencyContact',
      'additionalComments',
      'waiverMembership',
      'waiverLiability',
    ]) {
      expect(isPrivateField(key)).toBe(true)
    }
  })

  it('leaves what supervisors and the claim flow need on the main record', () => {
    for (const key of [
      'name',
      'preferredName',
      'legalName',
      'membershipAccessPass',
      'membershipConfirmed',
      'punchPassRemaining',
      'isAdmin',
      'isSupervisor',
      'linkedFrom',
      'lastSignInAt',
      'memberSince',
    ]) {
      expect(isPrivateField(key)).toBe(false)
    }
  })
})

describe('splitProfileFields', () => {
  it('sends each key to its own document and loses nothing', () => {
    const { main, priv } = splitProfileFields({
      legalName: 'Jane Public',
      punchPassRemaining: 4.5,
      phone: '+16135550123',
      preferredEmail: undefined,
    })
    expect(main).toEqual({ legalName: 'Jane Public', punchPassRemaining: 4.5 })
    expect(priv).toEqual({ phone: '+16135550123', preferredEmail: undefined })
    expect('preferredEmail' in priv).toBe(true)
  })

  it('returns empty halves rather than omitting them', () => {
    expect(splitProfileFields({ lastSignInAt: 'x' }).priv).toEqual({})
    expect(splitProfileFields({ phone: 'x' }).main).toEqual({})
  })
})

describe('emailKeyOf / withEmailKey', () => {
  it('normalises the way the rules compare', () => {
    expect(emailKeyOf('  Jane@Example.COM ')).toBe('jane@example.com')
    expect(emailKeyOf(undefined)).toBe('')
  })

  it('keeps emailKey in step with email', () => {
    expect(withEmailKey({ email: 'Jane@Example.com', phone: '1' })).toEqual({
      email: 'Jane@Example.com',
      emailKey: 'jane@example.com',
      phone: '1',
    })
  })

  it('leaves a write that does not touch email alone', () => {
    expect(withEmailKey({ phone: '1' })).toEqual({ phone: '1' })
  })

  it('clears the key when the address is cleared', () => {
    expect(withEmailKey({ email: '' })).toEqual({ email: '', emailKey: undefined })
  })
})

describe('mergePrivateFields', () => {
  const main = { uid: 'u1', name: 'Jane', email: 'old@example.com', phone: '+1 old' }

  it('prefers the private document', () => {
    expect(mergePrivateFields(main, { email: 'new@example.com' })).toEqual({
      ...main,
      email: 'new@example.com',
    })
  })

  it('falls back to legacy fields still on the main record', () => {
    expect(mergePrivateFields(main, {}).phone).toBe('+1 old')
    expect(mergePrivateFields(main, null)).toBe(main)
  })

  it('ignores keys the private document does not own', () => {
    const merged = mergePrivateFields(main, { isAdmin: true } as never)
    expect('isAdmin' in merged).toBe(false)
  })
})

describe('withoutPrivateFields', () => {
  it('strips every private key and nothing else', () => {
    const record = Object.fromEntries([
      ...PRIVATE_FIELDS.map((k) => [k, 'secret']),
      ['legalName', 'Jane Public'],
      ['punchPassRemaining', 3],
    ])
    expect(withoutPrivateFields(record)).toEqual({ legalName: 'Jane Public', punchPassRemaining: 3 })
  })
})

describe('lastUpdatedByFor', () => {
  it("records 'self' for a member's own edit, so their address is not published", () => {
    expect(lastUpdatedByFor('u1', 'u1', 'jane@example.com')).toBe('self')
  })

  it('records the staff address for an edit to someone else', () => {
    expect(lastUpdatedByFor('staff', 'u1', 'staff@example.com')).toBe('staff@example.com')
    expect(lastUpdatedByFor(null, 'u1', 'system')).toBe('system')
  })
})
