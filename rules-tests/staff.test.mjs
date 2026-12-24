/**
 * Security-rules tests for userStaff/{uid} in ../firestore.rules, and for the
 * users/{uid} rule that keeps legal names and account names off the record
 * every member can read.
 *
 *   npm run test:emulated          (needs Java — the Firestore emulator is a JVM app)
 *
 * userStaff holds a member's legal name. The claim this file holds honest is
 * that staff and the member can read it and other members cannot — with one
 * narrow exception: someone signing up may find the records filed under the
 * exact name they typed, which is how setup joins a returning member to the
 * record the gym already holds. They may not browse for one.
 */

import test from 'node:test'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { createTestEnv } from './harness.mjs'

const testEnv = await createTestEnv(import.meta.url)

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

const staff = (legalName, legalNameKey = legalName.toLowerCase()) => ({ legalName, legalNameKey })

async function seed(path, id, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path, id), data)
  })
}

function asUser(uid, email = `${uid}@example.com`) {
  return testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore()
}

const staffDoc = (db, uid) => doc(db, 'userStaff', uid)
const byKey = (db, key) => query(collection(db, 'userStaff'), where('legalNameKey', '==', key))

test.beforeEach(async () => {
  await testEnv.clearFirestore()
  await seed('users', 'uid-admin', main({ isAdmin: true }))
  await seed('users', 'uid-super', main({ isSupervisor: true }))
  await seed('users', 'uid-member', main())
  await seed('users', 'jane', main({ preferredName: 'Jane' }))
  await seed('userStaff', 'jane', staff('Jane Public'))
})

test.after(async () => {
  await testEnv.cleanup()
})

// ─── reading ─────────────────────────────────────────────────────────────────

test('the member, supervisors and admins can read a legal name', async () => {
  await assertSucceeds(getDoc(staffDoc(asUser('jane'), 'jane')))
  await assertSucceeds(getDoc(staffDoc(asUser('uid-super'), 'jane')))
  await assertSucceeds(getDoc(staffDoc(asUser('uid-admin'), 'jane')))
})

test('another member cannot read it, or list them', async () => {
  const db = asUser('uid-member')
  await assertFails(getDoc(staffDoc(db, 'jane')))
  await assertFails(getDocs(collection(db, 'userStaff')))
  await assertFails(getDocs(byKey(db, 'jane public')))
})

test('staff can list every legal name, for the directory', async () => {
  await assertSucceeds(getDocs(collection(asUser('uid-super'), 'userStaff')))
  await assertSucceeds(getDocs(collection(asUser('uid-admin'), 'userStaff')))
})

test('someone signing up finds the records under the name they typed', async () => {
  const db = asUser('uid-new')
  await assertSucceeds(setDoc(staffDoc(db, 'uid-new'), staff('Jane Public')))
  await assertSucceeds(getDocs(byKey(db, 'jane public')))
})

test('and nothing else: not another name, and not the whole collection', async () => {
  const db = asUser('uid-new')
  await assertSucceeds(setDoc(staffDoc(db, 'uid-new'), staff('Jane Public')))
  await assertFails(getDocs(byKey(db, 'sam lee')))
  await assertFails(getDocs(collection(db, 'userStaff')))
})

test('a record found by its address shows its legal name', async () => {
  await seed('userPrivate', 'jane', { emailKey: 'jane.old@example.com' })
  await assertSucceeds(getDoc(staffDoc(asUser('uid-new', 'Jane.Old@example.com'), 'jane')))
  await assertFails(getDoc(staffDoc(asUser('uid-other', 'other@example.com'), 'jane')))
})

// ─── writing ─────────────────────────────────────────────────────────────────

test('a member writes their own legal name, and only in the expected shape', async () => {
  const db = asUser('uid-new')
  await assertSucceeds(setDoc(staffDoc(db, 'uid-new'), { ...staff('Sam Lee'), updatedAt: 'now' }))
  await assertSucceeds(updateDoc(staffDoc(db, 'uid-new'), staff('Sam J. Lee')))
  await assertFails(updateDoc(staffDoc(db, 'uid-new'), { isAdmin: true }))
  await assertFails(updateDoc(staffDoc(db, 'uid-new'), { legalNameKey: 'Sam Lee' }))
  await assertFails(updateDoc(staffDoc(db, 'uid-new'), { legalName: 'x'.repeat(201) }))
})

