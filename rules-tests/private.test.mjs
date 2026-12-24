/**
 * Security-rules tests for userPrivate/{uid} in ../firestore.rules, and for
 * the users/{uid} branches that now look an address up there.
 *
 *   npm run test:emulated          (needs Java — the Firestore emulator is a JVM app)
 *
 * userPrivate holds what a member's record keeps private: email, phone,
 * emergency contact, staff notes, signed waivers. The claim this file holds
 * honest is that only the member and admins can read it — not supervisors, and
 * not another member who knows the uid or the legal name. The one exception is
 * deliberately narrow: a member may find the record filed under their OWN
 * verified address, which is how setup joins a returning member to the record
 * the gym already holds.
 */

import test from 'node:test'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { createTestEnv } from './harness.mjs'

const testEnv = await createTestEnv(import.meta.url)

/** A main record as it looks after the migration: no address on it. */
function main(overrides = {}) {
  return {
    preferredName: 'Test',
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

/** The private half, as services/profiles.ts writes it. */
function priv(email, overrides = {}) {
  return {
    email,
    emailKey: email.toLowerCase(),
    phone: '+16135550123',
    emergencyContact: JSON.stringify({ name: 'Kin', relationship: 'Partner', phone: '+16135550199' }),
    ...overrides,
  }
}

async function seed(path, id, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path, id), data)
  })
}

function asUser(uid, email, verified = true) {
  return testEnv.authenticatedContext(uid, { email, email_verified: verified }).firestore()
}

async function seedStaff() {
  await seed('users', 'uid-admin', main({ isAdmin: true }))
  await seed('users', 'uid-super', main({ isSupervisor: true }))
  await seed('users', 'uid-member', main())
}

test.beforeEach(async () => {
  await testEnv.clearFirestore()
})

test.after(async () => {
  await testEnv.cleanup()
})

// ─── read ────────────────────────────────────────────────────────────────────

test('a member can read their own private record', async () => {
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  await assertSucceeds(getDoc(doc(asUser('uid-jane', 'jane@example.com'), 'userPrivate', 'uid-jane')))
})

test('a member reading their own record that does not exist yet is not refused', async () => {
  await assertSucceeds(getDoc(doc(asUser('uid-jane', 'jane@example.com'), 'userPrivate', 'uid-jane')))
})

test("a member cannot read another member's private record", async () => {
  await seedStaff()
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  await assertFails(getDoc(doc(asUser('uid-member', 'member@example.com'), 'userPrivate', 'uid-jane')))
})

test("a supervisor cannot read a member's private record", async () => {
  await seedStaff()
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  await assertFails(getDoc(doc(asUser('uid-super', 'super@example.com'), 'userPrivate', 'uid-jane')))
})

test("an admin can read a member's private record", async () => {
  await seedStaff()
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  await assertSucceeds(getDoc(doc(asUser('uid-admin', 'admin@example.com'), 'userPrivate', 'uid-jane')))
})

test('the super-admin can read a private record without a member document', async () => {
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  const db = asUser('uid-root', 'kingstonboulderingcooperative@gmail.com')
  await assertSucceeds(getDoc(doc(db, 'userPrivate', 'uid-jane')))
})

// ─── list ────────────────────────────────────────────────────────────────────

test('an admin can list every private record', async () => {
  await seedStaff()
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  await assertSucceeds(getDocs(collection(asUser('uid-admin', 'admin@example.com'), 'userPrivate')))
})

test('a supervisor cannot list private records', async () => {
  await seedStaff()
  await assertFails(getDocs(collection(asUser('uid-super', 'super@example.com'), 'userPrivate')))
})

test('a new member can find the record filed under their own address', async () => {
  await seed('userPrivate', 'manual_1', priv('newbie@example.com'))
  const db = asUser('uid-newbie', 'Newbie@Example.com')
  await assertSucceeds(
    getDocs(
      query(
        collection(db, 'userPrivate'),
        where('emailKey', '==', 'newbie@example.com'),
        limit(1),
      ),
    ),
  )
})

test("a member cannot look up a record filed under someone else's address", async () => {
  await seed('userPrivate', 'manual_1', priv('victim@example.com'))
  const db = asUser('uid-attacker', 'attacker@example.com')
  await assertFails(
    getDocs(query(collection(db, 'userPrivate'), where('emailKey', '==', 'victim@example.com'))),
  )
})

test('an unverified address cannot be used to look a record up', async () => {
  await seed('userPrivate', 'manual_1', priv('victim@example.com'))
  const db = asUser('uid-attacker', 'victim@example.com', false)
  await assertFails(
    getDocs(query(collection(db, 'userPrivate'), where('emailKey', '==', 'victim@example.com'))),
  )
})

test('a member cannot list private records unfiltered', async () => {
  await seed('userPrivate', 'manual_1', priv('jane@example.com'))
  await assertFails(getDocs(collection(asUser('uid-jane', 'jane@example.com'), 'userPrivate')))
})

// ─── write: the member ───────────────────────────────────────────────────────

test('a member can create and edit their own private record', async () => {
  const db = asUser('uid-jane', 'jane@example.com')
  await assertSucceeds(setDoc(doc(db, 'userPrivate', 'uid-jane'), priv('jane@example.com')))
  await assertSucceeds(updateDoc(doc(db, 'userPrivate', 'uid-jane'), { phone: '+16135550000' }))
})

test('a member cannot file their record under an address that is not theirs', async () => {
  const db = asUser('uid-jane', 'jane@example.com')
  await assertFails(
    setDoc(doc(db, 'userPrivate', 'uid-jane'), priv('newcomer@example.com')),
  )
})

