import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aemOnlyItem, mergeItem } from '../src/lib/merge.ts';
import { fieldAttrs, recordAttrs } from '../src/lib/sc-studio.ts';
import type { CommerceProduct, Story } from '../src/lib/types.ts';

const prod = (sku: string): CommerceProduct => ({
  sku, name: sku, price: 10, currency: 'USD', inStock: true, lowStock: false, description: '', image: '', options: [],
});
const story = (schema: string, extra: Partial<Story> = {}): Story => ({
  sku: 'HBDR212', name: 'Story name', price: 17, path: `/${schema}s/x`, schema, subtitle: 'Sumatra', notes: [],
  description: 'aem story', image: '', imageAlt: '', featured: false, ...extra,
});

test('a product with an AEM story names its record; one without names none', () => {
  assert.deepEqual(recordAttrs(mergeItem(prod('HBDR212'), story('roast'))), { 'data-content-path': '/roasts/x' });
  assert.deepEqual(recordAttrs(mergeItem(prod('TEA103'))), {});
  assert.deepEqual(fieldAttrs(mergeItem(prod('TEA103')), 'subtitle'), {});
});

test('fields map to each model\'s own record fields', () => {
  const roast = mergeItem(prod('HBDR212'), story('roast'));
  assert.equal(fieldAttrs(roast, 'subtitle')['data-aue-prop'], 'origin');
  assert.equal(fieldAttrs(roast, 'description')['data-aue-prop'], 'description');
  assert.deepEqual(fieldAttrs(roast, 'image'), { 'data-aue-prop': 'image', 'data-aue-type': 'media', 'data-aue-label': 'Image' });
  const product = mergeItem(prod('CSM6001'), story('product-story'));
  assert.equal(fieldAttrs(product, 'subtitle')['data-aue-prop'], 'headline');
  assert.equal(fieldAttrs(product, 'description')['data-aue-prop'], 'story');
});

test('Commerce owns the name of what it sells; an AEM-only roast\'s name is AEM\'s', () => {
  assert.deepEqual(fieldAttrs(mergeItem(prod('HBDR212'), story('roast')), 'name'), {});
  const aemOnly = aemOnlyItem(story('roast', { sku: '' }));
  assert.ok(aemOnly);
  assert.equal(fieldAttrs(aemOnly, 'name')['data-aue-prop'], 'name');
  assert.deepEqual(fieldAttrs(mergeItem(prod('CSM6001'), story('product-story')), 'name'), {});
});

test('SC Editor drafts are taken only from SC Studio, as { path, data }', async () => {
  const { isStudioOrigin, studioDraft } = await import('../src/lib/sc-studio.ts');
  assert.equal(isStudioOrigin('https://main--sc-studio--aemxsc.aem.live', 'https://frescopa-kiosk.vercel.app'), true);
  assert.equal(isStudioOrigin('https://main--sc-studio--aemxsc.preview.da.live', 'https://frescopa-kiosk.vercel.app'), true);
  assert.equal(isStudioOrigin('https://sc-studio--aem-apps--adobe-rnd.aem.page', 'https://frescopa-kiosk.vercel.app'), true);
  assert.equal(isStudioOrigin('https://da.live', 'https://frescopa-kiosk.vercel.app'), true);
  assert.equal(isStudioOrigin('https://evil.da.live', 'https://frescopa-kiosk.vercel.app'), false);
  assert.equal(isStudioOrigin('https://da.live.evil.com', 'https://frescopa-kiosk.vercel.app'), false);
  assert.equal(isStudioOrigin('http://da.live', 'https://frescopa-kiosk.vercel.app'), false);
  assert.equal(isStudioOrigin('https://main--aem-apps--evil.aem.page', 'https://frescopa-kiosk.vercel.app'), false);
  assert.equal(isStudioOrigin('https://evil.example', 'https://frescopa-kiosk.vercel.app'), false);
  assert.equal(isStudioOrigin('http://localhost:3000', 'https://frescopa-kiosk.vercel.app'), false);
  assert.equal(isStudioOrigin('http://localhost:3000', 'http://localhost:3011'), true);
  assert.deepEqual(studioDraft({ type: 'structured-content', path: '/kiosk/menu', data: { title: 'x' } }), { path: '/kiosk/menu', data: { title: 'x' } });
  assert.equal(studioDraft({ type: 'structured-content', path: 'kiosk/menu', data: {} }), null);
  assert.equal(studioDraft({ type: 'other', path: '/kiosk/menu', data: {} }), null);
  assert.equal(studioDraft({ type: 'structured-content', path: '/kiosk/menu', data: [] }), null);
});
