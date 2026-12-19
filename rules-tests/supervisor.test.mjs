/**
 * Security-rules tests for what a supervisor may do to other members' records
 * in ../firestore.rules — isSupervisorDeskUpdate() and isBlankNewMember().
 *
 *   npm run test:emulated          (needs Java — the Firestore emulator is a JVM app)
 *
 * A supervisor used to be able to write any field of any member's record,
 * their own isAdmin included. These hold the narrower claim: the desk's three
 * jobs — signing someone in, spending punches, recording a purchase for an
 * admin to confirm — still work, and nothing else does.
 */

import test from 'node:test'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { deleteDoc, deleteField, doc, setDoc, updateDoc } from 'firebase/firestore'
import { createTestEnv } from './harness.mjs'

const testEnv = await createTestEnv(import.meta.url)

function member(overrides = {}) {
  return {
    name: 'Test Member',
    legalName: 'Test Member',
    photo: null,
    membershipAccessPass: 'none',
    membershipConfirmed: true,
    isAdmin: false,
    isSupervisor: false,
    punchPassRemaining: 0,
    memberSince: '2026-01-01T00:00:00.000Z',
    membershipStart: null,
    membershipExpiry: null,
    ...overrides,
  }
}

async function seed(id, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', id), data)
  })
}

function asUser(uid, email) {
  return testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore()
}

const stamp = { lastUpdatedBy: 'super@example.com', lastUpdatedAt: '2026-12-19T12:00:00.000Z' }

async function setup(memberOverrides = {}) {
  await seed('uid-super', member({ isSupervisor: true }))
  await seed('uid-admin', member({ isAdmin: true }))
  await seed('uid-jane', member(memberOverrides))
  return asUser('uid-super', 'super@example.com')
}

const jane = (db) => doc(db, 'users', 'uid-jane')

test.beforeEach(async () => {
  await testEnv.clearFirestore()
})

test.after(async () => {
  await testEnv.cleanup()
})

// ─── the desk still works ────────────────────────────────────────────────────

test('a supervisor can sign a member in', async () => {
  const db = await setup()
  await assertSucceeds(updateDoc(jane(db), { lastSignInAt: '2026-12-19T12:00:00.000Z', ...stamp }))
})

test('a supervisor can reset a sign-in when denying a pending entry', async () => {
  const db = await setup({ lastSignInAt: '2026-12-19T12:00:00.000Z' })
  await assertSucceeds(updateDoc(jane(db), { lastSignInAt: deleteField(), ...stamp }))
})

test("a supervisor can spend a member's punch, half or whole", async () => {
  const db = await setup({ membershipAccessPass: 'punch', punchPassRemaining: 5 })
  await assertSucceeds(updateDoc(jane(db), { punchPassRemaining: 4.5, lastSignInAt: 'now', ...stamp }))
  await assertSucceeds(updateDoc(jane(db), { punchPassRemaining: 3.5, ...stamp }))
})

test('a supervisor can record a punch pack bought at the desk, pending an admin', async () => {
  const db = await setup()
  await assertSucceeds(
    updateDoc(jane(db), {
      punchPassRemaining: 10,
      pendingPunches: 10,
      membershipAccessPass: 'punch',
      ...stamp,
    }),
  )
})

test('a supervisor can record a membership bought at the desk, unconfirmed', async () => {
  const db = await setup()
  await assertSucceeds(
    updateDoc(jane(db), {
      membershipAccessPass: 'annual',
      membershipConfirmed: false,
      membershipStart: '2026-12-19T00:00:00.000Z',
      membershipExpiry: '2027-12-19T00:00:00.000Z',
      pendingMembership: JSON.stringify({ label: 'Annual', price: '$300' }),
      lastSignInAt: 'now',
      ...stamp,
    }),
  )
})

test('a supervisor can add a blank walk-in', async () => {
  const db = await setup()
  await assertSucceeds(setDoc(doc(db, 'users', 'manual_1_abcde'), member()))
})

// ─── and nothing else ────────────────────────────────────────────────────────

