import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit as fsLimit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'
import { describeProfileUpdate, isLoggableProfileUpdate } from '@/domain/activityLog'
import { nextAccessPass } from '@/domain/membership'
import {
  findProfileByEmailIn,
  mergeAdditionalEmails,
  normaliseEmail,
  normaliseLegalName,
} from '@/domain/memberProfile'
import { displayName } from '@/domain/memberDirectory'
import {
  USER_PRIVATE_COLLECTION,
  USER_STAFF_COLLECTION,
  emailKeyOf,
  lastUpdatedByFor,
  mergePrivateFields,
  mergeStaffFields,
  splitProfileFields,
  withEmailKey,
  withLegalNameKey,
  withoutPrivateFields,
  withoutStaffFields,
  type PrivateProfileFields,
  type StaffProfileFields,
} from '@/domain/memberPrivacy'
import { logActivity } from '@/services/activityLog'
import type { EmergencyContact, UserProfile } from '@/types/member'

// A member's record is three documents: `users/{uid}`, which every signed-in
// member can read; `userStaff/{uid}` (the legal name), which its owner,
// supervisors and admins can; and `userPrivate/{uid}`, which only its owner and
// admins can. domain/memberPrivacy.ts says which field goes where and why.
// Every function here takes and returns one UserProfile, splitting on write
// and joining on read, so nothing above this file handles the documents.
//
// Field shapes (JSON-stringified nested objects) must stay wire-compatible with
// admin-web/, which reads and writes the same documents.
const USERS = 'users'

type StoredProfile = Omit<UserProfile, 'uid'>

function privateRef(uid: string) {
  return doc(db, USER_PRIVATE_COLLECTION, uid)
}

function staffRef(uid: string) {
  return doc(db, USER_STAFF_COLLECTION, uid)
}

/**
 * The staff part of a record — the legal name — or null if it has none.
 * Readable by its owner, supervisors and admins; see readPrivate on why a
 * refusal is raised rather than read as nothing.
 */
async function readStaff(uid: string): Promise<StaffProfileFields | null> {
  const snap = await getDoc(staffRef(uid))
  return snap.exists() ? (snap.data() as StaffProfileFields) : null
}

/** Write the staff part of a record, keeping `legalNameKey` in step. */
async function writeStaff(uid: string, staff: Record<string, unknown>): Promise<void> {
  if (Object.keys(staff).length === 0) return
  await setDoc(
    staffRef(uid),
    forFirestore({ ...withLegalNameKey(staff), updatedAt: new Date().toISOString() }),
    { merge: true },
  )
}

/**
 * The private half of a record, or null if it has none yet.
 *
 * Only call this for a document the reader may see — their own, or anyone's
 * for an admin. A refusal is raised rather than read as "nothing private":
 * for the member's own record, a missing emergency contact sends them back
 * through setup, and that should never happen because a read failed.
 */
async function readPrivate(uid: string): Promise<PrivateProfileFields | null> {
  const snap = await getDoc(privateRef(uid))
  return snap.exists() ? (snap.data() as PrivateProfileFields) : null
}

/**
 * A write's values made fit for Firestore: `undefined` becomes a field delete.
 *
 * Callers use `undefined` to mean "clear this" (LogbookPage resetting
 * lastSignInAt, for one). The SDK rejects it outright unless
 * ignoreUndefinedProperties is set — and with that set it would silently skip
 * the key, which is the opposite of what was asked.
 */
function forFirestore(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, v === undefined ? deleteField() : v]),
  )
}

/** The fields of a brand-new document, with absent values left out entirely. */
function defined(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
}

/**
 * Write the private half of a record, creating the document if need be.
 *
 * A merge, so it touches only the keys given. `emailKey` is recomputed
 * whenever `email` is part of the write — see withEmailKey.
 */
