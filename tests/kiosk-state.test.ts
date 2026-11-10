import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  reducer, initialState, cartTotal, cartCount, diffMenus, newOrderNo, imageSrc, MAX_QTY,
} from '../src/lib/kiosk-state.ts';
import type { Product } from '../src/lib/types.ts';

const p = (id: string, price: number, extra: Partial<Product> = {}): Product => ({
  id, name: id, origin: '', roastLevel: 'Medium', notes: [], description: '', image: '',
  imageAlt: id, price, bagSize: '250g', featured: false, ...extra,
});
const menu = [p('/a', 10), p('/b', 20)];

test('add merges same product + grind and caps quantity', () => {
  let s = reducer(initialState(menu), { type: 'open', id: '/a' });
  s = reducer(s, { type: 'draft', patch: { qty: 5 } });
  s = reducer(s, { type: 'add' });
  s = reducer(reducer(reducer(s, { type: 'open', id: '/a' }), { type: 'draft', patch: { qty: 7 } }), { type: 'add' });
  assert.equal(s.cart.length, 1);
  assert.equal(s.cart[0].qty, MAX_QTY);
  assert.equal(s.view, 'menu');
});

test('different grind is a separate line; total uses live prices', () => {
  let s = reducer(initialState(menu), { type: 'open', id: '/a' });
  s = reducer(s, { type: 'add' });
  s = reducer(reducer(reducer(s, { type: 'open', id: '/a' }), { type: 'draft', patch: { grind: 'Espresso' } }), { type: 'add' });
  assert.equal(s.cart.length, 2);
  assert.equal(cartTotal(s), 20);
  const repriced = reducer(s, { type: 'menuLoaded', products: [p('/a', 12), p('/b', 20)], changed: ['/a'] });
  assert.equal(cartTotal(repriced), 24);
  assert.deepEqual(repriced.flash, ['/a']);
});

test('removed products drop out of the cart; qty 0 removes a line', () => {
  let s = reducer(reducer(initialState(menu), { type: 'open', id: '/b' }), { type: 'add' });
  assert.equal(cartCount(s), 1);
  s = reducer(s, { type: 'menuLoaded', products: [p('/a', 10)], changed: [] });
  assert.equal(s.cart.length, 0);
  s = reducer(reducer(s, { type: 'open', id: '/a' }), { type: 'add' });
  s = reducer(s, { type: 'qty', key: s.cart[0].key, qty: 0 });
  assert.equal(s.cart.length, 0);
});

test('state is never mutated', () => {
  const s = initialState(menu);
  const frozen = JSON.stringify(s);
  reducer(reducer(s, { type: 'open', id: '/a' }), { type: 'add' });
  assert.equal(JSON.stringify(s), frozen);
});

test('reset keeps the menu but clears the order', () => {
  let s = reducer(reducer(initialState(menu), { type: 'open', id: '/a' }), { type: 'add' });
  s = reducer(s, { type: 'reset' });
  assert.equal(s.cart.length, 0);
  assert.equal(s.view, 'attract');
  assert.equal(s.products.length, 2);
});

test('diffMenus flags changed products only, never on first load', () => {
  assert.deepEqual(diffMenus([], menu), []);
  assert.deepEqual(diffMenus(menu, [p('/a', 10), p('/b', 21)]), ['/b']);
});

test('order numbers and image URLs', () => {
  assert.match(newOrderNo(), /^[A-Z]\d{2}$/);
  assert.equal(imageSrc('https://x.aem.live/media/media_ab12.jpg', 600), 'https://x.aem.live/media/media_ab12.jpg?width=600&format=webply&optimize=medium');
  assert.equal(imageSrc('https://cdn.example.com/a.jpg'), 'https://cdn.example.com/a.jpg');
  assert.equal(imageSrc('not a url'), '');
});
