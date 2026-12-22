import { useMemo } from 'react'
import { GradeChip } from '@/components/GradeBar'
import { wallFor } from '@/domain/walls'
import type { Boulder } from '@/services/boulders'

/** The boulder's community votes with the setter's, as every grade display counts them. */
function boulderVotes(b: Boulder): Record<string, number> {
  const gv: Record<string, number> = { ...b.gradeVotes }
  if (b.setterGradeVote !== null && b.setterGradeVote !== undefined) gv['__setter'] = b.setterGradeVote
  return gv
}

/**
 * A boulder on one line, all at one size: number, name, wall tag, tape, and
 * the grade block. The first line of a boulder card, and each Log Book entry.
 */
export function BoulderLine({ boulder }: { boulder: Boulder }) {
  const votes = useMemo(() => boulderVotes(boulder), [boulder])
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <span className="shrink-0 rounded-md bg-neutral-100 px-1.5 py-0.5 font-extrabold text-neutral-700">
        #{boulder.number}
      </span>
      {boulder.name && <span className="min-w-0 truncate font-bold text-neutral-900">{boulder.name}</span>}
      {boulder.locations.map((loc) => {
        const w = wallFor(loc)
        return (
          <span
            key={loc}
            title={loc}
            className="shrink-0 rounded-md px-1.5 py-0.5 font-extrabold text-white"
            style={{ background: w?.color ?? '#888' }}
          >
            {w?.short ?? loc}
          </span>
        )
      })}
      {boulder.tapeColor && (
        <span className="min-w-0 truncate text-neutral-700">
          <span className="text-neutral-400">Tape:</span> {boulder.tapeColor}
        </span>
      )}
      <span className="ml-auto" />
      <GradeChip votes={votes} />
    </div>
  )
}