async function writePrivate(uid: string, priv: Record<string, unknown>): Promise<void> {
  if (Object.keys(priv).length === 0) return
  await setDoc(
    privateRef(uid),
    forFirestore({ ...withEmailKey(priv), updatedAt: new Date().toISOString() }),
    { merge: true },
  )
}

/**
 * The record filed under an address, joined to its private half.
 *
 * `firestore.rules` lets a member run exactly one query on `userPrivate`: an
 * equality match on `emailKey` against the address their own Google sign-in
 * carries. So this finds their record and cannot find anyone else's — which is
 * what makes it safe to return the private fields along with it.
 *
 * A private document whose main record has gone is skipped, not adopted. That
 * is what a legal-name claim leaves behind (see linkRecordToUid): the details
 * are kept for an admin, and the membership they belonged to is already on
 * somebody's account.
 */
async function queryRecordByEmailKey(email: string): Promise<UserProfile | null> {
  const key = emailKeyOf(email)
  if (!key) return null
  const snap = await getDocs(
    query(collection(db, USER_PRIVATE_COLLECTION), where('emailKey', '==', key), fsLimit(1)),
  )
  if (snap.empty) return null
  const privSnap = snap.docs[0]
  const mainSnap = await getDoc(doc(db, USERS, privSnap.id))
  if (!mainSnap.exists()) return null
  // The rules let the owner of the address read the record's legal name too:
  // the address is proof of identity, so the name crosses with everything else.
  const staff = await readStaff(privSnap.id).catch(() => null)
  return mergeStaffFields(
    mergePrivateFields(
      { uid: privSnap.id, ...(mainSnap.data() as StoredProfile) },
      privSnap.data() as PrivateProfileFields,
    ),
    staff,
  )
}

/**
 * The same question asked of the main collection, for records not yet migrated.
 *
 * Until scripts/migrate-private-fields.mjs has run, a pre-registered record
 * still carries its address on `users/{uid}`, and the query above cannot see
 * it. This is the old lookup, kept for that window: the indexed exact match
 * first, then a case-insensitive pass over the collection, since a record
 * saved as `Jane@Example.com` is invisible to the first.
 *
 * Remove it once the migration has run — after that no main record holds an
 * address, and this only costs a full collection read on every new sign-in.
 */
async function queryLegacyRecordByEmail(email: string): Promise<UserProfile | null> {
  const target = normaliseEmail(email)
  if (!target) return null
  const snap = await getDocs(query(collection(db, USERS), where('email', '==', target), fsLimit(1)))
  if (!snap.empty) {
    const docSnap = snap.docs[0]
    return { uid: docSnap.id, ...(docSnap.data() as StoredProfile) }
  }
  return findProfileByEmailIn(await readAllMainRecords(), email)
}

/** Every main record exactly as stored, legacy private fields and all. */
async function readAllMainRecords(): Promise<UserProfile[]> {
  const snap = await getDocs(collection(db, USERS))
  return snap.docs.map((docSnap) => ({ uid: docSnap.id, ...(docSnap.data() as StoredProfile) }))
}

/**
 * Moves a record the gym already holds onto the real Firebase uid, keeping
 * everything on it.
 *
 * This is the one write that must never lose anything. What the member brings
 * from Google is an identity — an address, a display name, a photo — and that
 * is the whole of what it may overwrite. The pass, the punches, the dates, the
 * waivers, `memberSince`, the sign-in history: none of it has any business
 * being touched by somebody signing in, and a blank membership written over a
 * paid one is not a cosmetic bug.
 *
 * `keepRoles` is false for anything matched on a name. The rules will reject
 * such a write anyway if it arrives carrying a flag, so this is not merely
 * policy — it is what makes the write legal. An imported supervisor found by
 * name comes across as an ordinary member and has to be re-granted.
 *
 * `matchedBy` decides what else crosses, and it is the line this whole file
 * turns on:
 *
 * - **'email'** — the member signed in with the address on the record, which
 *   `firestore.rules` verifies for itself. That is proof of identity, so the
 *   whole record crosses: roles, contact details, emergency contact, waivers.
 *   The address it was filed under is kept in `additionalEmails` — it is how
 *   the member appears on older receipts and in whatever sheet the record came
 *   from.
 * - **'legalName'** — the member typed a name, which is public knowledge
 *   around a gym. The membership crosses (that is the point of claiming), but
 *   nothing private does: not the phone, the old address, the emergency
 *   contact, the staff notes or the signed waivers. Those stay in the old
 *   `userPrivate` document, which this member cannot read, for an admin to
 *   join up once they know who this is. The setup form collects fresh contact
 *   details, and the waivers are signed again — by the person actually here.
 *   Roles do not cross either; see saveSetupProfile.
 */
