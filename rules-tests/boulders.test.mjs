/**
 * Security-rules tests for boulder likes, grade votes and member edits in
 * ../firestore.rules.
 *
 *   npm run test:emulated          (needs Java — the Firestore emulator is a JVM app)
 *
 * The accepted writes are the ones web/src/services/boulders.ts makes.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import {
  arrayRemove,
  arrayUnion,
  deleteField,
  doc,
  FieldPath,
  getDoc,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { createTestEnv } from './harness.mjs'

const testEnv = await createTestEnv(import.meta.url)

const asUser = (uid) =>
  testEnv.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore()
const now = () => new Date().toISOString()
const boulder = (db, id = 'b1') => doc(db, 'boulders', id)

const like = (db, uid, id) => updateDoc(boulder(db, id), { likes: arrayUnion(uid), updatedAt: now() })
const unlike = (db, uid) => updateDoc(boulder(db), { likes: arrayRemove(uid), updatedAt: now() })
const vote = (db, uid, grade, id) =>
  updateDoc(boulder(db, id), new FieldPath('gradeVotes', uid), grade ?? deleteField(), 'updatedAt', now())

test.beforeEach(async () => {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', 'jane'), { name: 'Jane' })
    await setDoc(doc(db, 'users', 'sup'), { name: 'Sup', isSupervisor: true })
    await setDoc(boulder(db), {
      name: 'Slab',
      number: 1,
      tapeColor: 'Red',
      createdByUid: 'sup',
      likes: ['bob'],
      gradeVotes: { bob: 2 },
      setterGradeVote: 3,
    })
    // Old boulders: no likes or votes yet, or votes stored as an empty list.
    await setDoc(boulder(db, 'bare'), { name: 'Old', number: 2 })
    await setDoc(boulder(db, 'legacy'), { name: 'Older', number: 3, gradeVotes: [] })
  })
})
test.after(async () => {
  await testEnv.cleanup()
})

test('a member can like and unlike, leaving other likes alone', async () => {
  const db = asUser('jane')
  await assertSucceeds(like(db, 'jane'))
  assert.deepEqual((await getDoc(boulder(db))).data().likes, ['bob', 'jane'])
  await assertSucceeds(unlike(db, 'jane'))
  assert.deepEqual((await getDoc(boulder(db))).data().likes, ['bob'])
})

test('a member can vote, change and remove their vote, leaving other votes alone', async () => {
  const db = asUser('jane')
  await assertSucceeds(vote(db, 'jane', 3.27))
  await assertSucceeds(vote(db, 'jane', 0))
  await assertSucceeds(vote(db, 'jane', 4))
  assert.deepEqual((await getDoc(boulder(db))).data().gradeVotes, { bob: 2, jane: 4 })
  await assertSucceeds(vote(db, 'jane', null))
  assert.deepEqual((await getDoc(boulder(db))).data().gradeVotes, { bob: 2 })
})

test('both work on a boulder that has none yet', async () => {
  const db = asUser('jane')
  await assertSucceeds(like(db, 'jane', 'bare'))
  await assertSucceeds(vote(db, 'jane', 1, 'bare'))
  await assertSucceeds(vote(db, 'jane', 1, 'legacy'))
})

test('the whole-list writes older app builds make still work', async () => {
  const db = asUser('jane')
  await assertSucceeds(updateDoc(boulder(db), { likes: ['bob', 'jane'], updatedAt: now() }))
  await assertSucceeds(updateDoc(boulder(db), { gradeVotes: { bob: 2, jane: 1 }, updatedAt: now() }))
})

test('a member cannot add, remove or pad likes that are not theirs', async () => {
  const db = asUser('jane')
  await assertFails(like(db, 'carl'))
  await assertFails(unlike(db, 'bob'))
  await assertFails(updateDoc(boulder(db), { likes: [] }))
  await assertFails(updateDoc(boulder(db), { likes: ['jane'] }))
  await assertFails(updateDoc(boulder(db), { likes: ['bob', 'jane', 'jane'] }))
  await assertFails(updateDoc(boulder(db), { likes: deleteField() }))
})

test('a member cannot touch votes that are not theirs, or vote off the scale', async () => {
  const db = asUser('jane')
  await assertFails(vote(db, 'bob', 0))
  await assertFails(vote(db, 'bob', null))
  await assertFails(vote(db, 'carl', 4))
  await assertFails(updateDoc(boulder(db), { gradeVotes: { jane: 1 } }))
  await assertFails(updateDoc(boulder(db), { gradeVotes: deleteField() }))
  await assertFails(vote(db, 'jane', 500))
  await assertFails(vote(db, 'jane', -1))
  await assertFails(vote(db, 'jane', 'Black'))
})

test("a member can edit a boulder's details, as the edit form saves them", async () => {
  const db = asUser('jane')
  await assertSucceeds(
    updateDoc(boulder(db), {
      name: 'Mine',
      number: 7,
      tapeColor: 'Blue',
      setter: 'Jane',
      locations: ['Cave Left'],
      setterGradeVote: 1.5,
      setterBadges: ['Crimps'],
      // The form sends fields it did not change too; those are not checked.
      likes: ['bob'],
      gradeVotes: { bob: 2 },
      updatedAt: now(),
    }),
  )
  await assertSucceeds(updateDoc(boulder(db, 'bare'), { setterGradeVote: null, updatedAt: now() }))
})

test("a member's boulder edit must stay in bounds", async () => {
  const db = asUser('jane')
  for (const change of [
    { name: 'x'.repeat(101) },
    { number: 0 },
    { number: 1.5 },
    { number: '7' },
    { tapeColor: '' },
    { tapeColor: 'x'.repeat(41) },
    { setter: 'x'.repeat(101) },
    { locations: ['Roof'] },
    { locations: ['Cave Left', 'Blue Wall'] },
    { locations: 'Cave Left' },
    { setterGradeVote: 9 },
    { setterBadges: 'Crimps' },
  ]) {
    await assertFails(updateDoc(boulder(db), { ...change, updatedAt: now() }))
  }
})

test('a member cannot change anything else on a boulder', async () => {
  const db = asUser('jane')
  for (const change of [
    // Details without a fresh updatedAt, or with a made-up one.
    { name: 'Mine' },
    { tapeColor: 'Blue', updatedAt: '2020-01-01T00:00:00.000Z' },
    // Fields that are not details.
    { createdByUid: 'jane', updatedAt: now() },
    { removed: true, updatedAt: now() },
    { seasonId: 'other', updatedAt: now() },
    { hasPhoto: true, updatedAt: now() },
    { extra: true, updatedAt: now() },
    // A detail alongside someone else's like or vote.
    { name: 'Mine', likes: [], updatedAt: now() },
    { name: 'Mine', gradeVotes: {}, updatedAt: now() },
  ]) {
    await assertFails(updateDoc(boulder(db), change))
  }
})

test('nobody can like or vote without signing in', async () => {
  const db = testEnv.unauthenticatedContext().firestore()
  await assertFails(like(db, 'jane'))
  await assertFails(vote(db, 'jane', 1))
})

test('supervisors can still edit a boulder and remove any vote', async () => {
  const db = asUser('sup')
  await assertSucceeds(updateDoc(boulder(db), { name: 'New', number: 4, tapeColor: 'Blue', updatedAt: now() }))
  await assertSucceeds(vote(db, 'bob', null))
})
