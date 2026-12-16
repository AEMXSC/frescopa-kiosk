import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NotFound, readRecord, resetKinds } from '../src/lib/record.ts';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const record = { metadata: { schemaName: 'roast' }, data: { name: 'Atelier Decaf' } };

/** A stub fetch: url substring -> response; records which URLs were asked. */
function stub(routes: Record<string, () => Response>) {
  const asked: string[] = [];
  const fetchFn = (async (url: string) => {
    asked.push(url);
    const hit = Object.entries(routes).find(([part]) => url.includes(part));
    return hit ? hit[1]() : json(404, { error: 'not found' });
  }) as unknown as typeof fetch;
  return { fetchFn, asked };
}

test('a Helix 6 site: the record comes from Edge Delivery, never da-sc, once it is known', async () => {
  resetKinds();
  const site = { org: 'exp-workspace', site: 'frescopa6' };
  const { fetchFn, asked } = stub({ 'main--frescopa6--exp-workspace.aem.page': () => json(200, record) });
  assert.deepEqual(await readRecord(site, 'preview', '/roasts/x', fetchFn), record);
  await readRecord(site, 'preview', '/roasts/y', fetchFn);
  assert.deepEqual(asked, [
    'https://main--frescopa6--exp-workspace.aem.page/roasts/x.json',
    'https://main--frescopa6--exp-workspace.aem.page/roasts/y.json',
  ]);
});

test('a DA site: Edge Delivery has no such JSON, so da-sc, and only da-sc after that', async () => {
  resetKinds();
  const site = { org: 'aemxsc', site: 'frescopa26' };
  const { fetchFn, asked } = stub({ 'da-sc.adobeaem.workers.dev': () => json(200, record) });
  assert.deepEqual(await readRecord(site, 'live', '/roasts/x', fetchFn), record);
  await readRecord(site, 'live', '/roasts/y', fetchFn);
  assert.equal(asked.length, 3);
  assert.equal(asked[0], 'https://main--frescopa26--aemxsc.aem.live/roasts/x.json');
  assert.ok(asked.slice(1).every((u) => u.startsWith('https://da-sc.adobeaem.workers.dev/live/aemxsc/frescopa26/')));
});

test('a sheet at the same .json path is not a record; nowhere at all is NotFound', async () => {
  resetKinds();
  const site = { org: 'aemxsc', site: 'frescopa26' };
  const sheet = stub({ 'aem.page': () => json(200, { total: 1, data: [{ a: 1 }] }), 'da-sc': () => json(200, record) });
  assert.deepEqual(await readRecord(site, 'preview', '/kiosk/menu', sheet.fetchFn), record);
  resetKinds();
  await assert.rejects(readRecord(site, 'preview', '/gone', stub({}).fetchFn), NotFound);
});