async function linkRecordToUid(
  uid: string,
  record: UserProfile,
  google: { email: string; photo: string | null },
  matchedBy: 'email' | 'legalName',
  extra: Partial<StoredProfile> = {},
): Promise<UserProfile> {
  const { uid: oldUid, ...stored } = record
  const now = new Date().toISOString()
  const byEmail = matchedBy === 'email'

  // Legacy private fields still sitting on an unmigrated main record land in
  // `carried` along with the private document's, so they can never be copied
  // onto the new main record either way.
  const { main: storedMain, priv: carried, staff: storedStaff } = splitProfileFields(stored)
  const { main: extraMain, priv: extraPriv, staff: extraStaff } = splitProfileFields(extra)

  const additional = byEmail
    ? mergeAdditionalEmails(stored.additionalEmails, stored.email, google.email)
    : []

  const linked = {
    ...storedMain,
    photo: google.photo,
    ...(byEmail ? {} : { isAdmin: false, isSupervisor: false }),
    ...extraMain,
    linkedFrom: oldUid,
    lastUpdatedBy: 'self',
    lastUpdatedAt: now,
  } as StoredProfile

  const linkedPrivate = defined(
    withEmailKey({
      ...(byEmail ? carried : {}),
      email: google.email,
      ...(additional.length > 0 ? { additionalEmails: JSON.stringify(additional) } : {}),
      ...extraPriv,
      updatedAt: now,
    }),
  )

  // The legal name: the one the member typed, or for an email claim the one
  // on the record they have proved is theirs.
  const linkedStaff = defined(withLegalNameKey({ ...storedStaff, ...extraStaff }))

  // Main first: the rules check its linkedFrom against the old record's
  // address, and the private document is plain self-registration once the
  // main one exists. The staff document before the old record goes: a
  // legal-name claim is checked by comparing the two.
  await setDoc(doc(db, USERS, uid), defined(linked))
  await setDoc(privateRef(uid), linkedPrivate)
  await writeStaff(uid, linkedStaff)
  void logActivity({
    action: 'Joined their account to an existing record',
    target: (linkedStaff.legalName as string | undefined) ?? displayName(linked),
    detail: byEmail ? 'matched by email' : 'matched by legal name',
  })

  // The old document is now a copy of the one just written, and removing it is
  // part of the join rather than tidying afterwards: leaving it standing is the
  // duplicate profile this whole flow exists to prevent.
  //
  // It used to be swallowed into a console.warn on the reasoning that the
  // member holds their record either way. They do — and they also end up listed
  // twice, with no sign anything went wrong, which is exactly how this went
  // unnoticed. The join has already succeeded by this point, so the error says
  // so; pressing save again finds the profile in place and carries on.
  try {
    await deleteProfile(oldUid)
  } catch (e) {
    console.error('[Profile] Joined', uid, 'but could not remove the old record', oldUid, e)
    throw new Error(
      `Your record was joined to this account, but the old copy of it could not be removed, so you may appear twice in the member list. Please ask KBC staff to merge them. (${
        e instanceof Error ? e.message : String(e)
      })`,
      { cause: e },
    )
  }

  // The old staff document only repeats a name now on this account. Not fatal
  // if it stays: nothing lists a staff document without its record.
  try {
    await deleteDoc(staffRef(oldUid))
  } catch (e) {
    console.warn('[Profile] Left the old staff record in place for', oldUid, e)
  }

  // An email claim copied the private half across too, so its old document is
  // now a duplicate as well. Not fatal if it stays — private documents are
  // listed nowhere, and the rules refuse the delete for one written before
  // `emailKey` existed — so a failure is noted, not raised. A legal-name
  // claim leaves it deliberately: see above.
  if (byEmail) {
    try {
      await deleteDoc(privateRef(oldUid))
    } catch (e) {
      console.warn('[Profile] Left the old private record in place for', oldUid, e)
    }
  }
  return mergeStaffFields(
    mergePrivateFields({ uid, ...linked }, linkedPrivate as PrivateProfileFields),
    linkedStaff as StaffProfileFields,
  )
}

