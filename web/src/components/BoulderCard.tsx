import { useMemo } from 'react'
import { KBC } from '@/constants/theme'
import { BoulderLine } from '@/components/BoulderLine'
import { computeAggregates, getPersonalStatus } from '@/domain/climbAggregates'
import type { Boulder } from '@/services/boulders'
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
      <BoulderLine boulder={boulder} />

      {/* Line 2: how it has gone, then the actions */}
      <div className="mt-2 flex items-center gap-1.5">
        {myLog && (
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white"
            style={{ background: myLog.type === 'ascent' ? KBC.green : KBC.orange }}
          >
            {myLog.type === 'ascent' ? '✓ Sent' : '△ Tried'}
          </span>
        )}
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
        <span className="flex-1" />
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
