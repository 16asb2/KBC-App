import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'

/**
 * Add a row to the activity log: who changed what, and when. Admins read it on
 * the admin panel's Activity tab.
 *
 * Every function that writes data calls this once its write has succeeded, so
 * a new one should too. It lives in the services rather than the screens so
 * that no screen can forget.
 *
 * Never throws and need not be awaited. The change it describes has already
 * been made, and failing to note it is no reason to tell the member their
 * sign-in or their climb did not save.
 *
 * `firestore.rules` holds each row to the caller's own uid and address and the
 * server's clock, and refuses every edit and delete.
 */
export async function logActivity(entry: {
  action: string
  /** Who or what was changed, when it is not simply the member themselves. */
  target?: string
  detail?: string
}): Promise<void> {
  const user = auth.currentUser
  if (!user) return
  try {
    await addDoc(collection(db, 'activityLog'), {
      at: serverTimestamp(),
      uid: user.uid,
      email: user.email ?? '',
      name: (user.displayName ?? '').slice(0, 200),
      source: 'app',
      action: entry.action.slice(0, 100),
      target: (entry.target ?? '').slice(0, 300),
      detail: (entry.detail ?? '').slice(0, 2000),
    })
  } catch (e) {
    console.warn('[Activity] Could not log:', entry.action, e)
  }
}