/**
 * The member's profile, joining them to a record the gym already holds if this
 * is the first time they have signed in with this Google account.
 *
 * Three questions, in descending order of how much they prove:
 *
 * 1. Is there a document at this Firebase uid? Then it is theirs, full stop.
 * 2. Does any record carry this email address? Strong: the account proves it,
 *    and `firestore.rules` re-checks it, which is why a record matched this way
 *    may keep an isAdmin or isSupervisor an admin had already granted.
 * 3. Does any record carry this legal name, and only one? Weak, and it is here
 *    because email alone left real members stranded — a record filed under an
 *    address they no longer use is invisible to step 2, and the app's answer
 *    was to greet them as a stranger. Google's account name is a real full name
 *    often enough to be worth trying; when it is not, the setup form asks for
 *    the legal name directly and tries again with that.
 *
 * Returns null only when all three genuinely find nothing — never because a
 * lookup failed. See the rethrow below.
 */
export async function findOrLinkProfile(
  uid: string,
  email: string,
  photo: string | null,
): Promise<UserProfile | null> {
  const own = await getProfileByUid(uid)
  if (own) return own

  // A failed lookup used to be swallowed here and carried on with "no record
  // found". But null does not mean "no record" — it means "did not find one",
  // and the caller cannot tell those apart: a member the gym has held for years
  // gets the new-member form and registers a second time over the top. It is
  // raised instead, so ProfileContext can say so and offer Try Again. A
  // genuinely new member loses nothing by retrying.
  const match = await findRecordByEmail(email).catch((e: unknown) => {
    throw new Error(
      `Could not check whether KBC already holds a record for ${email}: ${
        e instanceof Error ? e.message : String(e)
      }`,
    )
  })
  if (!match) {
    // No record under this address. That is not the same as no record: the gym
    // files members under their legal name, and the address on file is often
    // one they stopped using years ago. The setup form asks for the name and
    // settles it there — see findRecordsForLegalName. Guessing here, silently,
    // on whatever Google reports as the account name, is what this used to do,
    // and it is not a decision to make on somebody's behalf.
    return null
  }

  console.log('[Profile] Linking', uid, 'to record', match.uid, 'by email')
  // Roles cross on an email match because firestore.rules can re-check it
  // against the linkedFrom record for itself.
  return linkRecordToUid(uid, match, { email, photo }, 'email')
}

/**
 * The record filed under an address, if there is one.
 *
 * The private collection first: that is where every address lives once the
 * migration has run, and the rules make the query reach only the member's own.
 * The legacy lookup covers records the migration has not reached yet.
 */
async function findRecordByEmail(email: string): Promise<UserProfile | null> {
  return (await queryRecordByEmailKey(email)) ?? (await queryLegacyRecordByEmail(email))
}

