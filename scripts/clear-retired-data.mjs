#!/usr/bin/env node
/**
 * Delete stored data for features the app no longer has.
 *
 * On 2026-12-22 the app dropped:
 *   - boulder pictures: a list icon stored as a base64 `thumb` field on every
 *     boulder (so downloaded with every Boulders tab load) and a full photo in
 *     `boulders/{id}/media/main`,
 *   - climb photos, in `climbLogs/{id}/media/main`,
 *   - private star ratings: `userBoulderData/{uid}.ratings`, and `quality` on
 *     climb logs,
 *   - logging climbs outside KBC: climb logs with another `locationId`, and the
 *     `climbLocations` and `personalProblems` they hung off.
 *
 * This deletes what is still stored:
 *   - `thumb`, `hasPhoto` and the legacy `photo` field on every boulder,
 *     removed ones included,
 *   - every `media` document under a boulder or a climb log, including any
 *     left behind by a parent that was deleted,
 *   - `ratings` on every `userBoulderData/{uid}`,
 *   - `quality`, `hasPhoto`, `photo` and `sectorId` on KBC climb logs,
 *   - every climb log outside KBC, and every `climbLocations` and
 *     `personalProblems` document.
 *
 * KBC climb logs themselves, comments, likes, grade votes and projects are kept.
 *
 * With --confirm it first writes everything it is about to delete to a JSON
 * file (--backup <path>, required, must not exist yet), and deletes nothing if
 * that write fails. The file holds members' private climbing records and the
 * pictures, so keep it private and delete it once you are happy.
 *
 *   node clear-retired-data.mjs --key <key.json>                       # dry run
 *   node clear-retired-data.mjs --key <key.json> --confirm --backup <file.json>
 *
 * Re-running is safe: a second run finds nothing left to delete.
 *
 * Credentials: same as the other scripts — GOOGLE_APPLICATION_CREDENTIALS or
 * --key <path>. See README.md.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const PROJECT_ID = 'kbc-app-3307b'

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const confirm = process.argv.includes('--confirm')
const backupPath = arg('backup')

if (confirm && !backupPath) {
  console.error('--confirm needs --backup <file.json>: nothing is deleted without a copy.')
  process.exit(1)
}
if (backupPath && existsSync(backupPath)) {
  console.error(`${backupPath} already exists. Choose a new file name rather than overwrite a backup.`)
  process.exit(1)
}

const keyPath = arg('key') ?? process.env.GOOGLE_APPLICATION_CREDENTIALS
const emulator = process.env.FIRESTORE_EMULATOR_HOST
if (!keyPath && !emulator) {
  console.error('No credentials. Pass --key <service-account.json> or set GOOGLE_APPLICATION_CREDENTIALS.')
  process.exit(1)
}

const { cert, initializeApp } = await import('firebase-admin/app')
const { getFirestore, FieldValue } = await import('firebase-admin/firestore')

if (keyPath) {
  const key = JSON.parse(readFileSync(keyPath, 'utf8'))
  if (key.project_id !== PROJECT_ID) {
    console.error(`That key is for project "${key.project_id}", not ${PROJECT_ID}. Refusing.`)
    process.exit(1)
  }
  initializeApp({ credential: cert(key), projectId: PROJECT_ID })
} else {
  console.log(`Using the emulator at ${emulator}.\n`)
  initializeApp({ projectId: PROJECT_ID })
}
const db = getFirestore()

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} kB`
const size = (v) => (typeof v === 'string' ? v.length : 0)
/** The named fields of a document that are present, for the backup. */
const pick = (data, fields) => Object.fromEntries(fields.filter((f) => f in data).map((f) => [f, data[f]]))

console.log(confirm ? 'Backing up, then deleting.\n' : 'Dry run. Nothing will be written.\n')

// ── Find everything ──────────────────────────────────────────────────────────

const BOULDER_FIELDS = ['thumb', 'hasPhoto', 'photo']
const boulderFields = []
let thumbBytes = 0
for (const d of (await db.collection('boulders').get()).docs) {
  const data = d.data()
  if (BOULDER_FIELDS.some((f) => f in data)) {
    boulderFields.push({ id: d.id, number: data.number ?? null, name: data.name ?? '', ...pick(data, BOULDER_FIELDS) })
    thumbBytes += size(data.thumb)
  }
}

