import { useEffect, useMemo, useState } from 'react'
import { MemberDetailModal } from '@/components/MemberDetailModal'
import { MemberHistoryModal, type HistoryKind } from '@/components/MemberHistoryModal'
import { PassBadge } from '@/components/PassBadge'
import { ProfileEditModal } from '@/components/ProfileEditModal'
import { KBC } from '@/constants/theme'
import { useAuth } from '@/context/AuthContext'
import { useProfile } from '@/context/ProfileContext'
import { isAdmin } from '@/domain/roles'
import {
  directoryViewFor,
  displayName,
  distinctLegalName,
  matchesDirectorySearch,
} from '@/domain/memberDirectory'
import { MEMBER_SORTS, type MemberSortId, isActiveMember, sortMembers } from '@/domain/memberSort'
import { isDatedPass } from '@/domain/membershipPass'
import { checkAndClearLapsedPass, getAllProfiles, updateProfile } from '@/services/profiles'
import type { UserProfile } from '@/types/member'
import { formatShortDate } from '@/utils/datetime'
import { initials } from '@/utils/name'

function formatDate(iso: string | null | undefined): string {
  return iso ? formatShortDate(iso) : '—'
}

// Ported from mobile@1cdfada/app/(tabs)/members.tsx. MemberDetailModal covers
// membership and access; ProfileEditModal covers the rest of the record (names,
// contact, emergency contact, notes), and MemberHistoryModal shows a member's
// visits and purchases — mobile reached that through a /member-history/[uid]
// route, which is a modal here since this app has no navigation stack.
export function MembersPage() {
  const { user } = useAuth()
  const { profile, reloadProfile } = useProfile()

  const [allMembers, setAllMembers] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<MemberSortId>('smart')
  // Off by default, matching the directory in admin-web/: what this screen is
  // for is the people currently climbing at KBC, and an imported roster can
  // easily be mostly names nobody has seen in years.
  const [includeInactive, setIncludeInactive] = useState(false)
  const [editing, setEditing] = useState<UserProfile | null>(null)
  const [editingProfile, setEditingProfile] = useState<UserProfile | null>(null)
  const [history, setHistory] = useState<{ member: UserProfile; kind: HistoryKind } | null>(null)

  const viewerIsAdmin = isAdmin(user?.email, profile?.isAdmin)
  // Admins see and edit everything; supervisors see names, passes and punches
  // and edit nothing here. See domain/memberDirectory.ts.
  const view = directoryViewFor(viewerIsAdmin)

  // No role check here: App.tsx only renders this route behind
  // RequireRole check={isPrivileged}, and firestore.rules is the real bound on
  // who may read the collection either way.
  //
  // Keyed on viewerIsAdmin because that decides whether the private half is
  // read: an admin's view loaded before their profile had arrived would
  // otherwise stay a supervisor's view.
  useEffect(() => {
    loadMembers()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadMembers reads viewerIsAdmin, the only input that matters
  }, [viewerIsAdmin])

  async function loadMembers(): Promise<UserProfile[]> {
    setLoading(true)
    try {
      // Admins read and edit whole records; nobody else may read the private
      // half, and the rules would refuse it if asked. Legal names are for every
      // viewer of this screen — it is staff-only (see App.tsx).
      const members = await getAllProfiles({ withPrivate: viewerIsAdmin, withStaff: true })
      setAllMembers(members)
      return members
    } catch (e) {
      console.warn('Failed to load members:', e)
      return []
    } finally {
      setLoading(false)
    }
  }

  async function handleSave(member: UserProfile, updates: Partial<UserProfile>) {
    await updateProfile(member.uid, updates, user?.email ?? '')
    const freshDoc = { ...member, ...updates } as UserProfile
    await checkAndClearLapsedPass(freshDoc, user?.email ?? 'admin')
    const fresh = await loadMembers()
    if (member.uid === profile?.uid) await reloadProfile()
    const freshMember = fresh.find((m) => m.uid === member.uid)
    if (freshMember) setEditing(freshMember)
  }

  // matchesDirectorySearch treats a missing field as '' — a document written by
  // hand can lack any of them, and one would otherwise take out the whole
  // directory (same reason getAllProfiles guards its sort).
  const matchingSearch = useMemo(
    () => allMembers.filter((m) => matchesDirectorySearch(m, search, view)),
    [allMembers, search, view],
  )

  // Counted against the search, not against the whole directory, so the number
  // beside the box is about what you are looking at. This is what stops the
  // filter hiding people silently: search a name, find nothing, and the screen
  // still says how many matches it is holding back and how to see them —
  // otherwise "no members found" reads as "not a member", which of a lapsed
  // member standing at the desk is the wrong answer.
  const hiddenInactive = useMemo(
    () => matchingSearch.filter((m) => !isActiveMember(m)).length,
    [matchingSearch],
  )

  // Smart Sort by default — the search results included, since the point of it
  // is that the person you are after is near the top before you have finished
  // typing. `getAllProfiles` hands this list back alphabetically; that order is
  // still one tap away under Name, and it is no longer what the screen opens on.
  const filtered = useMemo(
    () =>
      sortMembers(
        includeInactive ? matchingSearch : matchingSearch.filter((m) => isActiveMember(m)),
        sort,
      ),
    [matchingSearch, includeInactive, sort],
  )

  if (!profile) return null

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-6 pb-16">
      {/* The directory, and only the directory. A member's own record used to
          sit in a card above this list, which meant it was reachable only by
          the people this route lets in — everybody else could not see their own
          profile at all. It lives on /profile now, for everyone. */}
      <h2 className="text-xs font-bold tracking-wide text-neutral-400 uppercase">All Members</h2>
      <input
        className="kbc-input"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={view === 'full' ? 'Search by name or email…' : 'Search by name…'}
      />
      {/* Smart Sort is the default and the leftmost option. The other two are
          here because it is a guess, however good — "who was in last" and plain
          alphabetical are both real questions, and a guessed order you cannot
          turn off is worse than no guess at all. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-xs font-semibold text-neutral-400">Sort</span>
        <div className="flex gap-1 rounded-full bg-neutral-100 p-1">
          {MEMBER_SORTS.map((option) => {
            const active = option.id === sort
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setSort(option.id)}
                aria-pressed={active}
                className="rounded-full px-3 py-1 text-xs font-bold transition-colors"
                style={
                  active
                    ? { backgroundColor: KBC.pink, color: '#fff' }
                    : { color: '#737373' }
                }
              >
                {option.label}
              </button>
            )
          })}
        </div>
        {/* A member counts as active if they have been in within the last six
            months OR hold a pass or punches — a pass bought this morning is
            evidence of a live member even before their first visit. */}
        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-neutral-500">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="size-4"
            style={{ accentColor: KBC.pink }}
          />
          Include inactive
          {!includeInactive && hiddenInactive > 0 && (
            <span className="font-normal text-neutral-400">({hiddenInactive} hidden)</span>
          )}
        </label>
      </div>
      {loading ? (
        <p className="pt-6 text-center text-sm text-neutral-500">Loading…</p>
      ) : (
        <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white shadow-sm">
          {filtered.map((m) => (
            <button
              key={m.uid}
              type="button"
              onClick={() => setEditing(m)}
              className="flex w-full items-center gap-3 p-3.5 text-left"
            >
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-sm font-extrabold text-neutral-600">
                {initials(displayName(m))}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-neutral-900">
                  {displayName(m)}
                  {view === 'full' && m.isSupervisor && (
                    <span className="ml-1.5 text-xs font-bold" style={{ color: KBC.pink }}>(Super)</span>
                  )}
                </p>
                <p className="truncate text-xs text-neutral-500">
                  {isDatedPass(m.membershipAccessPass) && m.membershipExpiry
                    ? `Until ${formatDate(m.membershipExpiry)}`
                    : view === 'full'
                      ? m.email
                      : distinctLegalName(m)}
                </p>
              </div>
              <PassBadge pass={m.membershipAccessPass} confirmed={m.membershipConfirmed} />
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="p-4 text-center text-sm text-neutral-400">
              {/* Only reachable with the box unticked: ticked, `filtered` is
                  the search result itself, so an empty one means nothing
                  matched and there is nothing being held back either. */}
              {hiddenInactive > 0
                ? `No active members match. ${hiddenInactive} inactive ${
                    hiddenInactive === 1 ? 'member is' : 'members are'
                  } hidden — tick Include inactive to see them.`
                : 'No members found.'}
            </p>
          )}
        </div>
      )}

      {editing && (
        <MemberDetailModal
          member={editing}
          view={view}
          canEditMembership={viewerIsAdmin}
          canDirectActivate={viewerIsAdmin}
          canEditSupervisor={viewerIsAdmin}
          onSave={(updates) => handleSave(editing, updates)}
          onEditProfile={viewerIsAdmin ? () => setEditingProfile(editing) : undefined}
          onViewHistory={(kind) => setHistory({ member: editing, kind })}
          onClose={() => setEditing(null)}
        />
      )}

      {editingProfile && (
        <ProfileEditModal
          profile={editingProfile}
          // Legal name is what the waivers were signed against, so only admins
          // may change it — including on their own record.
          canEditLegalName={viewerIsAdmin}
          onSave={(updates) => handleSave(editingProfile, updates)}
          onClose={() => setEditingProfile(null)}
        />
      )}

      {history && (
        <MemberHistoryModal
          uid={history.member.uid}
          memberName={displayName(history.member)}
          kind={history.kind}
          onClose={() => setHistory(null)}
        />
      )}
    </div>
  )
}
