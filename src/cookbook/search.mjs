export const clean = value => value.trim().toLowerCase()
export const split = text => text.split(',').map(clean).filter(Boolean)
export const unique = items => [...new Set(items)].sort()
export function tagsForCategory(recipes, category) {
  const cocktails = category === 'Cocktails'
  return recipes.filter(({ card }) => (card.category === 'Cocktails') === cocktails)
    .map(({ card }) => card.tags)
}
export function tagList(...values) {
  const tags = new Map()
  for (const value of values) {
    for (const part of value.split(',')) {
      const name = part.trim()
      if (name && !tags.has(clean(name))) tags.set(clean(name), name)
    }
  }
  return [...tags.values()].sort((a, b) => a.localeCompare(b))
}
export const missing = (card, bar) => card.ingredients.filter(i => !bar.includes(clean(i.name)))

export function matches(card, { query, category, spirit, ready }, bar) {
  if (category && card.category !== category) return false
  if (spirit && !split(card.spirits).includes(spirit)) return false
  if (ready && (card.category !== 'Cocktails' || missing(card, bar).length)) return false
  const { ingredients, ...fields } = card
  const text = [...Object.values(fields), ...ingredients.flatMap(i => [i.name, i.amount])].join(' ').toLowerCase()
  return clean(query).split(/\s+/).every(word => text.includes(word))
}
