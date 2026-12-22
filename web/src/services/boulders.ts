import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  addDoc,
  FieldPath,
  query,
  updateDoc,
  setDoc,
  where,
} from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'
import { describeBoulderUpdate } from '@/domain/activityLog'
import { GRADE_BAND_COUNT, averageGradeIndex } from '@/domain/gradeVote'
import { generateId } from '@/utils/id'
import { logActivity } from '@/services/activityLog'
import { currentName } from '@/services/currentName'

// Same `boulders/{id}`, `boulders/{id}/comments/{id}`, `boulderSeasons/{id}`,
// `boulderConfig/main`, and `userBoulderData/{uid}` documents mobile/'s
// services/boulders.ts reads and writes. Unlike services/profiles.ts's
// `users` collection, these store nested objects/arrays (permissions,
// gradeVotes, locations, sectors, ...) as native Firestore maps/arrays, not
// JSON-stringified strings — mobile's hand-rolled REST encoder already
// produces mapValue/arrayValue for objects/arrays here, which is exactly
// what the modular SDK does for a plain JS object/array too. So plain
// objects can be passed straight through to setDoc/updateDoc/addDoc below;
// there's no JSON.stringify convention to preserve in this collection.

export { LOCATIONS, type Location } from '@/domain/walls'

export const GRADES = ['White', 'Blue', 'Purple', 'Pink', 'Black'] as const

// `domain/gradeVote.ts` cannot import this — it would pull `lib/firebase` in
// behind it and stop being testable in a plain Node process — so it carries the
// band count as a constant and this is where the two are held together. A grade
// added to the scale without updating it would silently make every vote read as
// the wrong band.
if (import.meta.env.DEV && GRADES.length !== GRADE_BAND_COUNT) {
  console.error(
    `[boulders] GRADES has ${GRADES.length} entries but domain/gradeVote.ts is built for ` +
      `${GRADE_BAND_COUNT}. Update GRADE_BAND_COUNT.`,
  )
}
export const GRADE_COLORS = ['#e8e8e8', '#00b4d8', '#9b5de5', '#f5a5c9', '#1a1a1a']
export const GRADE_TEXT = ['#555', '#fff', '#fff', '#fff', '#fff']
export type Grade = (typeof GRADES)[number]

/**
 * Hold types that are meaningfully different at two sizes — a small crimp and
 * a large crimp are not the same problem. `Small `/`Large ` prefixes are a
 * naming convention, not a data structure.
 */
export const SIZED_HOLDS = ['Jugs', 'Crimps', 'Slopers', 'Pinches'] as const

export const BADGE_GROUPS = [
  {
    title: 'Hold Types',
    badges: [
      // The four sized holds each come in three flavours: the unsized original
      // and a Small/Large pair. The original is kept rather than replaced —
      // every climb logged before the split records a bare 'Jugs'/'Crimps'/
      // 'Slopers'/'Pinches', and dropping it would orphan those badge counts.
      ...SIZED_HOLDS.flatMap((hold) => [hold, `Small ${hold}`, `Large ${hold}`]),
      'Pockets', 'Underclings',
      'Side Pulls', 'Gaston', 'Crack', 'Small-feet', 'Slippery-feet',
    ],
  },
  {
    title: 'Climbing Technique',
    badges: [
      'Balancing', 'Drop Knee', 'Flagging', 'Heel Hook', 'Toe Hook', 'Bicycle',
      'Deadpoint', 'Compression', 'Dyno', 'Double Dyno', 'Campus', 'Bat Hang',
    ],
  },
  {
    title: 'Body Dependent',
    badges: ['Flexibility', 'Reachy', 'Shouldery', 'Body Tension', 'Contortionism', 'Small-fit'],
  },
] as const

export const BADGES: readonly string[] = BADGE_GROUPS.flatMap((g) => [...g.badges])
export type Badge = (typeof BADGES)[number]

export type BoulderSeason = {
  id: string
  name: string
  createdAt: string
}

