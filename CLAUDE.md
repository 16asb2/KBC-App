# KBC App — Repo Guide

This repo hosts **Kingston Boulder Cooperative (KBC)**'s member app: a **web app (PWA)** in `web/`. That's the only client.

## Layout

```
web/          — Vite + React + TypeScript PWA. **The product.** All feature
                work happens here. See web/CLAUDE.md.
admin-web/    — Legacy standalone admin panel (single HTML file, Firebase
                Hosting site `kbc-app-admin`). Still live. Slated for
                retirement once web/'s admin screens fully cover it.
worker/       — Cloudflare Worker (`kbc-admin-token`). The live admin-token
                service, despite the env var pointing at it being named
                *_CLOUD_FUNCTIONS_BASE_URL. Every read and write of the KBC
                Google Calendar goes through its `/calendar` endpoint, which
                holds the KBC admin account's credentials and enforces who may
                change what, using web/'s own calendar rule files
                (web/src/domain/calendar*.ts — keep those free of browser,
                Firebase and `@/` imports). Accepts a Firebase ID token and
                nothing else — it used to also take a Google OAuth access
                token, which any Google user could supply, so that path was
                removed rather than repaired.
firestore.rules — Shared Firestore security rules.
rules-tests/  — Security-rules tests for firestore.rules, run against the
                Firestore emulator. Its own package because the emulator is a
                JVM app: without Java installed these can't run, and they'd
                otherwise break `npm test` in web/ for anyone lacking a JDK.
                CI runs them (`rules-test` job); locally use
                `npm run test:emulated`.
print/        — Things meant to come out of a printer. Currently the app
                poster for the gym wall: one US Letter page, a large QR to the
                `web` hosting target, and add-to-home-screen steps. Generated
                from a template by `print/build-poster.mjs` rather than
                hand-edited, because a QR code is two kilobytes of path data
                nobody can proofread. Not deployed anywhere.
DESIGN.md     — Product/architecture decisions and open questions (role
                hierarchy, punch-pass vs. membership model, etc.).
CHANGELOG.md  — Project-wide history.
.gitleaks.toml — Secret-scanning config; documents why the public Firebase
                web API key is allowlisted.
```

### Two directories that used to exist

Both were deleted rather than left around as decoys. Recover from git history
if ever needed — everything is in the commits, nothing was force-purged.

- **`mobile/`** — an Expo/React Native app that `web/` was ported *from*. It
  **was never released**: no App Store, no Play Store, no lasting tester
  distribution, no users, ever. So it carried no compatibility burden, and
  once `web/` covered the ground it mattered for, keeping it was pure noise.
  Last commit containing it: **`1cdfada`** (e.g. `git show 1cdfada:mobile/app/(tabs)/boulders.tsx`).
  Worth knowing about because `web/`'s source is full of accurate
  `// Ported from mobile/...` provenance comments pointing at paths that no
  longer exist on disk.
- **`functions/`** — a Firebase Cloud Function (`getAdminCalendarToken`) that
  was **never deployed**; the Cloud Functions API isn't even enabled on the
  project, while `worker/` quietly served that endpoint the whole time.

## Backend

- **Firebase project**: `kbc-app-3307b` (see `.firebaserc`)
- **Firestore data model and security rules** are shared by `web/` and `admin-web/` — `firestore.rules` is the single source of truth for access control, and client-side role checks are UX only
- **A member's record is three documents**: `users/{uid}` (readable by every member — preferred name, pass, punches, roles), `userStaff/{uid}` (the member, supervisors and admins — the legal name) and `userPrivate/{uid}` (member and admins only — contact details, emergency contact, notes, waivers). Rules grant whole documents, so a field on `users/{uid}` is public to the membership; the rules refuse `legalName` and the retired `name` there. Both clients keep the field lists; see `DESIGN.md`
- **Every change is logged** to `activityLog`, which the admin panel's Activity tab shows. In `web/` the service functions call `logActivity()` (`web/src/services/activityLog.ts`) after each write, and the two calendar modals do for calendar entries; `admin-web/` has its own copy. A new write needs a call too. See *Activity log* in `DESIGN.md`
- **Google Calendar access is always mediated** through the `worker/` Cloudflare Worker: the app sends a signed-in member's Firebase ID token and names an operation ("add my climbing time 5–7", "delete entry X"); the Worker reads the caller's role and name from their own `users/{uid}` record (with their token, so `firestore.rules` applies), checks the operation against the shared calendar rules, and makes the change with the KBC admin account's token, which never leaves it. Never embed that account's OAuth client secret or refresh token in any client bundle. The Worker is deployed by hand (`cd worker && npx wrangler deploy`), not by CI, so a change to the shared calendar rules needs a Worker deploy as well as the app's.

## Working conventions

- Typed branches off `main`: `feat/`, `fix/`, `chore/`, `refactor/`
- Conventional commit prefixes
- Architecture decisions go in `DESIGN.md`; versioning in `CHANGELOG.md`
- CI (`.github/workflows/ci.yml`) runs four jobs: secret scanning, `web/`
  lint+test+build, `worker/` typecheck+test, and the `firestore.rules`
  tests. The worker job pins Node 24 — its tests import a `.ts` file and
  rely on type stripping, which Node 20 doesn't have.
- Three deploy workflows. `deploy-rules.yml` ships `firestore.rules` on merges
  to `main`, after running the emulator tests against them. It exists because
  nothing used to: `firebase.json` names the rules file, but both hosting
  workflows use `action-hosting-deploy`, which ships Hosting and only Hosting —
  so rules changes merged green while production went on enforcing whatever was
  last pushed by hand. It runs on `main` alone, since a preview channel is its
  own site but there is one Firestore for the whole project. The deploy service
  account (`github-action-…`) holds **Firebase Rules Admin** for this, granted
  2026-12-20; until then every run failed and rules went out by hand. Rules and
  app now ship from the same merge, in no set order, so a rules change must
  work with both the old app build and the new one.
- The other two are one per hosting site, because those two share nothing
  but the Firebase project: `deploy-web.yml` builds and ships `web/` to the
  `web` target, `deploy-admin.yml` ships the static `admin-web/` to the
  `admin` target. Each is path-filtered to its own directory. Before the
  second existed, `admin-web/` had no automation at all and a change to it
  merged green while the live panel stayed as it was — so `deploy-admin.yml`
  also parses the panel's single inline `<script>` and refuses to deploy a
  file that cannot load, there being no bundler or test run to catch it.
- Secrets never in Git; `web/.env` is gitignored (see `web/.env.example`)
