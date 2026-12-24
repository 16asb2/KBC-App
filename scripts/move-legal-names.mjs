#!/usr/bin/env node
/**
 * Move legal names off the member record everyone can read, and give every
 * member a preferred name.
 *
 * On 2026-12-23 the app stopped keeping two names on `users/{uid}`, which
 * every signed-in member can read:
 *   - `legalName` now lives in `userStaff/{uid}`, which only the member,
 *     supervisors and admins can read, beside `legalNameKey` — the same name
 *     as web/src/domain/memberProfile.ts#normaliseLegalName reduces it, which
 *     is how setup finds a returning member's record;
 *   - `name`, the Google account name (often a full name), is gone. Members
 *     are shown by their preferred name.
 *
 * For every member this:
 *   1. writes `userStaff/{uid}` with the legal name, if it has one — the staff
 *      document's own value if one is already there, else the main record's;
 *   2. sets a blank `preferredName` to the first word of the legal name, or
 *      failing that of the Google account name;
 *   3. removes `legalName` and `name` from `users/{uid}`.
 *
 * And in the sign-in book (`logs`), which every member can read:
 *   4. sets each entry's `userName` to its member's preferred name;
 *   5. sets `verifiedBy` (the supervisor who confirmed it) to that
 *      supervisor's preferred name, where it is exactly one member's old
 *      Google name, legal name or email address — the app used to fall back
 *      to the address.
 *
 * Run it after the app and rules that read `userStaff` are live: until then
 * the live app reads the legal name from `users/{uid}`.
 *
 * With --confirm it first writes every value it is about to change to a JSON
 * file (--backup <path>, required, must not exist yet), and changes nothing
 * if that write fails. The file holds every member's legal name, so keep it
 * private and delete it once you are happy.
 *
 *   node move-legal-names.mjs --key <key.json>                       # dry run
 *   node move-legal-names.mjs --key <key.json> --confirm --backup <file.json>
 *
 * Re-running is safe: a second run finds nothing left to change.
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
  console.error('--confirm needs --backup <file.json>: nothing is changed without a copy.')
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

/** web/src/domain/memberProfile.ts#normaliseLegalName, which setup queries by. */
const normaliseLegalName = (n) =>
  String(n ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
/** web/src/domain/memberProfile.ts#firstNameOf. */
const firstNameOf = (n) => String(n ?? '').trim().split(/\s+/)[0] ?? ''
const str = (v) => (typeof v === 'string' ? v.trim() : '')

console.log(confirm ? 'Backing up, then writing.\n' : 'Dry run. Nothing will be written.\n')

// ── Work out every change ────────────────────────────────────────────────────

const [usersSnap, staffSnap, privateSnap, logsSnap] = await Promise.all([
  db.collection('users').get(),
  db.collection('userStaff').get(),
  db.collection('userPrivate').get(),
  db.collection('logs').get(),
])
const staffByUid = new Map(staffSnap.docs.map((d) => [d.id, d.data()]))

const members = [] // one entry per users/{uid} that needs any change
const preferredByUid = new Map()
const oldNames = new Map() // an old Google or legal name, lower-cased → the uids it belonged to
const remember = (name, uid) => {
  const k = str(name).toLowerCase()
  if (!k) return
  oldNames.set(k, new Set([...(oldNames.get(k) ?? []), uid]))
}
let noName = 0

for (const d of usersSnap.docs) {
  const main = d.data()
  const staff = staffByUid.get(d.id) ?? {}
  const legal = str(staff.legalName) || str(main.legalName)
  const preferred = str(main.preferredName) || firstNameOf(legal) || firstNameOf(main.name)
  if (!preferred) noName++
  preferredByUid.set(d.id, preferred)
  remember(main.name, d.id)
  remember(legal, d.id)
  remember(main.email, d.id)

  const writeStaff = !!legal && (staff.legalName !== legal || staff.legalNameKey !== normaliseLegalName(legal))
  const setPreferred = !!preferred && main.preferredName !== preferred
  const strip = 'name' in main || 'legalName' in main
  if (writeStaff || setPreferred || strip) {
    members.push({
      uid: d.id,
      legal,
      preferred,
      writeStaff,
      setPreferred,
      strip,
      before: {
        name: main.name ?? null,
        legalName: main.legalName ?? null,
        preferredName: main.preferredName ?? null,
        staff: staffByUid.get(d.id) ?? null,
      },
    })
  }
}

for (const d of privateSnap.docs) {
  if (preferredByUid.has(d.id)) remember(d.get('email'), d.id)
}
const preferredNames = new Set(preferredByUid.values())

const logs = []
let unknownMember = 0
let verifierUnmatched = 0
for (const d of logsSnap.docs) {
  const e = d.data()
  const update = {}
  const preferred = preferredByUid.get(e.userId)
  if (preferred === undefined) unknownMember++
  else if (preferred && e.userName !== preferred) update.userName = preferred

  const v = str(e.verifiedBy)
  if (v && !preferredNames.has(e.verifiedBy)) {
    const owners = oldNames.get(v.toLowerCase())
    const verifier = owners?.size === 1 ? preferredByUid.get([...owners][0]) : undefined
    if (verifier) update.verifiedBy = verifier
    else verifierUnmatched++
  }
  if (Object.keys(update).length) {
    logs.push({ id: d.id, update, before: { userName: e.userName ?? null, verifiedBy: e.verifiedBy ?? null } })
  }
}

console.log(`members:                 ${usersSnap.size}`)
console.log(`  legal name to move:    ${members.filter((m) => m.writeStaff).length}`)
console.log(`  preferred name to set: ${members.filter((m) => m.setPreferred).length}`)
console.log(`  names to remove:       ${members.filter((m) => m.strip).length}`)
console.log(`  left with no name:     ${noName}${noName ? '  (no preferred, legal or Google name to take one from)' : ''}`)
console.log(`sign-in entries:         ${logsSnap.size}`)
console.log(`  climber name to fix:   ${logs.filter((l) => 'userName' in l.update).length}`)
console.log(`  confirmer to fix:      ${logs.filter((l) => 'verifiedBy' in l.update).length}`)
console.log(`  of a deleted member:   ${unknownMember}  (left as they are)`)
console.log(`  confirmer unmatched:   ${verifierUnmatched}  (left as they are)\n`)

if (!confirm) {
  console.log('Dry run — nothing written. Re-run with --confirm --backup <file.json> to write.')
  process.exit(0)
}

// ── Back up first. A failed write here stops before anything is changed. ─────

writeFileSync(
  backupPath,
  JSON.stringify({
    takenAt: new Date().toISOString(),
    project: PROJECT_ID,
    members: members.map(({ uid, before }) => ({ uid, ...before })),
    logs: logs.map(({ id, before }) => ({ id, ...before })),
  }),
  { flag: 'wx' },
)
console.log(`Backup written to ${backupPath}.\n`)

// ── Write ─────────────────────────────────────────────────────────────────────
// Each member's staff document before their main record loses the legal name,
// so a failure part-way never leaves a name nowhere.

const writer = db.bulkWriter()
let failed = 0
writer.onWriteError((err) => {
  if (err.failedAttempts < 3) return true
  failed++
  console.error(`   failed: ${err.documentRef.path}: ${err.message}`)
  return false
})

const now = new Date().toISOString()
const staffWrites = members
  .filter((m) => m.writeStaff)
  .map((m) =>
    writer.set(
      db.doc(`userStaff/${m.uid}`),
      { legalName: m.legal, legalNameKey: normaliseLegalName(m.legal), updatedAt: now },
      { merge: true },
    ),
  )
// BulkWriter sends on flush; its writes' promises settle only after that.
await writer.flush()
await Promise.allSettled(staffWrites)

const movedOk = failed === 0
for (const m of members) {
  const update = {}
  if (m.setPreferred) update.preferredName = m.preferred
  // Only strip once every legal name is safely in its staff document.
  if (m.strip && movedOk) Object.assign(update, { name: FieldValue.delete(), legalName: FieldValue.delete() })
  if (Object.keys(update).length) writer.update(db.doc(`users/${m.uid}`), update)
}
for (const l of logs) writer.update(db.doc(`logs/${l.id}`), l.update)

await writer.close()

const total = staffWrites.length + members.length + logs.length
if (!movedOk) console.log('Some legal names could not be moved, so no names were removed from the member records.')
console.log(failed ? `Finished with ${failed} of ~${total} writes failed — re-run to retry them.` : `Done: ~${total} writes.`)
console.log(`Delete ${backupPath} once you have checked the app; it holds every member's legal name.`)
process.exit(failed || !movedOk ? 1 : 0)
