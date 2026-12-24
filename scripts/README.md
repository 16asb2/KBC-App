# scripts/

One-off maintenance tooling. Nothing here runs in CI or ships to either hosting
site — these are things you run by hand, deliberately, from your own machine.

Its own package rather than a folder inside `web/`: `firebase-admin` is a server
SDK holding credentials that **bypass `firestore.rules` entirely**, and it has no
business anywhere near a browser bundle's dependency tree.

```bash
cd scripts && npm install
```

## `inspect-users.mjs`

Read-only. Writes nothing, deletes nothing. **Run this before wiping.**

```bash
node inspect-users.mjs
```

It reports total documents against *distinct emails* — the second number is how
many members you should expect back after a re-import. A large gap means
duplicates, which is what the pre-fix import produced whenever the roster was
larger than the 500-member page it matched against: anyone past that cap was
invisible to the duplicate check and got created again on every run.

It also counts how many profiles carry a **waiver**, which no CSV column can
restore.

## `inspect-boulders.mjs`

Read-only. Writes nothing, deletes nothing.

```bash
node inspect-boulders.mjs                        # list the seasons
node inspect-boulders.mjs --season F2026
node inspect-boulders.mjs --season F2026 --grade Black
node inspect-boulders.mjs --season F2026 --wall "Yellow Wall"
```

It exists because a rendered count cannot be argued with. The Boulder Summary's
grade × wall table is built out of four stored fields, and when a boulder does
not turn up where somebody expects it the question is always the same: is the
table wrong, or is the record? This prints those fields **as they are actually
stored** — `locations` as JSON, so a trailing space or a lower-case spelling is
visible rather than guessed at — then rebuilds the same table underneath them.

If the printed table matches what the app shows but a boulder's `locations`
names a wall you did not expect, the record is what needs correcting. If they
disagree, the app has a bug and this output is the evidence for it.

## `migrate-photos.mjs`

Moves base64 photos out of the documents that list them —
`boulders/{id}.photo` and `climbLogs/{id}.photo` become
`<collection>/{id}/media/main`.

A field is downloaded by every query over its collection, and the Boulders tab
reads both collections whole: a season of problems, and every KBC climb ever
logged. So it was pulling down megabytes of pictures it never draws, which is
most of why the app crawled on iPhone. A subcollection is not returned by a
query on its parent, which is the whole point. See `DESIGN.md`.

The app reads **both** shapes, so nothing breaks before this runs. This is what
stops the old bytes shipping.

```bash
node migrate-photos.mjs                          # dry run, both collections
node migrate-photos.mjs --collections boulders
node migrate-photos.mjs --confirm --keep-field   # copy, keep the original
node migrate-photos.mjs --confirm                # copy and drop the original
```

**Dry run by default** — it reports how many documents carry a photo, the total
size, and the three largest, and writes nothing until `--confirm`.

`--keep-field` copies without deleting, so both copies exist and the app behaves
identically; re-run without it to reclaim the space. Every step is idempotent,
so re-running is safe.

## `migrate-private-fields.mjs`

Moves members' private details off `users/{uid}` — which every signed-in member
can read — into `userPrivate/{uid}`, which only the member and admins can:
email, other addresses, phone, emergency contact, staff notes and signed
waivers. It also sets `emailKey` (the address, trimmed and lower-cased), which
is how setup finds a returning member's record, and replaces `lastUpdatedBy`
with `self` wherever it holds the member's own address. See the *Private member
details* section of `DESIGN.md`.

Both the app and `admin-web/` read **both** shapes, so nothing breaks before
this runs — but until it has, the details are still on the public document.

**Deploy `firestore.rules` and the apps first.** Older app builds look for an
address on `users/{uid}` and nowhere else.

```bash
node migrate-private-fields.mjs                          # dry run
node migrate-private-fields.mjs --confirm --keep-field   # copy, keep the originals
node migrate-private-fields.mjs --confirm                # copy and remove the originals
```

**Dry run by default** — it reports how many records still carry private
fields, field by field, and how many `userPrivate` documents have no main record
(left behind on purpose by a legal-name claim, for an admin to join up).

A value already in `userPrivate` wins over the old copy on `users/`: the new
app wrote it, later. `--keep-field` copies without removing; re-run without it
to finish. Idempotent.

Deploy the current app before or alongside the delete step: a build older than
this change reads only the field.

Naming a collection it doesn't know is an error rather than a silent no-op — a
typo would otherwise "succeed" by migrating nothing.

It does **not** generate list icons. (Boulders have since lost their pictures
altogether; see `clear-retired-data.mjs`.)

## `clear-retired-data.mjs`

Deletes what the app stopped using on 2026-12-22:

