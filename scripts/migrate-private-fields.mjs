#!/usr/bin/env node
/**
 * Move members' private details off users/{uid} and into userPrivate/{uid}.
 *
 * `users/{uid}` is readable by every signed-in member — the app's setup flow
 * searches it for a pre-registered record to claim — and Firestore rules grant
 * whole documents, never single fields. So everything kept there was visible
 * to the whole membership: email, phone, emergency contact, staff notes, signed
 * waivers. The app and admin-web now keep those in `userPrivate/{uid}`, which
 * only the member and admins can read. See web/src/domain/memberPrivacy.ts and
 * the userPrivate block in firestore.rules.
 *
 * Both clients read either shape, so nothing breaks before this runs. This is
 * what actually takes the details off the public document.
 *
 * For each users/{uid} carrying any private field, this:
 *   1. writes userPrivate/{uid}, merged with whatever is already there — a
 *      value the new app wrote wins over the old copy, which is older by
 *      construction — and sets `emailKey` (the address, trimmed and
 *      lower-cased), which is how a returning member's record is found,
 *   2. deletes those fields from users/{uid}, and replaces `lastUpdatedBy`
 *      with 'self' wherever it holds the member's own address — a member who
 *      had edited their own profile had it published there.
 *
 * Step 2 is the irreversible one. `--keep-field` stops after step 1: both
 * copies stay, the apps behave identically, and you can check the private
 * documents before committing. Re-running finishes the job — every step is
 * idempotent.
 *
 *   node migrate-private-fields.mjs                          # dry run
 *   node migrate-private-fields.mjs --confirm --keep-field   # copy, keep originals
 *   node migrate-private-fields.mjs --confirm                # copy and remove originals
 *
 * Credentials: same as the other scripts — GOOGLE_APPLICATION_CREDENTIALS or
 * --key <path>. See README.md.
 */

import { readFileSync } from 'node:fs'

const PROJECT_ID = 'kbc-app-3307b'

// Must match web/src/domain/memberPrivacy.ts#PRIVATE_FIELDS (emailKey aside,
// which this script derives rather than moves).
const PRIVATE_FIELDS = [
  'email',
  'additionalEmails',
  'preferredEmail',
  'phone',
  'emergencyContact',
  'additionalComments',
  'waiverMembership',
  'waiverLiability',
]

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const flag = (name) => process.argv.includes(`--${name}`)

const confirm = flag('confirm')
const keepField = flag('keep-field')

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

const norm = (e) => String(e ?? '').trim().toLowerCase()
const present = (v) => v !== undefined && v !== null

/** Every address a record is known by, for recognising a self-edit. */
function addressesOf(...sources) {
  const out = new Set()
  for (const s of sources) {
    if (!s) continue
    if (norm(s.email)) out.add(norm(s.email))
    try {
      const extra = JSON.parse(s.additionalEmails || '[]')
      if (Array.isArray(extra)) extra.forEach((e) => norm(e) && out.add(norm(e)))
    } catch {
      // Unparseable is no addresses, as the apps read it.
    }
  }
  return out
}

console.log(
  confirm
    ? keepField
      ? 'Copying private fields into userPrivate, keeping the originals.\n'
      : 'Moving private fields into userPrivate and removing the originals.\n'
    : 'Dry run. Nothing will be written.\n',
)

const [usersSnap, privSnap] = await Promise.all([
  db.collection('users').get(),
  db.collection('userPrivate').get(),
])
const privById = new Map(privSnap.docs.map((d) => [d.id, d.data()]))

const plans = []
let selfStamps = 0
for (const d of usersSnap.docs) {
  const main = d.data()
  const legacy = {}
  for (const k of PRIVATE_FIELDS) if (k in main) legacy[k] = main[k]
  const existing = privById.get(d.id) ?? null

  const own = addressesOf(main, existing)
  const stampIsOwnAddress = typeof main.lastUpdatedBy === 'string' && own.has(norm(main.lastUpdatedBy))
  if (stampIsOwnAddress) selfStamps++

  const keyMissing = !existing?.emailKey && norm(existing?.email ?? main.email) !== ''
  if (!Object.keys(legacy).length && !stampIsOwnAddress && !keyMissing) continue

  // The private document wins: anything in it was written by the new app,
  // after the copy on the main record.
  const merged = { ...legacy }
  if (existing) for (const k of PRIVATE_FIELDS) if (present(existing[k])) merged[k] = existing[k]
  if (norm(merged.email)) merged.emailKey = norm(merged.email)

  plans.push({ ref: d.ref, id: d.id, legacy, merged, stampIsOwnAddress })
}

const orphans = privSnap.docs.filter((d) => !usersSnap.docs.some((u) => u.id === d.id)).length
const withLegacy = plans.filter((p) => Object.keys(p.legacy).length).length
console.log(`users: ${usersSnap.size} documents, ${withLegacy} still carrying private fields`)
console.log(`userPrivate: ${privSnap.size} documents (${orphans} with no main record — left by legal-name claims; an admin's to join up)`)
console.log(`lastUpdatedBy holding the member's own address: ${selfStamps}`)
const byField = Object.fromEntries(PRIVATE_FIELDS.map((k) => [k, plans.filter((p) => k in p.legacy).length]))
console.log('fields to move:', byField, '\n')

if (!confirm) {
  console.log('Dry run — nothing written. Re-run with --confirm (add --keep-field to copy without removing).')
  process.exit(0)
}

// Two writes per member; 200 members a batch stays under Firestore's 500.
let done = 0
for (let i = 0; i < plans.length; i += 200) {
  const batch = db.batch()
  for (const p of plans.slice(i, i + 200)) {
    batch.set(
      db.collection('userPrivate').doc(p.id),
      { ...p.merged, updatedAt: new Date().toISOString() },
      { merge: true },
    )
    if (!keepField) {
      const strip = {}
      for (const k of Object.keys(p.legacy)) strip[k] = FieldValue.delete()
      if (p.stampIsOwnAddress) strip.lastUpdatedBy = 'self'
      if (Object.keys(strip).length) batch.update(p.ref, strip)
    }
  }
  await batch.commit()
  done += Math.min(200, plans.length - i)
  console.log(`   … ${done}/${plans.length}`)
}

console.log(
  keepField
    ? `\nCopied ${plans.length}. The originals are still on users/ (--keep-field) — re-run without it to remove them.`
    : `\nMoved ${plans.length}. No main record now carries a member's private details.`,
)
