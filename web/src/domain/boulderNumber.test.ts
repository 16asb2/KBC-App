import { describe, expect, it } from 'vitest'
import { boulderNumberError, nextBoulderNumber } from './boulderNumber'

describe('nextBoulderNumber', () => {
  it('is one past the highest, gaps and all', () => {
    expect(nextBoulderNumber([3, 1, 7])).toBe(8)
  })

  it('starts an empty season at 1', () => {
    expect(nextBoulderNumber([])).toBe(1)
  })

  it('ignores numbers that are not real', () => {
    expect(nextBoulderNumber([0, NaN, 2])).toBe(3)
  })
})

describe('boulderNumberError', () => {
  it('accepts a free number, including one past a gap', () => {
    expect(boulderNumberError('12', [1, 2, 3])).toBeNull()
  })

  it('refuses a number another boulder has', () => {
    expect(boulderNumberError('2', [1, 2, 3])).toMatch(/#2 already exists/)
  })

  it('lets a boulder keep its own number', () => {
    expect(boulderNumberError('2', [1, 2, 3], 2)).toBeNull()
  })

  it('refuses an empty, zero or non-numeric entry', () => {
    for (const bad of ['', '  ', '0', 'abc', '1.5', '-3']) expect(boulderNumberError(bad, [])).toMatch(/valid/)
  })
})