/**
 * Every record filed under a legal name, for the setup form to offer.
 *
 * This is the lookup that actually finds returning members, and it deliberately
 * does not decide anything: it hands back what it found and the person signing
 * in says which is them. They are the only one who knows, and a wrong guess
 * hands somebody else's membership over.
 *
 * It asks the database, not the browser. Legal names are for staff to read, so
 * the member's typed name goes on their own staff document first, and the
 * rules then let them query the staff documents with the same key — nothing
 * else. It used to read every member's record and match here, which put the
 * whole membership's legal names in the browser of anyone signing up.
 *
 * The records come back with nothing private on them, because the person
 * asking has proved only that they can type a name.
 */
export async function findRecordsForLegalName(
  uid: string,
  legalName: string,
): Promise<UserProfile[]> {
  const key = normaliseLegalName(legalName)
  if (!key) return []
  await writeStaff(uid, { legalName: legalName.trim() })
  const snap = await getDocs(
    query(collection(db, USER_STAFF_COLLECTION), where('legalNameKey', '==', key)),
  )
  const found = await Promise.all(
    snap.docs
      .filter((d) => d.id !== uid)
      .map(async (d) => {
        const main = await getDoc(doc(db, USERS, d.id))
        if (!main.exists()) return null
        const record = withoutPrivateFields({ uid: d.id, ...(main.data() as StoredProfile) })
        return mergeStaffFields(record as UserProfile, d.data() as StaffProfileFields)
      }),
  )
  return found.filter((r): r is UserProfile => r !== null)
}

/**
 * Creates a full member profile during self-registration (new member setup screen).
 * Called once after the user completes the onboarding form.
 */
export async function createSelfRegisteredProfile(
  uid: string,
  email: string,
  photo: string | null,
  legalName: string,
  emergencyContact: EmergencyContact,
  preferredName?: string,
  phone?: string,
  preferredEmail?: string,
): Promise<UserProfile> {
  const now = new Date().toISOString()
  const fresh: StoredProfile = {
    legalName,
    email,
    photo,
    membershipAccessPass: 'none',
    membershipConfirmed: true,
    isAdmin: false,
    isSupervisor: false,
    punchPassRemaining: 0,
    memberSince: now,
    membershipStart: null,
    membershipExpiry: null,
    emergencyContact: JSON.stringify(emergencyContact),
    // They typed every word of this document a second ago, so it is reviewed by
    // definition — and marking it keeps OnboardingGate from sending them back.
    profileReviewedAt: now,
    ...(preferredName ? { preferredName } : {}),
    ...(phone ? { phone } : {}),
    ...(preferredEmail ? { preferredEmail } : {}),
  }
  await createRecord(uid, fresh)
  void logActivity({ action: 'Registered as a new member', target: legalName })
  return { uid, ...fresh, emailKey: emailKeyOf(email), legalNameKey: normaliseLegalName(legalName) }
}

/**
 * Write a brand-new record as its two documents.
 *
 * Main first. For self-registration the order does not matter to the rules,
 * but for a supervisor adding a walk-in it does: a failure part-way should
 * leave a member with no contact details on file — which setup will ask them
 * for — rather than contact details belonging to no member at all.
 */
async function createRecord(uid: string, fresh: StoredProfile): Promise<void> {
  const { main, priv, staff } = splitProfileFields(fresh)
  await setDoc(doc(db, USERS, uid), defined(main))
  await setDoc(
    privateRef(uid),
    defined({ ...withEmailKey(priv), updatedAt: new Date().toISOString() }),
  )
  await writeStaff(uid, defined(staff))
}

/**
 * Saving the setup form.
 *
 * `chosen` is the record the member picked out of the ones filed under their
 * legal name, or null if they said none of them were theirs. Either way this is
 * the only place a first-time profile is written, and the difference between
 * the two is the difference between keeping a membership and losing one.
 *
 * A chosen record keeps its membership and history (see `linkRecordToUid`)
 * with the form's answers applied on top. Its private details do not cross —
 * the old address, phone and emergency contact stay where only an admin can
 * read them — so the contact details on the new record are exactly what the
 * member typed into the form.
 */
