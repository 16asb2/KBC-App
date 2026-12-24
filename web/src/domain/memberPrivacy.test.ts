import { describe, expect, it } from 'vitest'
import {
  PRIVATE_FIELDS,
  STAFF_FIELDS,
  emailKeyOf,
  isPrivateField,
  isStaffField,
  lastUpdatedByFor,
  mergePrivateFields,
  mergeStaffFields,
  splitProfileFields,
  withEmailKey,
  withLegalNameKey,
  withoutPrivateFields,
  withoutStaffFields,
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

  it('leaves what supervisors need, bar the legal name, on the main record', () => {
    for (const key of [
      'preferredName',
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
    expect(main).toEqual({ punchPassRemaining: 4.5 })
    expect(priv).toEqual({ phone: '+16135550123', preferredEmail: undefined })
    expect('preferredEmail' in priv).toBe(true)
    expect(splitProfileFields({ legalName: 'Jane Public' }).staff).toEqual({ legalName: 'Jane Public' })
  })

  it('drops the retired account name rather than storing it anywhere', () => {
    const { main, priv, staff } = splitProfileFields({ name: 'Jane Google', preferredName: 'Jane' })
    expect(main).toEqual({ preferredName: 'Jane' })
    expect(priv).toEqual({})
    expect(staff).toEqual({})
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

describe('staff fields', () => {
  it('are the legal name and its lookup key, and nothing private', () => {
    expect([...STAFF_FIELDS].sort()).toEqual(['legalName', 'legalNameKey'])
    for (const key of STAFF_FIELDS) expect(isPrivateField(key)).toBe(false)
    expect(isStaffField('preferredName')).toBe(false)
  })

  it('keep legalNameKey in step with legalName', () => {
    expect(withLegalNameKey({ legalName: '  José  Ruiz ' })).toEqual({
      legalName: '  José  Ruiz ',
      legalNameKey: 'jose ruiz',
    })
    expect(withLegalNameKey({ legalName: '' })).toEqual({ legalName: '', legalNameKey: undefined })
    expect(withLegalNameKey({ updatedAt: 'x' })).toEqual({ updatedAt: 'x' })
  })

  it('merge with the staff document winning', () => {
    const main = { uid: 'u1', legalName: 'Old Name' }
    expect(mergeStaffFields(main, { legalName: 'New Name' }).legalName).toBe('New Name')
    expect(mergeStaffFields(main, null)).toBe(main)
  })

  it('come off a record shown to members, with the retired name', () => {
    expect(
      withoutStaffFields({ name: 'Jane Google', legalName: 'Jane Public', legalNameKey: 'jane public', preferredName: 'Jane' }),
    ).toEqual({ preferredName: 'Jane' })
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
