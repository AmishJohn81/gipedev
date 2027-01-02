import test from 'node:test'
import assert from 'node:assert/strict'
import { availableIngredients, matches, tagList, tagsForCategory } from './search.mjs'

test('brands cover their base liquor but not other brands or unrelated mixers', () => {
  const stock = availableIngredients([
    { name: 'Tanqueray', category: 'Gin' },
    { name: 'Tonic water', category: 'Mixers' },
    { name: 'Jameson', category: 'Whiskey' }
  ])
  const ready = { query:'', ready:true }
  const drink = name => ({ category:'Cocktails', ingredients:[{name}, {name:'tonic water'}] })
  for (const name of ['Gin', 'tanqueray', 'whiskey', 'whisky']) assert.ok(matches(drink(name), ready, stock))
  for (const name of ['Bombay Sapphire', 'Rum', 'Mixers']) assert.ok(!matches(drink(name), ready, stock))
  assert.deepEqual(availableIngredients([]), [])
})

test('cocktails have a separate list while other categories share tags', () => {
  const recipes = [
    { card: { category: 'Cocktails', tags: 'Shaken, Summer' } },
    { card: { category: 'Breakfast', tags: 'Brunch' } },
    { card: { category: 'Salads', tags: 'Summer' } }
  ]
  assert.deepEqual(tagList(...tagsForCategory(recipes, 'Cocktails')), ['Shaken', 'Summer'])
  assert.deepEqual(tagList(...tagsForCategory(recipes, 'Soups')), ['Brunch', 'Summer'])
})

test('shared tags combine recipes and new entries without case or spacing duplicates', () => {
  assert.deepEqual(tagList('Summer, easy', ' summer, ', '', 'Holiday, EASY'), ['easy', 'Holiday', 'Summer'])
  assert.deepEqual(tagList(), [])
})

const card = { name:'Bee’s Knees', category:'Cocktails', spirits:'Gin, Vodka', tags:'Summer', notes:'chill glass',
  ingredients:[{ name:'Gin', amount:'2 oz' },{ name:'Honey syrup', amount:'1 oz' }] }
test('search spans names, category, ingredients, tags and notes', () => {
  assert.ok(matches(card, { query:'knees COCKTAIL honey summer glass' }, []))
  assert.ok(!matches(card, { query:'', category:'Breakfast' }, []))
})
test('bar matches whole ingredient names and ignores quantities', () => {
  const filters = {query:'', ready:true, spirit:'gin'}
  assert.ok(matches(card, filters, ['gin','honey syrup']))
  assert.ok(!matches(card, filters, ['gin','honey']))
  assert.ok(!matches(card, {...filters, spirit:'rum'}, ['gin','honey syrup']))
})