export async function saveSetupProfile(
  uid: string,
  google: { email: string; photo: string | null },
  form: {
    legalName: string
    emergencyContact: EmergencyContact
    preferredName?: string
    phone?: string
    preferredEmail?: string
  },
  chosen: UserProfile | null,
): Promise<UserProfile> {
  // Believing the member has no record is not the same as checking. This is
  // the only path that setDocs a whole profile, so if something upstream was
  // wrong about that — a lookup that threw and was read as "not found", a
  // stale render — this is where a live membership would be replaced by a
  // blank one. One read is a cheap price for that not being possible.
  const alreadyThere = await getDoc(doc(db, USERS, uid))
  if (alreadyThere.exists()) {
    console.warn('[Profile] Asked to register a uid that already has a profile — updating instead')
    await completeMemberProfile(
      uid,
      {
        photo: google.photo,
        legalName: form.legalName,
        emergencyContact: form.emergencyContact,
        preferredName: form.preferredName,
        phone: form.phone,
        preferredEmail: form.preferredEmail,
      },
      google.email,
    )
    return (await getProfileByUid(uid)) as UserProfile
  }

  if (!chosen) {
    return createSelfRegisteredProfile(
      uid,
      google.email,
      google.photo,
      form.legalName,
      form.emergencyContact,
      form.preferredName,
      form.phone,
      form.preferredEmail,
    )
  }

  console.log('[Profile] Joining', uid, 'to the record the member identified:', chosen.uid)
  const preferred = form.preferredEmail?.trim()

  const typed: Partial<StoredProfile> = {
    legalName: form.legalName,
    emergencyContact: JSON.stringify(form.emergencyContact),
    profileReviewedAt: new Date().toISOString(),
    ...(form.preferredName ? { preferredName: form.preferredName } : {}),
    ...(form.phone ? { phone: form.phone } : {}),
    ...(preferred ? { preferredEmail: preferred } : {}),
  }

  // Roles never cross here. The member has proved they can type a legal name,
  // which is public knowledge around a gym, and anyone at all can sign in with
  // a fresh Google account — so a name-matched role would mean a stranger who
  // knows an admin's full legal name becomes an admin. firestore.rules refuses
  // this write outright if it arrives carrying either flag, so dropping them is
  // what makes it legal rather than merely what makes it careful.
  //
  // They are not thrown away either. Carried as a note for an admin to see and
  // grant, which is one click on the members screen and the only step in this
  // whole flow that still needs a person.
  if (chosen.isAdmin || chosen.isSupervisor) {
    typed.claimedRoles = JSON.stringify({
      isAdmin: !!chosen.isAdmin,
      isSupervisor: !!chosen.isSupervisor,
    })
  }
  return linkRecordToUid(uid, chosen, google, 'legalName', typed)
}

/**
 * Fill in the gaps on a profile that already exists.
 *
 * The setup form is no longer only for brand-new members: someone imported from
 * a CSV, or added by a supervisor, arrives with a record already written and
 * possibly a membership, punch passes or a supervisor flag on it. Running
 * `createSelfRegisteredProfile` for them would `setDoc` a fresh document over
 * the top, resetting `membershipAccessPass` to none, punches to zero, both role
 * flags to false and `memberSince` to today — quietly cancelling whatever they
 * had paid for. This writes only the fields the member just supplied.
 *
 * `photo` comes from Google and is refreshed here too, since an imported
 * record has whatever the spreadsheet said rather than their account's own.
 *
 * It also runs when nothing was missing at all — a complete imported record is
 * still shown to its owner once for confirmation, and `profileReviewedAt` is
 * what records that they gave it.
 */
