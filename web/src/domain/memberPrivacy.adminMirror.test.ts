import { describe, expect, it } from 'vitest'
import adminHtml from '../../../admin-web/index.html?raw'
import { PRIVATE_FIELDS } from './memberPrivacy'

// The list of private member fields exists twice: here, and hand-copied into
// `admin-web/index.html`, which has no bundler and no test run of its own.
// The two drifting apart is not cosmetic. A field private here but not there
// would be written onto the main record — readable by every member — by every
// save the panel makes. See memberSort.adminMirror.test.ts for the pattern.

function adminPrivateFields(): string[] {
  const match = adminHtml.match(/const PRIVATE_FIELDS=\[([^\]]*)\]/)
  if (!match) throw new Error('could not find PRIVATE_FIELDS in admin-web/index.html')
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
}

describe('admin-web PRIVATE_FIELDS', () => {
  it('names exactly the fields the app treats as private', () => {
    expect([...adminPrivateFields()].sort()).toEqual([...PRIVATE_FIELDS].sort())
  })
})
