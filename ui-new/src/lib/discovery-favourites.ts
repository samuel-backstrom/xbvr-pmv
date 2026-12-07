import type { Actor } from '../api/client'

// Count performers, not repeated cast entries. Cap the extra boost so a large
// ensemble cannot overwhelm every other recommendation signal.
export function favouriteActresses(cast: Pick<Actor, 'id' | 'name' | 'favourite'>[]): string[] {
  const seen = new Set<string>()
  return cast.flatMap(actor => {
    if (!actor.favourite || !actor.name?.trim()) return []
    const key = actor.id ? `id:${actor.id}` : `name:${actor.name.trim().toLocaleLowerCase()}`
    if (seen.has(key)) return []
    seen.add(key)
    return [actor.name.trim()]
  })
}
export function additionalFavouriteBoost(count: number): number {
  return Math.min(2, Math.max(0, count - 1)) * 4
}
export function favouriteNames(names: string[]): string {
  if (names.length <= 1) return names[0] || ''
  if (names.length === 2) return names.join(' and ')
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`
}