// A collection-group query also finds media whose parent document is gone.
const media = (await db.collectionGroup('media').get()).docs
  .filter((m) => ['boulders', 'climbLogs'].includes(m.ref.parent.parent?.parent.id))
  .map((m) => ({ path: m.ref.path, data: m.data() }))
const boulderMedia = media.filter((m) => m.path.startsWith('boulders/')).length

const ratings = (await db.collection('userBoulderData').get()).docs
  .filter((d) => d.get('ratings') !== undefined)
  .map((d) => ({ id: d.id, ratings: d.get('ratings') }))

const CLIMB_FIELDS = ['quality', 'hasPhoto', 'photo', 'sectorId']
const climbFields = []
const outsideClimbs = []
for (const d of (await db.collection('climbLogs').get()).docs) {
  const data = d.data()
  if (data.locationId !== 'kbc') outsideClimbs.push({ id: d.id, data })
  else if (CLIMB_FIELDS.some((f) => f in data)) climbFields.push({ id: d.id, ...pick(data, CLIMB_FIELDS) })
}

const locations = (await db.collection('climbLocations').get()).docs.map((d) => ({ id: d.id, data: d.data() }))
const problems = (await db.collection('personalProblems').get()).docs.map((d) => ({ id: d.id, data: d.data() }))

const iconCount = boulderFields.filter((b) => size(b.thumb) > 0).length
console.log(`boulders:            ${boulderFields.length} with picture fields (${iconCount} list icons, ${kb(thumbBytes)} downloaded with every Boulders tab load)`)
console.log(`photos:              ${boulderMedia} on boulders, ${media.length - boulderMedia} on climbs (${kb(media.reduce((s, m) => s + size(m.data.photo), 0))})`)
console.log(`ratings:             ${ratings.length} members' rating lists`)
console.log(`KBC climbs:          ${climbFields.length} carrying stars, photo flags or an area`)
console.log(`climbs outside KBC:  ${outsideClimbs.length}`)
console.log(`climbing locations:  ${locations.length}`)
console.log(`personal problems:   ${problems.length}\n`)

if (!confirm) {
  console.log('Dry run — nothing written. Re-run with --confirm --backup <file.json> to delete.')
  process.exit(0)
}

// ── Back up first. A failed write here stops before anything is deleted. ──────

writeFileSync(
  backupPath,
  JSON.stringify({ takenAt: new Date().toISOString(), project: PROJECT_ID, boulderFields, media, ratings, climbFields, outsideClimbs, locations, problems }),
  { flag: 'wx' },
)
console.log(`Backup written to ${backupPath}.\n`)

// ── Delete ────────────────────────────────────────────────────────────────────

const writer = db.bulkWriter()
let failed = 0
writer.onWriteError((err) => {
  if (err.failedAttempts < 3) return true
  failed++
  console.error(`   failed: ${err.documentRef.path}: ${err.message}`)
  return false
})

const remove = (fields) => Object.fromEntries(fields.map((f) => [f, FieldValue.delete()]))
for (const b of boulderFields) writer.update(db.doc(`boulders/${b.id}`), remove(BOULDER_FIELDS))
for (const m of media) writer.delete(db.doc(m.path))
for (const r of ratings) writer.update(db.doc(`userBoulderData/${r.id}`), remove(['ratings']))
for (const c of climbFields) writer.update(db.doc(`climbLogs/${c.id}`), remove(CLIMB_FIELDS))
for (const c of outsideClimbs) writer.delete(db.doc(`climbLogs/${c.id}`))
for (const l of locations) writer.delete(db.doc(`climbLocations/${l.id}`))
for (const p of problems) writer.delete(db.doc(`personalProblems/${p.id}`))

await writer.close()

const total = boulderFields.length + media.length + ratings.length + climbFields.length + outsideClimbs.length + locations.length + problems.length
console.log(failed ? `Finished with ${failed} of ${total} writes failed — re-run to retry them.` : `Done: ${total} writes. The Boulders tab no longer downloads ${kb(thumbBytes)} of icons.`)
console.log(`Delete ${backupPath} once you have checked the app; it holds private climbing records and pictures.`)
process.exit(failed ? 1 : 0)
