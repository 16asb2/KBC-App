import type { UserProfile } from '@/types/member'

/**
 * What the Members tab shows to whom.
 *
 * Admins see and edit a member's whole record. Supervisors see who someone is
 * and what admits them — preferred name, legal name, access pass, punches, and
 * the sign-in and pass history behind those — and change nothing from this
 * screen. Email, phone, emergency contact, waivers, staff notes and roles are
 * not theirs to browse.
 *
 * The data is bound the same way: the private fields are in `userPrivate`,
 * which supervisors cannot read, and the legal name in `userStaff`, which only
 * staff (and the member) can. See DESIGN.md.
 *
 * A supervisor's desk duties on the Home tab — signing members in, spending
 * and donating punches, recording a purchase for an admin to confirm — are
 * not affected: those write to a member's record by design.
 */
export type DirectoryView = 'full' | 'limited'

export function directoryViewFor(viewerIsAdmin: boolean): DirectoryView {
  return viewerIsAdmin ? 'full' : 'limited'
}

type Named = Pick<UserProfile, 'preferredName' | 'legalName'>

/**
 * The name a member goes by, which is their preferred name. Every record has
 * one — setup asks for it, and scripts/move-legal-names.mjs gave each record
 * without one the first word of its legal name. A Google account name used to
 * be the fallback; it often is a full name, and was dropped.
 */
export function displayName(m: Pick<UserProfile, 'preferredName'>): string {
  return m.preferredName ?? ''
}

/**
 * The legal name, when it says something the display name does not. Shown
 * to both views — it is what the waivers were signed against, and what a
 * supervisor checks ID against at the desk.
 */
export function distinctLegalName(m: Named): string | null {
  const legal = (m.legalName ?? '').trim()
  if (!legal) return null
  return legal.toLowerCase() === displayName(m).trim().toLowerCase() ? null : legal
}

/**
 * Whether a member matches a directory search.
 *
 * A limited view searches only what it displays. Matching on a hidden field
 * would leak it a character at a time: type an address, see who comes up.
 */
export function matchesDirectorySearch(
  m: Named & Pick<UserProfile, 'email' | 'preferredEmail'>,
  search: string,
  view: DirectoryView,
): boolean {
  const term = search.trim().toLowerCase()
  if (!term) return true
  const fields =
    view === 'full'
      ? [m.preferredName, m.legalName, m.email, m.preferredEmail]
      : [displayName(m), m.legalName]
  return fields.some((f) => (f ?? '').toLowerCase().includes(term))
}
