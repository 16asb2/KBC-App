import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { describeClimb } from '@/domain/activityLog'
import { logActivity } from '@/services/activityLog'

// `climbLogs/{id}`: a member's climbs on KBC boulders. Nested fields are native
// Firestore maps/arrays, not JSON-stringified strings (see services/boulders.ts).
//
// Only KBC climbs exist now. The app used to log climbs anywhere, with
// per-member locations (`climbLocations`), their own problems
// (`personalProblems`), V/Font/YDS scales, photos and star ratings. All of that
// was removed, and scripts/clear-retired-data.mjs deleted what was stored.

// ─── Types ────────────────────────────────────────────────────────────────────

/** A climb on a KBC boulder. `locationId` is always 'kbc'. */
export type PersonalClimb = {
  id: string
  uid: string
  userName?: string // display name of the climber (optional; absent in older records)
  locationId: string
  boulderId: string // KBC only; '' otherwise (legacy; prefer problemInternalId)
  timestamp: string // ISO — when the climb happened
  name: string
  establishedGrade: string
  personalGrade: string // grade label text (e.g. 'Purple', 'V5')
  gradeVote: number | null // numeric 0–4 (KBC) or null; the boulder's grade when logged, not a vote on it
  problemInternalId: string // links to Boulder.internalId; '' for an old free-form entry
  effort: string | number // '' | legacy string | 0–100 continuous scale
  type: 'ascent' | 'attempt'
  project: boolean
  attempts: number // 1–99; 0 = not recorded
  badges: string[]
  comment: string
  createdAt: string
}

// ─── Grade scales ─────────────────────────────────────────────────────────────

export const KBC_GRADE_LABELS = ['White', 'Blue', 'Purple', 'Pink', 'Black'] as const

// ─── Decode helpers ───────────────────────────────────────────────────────────

function docToClimb(id: string, d: Record<string, unknown>): PersonalClimb {
  return {
    id,
    uid: (d.uid as string) ?? '',
    userName: (d.userName as string) ?? undefined,
    locationId: (d.locationId as string) ?? '',
    boulderId: (d.boulderId as string) ?? '',
    timestamp: (d.timestamp as string) ?? (d.createdAt as string) ?? '',
    name: (d.name as string) ?? '',
    establishedGrade: (d.establishedGrade as string) ?? '',
    personalGrade: (d.personalGrade as string) ?? '',
    gradeVote: typeof d.gradeVote === 'number' ? d.gradeVote : null,
    problemInternalId: (d.problemInternalId as string) ?? '',
    effort: (d.effort as string | number) ?? '',
    type: (d.type as PersonalClimb['type']) ?? 'attempt',
    project: (d.project as boolean) ?? false,
    attempts: typeof d.attempts === 'number' ? d.attempts : 0,
    badges: Array.isArray(d.badges) ? (d.badges as string[]) : [],
    comment: (d.comment as string) ?? '',
    createdAt: (d.createdAt as string) ?? '',
  }
}

// ─── Climb Logs API ───────────────────────────────────────────────────────────

/** This member's KBC climbs, newest first. */
export async function getMyLogs(uid: string): Promise<PersonalClimb[]> {
  // No orderBy — equality filter + orderBy requires a composite index. Sort client-side.
  const snap = await getDocs(query(collection(db, 'climbLogs'), where('uid', '==', uid), where('locationId', '==', 'kbc')))
  return snap.docs.map((d) => docToClimb(d.id, d.data())).sort((a, b) => b.timestamp.localeCompare(a.timestamp))
}

export async function addClimb(entry: Omit<PersonalClimb, 'id'>): Promise<PersonalClimb> {
  const ref = await addDoc(collection(db, 'climbLogs'), entry)
  void logActivity({ action: 'Logged a climb', detail: describeClimb(entry) })
  return docToClimb(ref.id, entry)
}

export async function updateClimb(id: string, updates: Partial<Omit<PersonalClimb, 'id'>>): Promise<void> {
  await updateDoc(doc(db, 'climbLogs', id), updates)
  void peekClimb(id).then((c) =>
    logActivity({ action: 'Edited a logged climb', detail: describeClimb(c) }),
  )
}

export async function deleteClimb(id: string): Promise<void> {
  const before = await peekClimb(id)
  await deleteDoc(doc(db, 'climbLogs', id))
  void logActivity({ action: 'Deleted a logged climb', detail: describeClimb(before) })
}

/** The climb as it stands, to name it in the activity log. Null if it can't be read. */
async function peekClimb(id: string): Promise<Record<string, unknown> | null> {
  try {
    const snap = await getDoc(doc(db, 'climbLogs', id))
    return snap.exists() ? snap.data() : null
  } catch {
    return null
  }
}

/** Fetches all KBC climb logs across all users — used to compute aggregate stats for ClimbCards. */
export async function getKBCLogs(): Promise<PersonalClimb[]> {
  const snap = await getDocs(query(collection(db, 'climbLogs'), where('locationId', '==', 'kbc')))
  return snap.docs.map((d) => docToClimb(d.id, d.data())).sort((a, b) => b.timestamp.localeCompare(a.timestamp))
}
