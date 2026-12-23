import { describe, expect, it } from 'vitest'
import adminHtml from '../../../admin-web/index.html?raw'
import { PRIVATE_FIELDS, STAFF_FIELDS } from './memberPrivacy'

// The list of private member fields exists twice: here, and hand-copied into
// `admin-web/index.html`, which has no bundler and no test run of its own.
// The two drifting apart is not cosmetic. A field private here but not there
// would be written onto the main record — readable by every member — by every
// save the panel makes. See memberSort.adminMirror.test.ts for the pattern.

function adminList(name: string): string[] {
  const match = adminHtml.match(new RegExp(`const ${name}=\\[([^\\]]*)\\]`))
  if (!match) throw new Error(`could not find ${name} in admin-web/index.html`)
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
}

const adminPrivateFields = () => adminList('PRIVATE_FIELDS')

describe('admin-web PRIVATE_FIELDS', () => {
  it('names exactly the fields the app treats as private', () => {
    expect([...adminPrivateFields()].sort()).toEqual([...PRIVATE_FIELDS].sort())
  })
})

// The same for the staff fields — the legal name. One the panel did not know
// was a staff field would be written onto users/{uid}, which the rules refuse.
describe('admin-web STAFF_FIELDS', () => {
  it('names exactly the fields the app keeps on the staff document', () => {
    expect([...adminList('STAFF_FIELDS')].sort()).toEqual([...STAFF_FIELDS].sort())
  })
})
