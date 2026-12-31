export const clean = value => value.trim().toLowerCase()
export const split = text => text.split(',').map(clean).filter(Boolean)
export const unique = items => [...new Set(items)].sort()
export const missing = (card, bar) => card.ingredients.filter(i => !bar.includes(clean(i.name)))

export function matches(card, { query, category, spirit, ready }, bar) {
  if (category && card.category !== category) return false
  if (spirit && !split(card.spirits).includes(spirit)) return false
  if (ready && (card.category !== 'Cocktails' || missing(card, bar).length)) return false
  const { ingredients, ...fields } = card
  const text = [...Object.values(fields), ...ingredients.flatMap(i => [i.name, i.amount])].join(' ').toLowerCase()
  return clean(query).split(/\s+/).every(word => text.includes(word))
}
