import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DURATION_MINUTES,
  formatDuration,
  normaliseDuration,
  readLastDuration,
  rememberDuration,
} from './entryDuration'

describe('normaliseDuration', () => {
  it('keeps a duration already on the 15-minute step', () => {
    expect(normaliseDuration(90)).toBe(90)
  })

  it('rounds to the nearest 15 minutes', () => {
    expect(normaliseDuration(100)).toBe(105)
    expect(normaliseDuration(97)).toBe(90)
  })

  it('holds it between 15 minutes and 12 hours', () => {
    expect(normaliseDuration(5)).toBe(15)
    expect(normaliseDuration(20 * 60)).toBe(12 * 60)
  })

  it('rejects nothing, zero and negatives', () => {
    expect(normaliseDuration(NaN)).toBeNull()
    expect(normaliseDuration(0)).toBeNull()
    expect(normaliseDuration(-30)).toBeNull()
  })
})

describe('readLastDuration / rememberDuration', () => {
  function memoryStore() {
    const data = new Map<string, string>()
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    }
  }

  it('starts at two hours', () => {
    expect(readLastDuration('u1', memoryStore())).toBe(DEFAULT_DURATION_MINUTES)
    expect(DEFAULT_DURATION_MINUTES).toBe(120)
  })

  it('returns the last duration remembered for that member only', () => {
    const store = memoryStore()
    rememberDuration('u1', 90, store)
    expect(readLastDuration('u1', store)).toBe(90)
    expect(readLastDuration('u2', store)).toBe(120)
  })

  it('ignores a stored value that is not a duration', () => {
    const store = memoryStore()
    store.setItem('kbc.entryDurationMinutes.u1', 'soon')
    expect(readLastDuration('u1', store)).toBe(120)
  })

  it('falls back to the default where there is no storage at all', () => {
    expect(readLastDuration('u1', undefined)).toBe(120)
  })
})

describe('formatDuration', () => {
  it('reads naturally', () => {
    expect(formatDuration(120)).toBe('2 h')
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(90)).toBe('1 h 30 min')
  })
})
