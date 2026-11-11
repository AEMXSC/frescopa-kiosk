import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  reducer, initialState, diffMenus, orderCode, imageSrc, filtersFor, resolveDeepLink,
} from '../src/lib/kiosk-state.ts';
import {
  aemOnlyItem, categoryFor, mergeItem, mergeMenu,
} from '../src/lib/merge.ts';
import { basketCount, basketTotal } from '../src/lib/kiosk-state.ts';
import { parseAdd, parseUpdate } from '../src/lib/cart-input.ts';
import type {
  Cart, CommerceProduct, MenuItem, Story,
} from '../src/lib/types.ts';

const prod = (sku: string, price: number, extra: Partial<CommerceProduct> = {}): CommerceProduct => ({
  sku, name: sku, price, currency: 'USD', inStock: true, lowStock: false, description: 'commerce copy', image: '', options: [], ...extra,
});
const story = (sku: string, extra: Partial<Story> = {}): Story => ({
  sku, name: 'Story name', price: 17, path: `/roasts/${sku.toLowerCase()}`, schema: 'roast', subtitle: 'Sumatra', notes: ['Cedar'],
  description: 'aem story', image: 'https://x.aem.live/media/media_ab.jpg', imageAlt: 'alt', featured: true, ...extra,
});
const items: MenuItem[] = mergeMenu([prod('HBDR212', 14.99), prod('CSM6001', 2199, {
  options: [{ id: 'finish', title: 'Finish', values: [{ id: 'Y3JlYW0=', title: 'Cream' }, { id: 'Y2hhcg==', title: 'Charcoal' }] }],
})], new Map());
const cart: Cart = {
  id: 'abcdEFGH1234', count: 2, total: 29.98, currency: 'USD', lines: [],
};

test('categories come from SKU families', () => {
  assert.equal(categoryFor('CSM6001'), 'Machines');
  assert.equal(categoryFor('HBDR212'), 'Coffee');
  assert.equal(categoryFor('COF-MB'), 'Coffee');
  assert.equal(categoryFor('POD311'), 'Pods');
  assert.equal(categoryFor('TEA103'), 'Tea');
  assert.equal(categoryFor('ITT743'), 'Accessories');
});

test('merge: Commerce owns name/price/stock, AEM owns story and imagery', () => {
  const m = mergeItem(prod('HBDR212', 14.99, { name: 'House Blend', inStock: false }), story('HBDR212'));
  assert.equal(m.name, 'House Blend');
  assert.equal(m.price, 14.99);
  assert.equal(m.inStock, false);
  assert.equal(m.description, 'aem story');
  assert.equal(m.image, 'https://x.aem.live/media/media_ab.jpg');
  assert.equal(m.featured, true);
  assert.equal(m.storyPath, '/roasts/hbdr212');
  const bare = mergeItem(prod('TEA103', 7.99));
  assert.equal(bare.description, 'commerce copy');
  assert.equal(bare.storyPath, '');
});

test('merge order: coffee and tea first, then featured, then in-stock', () => {
  const out = mergeMenu(
    [prod('TEA103', 7), prod('CSM6002', 799, { inStock: false }), prod('CSM6001', 2199), prod('HBDR212', 15)],
    new Map([['HBDR212', story('HBDR212')]]),
  ).map((i) => i.sku);
  assert.deepEqual(out, ['HBDR212', 'TEA103', 'CSM6001', 'CSM6002']);
});

test('open preselects the first Commerce option; cart updates are immutable', () => {
  const s0 = initialState(items, 'menu');
  const frozen = JSON.stringify(s0);
  const s1 = reducer(s0, { type: 'open', id: 'CSM6001' });
  assert.equal(s1.draft.option, 'Y3JlYW0=');
  const s2 = reducer(s1, {
    type: 'cartUpdated', cart, view: 'menu', toast: 'Added',
  });
  assert.equal(s2.cart?.id, cart.id);
  assert.equal(s2.view, 'menu');
  assert.equal(s2.current, null);
  assert.equal(JSON.stringify(s0), frozen);
});

test('reset clears the Commerce cart but keeps the menu', () => {
  const s = reducer(reducer(initialState(items), { type: 'cartUpdated', cart }), { type: 'reset' });
  assert.equal(s.cart, null);
  assert.equal(s.items.length, 2);
});

test('filters only list categories that have items; deep links resolve SKU or story path', () => {
  assert.deepEqual(filtersFor(items), ['All', 'Coffee', 'Machines']);
  const withStory = mergeMenu([prod('HBDR212', 15)], new Map([['HBDR212', story('HBDR212')]]));
  assert.equal(resolveDeepLink(withStory, 'HBDR212'), 'HBDR212');
  assert.equal(resolveDeepLink(withStory, '/roasts/hbdr212'), 'HBDR212');
  assert.equal(resolveDeepLink(withStory, '/nope'), null);
});

