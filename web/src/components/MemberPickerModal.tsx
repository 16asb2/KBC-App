import { useEffect, useMemo, useState } from 'react'
import { Modal } from '@/components/Modal'
import { KBC, tint } from '@/constants/theme'
import { smartSortMembers } from '@/domain/memberSort'
import { accessPassLabel, isDatedPass, membershipGrantsEntry } from '@/domain/membershipPass'
import { formatPunches, hasPunchesLeft } from '@/domain/punchPass'
import { getAllProfiles } from '@/services/profiles'
import type { UserProfile } from '@/types/member'

// Ported from mobile@1cdfada/app/(tabs)/home.tsx's OtherSignInModal — the sheet
// a supervisor uses to pick which climber they are signing in.

/** What this member could sign in with, at a glance, so you can spot a lapsed one. */
function accessSummary(m: UserProfile): { label: string; color: string } {
  if (membershipGrantsEntry(m)) return { label: accessPassLabel(m.membershipAccessPass), color: KBC.green }
  if (isDatedPass(m.membershipAccessPass)) {
    return { label: `${accessPassLabel(m.membershipAccessPass)} · pending`, color: KBC.orange }
  }
  if (hasPunchesLeft(m.punchPassRemaining)) {
    return { label: formatPunches(m.punchPassRemaining), color: KBC.cyan }
  }
  return { label: 'No access', color: '#999' }
}

export function MemberPickerModal({
  title,
  excludeUid,
  filter,
  badgeFor = accessSummary,
  emptyLabel = 'No members found.',
  onSelect,
  onClose,
}: {
  title: string
  /** Usually the signed-in supervisor — they have their own button for that. */
  excludeUid?: string
  /** Narrow the list, e.g. to members who actually have a punch to give. */
  filter?: (member: UserProfile) => boolean
  /** What the badge on each row says. Defaults to the member's access. */
  badgeFor?: (member: UserProfile) => { label: string; color: string }
  emptyLabel?: string
  onSelect: (member: UserProfile) => void
  onClose: () => void
}) {
  const [members, setMembers] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    let cancelled = false
    // Staff only — the desk's sheet — so it carries legal names.
    getAllProfiles({ withStaff: true })
      .then((all) => {
        if (!cancelled) setMembers(all)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load members.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Smart Sort, and no way to change it: this is a sheet for picking one person
  // out quickly, not a directory to read. Search narrows it, and whatever is
  // left comes back in the order that puts the likeliest climber at the top —
  // which is the whole reason the sort exists, since the alternative is typing
  // a name every time even when the person was here yesterday.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return smartSortMembers(
      members
        .filter((m) => m.uid !== excludeUid)
        .filter((m) => !filter || filter(m))
        .filter(
          (m) =>
            !q ||
            (m.preferredName ?? '').toLowerCase().includes(q) ||
            (m.legalName ?? '').toLowerCase().includes(q),
        ),
    )
  }, [members, search, excludeUid, filter])

  return (
    <Modal onClose={onClose}>
      <div className="flex items-center justify-between pb-3">
        <h2 className="text-base font-bold text-black">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="text-sm font-semibold"
          style={{ color: KBC.pink }}
        >
          Cancel
        </button>
      </div>

      <input
        className="kbc-input"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name…"
        autoFocus
      />

      {loading ? (
        <p className="py-8 text-center text-sm text-neutral-400">Loading members…</p>
      ) : error ? (
        <p className="py-8 text-center text-sm font-semibold text-red-600">{error}</p>
      ) : filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-400">{emptyLabel}</p>
      ) : (
        <ul className="mt-2 max-h-[45svh] divide-y divide-neutral-100 overflow-y-auto">
          {filtered.map((m) => {
            const access = badgeFor(m)
            return (
              <li key={m.uid}>
                <button
                  type="button"
                  onClick={() => onSelect(m)}
                  className="flex w-full items-center gap-3 py-2.5 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-neutral-900">
                      {m.preferredName}
                    </p>
                    {/* The legal name rather than the address: this sheet is the desk's,
                        supervisors included, and a member's email is not
                        theirs to see. The legal name is what tells two
                        Sams apart, and what the ID at the desk says. */}
                    {m.legalName && m.legalName !== m.preferredName && (
                      <p className="truncate text-xs text-neutral-500">{m.legalName}</p>
                    )}
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold"
                    style={{ backgroundColor: tint(access.color), color: access.color }}
                  >
                    {access.label}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
