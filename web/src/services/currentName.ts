import { doc, getDoc } from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'

/**
 * The name to write your own sign-ins and comments under, read fresh.
 *
 * firestore.rules refuses them unless the name matches the member's record as
 * it is now. The app holds the record from when it was opened, so a rename
 * since then would otherwise get the next one refused.
 *
 * For anyone but the signed-in user, `known` is returned as it is.
 */
export async function currentName(uid: string, known: string): Promise<string> {
  const user = auth.currentUser
  if (!user || uid !== user.uid) return known
  try {
    const snap = await getDoc(doc(db, 'users', user.uid))
    const preferred = snap.data()?.preferredName as string | undefined
    return preferred || user.displayName || user.email || known
  } catch {
    return known
  }
}
