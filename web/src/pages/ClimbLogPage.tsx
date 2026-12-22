import { useEffect, useMemo, useState } from 'react'
import { ClimbFilterModal } from '@/components/ClimbFilterModal'
import { ClimbSummaryModal } from '@/components/ClimbSummaryModal'
import { ClimbRow } from '@/components/ClimbRow'
import { LogClimbModal } from '@/components/LogClimbModal'
import { KBC } from '@/constants/theme'
import { useAuth } from '@/context/AuthContext'
import { climbFilterCount, DEFAULT_CLIMB_FILTER, filterAndSortClimbs, groupClimbsByDay, type ClimbFilter, type ClimbSort } from '@/domain/climbLogFilter'
import { getBouldersByInternalId, type Boulder } from '@/services/boulders'
import { deleteClimb, getMyLogs, type PersonalClimb } from '@/services/climblog'

const SORT_OPTIONS: { key: ClimbSort; label: string }[] = [
  { key: 'newest', label: '↓ Date' },
  { key: 'oldest', label: '↑ Date' },
  { key: 'name-az', label: 'A – Z' },
  { key: 'name-za', label: 'Z – A' },
]

// Ported from mobile@1cdfada/app/(tabs)/climblog.tsx. A member's own KBC climbs:
// listed, filtered, sorted, edited and deleted here, and logged from a boulder
// in the Boulders tab. Logging climbs elsewhere (own locations, other grade
// scales) was removed.
export function ClimbLogPage() {
  const { user } = useAuth()
  const uid = user?.uid ?? ''

  const [climbs, setClimbs] = useState<PersonalClimb[]>([])
  // The boulder each climb was on, keyed by its problemInternalId.
  const [boulders, setBoulders] = useState<Record<string, Boulder>>({})
  const [loading, setLoading] = useState(true)
  const [editingClimb, setEditingClimb] = useState<PersonalClimb | null>(null)
  const [filter, setFilter] = useState<ClimbFilter>(DEFAULT_CLIMB_FILTER)
  const [showFilter, setShowFilter] = useState(false)
  const [showSummary, setShowSummary] = useState(false)

  async function loadAll() {
    if (!uid) return
    setLoading(true)
    try {
      const logs = await getMyLogs(uid)
      setClimbs(logs)
      setBoulders(await getBouldersByInternalId(logs.map((l) => l.problemInternalId || l.boulderId)))
    } catch (e) {
      console.warn('Failed to load climb log:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])

  async function handleDelete(climb: PersonalClimb) {
    try {
      await deleteClimb(climb.id)
      setClimbs((prev) => prev.filter((c) => c.id !== climb.id))
    } catch (e) {
      console.warn('Failed to delete climb:', e)
    }
  }

  function handleSaved(climb: PersonalClimb) {
    setClimbs((prev) => prev.map((c) => (c.id === climb.id ? climb : c)))
  }

  const displayed = useMemo(() => filterAndSortClimbs(climbs, filter), [climbs, filter])
  const sections = useMemo(() => groupClimbsByDay(displayed, filter.sort), [displayed, filter.sort])
  const fc = climbFilterCount(filter)

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-neutral-400">Loading…</p>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col bg-neutral-50">
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 bg-white p-3">
        <button
          type="button"
          onClick={() => setShowFilter(true)}
          className="rounded-full border px-3 py-1.5 text-sm font-bold"
          style={fc > 0 ? { background: KBC.cyan, borderColor: KBC.cyan, color: '#fff' } : { borderColor: '#ddd', color: '#666' }}
        >
          ⚙{fc > 0 ? ` ${fc}` : ''}
        </button>
        <button
          type="button"
          onClick={() => setShowSummary(true)}
          className="rounded-full border px-3 py-1.5 text-sm font-bold"
          style={{ borderColor: KBC.cyan, color: KBC.cyan }}
        >
          Summary
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto border-b border-neutral-100 bg-white px-3 py-2">
        {SORT_OPTIONS.map((o) => (
          <button
            key={o.key}
            type="button"
            onClick={() => setFilter((f) => ({ ...f, sort: o.key }))}
            className="shrink-0 rounded-full border px-3 py-1 text-xs font-bold"
            style={filter.sort === o.key ? { background: KBC.black, borderColor: KBC.black, color: '#fff' } : { borderColor: '#ddd', color: '#666' }}
          >
            {o.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {sections.length === 0 ? (
          <div className="pt-10 text-center">
            <p className="text-4xl">🧗</p>
            <p className="mt-2 font-bold text-neutral-600">No climbs logged yet</p>
            <p className="mt-1 text-sm text-neutral-400">Log a climb from a boulder in the Boulders tab</p>
          </div>
        ) : (
          <div className="space-y-4">
            {sections.map((section) => (
              <section key={section.key}>
                {section.label && (
                  <p className="pb-1.5 text-xs font-bold tracking-wide text-neutral-400 uppercase">{section.label}</p>
                )}
                <div className="divide-y divide-neutral-100 overflow-hidden rounded-xl bg-white shadow-sm">
                  {section.climbs.map((climb) => (
                    <ClimbRow
                      key={climb.id}
                      climb={climb}
                      boulder={boulders[climb.problemInternalId || climb.boulderId]}
                      onPress={() => setEditingClimb(climb)}
                      onDelete={() => void handleDelete(climb)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {showSummary && (
        <ClimbSummaryModal uid={uid} onClose={() => setShowSummary(false)} />
      )}

      {editingClimb && <LogClimbModal climb={editingClimb} onClose={() => setEditingClimb(null)} onSaved={handleSaved} />}

      {showFilter && <ClimbFilterModal onClose={() => setShowFilter(false)} filter={filter} onApply={setFilter} />}
    </div>
  )
}