export type Boulder = {
  id: string
  internalId: string // stable cross-db reference; used in climbLogs.problemInternalId
  local: string // always 'KBC'
  area: string // always 'Boulders'
  permissions: { view: 'members'; edit: 'admin' }
  seasonId: string
  number: number
  name: string
  tapeColor: string // tape color used to mark the route (required)
  setter: string // empty string = unknown setter
  setterEmail: string
  createdByUid: string // uid of the member who added this boulder
  createdAt: string
  updatedAt: string
  locations: string[] // wall ids from domain/walls.ts (Cave Right, etc.)
  // Boulders have no pictures any more. They had a photo (in
  // `boulders/{id}/media/main`) and a list icon (a base64 `thumb` field, so
  // downloaded with every read of this collection); both were removed and
  // scripts/clear-retired-data.mjs deleted the stored ones. Old documents
  // may still carry `thumb`/`hasPhoto` until it runs; nothing reads them.
  removed: boolean
  likes: string[] // UIDs of users who liked this boulder
  setterGradeVote: number | null // setter's initial grade vote (stored on boulder, not a log)
  setterBadges: string[] // setter's initial badge picks (stored on boulder, not a log)
  gradeVotes: Record<string, number> // community grade votes; key=uid, value=grade index 0-4
}

export type BoulderComment = {
  id: string
  uid: string
  name: string
  text: string
  createdAt: string
}

/**
 * The community's grade, as an index on `GRADES`.
 *
 * The votes are averaged as they are — analog, exactly where each person
 * pressed — and the mean is then **truncated** into the band it falls in. See
 * `domain/gradeVote.ts`: rounding to the nearest whole index asks which band
 * *boundary* the average is nearest, which is why several votes low in Black
 * used to come back as Pink.
 */
export function avgGrade(votes: Record<string, number>): number | null {
  return averageGradeIndex(Object.values(votes))
}

// ─── Seasons ──────────────────────────────────────────────────────────────────

function docToSeason(id: string, d: Record<string, unknown>): BoulderSeason {
  return { id, name: (d.name as string) ?? '', createdAt: (d.createdAt as string) ?? '' }
}