test('diffMenus flags changed items only, never on first load', () => {
  assert.deepEqual(diffMenus([], items), []);
  const repriced = items.map((i) => (i.sku === 'HBDR212' ? { ...i, price: 12.99 } : i));
  assert.deepEqual(diffMenus(items, repriced), ['HBDR212']);
});

test('cart input validation rejects bad input', () => {
  assert.equal(parseAdd({ sku: 'CSM6001', qty: 1 }).ok, true);
  assert.equal(parseAdd({ sku: 'CSM6001', qty: 0 }).ok, false);
  assert.equal(parseAdd({ sku: 'CSM6001', qty: 10 }).ok, false);
  assert.equal(parseAdd({ sku: '<script>', qty: 1 }).ok, false);
  assert.equal(parseAdd({ sku: 'HB', qty: 1, cartId: 'x' }).ok, false);
  assert.equal(parseAdd({ sku: 'HB', qty: 1, option: 'not base64!' }).ok, false);
  assert.equal(parseAdd(null).ok, false);
  assert.equal(parseUpdate({ cartId: 'abcdEFGH1234', uid: 'NTU=', qty: 0 }).ok, true);
  assert.equal(parseUpdate({ cartId: 'abcdEFGH1234', uid: 'NTU=', qty: -1 }).ok, false);
});

test('order codes are stable and speakable; EDS images get resized', () => {
  assert.equal(orderCode('abcdEFGH1234'), orderCode('abcdEFGH1234'));
  assert.match(orderCode('abcdEFGH1234'), /^[A-Z]\d{2}$/);
  assert.equal(imageSrc('https://x.aem.live/media/media_ab12.jpg', 600), 'https://x.aem.live/media/media_ab12.jpg?width=600&format=webply&optimize=medium');
  assert.equal(imageSrc('https://delivery-p1.adobeaemcloud.com/adobe/assets/urn:aaid:aem:1'), 'https://delivery-p1.adobeaemcloud.com/adobe/assets/urn:aaid:aem:1');
  assert.equal(imageSrc('not a url'), '');
});

test('AEM-only stories (no SKU) become sellable kiosk items with AEM name and price', () => {
  const s = story('', { name: 'Sidamo Natural', price: 23, path: '/roasts/sidamo-natural' });
  const item = aemOnlyItem(s);
  assert.equal(item?.source, 'aem');
  assert.equal(item?.id, '/roasts/sidamo-natural');
  assert.equal(item?.price, 23);
  assert.equal(item?.category, 'Coffee');
  assert.equal(aemOnlyItem(story('', { price: null })), null);
  const menu = mergeMenu([prod('HBDR212', 15)], new Map(), [s]);
  assert.deepEqual(menu.map((i) => i.source).sort(), ['aem', 'commerce']);
});

test('basket = Commerce cart + kiosk-side lines; AEM repricing flows into the basket', () => {
  const aem = aemOnlyItem(story('', { name: 'Sidamo Natural', price: 23, path: '/roasts/sidamo-natural' }))!;
  let s = initialState([...items, aem], 'menu');
  s = reducer(s, { type: 'open', id: aem.id });
  s = reducer(s, { type: 'draft', patch: { qty: 2 } });
  s = reducer(s, { type: 'localAdd' });
  assert.equal(s.localLines.length, 1);
  s = reducer(s, { type: 'cartUpdated', cart });
  assert.equal(basketCount(s), 4);
  assert.equal(basketTotal(s), 29.98 + 46);
  s = reducer(s, { type: 'menuLoaded', items: [...items, { ...aem, price: 25 }], changed: [aem.id] });
  assert.equal(basketTotal(s), 29.98 + 50);
  s = reducer(s, { type: 'menuLoaded', items, changed: [] });
  assert.equal(s.localLines.length, 0, 'unpublished AEM item drops out');
  assert.equal(reducer(reducer(s, { type: 'open', id: 'HBDR212' }), { type: 'localAdd' }).localLines.length, 0, 'Commerce items never go kiosk-side');
});

test('stock flags come from Commerce; low stock never shows on sold-out items', () => {
  const m = mergeItem(prod('POD351', 3.99, { lowStock: true }));
  assert.equal(m.inStock, true);
  assert.equal(m.lowStock, true);
  assert.equal(mergeItem(prod('CSM6002', 799, { inStock: false, lowStock: false })).lowStock, false);
  assert.equal(aemOnlyItem(story('', { name: 'X', price: 1, path: '/roasts/x' }))?.lowStock, false);
});
