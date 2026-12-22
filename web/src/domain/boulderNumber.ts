/**
 * A boulder's number: the one a new boulder is offered, and whether the one
 * typed may be saved.
 *
 * Numbers may skip — a removed boulder leaves a gap, and nobody renumbers to
 * close it — but two live boulders in a season may not share one.
 */

/** One past the highest number in use; 1 for an empty season. */
export function nextBoulderNumber(numbers: readonly number[]): number {
  const valid = numbers.filter((n) => Number.isFinite(n) && n > 0)
  return valid.length ? Math.max(...valid) + 1 : 1
}

/**
 * Why `input` can't be saved, or null if it can.
 *
 * `taken` is every number in use in the season; `own` is the boulder's current
 * number when editing it, which it may of course keep.
 */
export function boulderNumberError(input: string, taken: readonly number[], own: number | null = null): string | null {
  const trimmed = input.trim()
  if (!/^\d+$/.test(trimmed)) return 'Please enter a valid boulder number.'
  const n = parseInt(trimmed, 10)
  if (n < 1) return 'Please enter a valid boulder number.'
  if (n !== own && taken.includes(n)) return `Boulder #${n} already exists this season. Choose a different number.`
  return null
}
