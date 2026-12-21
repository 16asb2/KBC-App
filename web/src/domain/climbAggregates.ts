import type { PersonalClimb } from '@/services/climblog'

export type ClimbAggregates = {
  sendCount: number
  attemptCount: number
  /**
   * Sends + attempts: how many times this problem has been climbed on at all.
   *
   * The single number the boulder list shows. Splitting it into ✓sends and
   * △attempts on the card asked the reader to add two figures up to answer
   * "is anyone on this?", and made a hard problem — lots of attempts, few
   * sends — look less travelled than an easy one.
   */
  climbedCount: number
  topBadges: string[] // up to 5, by frequency (setter pick counts as 1 initial vote)
}

/**
 * What the logged climbs say about a boulder. Its grade is deliberately not here:
 * that comes from the votes on the boulder itself — see `communityGradeIndex`.
 */
export function computeAggregates(
  logs: PersonalClimb[],
  setterBadges?: string[],
): ClimbAggregates {
  let sendCount = 0
  let attemptCount = 0
  const badgeCounts: Record<string, number> = {}

  // Setter's badge picks each count as one initial vote
  for (const b of setterBadges ?? []) {
    badgeCounts[b] = (badgeCounts[b] ?? 0) + 1
  }

  for (const log of logs) {
    if (log.type === 'ascent') sendCount++
    else attemptCount++

    for (const b of log.badges ?? []) {
      badgeCounts[b] = (badgeCounts[b] ?? 0) + 1
    }
  }

  const topBadges = Object.entries(badgeCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([badge]) => badge)

  return { sendCount, attemptCount, climbedCount: sendCount + attemptCount, topBadges }
}

/** Returns the most recent log entry for the given user, or null. */
export function getPersonalStatus(logs: PersonalClimb[], uid: string): PersonalClimb | null {
  // logs are sorted timestamp desc — first match is the most recent
  return logs.find((l) => l.uid === uid) ?? null
}
