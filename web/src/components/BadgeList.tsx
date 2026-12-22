/**
 * Badges as plain text: inline ("Crimps ×3 · Heel Hook"), or one per line as a
 * bulleted list with `bullets`. Replaced the drawn badge icons.
 */
export function BadgeList({
  badges,
  bullets = false,
}: {
  badges: readonly { badge: string; count?: number }[]
  bullets?: boolean
}) {
  if (badges.length === 0) return null
  if (bullets) {
    return (
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-neutral-700">
        {badges.map(({ badge, count }) => (
          <li key={badge}>
            {badge}
            {count !== undefined && count > 1 && <span className="text-neutral-400"> ×{count}</span>}
          </li>
        ))}
      </ul>
    )
  }
  return (
    <p className="text-sm text-neutral-700">
      {badges.map(({ badge, count }, i) => (
        <span key={badge}>
          {i > 0 && <span className="text-neutral-300"> · </span>}
          {badge}
          {count !== undefined && count > 1 && <span className="text-neutral-400"> ×{count}</span>}
        </span>
      ))}
    </p>
  )
}
