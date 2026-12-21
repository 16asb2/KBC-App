/**
 * Security-rules tests for the activity log in ../firestore.rules.
 *
 *   npm run test:emulated          (needs Java — the Firestore emulator is a JVM app)
 *
 * A row must be honest about who and when, unalterable once written, and
 * readable by admins alone.
 */

import test from 'node:test'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore'
import { createTestEnv } from './harness.mjs'

const testEnv = await createTestEnv(import.meta.url)

const SUPER_ADMIN = 'kingstonboulderingcooperative@gmail.com'

function asUser(uid, email = `${uid}@example.com`) {
  return testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore()
}

function row(overrides = {}) {
  return {
    at: serverTimestamp(),
    uid: 'jane',
    email: 'jane@example.com',
    name: 'Jane',
    source: 'app',
    action: 'Signed in',
    target: '',
    detail: 'Annual pass',
    ...overrides,
  }
}

const log = (db) => collection(db, 'activityLog')

test.beforeEach(async () => {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', 'jane'), { name: 'Jane', isAdmin: false, isSupervisor: false })
    await setDoc(doc(db, 'users', 'sup'), { name: 'Sup', isAdmin: false, isSupervisor: true })
    await setDoc(doc(db, 'users', 'adm'), { name: 'Adm', isAdmin: true, isSupervisor: false })
    await setDoc(doc(db, 'activityLog', 'seeded'), row({ at: Timestamp.now() }))
  })
})
test.after(async () => {
  await testEnv.cleanup()
})

test('a member can log their own change', async () => {
  await assertSucceeds(addDoc(log(asUser('jane')), row()))
})

test('someone with no member record yet can log, so setup is covered', async () => {
  await assertSucceeds(addDoc(log(asUser('newbie')), row({ uid: 'newbie', email: 'newbie@example.com' })))
})

test('nobody can log as someone else', async () => {
  await assertFails(addDoc(log(asUser('jane')), row({ uid: 'adm' })))
  await assertFails(addDoc(log(asUser('jane')), row({ email: 'adm@example.com' })))
  await assertFails(addDoc(log(testEnv.unauthenticatedContext().firestore()), row()))
})

test('the time is the server’s, not the client’s', async () => {
  await assertFails(addDoc(log(asUser('jane')), row({ at: Timestamp.fromMillis(0) })))
  await assertFails(addDoc(log(asUser('jane')), row({ at: '2020-01-01T00:00:00.000Z' })))
})

test('malformed rows are refused', async () => {
  const db = asUser('jane')
  await assertFails(addDoc(log(db), row({ source: 'elsewhere' })))
  await assertFails(addDoc(log(db), row({ action: '' })))
  await assertFails(addDoc(log(db), row({ detail: 'x'.repeat(2001) })))
  await assertFails(addDoc(log(db), row({ extra: true })))
  const { target: _target, ...short } = row()
  await assertFails(addDoc(log(db), short))
})

test('only admins and the master account can read it', async () => {
  for (const db of [asUser('adm'), asUser('kbc', SUPER_ADMIN)]) {
    await assertSucceeds(getDocs(log(db)))
  }
  for (const db of [asUser('sup'), asUser('jane')]) {
    await assertFails(getDocs(log(db)))
    await assertFails(getDoc(doc(db, 'activityLog', 'seeded')))
  }
})

test('no row can be changed or removed, even by an admin', async () => {
  for (const db of [asUser('jane'), asUser('adm'), asUser('kbc', SUPER_ADMIN)]) {
    await assertFails(updateDoc(doc(db, 'activityLog', 'seeded'), { detail: 'edited' }))
    await assertFails(deleteDoc(doc(db, 'activityLog', 'seeded')))
  }
})
