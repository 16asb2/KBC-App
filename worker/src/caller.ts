import type { FirebaseClaims } from './verifyIdToken.ts';

/**
 * Who is asking, as far as the calendar is concerned: the same shape web/'s
 * hooks/useCalendarUser.ts builds, but worked out here from sources the caller
 * cannot bend.
 */
export type CalendarCaller = {
  uid: string;
  /** What goes into titles and rosters: preferred name, else legal name. */
  name: string;
  isSupervisor: boolean;
  isAdmin: boolean;
};

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type FirestoreValue = { booleanValue?: boolean; stringValue?: string };
type FirestoreDoc = { fields?: Record<string, FirestoreValue> };

/**
 * Read the caller's own member record, `users/{uid}`, and turn it into a
 * CalendarCaller.
 *
 * The read goes through Firestore's REST API *with the caller's own ID token*,
 * so firestore.rules applies to it exactly as it does in the app: the Worker
 * needs no service account and can read nothing the caller couldn't. That is
 * safe to trust for roles because the rules stop a member writing their own
 * `isAdmin` or `isSupervisor` (see isSupervisorDeskUpdate and the owner rules).
 *
 * The super-admin is recognised by verified email as well, as firestore.rules
 * and web/src/domain/roles.ts both do by email, so that account is an admin
 * even without `isAdmin: true` on its record.
 *
 * Throws 403 when the caller has no member record yet — someone halfway
 * through setup has no name to put on an entry and no role to check.
 */
export async function loadCaller(
  idToken: string,
  claims: FirebaseClaims,
  config: { projectId: string; superAdminEmail: string },
  fetchImpl: typeof fetch = fetch,
): Promise<CalendarCaller> {
  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}` +
    `/databases/(default)/documents/users/${encodeURIComponent(claims.uid)}`;
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${idToken}` } });
  if (res.status === 404) {
    throw new HttpError(403, 'Finish setting up your profile before changing the schedule.');
  }
  if (!res.ok) {
    console.error('Member record read failed:', res.status, await res.text());
    throw new HttpError(502, 'Could not check who you are. Try again in a moment.');
  }
  return callerFromDoc(claims, (await res.json()) as FirestoreDoc, config.superAdminEmail);
}

/** The pure part of loadCaller, split out for tests. */
export function callerFromDoc(
  claims: FirebaseClaims,
  doc: FirestoreDoc,
  superAdminEmail: string,
): CalendarCaller {
  const f = doc.fields ?? {};
  const str = (k: string) => (f[k]?.stringValue ?? '').trim();
  // Stricter than firestore.rules, which matches the email alone: a Google
  // sign-in's email is always verified, so the real account loses nothing.
  const isSuperAdmin =
    superAdminEmail !== '' &&
    claims.emailVerified &&
    claims.email !== '' &&
    claims.email === superAdminEmail.toLowerCase();
  return {
    uid: claims.uid,
    name: str('preferredName') || str('name'),
    isSupervisor: f.isSupervisor?.booleanValue === true,
    isAdmin: isSuperAdmin || f.isAdmin?.booleanValue === true,
  };
}