test("a member cannot write someone else's legal name", async () => {
  const db = asUser('uid-member')
  await assertFails(setDoc(staffDoc(db, 'jane'), staff('Someone Else')))
  await assertFails(setDoc(staffDoc(db, 'uid-other'), staff('Someone Else')))
})

test("a supervisor adds a walk-in's legal name, and changes nobody's", async () => {
  const db = asUser('uid-super')
  await assertSucceeds(setDoc(staffDoc(db, 'manual_1_abcde'), staff('Walk In')))
  await assertFails(updateDoc(staffDoc(db, 'manual_1_abcde'), staff('Walk Out')))
  await assertFails(updateDoc(staffDoc(db, 'jane'), staff('Jane Q. Public')))
  await assertFails(setDoc(staffDoc(db, 'uid-someone'), staff('Not A Walk In')))
})

test('an admin can change and remove anyone’s', async () => {
  const db = asUser('uid-admin')
  await assertSucceeds(updateDoc(staffDoc(db, 'jane'), staff('Jane Q. Public')))
  await assertSucceeds(deleteDoc(staffDoc(db, 'jane')))
})

// ─── the whole name claim, as services/profiles.ts runs it ───────────────────

test('a legal-name claim joins the record and clears away the old copies', async () => {
  await seed('users', 'manual_1', main({ preferredName: 'Jane', punchPassRemaining: 5 }))
  await seed('userStaff', 'manual_1', staff('Jane Q. Public'))
  const db = asUser('uid-new')
  // The lookup.
  await assertSucceeds(setDoc(staffDoc(db, 'uid-new'), staff('Jane Q. Public')))
  await assertSucceeds(getDocs(byKey(db, 'jane q. public')))
  // linkRecordToUid: the copy, then the old record, then its staff document.
  await assertSucceeds(
    setDoc(doc(db, 'users', 'uid-new'), main({ preferredName: 'Jane', punchPassRemaining: 5, linkedFrom: 'manual_1' })),
  )
  await assertFails(deleteDoc(staffDoc(db, 'manual_1')))
  await assertSucceeds(deleteDoc(doc(db, 'users', 'manual_1')))
  await assertSucceeds(deleteDoc(staffDoc(db, 'manual_1')))
})

test('a member cannot remove a staff document whose record still stands', async () => {
  await seed('users', 'uid-member', main({ linkedFrom: 'jane' }))
  await assertFails(deleteDoc(staffDoc(asUser('uid-member'), 'jane')))
})

// ─── users/{uid}: the retired names stay off ─────────────────────────────────

test('nobody may write a legal name or an account name onto users/{uid}', async () => {
  const self = asUser('uid-new')
  await assertFails(setDoc(doc(self, 'users', 'uid-new'), main({ legalName: 'Sam Lee' })))
  await assertFails(setDoc(doc(self, 'users', 'uid-new'), main({ name: 'Sam Lee' })))
  await assertSucceeds(setDoc(doc(self, 'users', 'uid-new'), main({ preferredName: 'Sam' })))
  await assertFails(updateDoc(doc(self, 'users', 'uid-new'), { name: 'Sam Lee' }))
  const admin = asUser('uid-admin')
  await assertFails(updateDoc(doc(admin, 'users', 'jane'), { legalName: 'Jane Public' }))
  await assertFails(
    setDoc(doc(asUser('uid-super'), 'users', 'manual_2_abcde'), main({ legalName: 'Walk In' })),
  )
})

test('a record still carrying them can be edited, and can drop them', async () => {
  await seed('users', 'old', main({ name: 'Old Google Name', legalName: 'Old Legal' }))
  const db = asUser('old')
  await assertSucceeds(updateDoc(doc(db, 'users', 'old'), { preferredName: 'Oldie' }))
  await assertFails(updateDoc(doc(db, 'users', 'old'), { legalName: 'New Legal' }))
  await assertSucceeds(
    updateDoc(doc(db, 'users', 'old'), { name: deleteField(), legalName: deleteField() }),
  )
})