export async function completeMemberProfile(
  uid: string,
  updates: {
    photo: string | null
    legalName: string
    emergencyContact: EmergencyContact
    preferredName?: string
    phone?: string
    preferredEmail?: string
  },
  updatedByEmail: string,
): Promise<void> {
  await updateProfile(
    uid,
    {
      photo: updates.photo,
      legalName: updates.legalName,
      emergencyContact: JSON.stringify(updates.emergencyContact),
      profileReviewedAt: new Date().toISOString(),
      ...(updates.preferredName ? { preferredName: updates.preferredName } : {}),
      ...(updates.phone ? { phone: updates.phone } : {}),
      ...(updates.preferredEmail ? { preferredEmail: updates.preferredEmail } : {}),
    },
    updatedByEmail,
  )
}

/**
 * Every member, as the reader is allowed to see them.
 *
 * `withPrivate` is for admins only, `withStaff` (legal names) for supervisors
 * and admins — the rules refuse anyone else those reads, and the call fails
 * rather than quietly returning less. Without them, the fields are stripped
 * even where an unmigrated main record still carries them, so every screen
 * behaves the same before a migration as after it.
 */
export async function getAllProfiles(
  { withPrivate = false, withStaff = withPrivate }: { withPrivate?: boolean; withStaff?: boolean } = {},
): Promise<UserProfile[]> {
  const [mains, privSnap, staffSnap] = await Promise.all([
    readAllMainRecords(),
    withPrivate ? getDocs(collection(db, USER_PRIVATE_COLLECTION)) : null,
    // Falls back to the legacy copies on the main records (legacyStaff) if
    // refused, for the same reason as getProfileByUid.
    withStaff ? getDocs(collection(db, USER_STAFF_COLLECTION)).catch(() => null) : null,
  ])
  const privByUid = new Map(
    (privSnap?.docs ?? []).map((d) => [d.id, d.data() as PrivateProfileFields]),
  )
  const staffByUid = new Map(
    (staffSnap?.docs ?? []).map((d) => [d.id, d.data() as StaffProfileFields]),
  )
  return (
    mains
      .map((m) => {
        const shown = withPrivate
          ? mergePrivateFields(m, privByUid.get(m.uid))
          : (withoutPrivateFields(m) as UserProfile)
        return withStaff
          ? mergeStaffFields(withoutStaffFields(shown) as UserProfile, staffByUid.get(m.uid) ?? legacyStaff(m))
          : (withoutStaffFields(shown) as UserProfile)
      })
      // A preferred name can be absent on a record written by hand, and one
      // malformed document must not fail the list for everybody.
      .sort((a, b) => displayName(a).localeCompare(displayName(b)))
  )
}

/** A legal name still on a main record that scripts/move-legal-names.mjs has not reached. */
function legacyStaff(m: Partial<UserProfile>): StaffProfileFields | null {
  return m.legalName ? { legalName: m.legalName } : null
}

/**
 * Change part of a member's record. Private fields go to `userPrivate/{uid}`,
 * everything else to `users/{uid}` — callers pass one object and need not know.
 *
 * The private half is written first: when a supervisor records a waiver they
 * witnessed, it is the waiver that matters, and the main record's timestamp
 * only says that something changed.
 *
 * `undefined` clears a field — see forFirestore.
 */
export async function updateProfile(
  uid: string,
  updates: Partial<Omit<UserProfile, 'uid' | 'memberSince'>>,
  updatedByEmail: string,
  /** What to call this in the activity log, where the fields alone would mislead. */
  loggedAs?: string,
): Promise<void> {
  const { main, priv, staff } = splitProfileFields(updates)
  const loggable = isLoggableProfileUpdate(updates)
  const before = loggable ? await peekRecord(uid, Object.keys(priv).length > 0) : null
  await writePrivate(uid, priv)
  await writeStaff(uid, staff)
  await updateDoc(
    doc(db, USERS, uid),
    forFirestore({
      ...main,
      lastUpdatedBy: lastUpdatedByFor(auth.currentUser?.uid, uid, updatedByEmail),
      lastUpdatedAt: new Date().toISOString(),
    }),
  )
  const activity = loggable ? describeProfileUpdate(before, updates) : null
  if (activity) {
    void logActivity({
      action: loggedAs ?? activity.action,
      target: before?.preferredName || before?.legalName || uid,
      detail: activity.detail,
    })
  }
}

