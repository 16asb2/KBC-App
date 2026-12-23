// The access pass a member holds. 'none' covers new sign-ups and lapsed
// memberships alike — they have a profile, but nothing that admits them.
//
// This replaced a field called membershipStatus holding
// 'active' | 'pending' | 'inactive', which conflated two unrelated things:
// which pass someone bought, and whether an admin had confirmed it. The pass is
// named here; the confirmation is membershipConfirmed below.
export type AccessPassId = 'annual' | '8month' | '4month' | '1month' | 'punch' | 'dropin' | 'none'

export type WaiverRecord = {
  signedAt: string // ISO timestamp
  signedBy: string // full legal name
  guardian?: string // guardian name if signed on behalf of a minor
  docUrl?: string // Google Docs webViewLink (created after signing)
}

export type EmergencyContact = {
  name: string
  relationship: string
  phone: string
}

// One member's record as the reader is allowed to see it. The fields marked
// PRIVATE live in `userPrivate/{uid}`, not on `users/{uid}`, and are present
// only for the member themselves and for admins — see domain/memberPrivacy.ts.
// services/profiles.ts joins the two documents, so code reading a profile
// should treat every PRIVATE field as possibly absent.
export type UserProfile = {
  uid: string
  // STAFF (userStaff/{uid}: the member, supervisors and admins). Legal name —
  // admin-only editable once set. There is no `name` any more: the Google
  // account name used to sit here, readable by every member, and was dropped
  // for the preferred name. See RETIRED_MAIN_FIELDS in domain/memberPrivacy.ts.
  legalName?: string
  legalNameKey?: string // STAFF. normaliseLegalName(legalName) — the claim lookup's key
  email?: string // PRIVATE. Google account email (locked)
  emailKey?: string // PRIVATE. `email` trimmed and lower-cased — the claim lookup's key
  photo: string | null
  membershipAccessPass: AccessPassId // which pass they hold
  membershipConfirmed: boolean // false = they recorded a purchase, an admin has yet to confirm it
  isAdmin: boolean // dynamically managed via Firestore — except SUPER_ADMIN_EMAIL which is hardcoded
  isSupervisor: boolean
  // Punches in hand. A half is a legitimate balance: a full visit spends one
  // punch, a half-day visit spends half. Read and write it through
  // domain/punchPass.ts rather than assuming a whole number.
  punchPassRemaining: number
  memberSince: string // first registration date (ISO)
  membershipStart: string | null // start of current paid period (ISO)
  membershipExpiry: string | null // end of current paid period (ISO)
  // Waivers — stored as JSON strings in Firestore (signed during onboarding)
  waiverMembership?: string // PRIVATE. JSON WaiverRecord — Share Purchase for Lifetime Membership
  waiverLiability?: string // PRIVATE. JSON WaiverRecord — Release of Liability
  // User-editable profile fields
  preferredName?: string // the name a member is shown by, everywhere
  additionalEmails?: string // PRIVATE. JSON string[]
  preferredEmail?: string // PRIVATE. selected contact email
  phone?: string // PRIVATE. international format
  emergencyContact?: string // PRIVATE. JSON EmergencyContact
  additionalComments?: string // PRIVATE. free text for KBC staff
  pendingPunches?: number | null // total punch passes in purchase awaiting admin confirmation
  pendingMembership?: string | null // JSON { label, price, start, expiry } awaiting admin confirmation
  lastSignInAt?: string // ISO — last completed session sign-in (enforces 24h rule)
  // ISO — when the member themselves confirmed the details on this record via
  // the setup form. Absent on a record written for them by a CSV import or a
  // supervisor, which is how OnboardingGate knows to show them the form once,
  // prefilled, before they sign a waiver against what it says.
  profileReviewedAt?: string
  // JSON { isAdmin, isSupervisor } — the staff permissions carried by a record
  // a member joined to their account by legal name. Not the permissions
  // themselves: a name is public knowledge and anyone can sign in with a fresh
  // Google account, so granting on one would hand control of every member's
  // record to whoever knows an admin's full name. This is the note that says
  // "this was a supervisor, check and re-grant", for an admin to act on. It is
  // a claim, not a credential — the member wrote it.
  claimedRoles?: string | null
  // Who last wrote the main record: 'self' for the member's own edit, a staff
  // address otherwise. Never the member's own address — this field is on the
  // document everyone can read. See lastUpdatedByFor in domain/memberPrivacy.ts.
  lastUpdatedBy?: string
  lastUpdatedAt?: string
  // Id of the pre-registration profile this doc was copied from on first
  // Google sign-in. Written once by findOrLinkProfile; firestore.rules reads
  // it to confirm any isAdmin/isSupervisor being carried over was already
  // granted on that profile. Kept afterwards as provenance.
  linkedFrom?: string
}
