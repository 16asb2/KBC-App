/**
 * The gym's six walls, in the order they are picked: left to right along the
 * room, as you face it from the door.
 *
 * `id` is what a boulder stores in `locations` and what the filter matches on,
 * so it stays the full name that every existing boulder already carries. `short`
 * is the button label, and `color` is the wall's own colour, which is how the
 * walls are told apart on the floor. The three cave sections share one.
 *
 * These replaced a drawn floor plan (`components/GymMap.tsx`), which took more
 * room than a row of buttons and was no faster to pick from.
 */
export const WALLS = [
  { id: 'Yellow Wall', short: 'YW', color: '#b8a800' },
  { id: 'Blue Wall', short: 'BW', color: '#0095bb' },
  { id: 'Green Wall', short: 'GW', color: '#2ea829' },
  { id: 'Cave Left', short: 'CL', color: '#8b1a1a' },
  { id: 'Cave Middle', short: 'CM', color: '#8b1a1a' },
  { id: 'Cave Right', short: 'CR', color: '#8b1a1a' },
] as const

export type Wall = (typeof WALLS)[number]
export type Location = Wall['id']

export const LOCATIONS: readonly Location[] = WALLS.map((w) => w.id)

/** The wall a stored location names, or undefined for one no longer on the list. */
export function wallFor(location: string): Wall | undefined {
  return WALLS.find((w) => w.id === location)
}
