/**
 * Security-rules tests for a member's own climbing records in ../firestore.rules:
 * climb logs, and the kinds retired on 2026-12-22 (climbs outside KBC, their
 * locations and problems, and climb photos), which may be read and deleted by
 * their owner but no longer created or changed.
 *
 *   npm run test:emulated          (needs Java — the Firestore emulator is a JVM app)
 */

import test from 'node:test'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { deleteDoc, deleteField, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { createTestEnv } from './harness.mjs'

const testEnv = await createTestEnv(import.meta.url)

const asUser = (uid) =>
  testEnv.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore()

const RECORDS = {
  'a climb at KBC': [['climbLogs', 'kbc1'], { uid: 'jane', locationId: 'kbc', name: 'Slab' }],
}

// Left over from before 2026-12-22.
const RETIRED = {
  'a climb elsewhere': [['climbLogs', 'out1'], { uid: 'jane', locationId: 'l1', name: 'Crag' }],
  'a climb photo': [['climbLogs', 'kbc1', 'media', 'main'], { uid: 'jane', photo: 'data:x' }],
  'a location': [['climbLocations', 'l1'], { uid: 'jane', name: 'Crag' }],
  'a personal problem': [['personalProblems', 'p1'], { uid: 'jane', name: 'Arete' }],
}

test.beforeEach(async () => {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    for (const [path, data] of [...Object.values(RECORDS), ...Object.values(RETIRED)]) await setDoc(doc(ctx.firestore(), ...path), data)
    await setDoc(doc(ctx.firestore(), 'users', 'adm'), { name: 'Adm', isAdmin: true })
  })
})
test.after(async () => {
  await testEnv.cleanup()
})

for (const [what, [path, data]] of Object.entries(RECORDS)) {
  test(`${what}: its owner can create, edit and delete it`, async () => {
    const ref = doc(asUser('jane'), ...path)
    await assertSucceeds(updateDoc(ref, { note: 'edited' }))
    // The app's edit form sends the owner along, and photos are saved whole.
    await assertSucceeds(updateDoc(ref, { ...data, note: 'again' }))
    await assertSucceeds(setDoc(ref, data))
    await assertSucceeds(deleteDoc(ref))
    await assertSucceeds(setDoc(ref, data))
  })

  test(`${what}: its owner cannot give it to someone else`, async () => {
    const ref = doc(asUser('jane'), ...path)
    await assertFails(updateDoc(ref, { uid: 'bob' }))
    await assertFails(setDoc(ref, { ...data, uid: 'bob' }))
    await assertFails(updateDoc(ref, { uid: deleteField() }))
  })

  test(`${what}: nobody else can change, take, remove or forge it`, async () => {
    for (const uid of ['bob', 'adm']) {
      const ref = doc(asUser(uid), ...path)
      await assertFails(updateDoc(ref, { note: 'edited' }))
      await assertFails(updateDoc(ref, { uid }))
      await assertFails(deleteDoc(ref))
    }
    const forged = [...path.slice(0, -1), 'forged']
    await assertFails(setDoc(doc(asUser('bob'), ...forged), data))
  })
}

for (const [what, [path, data]] of Object.entries(RETIRED)) {
  test(`${what}: its owner can still read and delete it, but not add or change one`, async () => {
    const ref = doc(asUser('jane'), ...path)
    await assertSucceeds(getDoc(ref))
    await assertFails(updateDoc(ref, { note: 'edited' }))
    await assertFails(setDoc(doc(asUser('jane'), ...path.slice(0, -1), 'new'), data))
    await assertSucceeds(deleteDoc(ref))
  })

  test(`${what}: nobody else can read or remove it`, async () => {
    for (const uid of ['bob', 'adm']) {
      const ref = doc(asUser(uid), ...path)
      await assertFails(getDoc(ref))
      await assertFails(deleteDoc(ref))
    }
  })
}

test('a climb cannot be logged, or moved, outside KBC', async () => {
  const jane = asUser('jane')
  await assertFails(setDoc(doc(jane, 'climbLogs', 'new'), { uid: 'jane', locationId: 'l1', name: 'Crag' }))
  await assertFails(setDoc(doc(jane, 'climbLogs', 'new'), { uid: 'jane', name: 'Nowhere' }))
  await assertFails(updateDoc(doc(jane, 'climbLogs', 'kbc1'), { locationId: 'l1' }))
})

test('a grade vote saved with a climb must be on the scale, or absent', async () => {
  const db = asUser('jane')
  const climb = { uid: 'jane', locationId: 'kbc', name: 'Slab' }
  const existing = doc(db, 'climbLogs', 'kbc1')
  let n = 0
  for (const gradeVote of [null, 0, 2.75, 4]) {
    await assertSucceeds(setDoc(doc(db, 'climbLogs', `ok${n++}`), { ...climb, gradeVote }))
    await assertSucceeds(updateDoc(existing, { gradeVote }))
  }
  for (const gradeVote of [-1, 4.1, 500, NaN, Infinity, 'Black', [4]]) {
    await assertFails(setDoc(doc(db, 'climbLogs', `bad${n++}`), { ...climb, gradeVote }))
    await assertFails(updateDoc(existing, { gradeVote }))
  }
})

test('a climb already holding an odd grade vote can still be edited and corrected', async () => {
  await testEnv.withSecurityRulesDisabled((ctx) =>
    updateDoc(doc(ctx.firestore(), 'climbLogs', 'kbc1'), { gradeVote: 9 }),
  )
  const ref = doc(asUser('jane'), 'climbLogs', 'kbc1')
  // The edit form sends the existing vote back with everything else.
  await assertSucceeds(updateDoc(ref, { name: 'Slab again', gradeVote: 9 }))
  await assertSucceeds(updateDoc(ref, { gradeVote: 3 }))
  await assertFails(updateDoc(ref, { gradeVote: 9 }))
})

test('climbs at KBC are readable by members, the rest only by their owner', async () => {
  const bob = asUser('bob')
  await assertSucceeds(getDoc(doc(bob, 'climbLogs', 'kbc1')))
  await assertFails(getDoc(doc(bob, 'climbLogs', 'out1')))
  await assertFails(getDoc(doc(bob, 'climbLocations', 'l1')))
  await assertFails(getDoc(doc(bob, 'personalProblems', 'p1')))
})