export async function getSeasons(): Promise<BoulderSeason[]> {
  const snap = await getDocs(collection(db, 'boulderSeasons'))
  return snap.docs
    .map((d) => docToSeason(d.id, d.data()))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function createSeason(name: string): Promise<BoulderSeason> {
  const data = { name, createdAt: new Date().toISOString() }
  const ref = await addDoc(collection(db, 'boulderSeasons'), data)
  void logActivity({ action: 'Added a season', target: name })
  return docToSeason(ref.id, data)
}

// ─── Boulders ─────────────────────────────────────────────────────────────────

function docToBoulder(id: string, d: Record<string, unknown>): Boulder {
  return {
    id,
    internalId: (d.internalId as string) ?? id, // fall back to doc ID for old documents
    local: (d.local as string) ?? 'KBC',
    area: (d.area as string) ?? 'Boulders',
    permissions: (d.permissions as Boulder['permissions']) ?? { view: 'members', edit: 'admin' },
    seasonId: (d.seasonId as string) ?? '',
    number: (d.number as number) ?? 0,
    name: (d.name as string) ?? '',
    tapeColor: (d.tapeColor as string) ?? '',
    setter: (d.setter as string) ?? '',
    setterEmail: (d.setterEmail as string) ?? '',
    createdByUid: (d.createdByUid as string) ?? '',
    createdAt: (d.createdAt as string) ?? '',
    updatedAt: (d.updatedAt as string) ?? '',
    locations: Array.isArray(d.locations) ? (d.locations as string[]) : [],
    removed: (d.removed as boolean) ?? false,
    likes: Array.isArray(d.likes) ? (d.likes as string[]) : [],
    setterGradeVote: typeof d.setterGradeVote === 'number' ? d.setterGradeVote : null,
    setterBadges: Array.isArray(d.setterBadges) ? (d.setterBadges as string[]) : [],
    gradeVotes:
      typeof d.gradeVotes === 'object' && d.gradeVotes !== null && !Array.isArray(d.gradeVotes)
        ? (d.gradeVotes as Record<string, number>)
        : {},
  }
}

/**
 * One season's problems.
 *
 * Filtered on the server. This used to read the whole `boulders` collection and
 * pick the season out in JS, which meant every visit to the Boulders tab
 * downloaded every problem the gym has ever set — including removed ones —
 * and each of those documents carries a base64 `photo` field. On a phone that
 * is the difference between a few hundred kB and several MB per load, and it
 * is the first thing to fix for iOS Safari, whose memory ceiling is far lower
 * than Android Chrome's. See DESIGN.md.
 *
 * `removed` stays a client-side filter: soft-deleted problems are rare, and
 * a second equality clause would be one more index to keep alive for almost
 * no traffic saved.
 */
export async function getBouldersForSeason(seasonId: string): Promise<Boulder[]> {
  const snap = await getDocs(query(collection(db, 'boulders'), where('seasonId', '==', seasonId)))
  return snap.docs
    .map((d) => docToBoulder(d.id, d.data()))
    .filter((b) => !b.removed)
    .sort((a, b) => a.number - b.number)
}

/**
 * The boulders a set of climbs were logged on, keyed by the id each climb
 * holds (`problemInternalId`). Only those boulders are read, in batches of 30
 * (Firestore's limit for an `in` query), so the Log Book does not download
 * whole seasons. A boulder from before `internalId` existed is keyed by its
 * document id, so whatever the batches miss is tried by id. Removed boulders
 * are included: a climb on one is still a climb.
 */
export async function getBouldersByInternalId(ids: readonly string[]): Promise<Record<string, Boulder>> {
  const wanted = [...new Set(ids.filter(Boolean))]
  const found: Record<string, Boulder> = {}
  for (let i = 0; i < wanted.length; i += 30) {
    const snap = await getDocs(query(collection(db, 'boulders'), where('internalId', 'in', wanted.slice(i, i + 30))))
    for (const d of snap.docs) {
      const b = docToBoulder(d.id, d.data())
      found[b.internalId] = b
    }
  }
  await Promise.all(
    wanted
      .filter((id) => !found[id])
      .map(async (id) => {
        try {
          const snap = await getDoc(doc(db, 'boulders', id))
          if (snap.exists()) found[id] = docToBoulder(snap.id, snap.data())
        } catch {
          // Not a document id either: the boulder is gone.
        }
      }),
  )
  return found
}

/**
 * Whether a live boulder other than `exceptId` already has this number in the
 * season. Asked just before saving, because the list the form was opened with
 * may be out of date. Two equality filters need no composite index.
 */
export async function isBoulderNumberTaken(seasonId: string, number: number, exceptId?: string): Promise<boolean> {
  const snap = await getDocs(
    query(collection(db, 'boulders'), where('seasonId', '==', seasonId), where('number', '==', number)),
  )
  return snap.docs.some((d) => d.id !== exceptId && !d.data().removed)
}

export async function createBoulder(
  data: Omit<Boulder, 'id' | 'internalId' | 'local' | 'area' | 'permissions'>,
): Promise<Boulder> {
  const full = {
    ...data,
    internalId: generateId(),
    local: 'KBC',
    area: 'Boulders',
    permissions: { view: 'members' as const, edit: 'admin' as const },
  }
  const ref = await addDoc(collection(db, 'boulders'), full)
  void logActivity({ action: 'Added a boulder', target: boulderLabel(full) })
  return docToBoulder(ref.id, full)
}

/** "#12 Slab Happy" */
function boulderLabel(b: Record<string, unknown> | null): string {
  if (!b) return ''
  return [b.number ? `#${b.number}` : '', b.name].filter(Boolean).join(' ')
}

/** The boulder as it stands, to name it in the activity log. Null if it can't be read. */
async function peekBoulder(id: string): Promise<Record<string, unknown> | null> {
  try {
    const snap = await getDoc(doc(db, 'boulders', id))
    return snap.exists() ? snap.data() : null
  } catch {
    return null
  }
}

export async function updateBoulder(id: string, updates: Partial<Omit<Boulder, 'id'>>): Promise<void> {
  const before = await peekBoulder(id)
  await updateDoc(doc(db, 'boulders', id), { ...updates, updatedAt: new Date().toISOString() })
  const activity = describeBoulderUpdate(before, updates, auth.currentUser?.uid ?? '')
  if (activity) void logActivity({ ...activity, target: boulderLabel(before) })
}

/** Soft-delete: `removed` boulders are filtered out of every read. */
export async function removeBoulder(id: string): Promise<void> {
  await updateDoc(doc(db, 'boulders', id), {
    removed: true,
    updatedAt: new Date().toISOString(),
  })
  void peekBoulder(id).then((b) =>
    logActivity({ action: 'Removed a boulder', target: boulderLabel(b) }),
  )
}

/**
 * Like or unlike a boulder.
 *
 * Only `uid` is sent, never the list. firestore.rules lets a member change their
 * own like alone, and sending the list back would undo any that arrived since
 * it was read.
 */
export async function toggleLike(id: string, uid: string, liked: boolean): Promise<void> {
  await updateDoc(doc(db, 'boulders', id), {
    likes: liked ? arrayRemove(uid) : arrayUnion(uid),
    updatedAt: new Date().toISOString(),
  })
  void peekBoulder(id).then((b) =>
    logActivity({ action: liked ? 'Unliked a boulder' : 'Liked a boulder', target: boulderLabel(b) }),
  )
}

/**
 * Cast one person's grade vote, or remove it with `null`.
 *
 * Writes that one vote, for the same reason as `toggleLike`: this used to save
 * the whole map as the page had loaded it, erasing votes cast in between.
 * Members can only pass their own uid; supervisors and admins can remove anyone's.
 */
export async function setGradeVote(id: string, voterUid: string, grade: number | null): Promise<void> {
  const before = await peekBoulder(id)
  await updateDoc(
    doc(db, 'boulders', id),
    new FieldPath('gradeVotes', voterUid),
    grade ?? deleteField(),
    'updatedAt',
    new Date().toISOString(),
  )
  const votes = { ...(before?.gradeVotes as Record<string, number> | undefined) }
  if (grade === null) delete votes[voterUid]
  else votes[voterUid] = grade
  const activity = describeBoulderUpdate(before, { gradeVotes: votes }, auth.currentUser?.uid ?? '')
  if (activity) void logActivity({ ...activity, target: boulderLabel(before) })
}

/**
 * A member's own boulder data: their projects.
 *
 * `userBoulderData/{uid}` is readable and writable by its owner and by nobody
 * else (`firestore.rules`). It also held a `ratings` map, each member's private
 * 1–3 stars per boulder, until the rating was removed from the app;
 * scripts/clear-retired-data.mjs deleted the stored ones.
 */
export type UserBoulderData = {
  projectIds: string[]
}

const EMPTY_USER_BOULDER_DATA: UserBoulderData = { projectIds: [] }

export async function getUserBoulderData(uid: string): Promise<UserBoulderData> {
  try {
    const snap = await getDoc(doc(db, 'userBoulderData', uid))
    if (!snap.exists()) return EMPTY_USER_BOULDER_DATA
    const d = snap.data()
    return { projectIds: Array.isArray(d.projectIds) ? (d.projectIds as string[]) : [] }
  } catch {
    return EMPTY_USER_BOULDER_DATA
  }
}

/**
 * Replace this member's project list.
 *
 * Takes the whole list. It used to read the document, edit one entry and write
 * it back, which loses an edit whenever two land close together. The caller
 * already holds the current value in component state, the copy edits are
 * applied to in order, so it passes the result and this just stores it.
 * `merge` leaves any other field on the document alone.
 */
export async function saveBoulderProjects(uid: string, projectIds: string[]): Promise<void> {
  await setDoc(doc(db, 'userBoulderData', uid), { projectIds }, { merge: true })
  void logActivity({ action: 'Changed their boulder projects' })
}

// ─── Comments ─────────────────────────────────────────────────────────────────

function docToComment(id: string, d: Record<string, unknown>): BoulderComment {
  return {
    id,
    uid: (d.uid as string) ?? '',
    name: (d.name as string) ?? '',
    text: (d.text as string) ?? '',
    createdAt: (d.createdAt as string) ?? '',
  }
}

export async function getComments(boulderId: string): Promise<BoulderComment[]> {
  const snap = await getDocs(collection(db, 'boulders', boulderId, 'comments'))
  return snap.docs.map((d) => docToComment(d.id, d.data())).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function addComment(boulderId: string, input: Omit<BoulderComment, 'id'>): Promise<BoulderComment> {
  const data = { ...input, name: await currentName(input.uid, input.name) }
  const ref = await addDoc(collection(db, 'boulders', boulderId, 'comments'), data)
  void peekBoulder(boulderId).then((b) =>
    logActivity({ action: 'Commented on a boulder', target: boulderLabel(b), detail: data.text }),
  )
  return docToComment(ref.id, data)
}

export async function deleteComment(boulderId: string, commentId: string): Promise<void> {
  const ref = doc(db, 'boulders', boulderId, 'comments', commentId)
  const before = await getDoc(ref)
    .then((s) => (s.exists() ? docToComment(s.id, s.data()) : null))
    .catch(() => null)
  await deleteDoc(ref)
  void peekBoulder(boulderId).then((b) =>
    logActivity({
      action: 'Deleted a boulder comment',
      target: boulderLabel(b),
      detail: before ? `${before.name}: ${before.text}` : '',
    }),
  )
}
