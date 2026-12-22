import { WALLS, wallFor } from '@/domain/walls'

/**
 * The six walls as one row of buttons, each in its wall's colour: filled when
 * picked, outlined when not. Used to choose a boulder's walls and to filter by
 * them.
 */
export function WallButtons({ selected, onToggle }: { selected: readonly string[]; onToggle: (id: string) => void }) {
  return (
    <div className="grid grid-cols-6 gap-1.5">
      {WALLS.map((w) => {
        const on = selected.includes(w.id)
        return (
          <button
            key={w.id}
            type="button"
            onClick={() => onToggle(w.id)}
            aria-pressed={on}
            aria-label={w.id}
            title={w.id}
            className="rounded-lg border-2 py-2 text-xs font-extrabold"
            style={on ? { background: w.color, borderColor: w.color, color: '#fff' } : { borderColor: w.color, color: w.color }}
          >
            {w.short}
          </button>
        )
      })}
    </div>
  )
}

/** A boulder's walls as coloured labels, for screens that only show them. */
export function WallTags({ locations }: { locations: readonly string[] }) {
  if (locations.length === 0) return <span className="text-sm text-neutral-400">—</span>
  return (
    <div className="flex flex-wrap gap-1.5">
      {locations.map((loc) => {
        const w = wallFor(loc)
        return (
          <span
            key={loc}
            className="rounded-full px-2.5 py-1 text-xs font-bold text-white"
            style={{ background: w?.color ?? '#888' }}
          >
            {loc}
          </span>
        )
      })}
    </div>
  )
}
