import { BoulderLine } from '@/components/BoulderLine'
import type { Boulder } from '@/services/boulders'
import type { PersonalClimb } from '@/services/climblog'

// A Log Book entry: the boulder it was climbed on, drawn as the first line of
// its card. Tap to edit the climb, ✕ to delete it. A climb whose boulder can't
// be found (an old free-form entry) shows its own name instead.
export function ClimbRow({
  climb,
  boulder,
  onPress,
  onDelete,
}: {
  climb: PersonalClimb
  boulder: Boulder | undefined
  onPress: () => void
  onDelete: () => void
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-2.5">
      <button type="button" onClick={onPress} className="min-w-0 flex-1 text-left">
        {boulder ? (
          <BoulderLine boulder={boulder} />
        ) : (
          <p className="truncate text-sm font-bold text-neutral-900">{climb.name || 'Climb'}</p>
        )}
      </button>
      <button
        type="button"
        aria-label="Delete this climb"
        onClick={() => {
          if (window.confirm('Remove this climb from your logbook?')) onDelete()
        }}
        className="shrink-0 text-sm text-neutral-300 hover:text-red-500"
      >
        ✕
      </button>
    </div>
  )
}
