import { describe, expect, it } from 'vitest'
import type { Boulder } from '@/services/boulders'
import {
  boulderFilterCount,
  compareByGrade,
  DEFAULT_BOULDER_FILTER,
  matchesGradeFilter,
  popularityScore,
} from './boulderFilters'

const PINK = 3
const BLACK = 4

function graded(gradeVotes: Record<string, number>, setterGradeVote: number | null = null): Boulder {
  return { gradeVotes, setterGradeVote } as Boulder
}

describe('matchesGradeFilter', () => {
  it('finds a boulder graded only by its members', () => {
    expect(matchesGradeFilter(graded({ a: 2.6, b: 3 }), [PINK])).toBe(true)
  })

  it('goes by the grade shown when the votes disagree with the setter', () => {
    // Setter said White; the members' votes bring the average into Pink.
    const b = graded({ a: 4, b: 4 }, 0)
    expect(matchesGradeFilter(b, [PINK])).toBe(true)
    expect(matchesGradeFilter(b, [0])).toBe(false)
  })

  it('takes the band the average falls in, not the nearest whole number', () => {
    expect(matchesGradeFilter(graded({ a: 3.25 }), [BLACK])).toBe(true)
    expect(matchesGradeFilter(graded({ a: 3.25 }), [PINK])).toBe(false)
  })

  it('leaves ungraded boulders out of any grade, and everything in when none is picked', () => {
    expect(matchesGradeFilter(graded({}), [0, 1, 2, 3, 4])).toBe(false)
    expect(matchesGradeFilter(graded({}), [])).toBe(true)
  })
})

describe('compareByGrade', () => {
  it('orders by the grade shown, ungraded first', () => {
    const none = graded({})
    const white = graded({ a: 0 })
    const black = graded({ a: 4 }, 3.5)
    expect([black, none, white].sort(compareByGrade)).toEqual([none, white, black])
  })
})

describe('boulderFilterCount', () => {
  it('is 0 for the default filter', () => {
    expect(boulderFilterCount(DEFAULT_BOULDER_FILTER)).toBe(0)
  })

  it('counts each active dimension', () => {
    expect(
      boulderFilterCount({
        ...DEFAULT_BOULDER_FILTER,
        locations: ['Cave Left', 'Cave Right'],
        grades: [1],
        setter: 'Jane',
        projectsOnly: true,
      }),
    ).toBe(5) // 2 locations + 1 grade + 1 setter + 1 projectsOnly
  })
})

describe('popularityScore', () => {
  it('adds likes and climbs together', () => {
    expect(popularityScore(3, 7)).toBe(10)
  })

  it('gives a problem with only likes and one with only climbs the same standing', () => {
    // The two inputs are deliberately unweighted — see the doc comment. This
    // pins that down, so a later "likes should count double" is a decision
    // someone makes on purpose rather than a silent drift.
    expect(popularityScore(5, 0)).toBe(popularityScore(0, 5))
  })

  it('is 0 for an untouched problem', () => {
    expect(popularityScore(0, 0)).toBe(0)
  })
})