/**
 * A record as it stood before a write, for the activity log to say what
 * changed. Never throws: a supervisor recording a waiver may not read the
 * member's private half, and that must not stop the waiver.
 */
async function peekRecord(uid: string, withPrivate: boolean): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, USERS, uid))
    if (!snap.exists()) return null
    const main = mergeStaffFields(
      { uid, ...(snap.data() as StoredProfile) },
      await readStaff(uid).catch(() => null),
    )
    if (!withPrivate) return main
    return mergePrivateFields(main, await readPrivate(uid).catch(() => null))
  } catch {
    return null
  }
}

/** The member's own record, joined. Only for the signed-in member's own uid. */
async function getProfileByUid(uid: string): Promise<UserProfile | null> {
  const docSnap = await getDoc(doc(db, USERS, uid))
  if (!docSnap.exists()) return null
  // The staff read falls back to nothing rather than failing the member's own
  // profile: the app and the rules allowing userStaff ship from one merge in
  // no set order, and the legal name is the least of what this loads.
  const [priv, staff] = await Promise.all([readPrivate(uid), readStaff(uid).catch(() => null)])
  return mergeStaffFields(
    mergePrivateFields({ uid, ...(docSnap.data() as StoredProfile) }, priv),
    staff,
  )
}

/**
 * Manually create a new member profile (used by supervisors for walk-in / new members).
 * Generates a synthetic uid — the member can link a Google account later.
 *
 * Everything the desk collected goes in here, in one creation. A supervisor may
 * create a walk-in's private document but not change it afterwards (the rules
 * allow them a waiver and nothing else), so a follow-up update for the phone
 * number would be refused.
 */
export async function createNewMemberProfile(
  legalName: string,
  email: string,
  emergencyContact: EmergencyContact,
  createdByEmail: string,
  extras: { preferredName?: string; phone?: string } = {},
): Promise<UserProfile> {
  const uid = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const now = new Date().toISOString()
  const fresh: StoredProfile = {
    legalName,
    email: normaliseEmail(email),
    photo: null,
    membershipAccessPass: 'none',
    membershipConfirmed: true,
    isAdmin: false,
    isSupervisor: false,
    punchPassRemaining: 0,
    memberSince: now,
    membershipStart: null,
    membershipExpiry: null,
    emergencyContact: JSON.stringify(emergencyContact),
    ...(extras.preferredName ? { preferredName: extras.preferredName } : {}),
    ...(extras.phone ? { phone: extras.phone } : {}),
    lastUpdatedBy: createdByEmail,
    lastUpdatedAt: now,
  }
  await createRecord(uid, fresh)
  void logActivity({ action: 'Added a member', target: legalName })
  return { uid, ...fresh, emailKey: emailKeyOf(email), legalNameKey: normaliseLegalName(legalName) }
}

/**
 * The main record only. Used for removing the old copy of a claimed record,
 * where its private half is handled separately — see linkRecordToUid.
 */
async function deleteProfile(uid: string): Promise<void> {
  await deleteDoc(doc(db, USERS, uid))
}

/**
 * Checks a user's membership dates and clears a lapsed pass if needed.
 * Call on sign-in, profile screen load, and after admin membership updates.
 * Returns the updated profile, or null if no change was needed.
 */
export async function checkAndClearLapsedPass(
  profile: UserProfile,
  updatedByEmail = 'system',
): Promise<UserProfile | null> {
  const pass = nextAccessPass(profile)
  if (pass === null) return null

  const updates = { membershipAccessPass: pass }
  await updateProfile(profile.uid, updates, updatedByEmail, 'Pass expired (automatic)')
  return { ...profile, ...updates }
}
