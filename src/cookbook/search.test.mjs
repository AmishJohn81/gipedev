import test from 'node:test'
import assert from 'node:assert/strict'
import { matches } from './search.mjs'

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
