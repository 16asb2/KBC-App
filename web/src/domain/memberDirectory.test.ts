import { describe, expect, it } from 'vitest'
import {
  directoryViewFor,
  displayName,
  distinctLegalName,
  matchesDirectorySearch,
} from './memberDirectory'

const jane = {
  name: 'Jane Google',
  preferredName: 'JJ',
  legalName: 'Jane Q. Public',
  email: 'jane@example.com',
  preferredEmail: 'jj@work.example',
}

describe('directoryViewFor', () => {
  it('gives admins the full record and everyone else the limited one', () => {
    expect(directoryViewFor(true)).toBe('full')
    expect(directoryViewFor(false)).toBe('limited')
  })
})

describe('displayName', () => {
  it('prefers the preferred name, then the account name', () => {
    expect(displayName(jane)).toBe('JJ')
    expect(displayName({ ...jane, preferredName: '' })).toBe('Jane Google')
    expect(displayName({ name: undefined as unknown as string })).toBe('')
  })
})

describe('distinctLegalName', () => {
  it('returns the legal name when it differs from the display name', () => {
    expect(distinctLegalName(jane)).toBe('Jane Q. Public')
  })

  it('stays quiet when it would only repeat the display name', () => {
    expect(distinctLegalName({ name: 'Sam Lee', legalName: ' sam lee ' })).toBeNull()
    expect(distinctLegalName({ name: 'Sam Lee', legalName: '' })).toBeNull()
    expect(distinctLegalName({ name: 'Sam Lee' })).toBeNull()
  })
})

describe('matchesDirectorySearch', () => {
  it('matches everything on an empty search', () => {
    expect(matchesDirectorySearch(jane, '  ', 'limited')).toBe(true)
  })

  it('finds a member by any name in either view', () => {
    for (const view of ['full', 'limited'] as const) {
      expect(matchesDirectorySearch(jane, 'jj', view)).toBe(true)
      expect(matchesDirectorySearch(jane, 'q. pub', view)).toBe(true)
    }
  })

  it('searches contact details only in the full view', () => {
    expect(matchesDirectorySearch(jane, 'example.com', 'full')).toBe(true)
    expect(matchesDirectorySearch(jane, 'work.example', 'full')).toBe(true)
    expect(matchesDirectorySearch(jane, 'example.com', 'limited')).toBe(false)
  })

  it('does not search the hidden account name in the limited view', () => {
    expect(matchesDirectorySearch(jane, 'google', 'full')).toBe(true)
    expect(matchesDirectorySearch(jane, 'google', 'limited')).toBe(false)
  })

  it('survives a hand-written record missing its fields', () => {
    const bare = { name: undefined as unknown as string, email: undefined as unknown as string }
    expect(matchesDirectorySearch(bare, 'x', 'full')).toBe(false)
    expect(matchesDirectorySearch(bare, 'x', 'limited')).toBe(false)
  })
})
