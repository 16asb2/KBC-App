/**
 * Security-rules tests for the sign-in book in ../firestore.rules.
 *
 *   npm run test:emulated          (needs Java — the Firestore emulator is a JVM app)
 *
 * The accepted entries here are the ones web/src/pages/HomePage.tsx writes. If
 * one of those starts failing, members are being turned away at the door.
 */

import test from 'node:test'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore'
import { createTestEnv } from './harness.mjs'

const testEnv = await createTestEnv(import.meta.url)

const SUPER_ADMIN = 'kingstonboulderingcooperative@gmail.com'
const DAY = 24 * 60 * 60 * 1000

function asUser(uid, token = {}) {
  return testEnv
    .authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true, ...token })
    .firestore()
}

const at = (offset = 0) => new Date(Date.now() + offset).toISOString()

/** Jane's own sign-in, as the app writes it. */
function entry(overrides = {}) {
  return {
    timestamp: at(),
    userId: 'jane',
    userName: 'Janey',
    accessType: 'Annual Pass',
    status: 'pending',
    ...overrides,
  }
}

/** Jane's purchase record: notes, and no status. */
function purchase(overrides = {}) {
  const { status: _status, ...rest } = entry()
  return { ...rest, notes: 'Purchased: Annual Pass $450 ($38/m) — expires Dec 21, 2027', ...overrides }
}

let n = 0
const add = (db, data) => setDoc(doc(db, 'logs', `entry-${n++}`), data)

test.beforeEach(async () => {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    // `name` is the retired account-name field: still on records the move
    // script has not reached, and no longer a name anyone may write under.
    await setDoc(doc(db, 'users', 'jane'), { name: 'Jane Doe', preferredName: 'Janey' })
    await setDoc(doc(db, 'users', 'bob'), { name: 'Bob', preferredName: 'Bobby' })
    await setDoc(doc(db, 'users', 'sup'), { name: 'Sup', isSupervisor: true })
    await setDoc(doc(db, 'users', 'adm'), { name: 'Adm', isAdmin: true })
    await setDoc(doc(db, 'logs', 'seeded'), entry())
  })
})
test.after(async () => {
  await testEnv.cleanup()
})

test('a member can sign themselves in', async () => {
  await assertSucceeds(add(asUser('jane'), entry()))
  await assertSucceeds(add(asUser('jane'), entry({ accessType: 'Half Punch Pass (4.5 left)' })))
})

test('a member can record their own purchases', async () => {
  const db = asUser('jane')
  await assertSucceeds(add(db, purchase()))
  await assertSucceeds(add(db, purchase({ notes: 'Voucher' })))
  await assertSucceeds(add(db, purchase({ notes: 'Voucher code: ABC-123' })))
})

test('any name the member goes by is accepted', async () => {
  await assertSucceeds(add(asUser('jane'), entry({ userName: 'Janey' })))
  await assertSucceeds(add(asUser('jane', { name: 'J. Doe' }), entry({ userName: 'J. Doe' })))
  await assertSucceeds(add(asUser('jane'), entry({ userName: 'jane@example.com' })))
})

test("the record's retired account name is not one of them", async () => {
  await assertFails(add(asUser('jane'), entry({ userName: 'Jane Doe' })))
})

test('a member cannot write an entry for or as someone else', async () => {
  const db = asUser('jane')
  await assertFails(add(db, entry({ userId: 'bob', userName: 'Bobby' })))
  await assertFails(add(db, entry({ userId: 'bob' })))
  await assertFails(add(db, entry({ userName: 'Bobby' })))
  await assertFails(add(db, entry({ userName: '' })))
  await assertFails(add(db, purchase({ userId: 'bob', userName: 'Bobby' })))
})

test('a member cannot skip or fake the confirmation', async () => {
  const db = asUser('jane')
  const { status: _status, ...unconfirmed } = entry()
  await assertFails(add(db, unconfirmed))
  await assertFails(add(db, entry({ status: 'verified' })))
  await assertFails(add(db, entry({ verifiedBy: 'sup@example.com' })))
  await assertFails(add(db, purchase({ notes: 'let me in' })))
  await assertFails(add(db, purchase({ status: 'verified' })))
})

test('a member cannot back-date or post-date an entry, though a clock may be hours out', async () => {
  const db = asUser('jane')
  await assertSucceeds(add(db, entry({ timestamp: at(-6 * 60 * 60 * 1000) })))
  await assertFails(add(db, entry({ timestamp: at(-4 * DAY) })))
  await assertFails(add(db, entry({ timestamp: at(3 * DAY) })))
  await assertFails(add(db, entry({ timestamp: 'yesterday' })))
  await assertFails(add(db, entry({ timestamp: 0 })))
})

test('malformed entries are refused', async () => {
  const db = asUser('jane')
  await assertFails(add(db, entry({ extra: true })))
  await assertFails(add(db, entry({ accessType: 'x'.repeat(101) })))
  await assertFails(add(db, entry({ notes: 'x'.repeat(501) })))
  const { accessType: _accessType, ...short } = entry()
  await assertFails(add(db, short))
})

test('someone with no member record, or not signed in, cannot borrow a name', async () => {
  await assertFails(add(asUser('newbie'), entry({ userId: 'newbie' })))
  await assertFails(add(testEnv.unauthenticatedContext().firestore(), entry()))
})

test('supervisors, admins and the master account can sign anyone in', async () => {
  const { status: _status, ...confirmed } = entry()
  for (const db of [asUser('sup'), asUser('adm'), asUser('kbc', { email: SUPER_ADMIN })]) {
    await assertSucceeds(add(db, confirmed))
    await assertSucceeds(add(db, purchase()))
    // The admin panel records past purchases, and imports old ones.
    await assertSucceeds(add(db, purchase({ timestamp: at(-90 * DAY) })))
  }
})

test('only they can change or remove an entry', async () => {
  const seeded = (db) => doc(db, 'logs', 'seeded')
  await assertFails(updateDoc(seeded(asUser('jane')), { status: 'verified' }))
  await assertFails(deleteDoc(seeded(asUser('jane'))))
  await assertSucceeds(updateDoc(seeded(asUser('sup')), { status: 'verified' }))
  await assertSucceeds(deleteDoc(seeded(asUser('sup'))))
})
