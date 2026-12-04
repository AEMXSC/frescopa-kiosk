import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changes, components, defaultScreen, messages, parseScreen, resolve, toModel, CATALOG_ID,
} from '../src/lib/a2ui.ts';
import type { MenuItem } from '../src/lib/types.ts';

const item = (id: string, extra: Partial<MenuItem> = {}): MenuItem => ({
  id, sku: id, source: 'commerce', name: `Name ${id}`, category: 'Coffee', price: 18, currency: 'USD', inStock: true,
  lowStock: false, options: [], subtitle: '', notes: [], description: '', image: '', imageAlt: '', featured: false,
  storyPath: '', storySchema: '', ...extra,
});

const items = [
  item('R1', { featured: true, image: 'https://x/media_aa.jpg', storyPath: '/roasts/r1', storySchema: 'roast', subtitle: 'Sumatra' }),
  item('R2', { inStock: false }),
  item('R3'),
  item('M1', { category: 'Machines', price: 999 }),
];

const screen = parseScreen('/kiosk/menu', {
  title: 'Menu',
  sections: [
    { type: 'banner', heading: 'Winter roasts are here', tone: 'accent' },
    { type: 'rail', heading: 'Coffee', category: 'coffee', count: 2 },
    { type: 'hero', heading: 'Today', product: '/roasts/r1' },
    { type: 'nonsense', heading: 'dropped' },
  ],
})!;

test('a screen record keeps its known sections, with defaults', () => {
  assert.equal(screen.sections.length, 3);
  assert.deepEqual(screen.sections.map((s) => s.type), ['banner', 'rail', 'hero']);
  assert.equal(screen.sections[1].category, 'Coffee');
  assert.equal(screen.sections[0].tone, 'accent');
  assert.equal(screen.sections[1].tone, 'light');
  assert.equal(parseScreen('/kiosk/x', { sections: [] }), null);
  assert.equal(parseScreen('/kiosk/x', null), null);
});

test('a rail shows its category, what can be bought first, up to its count', () => {
  const model = toModel(screen, items);
  assert.deepEqual(model.sections[1].items.map((c) => c.id), ['R1', 'R3']);
  const all = toModel(parseScreen('/kiosk/m', { sections: [{ type: 'rail', category: 'Coffee' }] })!, items);
  assert.deepEqual(all.sections[0].items.map((c) => c.id), ['R1', 'R3', 'R2']);
  assert.equal(all.sections[0].items[2].badge, 'Sold out');
});

test('a hero shows its chosen product, or the featured ones in turn', () => {
  const model = toModel(screen, items);
  assert.equal(model.sections[2].pinned, true);
  assert.deepEqual(model.sections[2].items.map((c) => c.id), ['R1']);
  const attract = toModel(defaultScreen('attract'), items);
  assert.equal(attract.sections[0].pinned, false);
  assert.deepEqual(attract.sections[0].items.map((c) => c.id), ['R1']);
});

test('a card carries its record for SC Studio, and Commerce prices', () => {
  const card = toModel(screen, items).sections[2].items[0];
  assert.equal(card.path, '/roasts/r1');
  assert.equal(card.schema, 'roast');
  assert.equal(card.price, '$18.00');
  assert.match(card.image, /width=1200/);
});

test('the layout binds each section to its slice of the data model', () => {
  const comps = components(toModel(screen, items));
  const root = comps.find((c) => c.id === 'root')!;
  assert.deepEqual(root.children, ['s0', 's1', 's2']);
  assert.deepEqual(comps.find((c) => c.id === 's0')!.heading, { '@path': '/sections/0/heading' });
  assert.deepEqual(comps.find((c) => c.id === 's1')!.children, { componentId: 's1Card', path: '/sections/1/items' });
  assert.deepEqual((comps.find((c) => c.id === 's2')!.onTap as { event: { name: string } }).event.name, 'open_product');
  const msgs = messages(toModel(screen, items), 'menu');
  assert.deepEqual(msgs.map((m) => Object.keys(m)[1]), ['createSurface', 'updateComponents', 'updateDataModel']);
  assert.equal((msgs[0] as { createSurface: { catalogId: string } }).createSurface.catalogId, CATALOG_ID);
});

