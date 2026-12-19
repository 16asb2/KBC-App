import type { UserProfile } from '@/types/member'
import { normaliseEmail } from './memberProfile'

/**
 * Which parts of a member's record are private, and where they live.
 *
 * Firestore rules grant a whole document or none of it — there is no way to
 * let a member read someone's name and pass while refusing their phone number.
 * `users/{uid}` has to be readable by every signed-in member (the setup flow
 * searches it for a pre-registered record to claim, before its owner has an
 * account), so anything kept there is effectively public to the membership.
 *
 * So the private fields live in a document of their own, `userPrivate/{uid}`,
 * which `firestore.rules` lets only its owner and admins read. Supervisors may
 * write a walk-in's details and a waiver they witness, and read none of it.
 *
 * Callers do not deal with the two documents. `services/profiles.ts` splits
 * every write with `splitProfileFields` and joins every read with
 * `mergePrivateFields`, so a `UserProfile` is still one object — with the
 * private fields simply absent when the reader is not allowed them.
 *
 * `admin-web/` keeps a hand copy of this list (PRIVATE_FIELDS in its inline
 * script) and memberPrivacy.adminMirror.test.ts holds the two to each other.
 */
export const PRIVATE_FIELDS = [
  'email',
  // The lookup key for `email`: trimmed and lower-cased at write time, because
  // the rules can only match a query against an exact value. See emailKeyOf.
  'emailKey',
  'additionalEmails',
  'preferredEmail',
  'phone',
  'emergencyContact',
  'additionalComments',
  'waiverMembership',
  'waiverLiability',
] as const satisfies readonly (keyof UserProfile)[]

export type PrivateField = (typeof PRIVATE_FIELDS)[number]
export type PrivateProfileFields = Partial<Pick<UserProfile, PrivateField>>

export const USER_PRIVATE_COLLECTION = 'userPrivate'

const PRIVATE_SET: ReadonlySet<string> = new Set(PRIVATE_FIELDS)

export function isPrivateField(key: string): key is PrivateField {
  return PRIVATE_SET.has(key)
}

/**
 * A profile write, divided between the two documents.
 *
 * Keys keep their values exactly — `undefined` included, since that is how a
 * caller asks for a field to be cleared — so the split is lossless and each
 * half can be written as it stands.
 */
export function splitProfileFields<T extends Record<string, unknown>>(
  fields: T,
): { main: Record<string, unknown>; priv: Record<string, unknown> } {
  const main: Record<string, unknown> = {}
  const priv: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (isPrivateField(key)) priv[key] = value
    else main[key] = value
  }
  return { main, priv }
}

/**
 * The value `emailKey` must hold for an address.
 *
 * A member claiming their pre-registered record is found by an equality query
 * on this field, and `firestore.rules` only lets them run it for the address
 * their own Google sign-in carries, lower-cased. So the stored key has to be
 * normalised the same way at write time: a record saved as `Jane@Example.com`
 * would otherwise be unreachable, and its owner would register a second time
 * beside the membership they paid for.
 */
export function emailKeyOf(email: string | null | undefined): string {
  return normaliseEmail(email)
}

/**
 * The private half of a write, with `emailKey` kept in step with `email`.
 *
 * Every write that sets an address goes through here, so no path can store an
 * `email` the claim lookup cannot find.
 */
export function withEmailKey(priv: Record<string, unknown>): Record<string, unknown> {
  if (!('email' in priv)) return priv
  const key = emailKeyOf(priv.email as string | undefined)
  return { ...priv, emailKey: key || undefined }
}

/**
 * The record a reader is allowed, as one object.
 *
 * The private document wins over the main one. Until the migration has moved a
 * member's fields, the old copies are still on `users/{uid}` and are what there
 * is to show; once it has, they are gone from there and only the private
 * document holds them. Either way the reader sees a single, current value.
 */
export function mergePrivateFields<T extends object>(
  main: T,
  priv: PrivateProfileFields | null | undefined,
): T & PrivateProfileFields {
  if (!priv) return main as T & PrivateProfileFields
  const merged: Record<string, unknown> = { ...(main as Record<string, unknown>) }
  for (const key of PRIVATE_FIELDS) {
    const value = priv[key]
    if (value !== undefined && value !== null) merged[key] = value
  }
  return merged as T & PrivateProfileFields
}

/** A profile with every private field removed — what a name claim may carry. */
export function withoutPrivateFields<T extends object>(record: T): Omit<T, PrivateField> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (!isPrivateField(key)) out[key] = value
  }
  return out as Omit<T, PrivateField>
}

/**
 * What `lastUpdatedBy` should say for a write.
 *
 * It sits on the main document, which every member can read, and it used to
 * hold the writer's email — so every member who had ever edited their own
 * profile had their address published on it. A member's own edit now records
 * 'self'. Staff edits still record the staff address, as `amendedBy` already
 * does on the same document: who on staff changed a record is the point of
 * the field.
 */
export function lastUpdatedByFor(writerUid: string | null | undefined, targetUid: string, writerEmail: string): string {
  return writerUid && writerUid === targetUid ? 'self' : writerEmail
}
