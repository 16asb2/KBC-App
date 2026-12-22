import { useMemo } from 'react'
import { KBC } from '@/constants/theme'
import { GradeBar } from '@/components/GradeBar'
import { computeAggregates, getPersonalStatus } from '@/domain/climbAggregates'
import { averageVotePosition, gradeIndexFromPosition } from '@/domain/gradeVote'
import { GRADES, type Boulder } from '@/services/boulders'
import type { PersonalClimb } from '@/services/climblog'

// Ported from mobile@1cdfada/app/(tabs)/boulders.tsx's ClimbCard.
export function BoulderCard({
  boulder,
  logs,
  uid,
  onPress,
  onLog,
  isProject,
  onToggleProject,
  likeCount,
  isLiked,
  onToggleLike,
}: {
  boulder: Boulder
  logs: PersonalClimb[]
  uid: string
  onPress: () => void
  onLog: () => void
  isProject: boolean
  onToggleProject: () => void
  likeCount: number
  isLiked: boolean
  onToggleLike: () => void
}) {
  const agg = useMemo(
    () => computeAggregates(logs, boulder.setterBadges),
    [logs, boulder.setterBadges],
  )
  const myLog = useMemo(() => getPersonalStatus(logs, uid), [logs, uid])

  const gradeVotesMap = useMemo(() => {
    const gv: Record<string, number> = { ...boulder.gradeVotes }
    if (boulder.setterGradeVote !== null && boulder.setterGradeVote !== undefined) {
      gv['__setter'] = boulder.setterGradeVote
    }
    return gv
  }, [boulder.gradeVotes, boulder.setterGradeVote])

  // The band the community average lands in, as GradeBar draws it.
  const avgPosition = averageVotePosition(Object.values(gradeVotesMap))
  const gradeLabel = avgPosition === null ? 'Ungraded' : GRADES[gradeIndexFromPosition(avgPosition)]

  // A named problem puts its name on the first line and its walls underneath.
  // Unnamed, the walls move up into the first line.
  const walls = boulder.locations.slice(0, 2).join(', ')
  const title = boulder.name || walls || `Boulder #${boulder.number}`
  const subtitle = boulder.name ? walls : ''

  function stop(e: React.MouseEvent) {
    e.stopPropagation()
  }

  return (
    // A div rather than a <button>, because the card contains buttons —
    // Project, Like, Log — and a button inside a button is invalid
    // HTML that browsers resolve however they like. role/tabIndex/onKeyDown
    // keep it reachable and operable from the keyboard.
    <div
      role="button"
      tabIndex={0}
      onClick={onPress}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return // a nested control has it
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPress()
        }
      }}
      className="w-full cursor-pointer rounded-2xl bg-white p-4 text-left shadow-sm"
    >
      {/* Row 1: identity on the left, the numbers on one line at top right */}
      <div className="flex items-start gap-2.5">
        <span className="shrink-0 rounded-lg bg-neutral-100 px-2 py-1 text-xs font-extrabold text-neutral-600">
          #{boulder.number}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-neutral-900">{title}</p>
          {subtitle && <p className="truncate text-xs text-neutral-600">{subtitle}</p>}
          {boulder.setter && (
            <p className="truncate text-xs text-neutral-400">by {boulder.setter}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {likeCount > 0 && (
            <span className="text-xs font-bold text-[#e91e63]" title={`${likeCount} like${likeCount !== 1 ? 's' : ''}`}>
              ♥ {likeCount}
            </span>
          )}
          {agg.climbedCount > 0 && (
            <span
              className="text-xs font-bold"
              style={{ color: KBC.cyan }}
              title={`Climbed ${agg.climbedCount} time${agg.climbedCount !== 1 ? 's' : ''}`}
            >
              ✓ {agg.climbedCount}
            </span>
          )}
          {myLog && (
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white"
              style={{ background: myLog.type === 'ascent' ? KBC.green : KBC.orange }}
            >
              {myLog.type === 'ascent' ? '✓ Sent' : '△ Tried'}
            </span>
          )}
        </div>
      </div>

      <div className="mt-2 space-y-1">
        <p className="flex gap-4 text-xs text-neutral-600">
          <span>
            <span className="font-bold text-neutral-400">Tape:</span> {boulder.tapeColor || '—'}
          </span>
          <span>
            <span className="font-bold text-neutral-400">Grade:</span> {gradeLabel}
          </span>
        </p>
        <GradeBar votes={gradeVotesMap} compact averageOnly />
      </div>

      {/* Row 4: actions */}
      <div className="mt-1 flex justify-end gap-1.5">
        <button
          type="button"
          onClick={(e) => {
            stop(e)
            onToggleProject()
          }}
          className="rounded-full border px-2.5 py-1 text-xs font-bold"
          style={
            isProject
              ? { background: KBC.purple, borderColor: KBC.purple, color: KBC.white }
              : { borderColor: '#ddd', color: '#666' }
          }
        >
          {isProject ? '− Project' : '+ Project'}
        </button>
        <button
          type="button"
          onClick={(e) => {
            stop(e)
            onToggleLike()
          }}
          className="rounded-full border px-2.5 py-1 text-xs font-bold"
          style={
            isLiked
              ? { background: '#e91e63', borderColor: '#e91e63', color: '#fff' }
              : { borderColor: '#ddd', color: '#666' }
          }
        >
          {isLiked ? '♥' : '♡'} Like
        </button>
        <button
          type="button"
          onClick={(e) => {
            stop(e)
            onLog()
          }}
          className="rounded-full px-2.5 py-1 text-xs font-bold text-white"
          style={{ background: KBC.cyan }}
        >
          + Log
        </button>
      </div>
    </div>
  )
}