test('a supervisor cannot make themselves an admin', async () => {
  const db = await setup()
  await assertFails(updateDoc(doc(db, 'users', 'uid-super'), { isAdmin: true }))
})

test('a supervisor cannot grant or revoke anyone a role', async () => {
  const db = await setup()
  await assertFails(updateDoc(jane(db), { isAdmin: true, ...stamp }))
  await assertFails(updateDoc(jane(db), { isSupervisor: true, ...stamp }))
  await assertFails(updateDoc(doc(db, 'users', 'uid-admin'), { isAdmin: false, ...stamp }))
})

test('a supervisor cannot confirm a purchase', async () => {
  const db = await setup({
    membershipAccessPass: 'annual',
    membershipConfirmed: false,
    pendingMembership: JSON.stringify({ label: 'Annual' }),
  })
  await assertFails(updateDoc(jane(db), { membershipConfirmed: true, pendingMembership: null, ...stamp }))
})

test('a supervisor cannot give a confirmed pass by leaving membershipConfirmed alone', async () => {
  // membershipConfirmed rests at true for a member holding nothing.
  const db = await setup()
  await assertFails(
    updateDoc(jane(db), {
      membershipAccessPass: 'annual',
      membershipStart: '2026-12-19T00:00:00.000Z',
      membershipExpiry: '2027-12-19T00:00:00.000Z',
      ...stamp,
    }),
  )
})

test("a supervisor cannot extend a member's confirmed membership", async () => {
  const db = await setup({
    membershipAccessPass: 'annual',
    membershipConfirmed: true,
    membershipStart: '2026-01-01T00:00:00.000Z',
    membershipExpiry: '2027-01-01T00:00:00.000Z',
  })
  await assertFails(updateDoc(jane(db), { membershipExpiry: '2030-01-01T00:00:00.000Z', ...stamp }))
})

test('a supervisor cannot add punches without flagging them for an admin', async () => {
  const db = await setup({ membershipAccessPass: 'punch', punchPassRemaining: 2 })
  await assertFails(updateDoc(jane(db), { punchPassRemaining: 12, ...stamp }))
})

test('a supervisor cannot clear a pending purchase', async () => {
  const db = await setup({ membershipAccessPass: 'punch', punchPassRemaining: 10, pendingPunches: 10 })
  await assertFails(updateDoc(jane(db), { pendingPunches: null, ...stamp }))
})

test("a supervisor cannot edit a member's names or anything else on the record", async () => {
  const db = await setup()
  await assertFails(updateDoc(jane(db), { legalName: 'Someone Else', ...stamp }))
  await assertFails(updateDoc(jane(db), { preferredName: 'JJ', ...stamp }))
  await assertFails(updateDoc(jane(db), { linkedFrom: 'x', ...stamp }))
})

test('a supervisor cannot delete a member', async () => {
  const db = await setup()
  await assertFails(deleteDoc(jane(db)))
})

test('a supervisor cannot create a record that already holds a pass or a role', async () => {
  const db = await setup()
  const ref = doc(db, 'users', 'manual_2_abcde')
  await assertFails(setDoc(ref, member({ isAdmin: true })))
  await assertFails(setDoc(ref, member({ isSupervisor: true })))
  await assertFails(setDoc(ref, member({ membershipAccessPass: 'annual' })))
  await assertFails(setDoc(ref, member({ punchPassRemaining: 10 })))
})

// ─── admins are unaffected ───────────────────────────────────────────────────

test('an admin can still change anything, and delete', async () => {
  await setup()
  const db = asUser('uid-admin', 'admin@example.com')
  await assertSucceeds(updateDoc(jane(db), { isSupervisor: true, legalName: 'Jane Q', membershipConfirmed: true }))
  await assertSucceeds(deleteDoc(jane(db)))
})

test('a supervisor editing their own profile still goes through the member rules', async () => {
  const db = await setup()
  await assertSucceeds(updateDoc(doc(db, 'users', 'uid-super'), { preferredName: 'Sup', lastUpdatedBy: 'self' }))
})