test('a member cannot repoint emailKey after the fact', async () => {
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  const db = asUser('uid-jane', 'jane@example.com')
  await assertFails(
    updateDoc(doc(db, 'userPrivate', 'uid-jane'), { emailKey: 'newcomer@example.com' }),
  )
})

test("a member cannot write another member's private record", async () => {
  await seedStaff()
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  const db = asUser('uid-member', 'member@example.com')
  await assertFails(updateDoc(doc(db, 'userPrivate', 'uid-jane'), { phone: '+1' }))
})

test('a member cannot delete their own private record', async () => {
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  await assertFails(deleteDoc(doc(asUser('uid-jane', 'jane@example.com'), 'userPrivate', 'uid-jane')))
})

// ─── write: staff ────────────────────────────────────────────────────────────

test("a supervisor can create a walk-in's private record at the desk", async () => {
  await seedStaff()
  const db = asUser('uid-super', 'super@example.com')
  await assertSucceeds(
    setDoc(doc(db, 'userPrivate', 'manual_123_abcde'), priv('walkin@example.com')),
  )
})

test("a supervisor cannot write contact details onto an existing member's record", async () => {
  await seedStaff()
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  const db = asUser('uid-super', 'super@example.com')
  await assertFails(updateDoc(doc(db, 'userPrivate', 'uid-jane'), { phone: '+1' }))
  await assertFails(
    setDoc(doc(db, 'userPrivate', 'uid-other'), { phone: '+1', updatedAt: 'now' }),
  )
})

test('a supervisor can record a waiver they witnessed', async () => {
  await seedStaff()
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  const db = asUser('uid-super', 'super@example.com')
  const waiver = JSON.stringify({ signedAt: 'now', signedBy: 'Test Member' })
  await assertSucceeds(
    updateDoc(doc(db, 'userPrivate', 'uid-jane'), { waiverLiability: waiver, updatedAt: 'now' }),
  )
  // …including for a member who has no private record yet.
  await assertSucceeds(
    setDoc(doc(db, 'userPrivate', 'uid-member'), { waiverLiability: waiver, updatedAt: 'now' }),
  )
})

test('an admin can edit and delete any private record', async () => {
  await seedStaff()
  await seed('userPrivate', 'uid-jane', priv('jane@example.com'))
  const db = asUser('uid-admin', 'admin@example.com')
  await assertSucceeds(updateDoc(doc(db, 'userPrivate', 'uid-jane'), { phone: '+1', emailKey: 'x@y.z' }))
  await assertSucceeds(deleteDoc(doc(db, 'userPrivate', 'uid-jane')))
})

// ─── the email claim, with the address where the migration puts it ──────────

test('a pre-registered supervisor links on first sign-in by the address in userPrivate', async () => {
  await seed('users', 'manual_1', main({ isSupervisor: true }))
  await seed('userPrivate', 'manual_1', priv('super@example.com'))
  const db = asUser('uid-new', 'super@example.com')
  await assertSucceeds(
    setDoc(doc(db, 'users', 'uid-new'), main({ isSupervisor: true, linkedFrom: 'manual_1' })),
  )
})

test("linkedFrom cannot carry roles from a record filed under someone else's address", async () => {
  await seed('users', 'admin_doc', main({ isAdmin: true }))
  await seed('userPrivate', 'admin_doc', priv('realadmin@example.com'))
  const db = asUser('uid-attacker', 'attacker@example.com')
  await assertFails(
    setDoc(doc(db, 'users', 'uid-attacker'), main({ isAdmin: true, linkedFrom: 'admin_doc' })),
  )
})

test('after an email claim, the member removes both halves of the old record', async () => {
  await seed('users', 'manual_1', main({ lastSignInAt: '2026-08-30T18:00:00.000Z' }))
  await seed('userPrivate', 'manual_1', priv('claimer@example.com'))
  await seed('users', 'uid-claimer', main({ linkedFrom: 'manual_1' }))
  const db = asUser('uid-claimer', 'claimer@example.com')
  // Main first — its delete rule reads the private half to check the address.
  await assertSucceeds(deleteDoc(doc(db, 'users', 'manual_1')))
  await assertSucceeds(deleteDoc(doc(db, 'userPrivate', 'manual_1')))
})

test("a member cannot delete a private record filed under someone else's address", async () => {
  await seed('userPrivate', 'manual_1', priv('victim@example.com'))
  await seed('users', 'uid-attacker', main({ linkedFrom: 'manual_1' }))
  const db = asUser('uid-attacker', 'attacker@example.com')
  await assertFails(deleteDoc(doc(db, 'userPrivate', 'manual_1')))
})

test('a legal-name claim cannot read the private half of the record it claimed', async () => {
  await seed('users', 'manual_1', main())
  await seed('userStaff', 'manual_1', { legalName: 'Jane Public', legalNameKey: 'jane public' })
  await seed('userPrivate', 'manual_1', priv('jane.old@example.com'))
  await seed('users', 'uid-claimer', main({ linkedFrom: 'manual_1' }))
  await seed('userStaff', 'uid-claimer', { legalName: 'Jane Public', legalNameKey: 'jane public' })
  const db = asUser('uid-claimer', 'stranger@example.com')
  await assertFails(getDoc(doc(db, 'userPrivate', 'manual_1')))
  // The main record still goes, as it always could — the membership is
  // already on their account.
  await assertSucceeds(deleteDoc(doc(db, 'users', 'manual_1')))
})
