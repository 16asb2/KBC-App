import { useEffect, useMemo, useState } from 'react'
import { Modal } from '@/components/Modal'
import { Card, GradeBarChart, SendsLegend, StatTile } from '@/components/SummaryParts'
import { KBC } from '@/constants/theme'
import { climbStats, gradeBars } from '@/domain/summaries'
import { getMyLogs, KBC_GRADE_LABELS, type PersonalClimb } from '@/services/climblog'

// Ported from mobile@1cdfada/app/climb-summary.tsx, which was a route reached
// from the climb log; a modal here, like the rest of mobile's routes. KBC grades
// only, since climbs can no longer be logged elsewhere.

export function ClimbSummaryModal({ uid, onClose }: { uid: string; onClose: () => void }) {
  const [climbs, setClimbs] = useState<PersonalClimb[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getMyLogs(uid)
      .then((logs) => !cancelled && setClimbs(logs))
      .catch(
        (e) =>
          !cancelled && setError(e instanceof Error ? e.message : 'Could not load the summary.'),
      )
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [uid])

  const stats = useMemo(() => climbStats(climbs), [climbs])
  const bars = useMemo(() => gradeBars(climbs, KBC_GRADE_LABELS), [climbs])

  const round1 = (n: number | null) => (n === null ? '—' : n.toFixed(1))

  return (
    <Modal onClose={onClose} size="lg">
      <div className="flex items-start justify-between gap-3 pb-1">
        <h2 className="text-base font-bold text-black">Climb Summary</h2>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 text-sm font-semibold"
          style={{ color: KBC.pink }}
        >
          Close
        </button>
      </div>

      {loading ? (
        <p className="py-12 text-center text-sm text-neutral-400">Loading…</p>
      ) : error ? (
        <p className="py-12 text-center text-sm font-semibold text-red-600">{error}</p>
      ) : climbs.length === 0 ? (
        <p className="py-12 text-center text-sm text-neutral-400">
          Nothing logged here yet. Log a climb and it will show up.
        </p>
      ) : (
        <>
          <div className="mt-2 flex gap-2">
            <StatTile label="Sends" value={String(stats.sends)} accent={KBC.green} />
            <StatTile label="Attempts" value={String(stats.attempts)} accent={KBC.orange} />
            <StatTile label="Projects" value={String(stats.projects)} accent={KBC.purple} />
          </div>
          <div className="mt-2 flex gap-2">
            <StatTile label="Sessions" value={String(stats.sessions)} accent={KBC.cyan} />
            <StatTile label="Climbs / session" value={round1(stats.perSession)} accent={KBC.pink} />
            <StatTile label="Climbs / month" value={round1(stats.perMonth)} accent="#9e9e9e" />
          </div>

          {bars.length === 0 ? (
            <p className="py-10 text-center text-sm text-neutral-400">
              No graded climbs yet. Climbs logged on a boulder carry its grade.
            </p>
          ) : (
            <Card title="KBC grades">
              <SendsLegend />
              <GradeBarChart bars={bars} />
            </Card>
          )}
        </>
      )}
    </Modal>
  )
}
