#!/usr/bin/env node
/**
 * Delete boulder pictures and private star ratings, which the app no longer has.
 *
 * Boulders used to carry two pictures: a list icon, stored as a base64 `thumb`
 * field on the boulder (so downloaded with every read of the Boulders tab), and
 * a full photo in `boulders/{id}/media/main`. Members could also give a boulder
 * 1–3 private stars, kept in `userBoulderData/{uid}.ratings` and copied onto
 * each KBC climb log as `quality`. The app stopped showing and saving all of
 * these; this removes what is still stored.
 *
 * It deletes:
 *   - `thumb`, `hasPhoto` and the legacy `photo` field on every boulder,
 *     removed ones included,
 *   - every document under `boulders/{id}/media`,
 *   - the `ratings` field on every `userBoulderData/{uid}`,
 *   - `quality` on KBC climb logs (`locationId == 'kbc'`), set back to 0.
 *     Outside climbs keep their stars: that rating is still in the app.
 *
 * Climb-log photos are not touched.
 *
 * With --confirm it first writes everything it is about to delete to a JSON
 * file (--backup <path>, required), and deletes nothing if that write fails.
 * The file holds the pictures, so it is large and should be deleted once you
 * are happy.
 *
 *   node clear-boulder-pictures.mjs --key <key.json>                       # dry run
 *   node clear-boulder-pictures.mjs --key <key.json> --confirm --backup <file.json>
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

console.log(confirm ? 'Backing up, then deleting.\n' : 'Dry run. Nothing will be written.\n')

// ── Find everything ──────────────────────────────────────────────────────────

const boulders = await db.collection('boulders').get()
const boulderFields = [] // { id, number, name, thumb, hasPhoto, photo }
const media = [] // { path, data }
let thumbBytes = 0
let photoBytes = 0
for (const d of boulders.docs) {
  const data = d.data()
  if ('thumb' in data || 'hasPhoto' in data || 'photo' in data) {
    boulderFields.push({ id: d.id, number: data.number ?? null, name: data.name ?? '', thumb: data.thumb ?? null, hasPhoto: data.hasPhoto ?? null, photo: data.photo ?? null })
    thumbBytes += size(data.thumb)
    photoBytes += size(data.photo)
  }
  for (const m of await d.ref.collection('media').get().then((s) => s.docs)) {
    media.push({ path: m.ref.path, data: m.data() })
    photoBytes += size(m.get('photo'))
  }
}

const userData = await db.collection('userBoulderData').get()
const ratings = userData.docs
  .filter((d) => d.get('ratings') !== undefined)
  .map((d) => ({ id: d.id, ratings: d.get('ratings') }))

const kbcLogs = await db.collection('climbLogs').where('locationId', '==', 'kbc').get()
const rated = kbcLogs.docs
  .filter((d) => typeof d.get('quality') === 'number' && d.get('quality') !== 0)
  .map((d) => ({ id: d.id, quality: d.get('quality') }))

const iconCount = boulderFields.filter((b) => size(b.thumb) > 0).length
console.log(`boulders:        ${boulders.size} documents; ${boulderFields.length} with picture fields (${iconCount} list icons, ${kb(thumbBytes)} downloaded with every Boulders tab load)`)
console.log(`boulder photos:  ${media.length} media documents (${kb(photoBytes)} in all)`)
console.log(`ratings:         ${ratings.length} members' rating lists`)
console.log(`KBC climb logs:  ${rated.length} of ${kbcLogs.size} carrying stars\n`)

if (!confirm) {
  console.log('Dry run — nothing written. Re-run with --confirm --backup <file.json> to delete.')
  process.exit(0)
}

// ── Back up first. A failed write here stops before anything is deleted. ──────

writeFileSync(
  backupPath,
  JSON.stringify({ takenAt: new Date().toISOString(), project: PROJECT_ID, boulderFields, media, ratings, climbLogQuality: rated }),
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

for (const b of boulderFields) {
  writer.update(db.doc(`boulders/${b.id}`), { thumb: FieldValue.delete(), hasPhoto: FieldValue.delete(), photo: FieldValue.delete() })
}
for (const m of media) writer.delete(db.doc(m.path))
for (const r of ratings) writer.update(db.doc(`userBoulderData/${r.id}`), { ratings: FieldValue.delete() })
for (const l of rated) writer.update(db.doc(`climbLogs/${l.id}`), { quality: 0 })

await writer.close()

const total = boulderFields.length + media.length + ratings.length + rated.length
console.log(failed ? `Finished with ${failed} of ${total} writes failed — re-run to retry them.` : `Done: ${total} writes. The Boulders tab no longer downloads ${kb(thumbBytes)} of icons.`)
console.log(`Delete ${backupPath} once you have checked the app; it holds the pictures.`)
process.exit(failed ? 1 : 0)
