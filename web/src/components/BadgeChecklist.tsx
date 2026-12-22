import { useState } from 'react'
import { BADGE_GROUPS } from '@/services/boulders'

/**
 * Badges as a dropdown: a closed line saying what is picked, opening onto one
 * row per badge with a checkbox. Replaces the grid of drawn badge icons on the
 * add/edit boulder screen, which took a screenful to scroll past.
 */
export function BadgeChecklist({ selected, onChange }: { selected: string[]; onChange: (next: string[]) => void }) {
  const [open, setOpen] = useState(false)

  function toggle(badge: string) {
    onChange(selected.includes(badge) ? selected.filter((b) => b !== badge) : [...selected, badge])
  }

  return (
    <div className="rounded-xl border border-neutral-200">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
        <span className={`min-w-0 flex-1 truncate text-sm ${selected.length ? 'text-neutral-800' : 'text-neutral-400'}`}>
          {selected.length ? selected.join(', ') : 'Select badges…'}
        </span>
        <span className="text-xs text-neutral-400">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="max-h-72 overflow-y-auto border-t border-neutral-200">
          {BADGE_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="bg-neutral-50 px-3 py-1 text-[11px] font-bold text-neutral-400 uppercase">{group.title}</p>
              {group.badges.map((badge) => (
                <label key={badge} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm text-neutral-800">
                  <input type="checkbox" className="size-4" checked={selected.includes(badge)} onChange={() => toggle(badge)} />
                  {badge}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
