import type { PersonalClimb } from '@/services/climblog'
import { formatLongDateWithYear, formatRelativeDateTime, relativeDayLabel } from '@/utils/datetime'

// Ported from mobile@1cdfada/app/(tabs)/climblog.tsx's filter/sort/grouping logic.

export type ClimbSort = 'newest' | 'oldest' | 'name-az' | 'name-za'
export type ClimbFilter = {
  type: 'all' | 'sent' | 'attempted'
  projectsOnly: boolean
  sort: ClimbSort
}

export const DEFAULT_CLIMB_FILTER: ClimbFilter = {
  type: 'all',
  projectsOnly: false,
  sort: 'newest',
}

export function climbFilterCount(f: ClimbFilter): number {
  return (f.type !== 'all' ? 1 : 0) + (f.projectsOnly ? 1 : 0)
}

export function filterAndSortClimbs(climbs: PersonalClimb[], filter: ClimbFilter): PersonalClimb[] {
  let list = [...climbs]
  if (filter.type !== 'all')
    list = list.filter((c) => c.type === (filter.type === 'sent' ? 'ascent' : 'attempt'))
  if (filter.projectsOnly) list = list.filter((c) => c.project)
  list.sort((a, b) => {
    switch (filter.sort) {
      case 'oldest':
        return a.timestamp.localeCompare(b.timestamp)
      case 'name-az':
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      case 'name-za':
        return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' })
      default:
        return b.timestamp.localeCompare(a.timestamp)
    }
  })
  return list
}

export function formatTimestamp(iso: string): string {
  return formatRelativeDateTime(iso)
}

export function dateSectionLabel(iso: string): string {
  return relativeDayLabel(iso, { past: true }) ?? formatLongDateWithYear(iso)
}

/** A run of climbs under one heading: a day when sorted by date, otherwise one unlabelled run. */
export type ClimbSection = { key: string; label: string | null; climbs: PersonalClimb[] }

/** Splits a (pre-sorted) climb list into one section per day — only when sorted by date. */
export function groupClimbsByDay(displayed: PersonalClimb[], sort: ClimbSort): ClimbSection[] {
  if (displayed.length === 0) return []
  if (sort !== 'newest' && sort !== 'oldest') return [{ key: 'all', label: null, climbs: displayed }]
  const sections: ClimbSection[] = []
  for (const climb of displayed) {
    const dateKey = climb.timestamp.slice(0, 10)
    const last = sections[sections.length - 1]
    if (last && last.key === dateKey) last.climbs.push(climb)
    else sections.push({ key: dateKey, label: dateSectionLabel(climb.timestamp), climbs: [climb] })
  }
  return sections
}