- on boulders: the list icon (`thumb`), `hasPhoto` and the legacy `photo` field,
- every `media` document under a boulder or a climb log (photos),
- each member's private `ratings` in `userBoulderData`,
- `quality`, `hasPhoto`, `photo` and `sectorId` on KBC climb logs,
- every climb log outside KBC, and all of `climbLocations` and `personalProblems`.

KBC climb logs, comments, likes, grade votes and projects are kept.

```bash
node clear-retired-data.mjs --key <key.json>                                   # counts only
node clear-retired-data.mjs --key <key.json> --confirm --backup <new-file.json>
```

`--confirm` refuses to run without `--backup`, and refuses a backup path that
already exists. The backup is written before anything is deleted; it holds the
pictures and members' private climbing records, so keep it private and delete it
once the app has been checked. Re-running is safe.

## `move-legal-names.mjs`

Takes names off the member record every member can read (2026-12-23):

- writes each legal name to `userStaff/{uid}` with its lookup key,
- gives every member without a preferred name the first word of their legal
  name (or of their Google name, if they have no legal name),
- removes `legalName` and `name` from `users/{uid}`,
- rewrites the sign-in book: each entry's climber to their preferred name, and
  the confirming supervisor's name or address to theirs.

Run it after the app and rules that read `userStaff` are live.

```bash
node move-legal-names.mjs --key <key.json>                                   # counts only
node move-legal-names.mjs --key <key.json> --confirm --backup <new-file.json>
```

Same safeguards as `clear-retired-data.mjs`. The backup holds every member's
legal name and the old sign-in names, so keep it private and delete it once the
app has been checked. Re-running is safe.

## `wipe-firestore.mjs`

Deletes Firestore collections so a clean re-import can replace them. **This
destroys production data and there is no undo.**

### Credentials

A service-account JSON for `kbc-app-3307b` — Firebase console → Project settings
→ Service accounts → Generate new private key. Treat it like a password: it
bypasses `firestore.rules` completely. Give it a name containing
`service-account`, which the repo's `.gitignore` already covers
(`*service-account*.json`), and prefer keeping it outside the repo entirely.

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/kbc-service-account.json
# or pass --key /path/to/kbc-service-account.json
```

The script refuses a key belonging to any other project.

### Rehearsing against the emulator

Point it at a local emulator to watch it work without risking anything. Needs a
JVM, same as `rules-tests/`:

```bash
firebase emulators:start --only firestore --project kbc-app-3307b
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node wipe-firestore.mjs --collections users,logs --confirm
```

### Usage

It is a **dry run by default** — it prints what it found and deletes nothing
until `--confirm`, and then still makes you type `DELETE kbc-app-3307b`.

```bash
# look, don't touch
node wipe-firestore.mjs --collections users,logs

# delete, keeping one admin so the panel stays reachable
node wipe-firestore.mjs --collections users,logs --confirm \
  --keep-email kingstonboulderingcooperative@gmail.com
```

Naming a collection that doesn't exist is an error rather than a silent no-op —
a typo would otherwise "succeed" by deleting nothing and leave you thinking the
data was gone.

### What is safe to wipe

Only two collections can be rebuilt from a CSV:

| Collection | Re-importable? |
|---|---|
| `users` | Yes — Members tab → Import CSV |
| `logs` | Purchase entries yes (Purchases tab → Import CSV); ordinary sign-ins no |
| everything else | **No.** Boulders, seasons, climb logs, gym status, badge config — none of it has an import path |

`--collections users,logs` is almost certainly what you want.

### Two things to know before running it

**Locking yourself out.** Admin access is `users/{uid}.isAdmin`, so wiping
`users` removes the records that grant it. Only `SUPER_ADMIN_EMAIL`
(`kingstonboulderingcooperative@gmail.com`), hard-coded in both
`firestore.rules` and `admin-web/index.html`, keeps working regardless. Either
sign in as that account afterwards, or pass `--keep-email` for an admin you want
preserved. The script warns when you have done neither.

**Orphans.** `logs`, `climbLogs`, `personalProblems` and `userBoulderData` all
reference member ids. Wiping `users` without them leaves those records pointing
at members who no longer exist. The script names which ones when it applies.

### After wiping

Deploy the current code *after* the wipe, not before. The panel and the app both
expect the new `membershipAccessPass` / `membershipConfirmed` fields and no
longer read the old `membershipStatus` or `accessPassStart`, so any member
document written before this change reads as holding no pass.

Firebase **Auth** accounts are untouched — this only clears Firestore. A member
whose profile you re-import by email is re-linked to their existing Google
account on their next sign-in by `findOrLinkProfile` in
`web/src/services/profiles.ts`.
