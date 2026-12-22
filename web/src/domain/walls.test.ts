import { describe, expect, it } from 'vitest'
import { LOCATIONS, WALLS, wallFor } from './walls'

describe('WALLS', () => {
  it('runs YW, BW, GW, CL, CM, CR', () => {
    expect(WALLS.map((w) => w.short)).toEqual(['YW', 'BW', 'GW', 'CL', 'CM', 'CR'])
  })

  it('keeps the names existing boulders store', () => {
    // Renaming one would orphan every boulder already on that wall.
    expect([...LOCATIONS].sort()).toEqual(['Blue Wall', 'Cave Left', 'Cave Middle', 'Cave Right', 'Green Wall', 'Yellow Wall'])
  })

  it('finds a wall by stored name, and nothing for an unknown one', () => {
    expect(wallFor('Cave Middle')?.short).toBe('CM')
    expect(wallFor('Roof')).toBeUndefined()
  })
})
