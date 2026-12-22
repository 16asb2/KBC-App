import { describe, expect, it } from 'vitest'
import { climbFilterCount, DEFAULT_CLIMB_FILTER, filterAndSortClimbs, groupClimbsByDay } from './climbLogFilter'
import type { PersonalClimb } from '@/services/climblog'

function climb(overrides: Partial<PersonalClimb>): PersonalClimb {
  return {
    id: overrides.id ?? Math.random().toString(),
    uid: 'u1',
    locationId: 'kbc',
    boulderId: '',
    timestamp: '2026-06-01T10:00:00.000Z',
    name: 'Climb',
    establishedGrade: '',
    personalGrade: '',
    gradeVote: null,
    problemInternalId: '',
    effort: '',
    type: 'ascent',
    project: false,
    attempts: 1,
    badges: [],
    comment: '',
    createdAt: '2026-06-01T10:00:00.000Z',
    ...overrides,
  }
}

describe('climbFilterCount', () => {
  it('is 0 for the default filter', () => {
    expect(climbFilterCount(DEFAULT_CLIMB_FILTER)).toBe(0)
  })

  it('counts type + projectsOnly', () => {
    expect(climbFilterCount({ type: 'sent', projectsOnly: true, sort: 'newest' })).toBe(2)
  })
})

describe('filterAndSortClimbs', () => {
  const climbs = [
    climb({ id: 'a', type: 'ascent', name: 'Banana', timestamp: '2026-06-01T10:00:00.000Z' }),
    climb({ id: 'b', type: 'attempt', name: 'Apple', project: true, timestamp: '2026-06-02T10:00:00.000Z' }),
  ]

  it('filters by type', () => {
    expect(filterAndSortClimbs(climbs, { type: 'sent', projectsOnly: false, sort: 'newest' }).map((c) => c.id)).toEqual(['a'])
  })

  it('filters projects only', () => {
    expect(filterAndSortClimbs(climbs, { type: 'all', projectsOnly: true, sort: 'newest' }).map((c) => c.id)).toEqual(['b'])
  })

  it('sorts newest first by default', () => {
    expect(filterAndSortClimbs(climbs, DEFAULT_CLIMB_FILTER).map((c) => c.id)).toEqual(['b', 'a'])
  })

  it('sorts name A-Z', () => {
    expect(filterAndSortClimbs(climbs, { type: 'all', projectsOnly: false, sort: 'name-az' }).map((c) => c.id)).toEqual(['b', 'a'])
  })
})

describe('groupClimbsByDay', () => {
  it('makes one section per day when sorted by date, in order', () => {
    const climbs = [
      climb({ id: 'a', timestamp: '2026-06-02T10:00:00.000Z' }),
      climb({ id: 'b', timestamp: '2026-06-01T10:00:00.000Z' }),
      climb({ id: 'c', timestamp: '2026-06-01T09:00:00.000Z' }),
    ]
    const sections = groupClimbsByDay(climbs, 'newest')
    expect(sections.map((s) => s.climbs.map((c) => c.id))).toEqual([['a'], ['b', 'c']])
    expect(sections.every((s) => s.label)).toBe(true)
  })

  it('keeps one unlabelled section when sorted by name', () => {
    const sections = groupClimbsByDay([climb({ id: 'a' }), climb({ id: 'b' })], 'name-az')
    expect(sections).toHaveLength(1)
    expect(sections[0].label).toBeNull()
  })

  it('has no sections for no climbs', () => {
    expect(groupClimbsByDay([], 'newest')).toEqual([])
  })
})
