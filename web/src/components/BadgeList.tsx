/**
 * Badges as plain text: "Crimps ×3 · Heel Hook". Replaced the drawn badge
 * icons, which were heavy to render on a long list and hard to tell apart.
 */
export function BadgeList({ badges }: { badges: readonly { badge: string; count?: number }[] }) {
  if (badges.length === 0) return null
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