test('reordering sections sends only updateComponents and new data; editing words only updateDataModel', () => {
  const before = toModel(screen, items);
  const reordered = toModel({ ...screen, sections: [screen.sections[2], screen.sections[0], screen.sections[1]] }, items);
  assert.deepEqual(changes(before, reordered, 'menu').map((m) => Object.keys(m)[1]), ['updateComponents', 'updateDataModel']);
  const reworded = toModel({ ...screen, sections: [{ ...screen.sections[0], heading: 'New words' }, ...screen.sections.slice(1)] }, items);
  assert.deepEqual(changes(before, reworded, 'menu').map((m) => Object.keys(m)[1]), ['updateDataModel']);
  const restory = toModel(screen, items.map((i) => (i.id === 'R1' ? { ...i, subtitle: 'Guatemala' } : i)));
  assert.deepEqual(changes(before, restory, 'menu').map((m) => Object.keys(m)[1]), ['updateDataModel']);
  assert.deepEqual(changes(before, toModel(screen, items), 'menu'), []);
});

test('bindings resolve against the data model, absolute or relative to an item', () => {
  const model = toModel(screen, items);
  assert.equal(resolve({ '@path': '/sections/0/heading' }, model), 'Winter roasts are here');
  assert.equal(resolve({ '@path': 'name' }, model, '/sections/1/items/1'), 'Name R3');
  assert.equal(resolve('literal', model), 'literal');
});

test('a story draft updates AEM\'s fields; Commerce keeps the name and price of what it sells', async () => {
  const { applyStoryDraft } = await import('../src/lib/merge.ts');
  const sold = item('R1', { storyPath: '/roasts/r1', storySchema: 'roast', name: 'Commerce name' });
  const next = applyStoryDraft(sold, { name: 'Draft name', origin: 'Guatemala', tastingNotes: ['cocoa'], price: 1 });
  assert.equal(next.name, 'Commerce name');
  assert.equal(next.price, 18);
  assert.equal(next.subtitle, 'Guatemala');
  assert.deepEqual(next.notes, ['cocoa']);
  const own = applyStoryDraft({ ...sold, source: 'aem' }, { name: 'Draft name', price: 21 });
  assert.equal(own.name, 'Draft name');
  assert.equal(own.price, 21);
});

test('the barista may only choose listed products; the screen uses the records\' words', async () => {
  const { candidates, composeTool, screenFor, cleanRequest } = await import('../src/lib/barista.ts');
  const menu = [
    item('R1', { storyPath: '/roasts/r1', storySchema: 'roast', notes: ['cocoa'] }),
    item('R2', { storyPath: '/roasts/r2', storySchema: 'roast', inStock: false }),
    item('R3', { storyPath: '/roasts/r3', storySchema: 'roast' }),
    item('T1'),
  ];
  assert.deepEqual(candidates(menu).map((i) => i.id), ['R1', 'R3']);
  assert.deepEqual(composeTool(menu).input_schema.properties.pick.enum, ['R1', 'R3']);
  assert.equal(screenFor({ pick: 'T1' }, menu, 'x'), null);
  const sc = screenFor({ pick: 'R1', alternatives: ['R1', 'R2', 'R3', 'made-up'] }, menu, 'strong')!;
  assert.deepEqual(sc.sections.map((s) => s.type), ['banner', 'hero', 'rail']);
  assert.equal(sc.sections[1].product, '/roasts/r1');
  assert.deepEqual(sc.sections[2].products, ['R3']);
  const model = toModel(sc, menu);
  assert.equal(model.sections[1].items[0].name, 'Name R1');
  assert.deepEqual(model.sections[2].items.map((c) => c.id), ['R3']);
  assert.equal(cleanRequest('  a   b '), 'a b');
});

test('a rail can list hand-picked products, in order', () => {
  const sc = parseScreen('/kiosk/x', { sections: [{ type: 'rail', products: ['R3', '/roasts/r1', 'nope'] }] })!;
  assert.deepEqual(toModel(sc, items).sections[0].items.map((c) => c.id), ['R3', 'R1']);
});
