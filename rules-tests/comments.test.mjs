/**
 * Security-rules tests for boulder comments in ../firestore.rules.
 *
 *   npm run test:emulated          (needs Java — the Firestore emulator is a JVM app)
 */

import test from 'node:test'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { addDoc, collection, deleteDoc, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { createTestEnv } from './harness.mjs'

const testEnv = await createTestEnv(import.meta.url)

const SUPER_ADMIN = 'kingstonboulderingcooperative@gmail.com'

function asUser(uid, token = {}) {
  return testEnv
    .authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true, ...token })
    .firestore()
}

/** A comment as web/src/services/boulders.ts writes it. */
function comment(overrides = {}) {
  return {
    uid: 'jane',
    name: 'Janey',
    text: 'Great top-out',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

const comments = (db) => collection(db, 'boulders', 'b1', 'comments')
const seeded = (db) => doc(db, 'boulders', 'b1', 'comments', 'seeded')

test.beforeEach(async () => {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', 'jane'), { name: 'Jane Doe', preferredName: 'Janey' })
    await setDoc(doc(db, 'users', 'bob'), { name: 'Bob', preferredName: 'Bobby' })
    await setDoc(doc(db, 'users', 'sup'), { preferredName: 'Sup', isSupervisor: true })
    await setDoc(doc(db, 'users', 'adm'), { preferredName: 'Adm', isAdmin: true })
    await setDoc(doc(db, 'boulders', 'b1'), { name: 'Slab', number: 1 })
    await setDoc(seeded(db), comment())
  })
})
test.after(async () => {
  await testEnv.cleanup()
})

test('everyone can comment as themselves', async () => {
  await assertSucceeds(addDoc(comments(asUser('jane')), comment()))
  await assertSucceeds(addDoc(comments(asUser('jane', { name: 'J. Doe' })), comment({ name: 'J. Doe' })))
  await assertSucceeds(addDoc(comments(asUser('sup')), comment({ uid: 'sup', name: 'Sup' })))
  await assertSucceeds(
    addDoc(comments(asUser('kbc', { email: SUPER_ADMIN, name: 'KBC' })), comment({ uid: 'kbc', name: 'KBC' })),
  )
})

test('nobody can comment as someone else, staff included', async () => {
  await assertFails(addDoc(comments(asUser('jane')), comment({ uid: 'bob', name: 'Bobby' })))
  await assertFails(addDoc(comments(asUser('jane')), comment({ uid: 'bob' })))
  await assertFails(addDoc(comments(asUser('jane')), comment({ name: 'Bobby' })))
  await assertFails(addDoc(comments(asUser('jane')), comment({ name: '' })))
  await assertFails(addDoc(comments(asUser('sup')), comment()))
  await assertFails(addDoc(comments(asUser('adm')), comment()))
  await assertFails(addDoc(comments(testEnv.unauthenticatedContext().firestore()), comment()))
})

test('malformed comments are refused', async () => {
  const db = asUser('jane')
  await assertFails(addDoc(comments(db), comment({ text: '' })))
  await assertFails(addDoc(comments(db), comment({ text: 'x'.repeat(5001) })))
  await assertFails(addDoc(comments(db), comment({ createdAt: '2020-01-01T00:00:00.000Z' })))
  await assertFails(addDoc(comments(db), comment({ extra: true })))
})

test('a posted comment cannot be changed, by its author or anyone else', async () => {
  await assertFails(updateDoc(seeded(asUser('jane')), { name: 'Bobby' }))
  await assertFails(updateDoc(seeded(asUser('jane')), { uid: 'bob' }))
  await assertFails(updateDoc(seeded(asUser('adm')), { text: 'edited' }))
})

test('its author can delete it, and so can staff, but not another member', async () => {
  await assertFails(deleteDoc(seeded(asUser('bob'))))
  await assertSucceeds(deleteDoc(seeded(asUser('jane'))))
  await assertSucceeds(addDoc(comments(asUser('jane')), comment()))
  await testEnv.withSecurityRulesDisabled((ctx) => setDoc(seeded(ctx.firestore()), comment()))
  await assertSucceeds(deleteDoc(seeded(asUser('sup'))))
})

test('every member can read them', async () => {
  await assertSucceeds(getDocs(comments(asUser('bob'))))
})
