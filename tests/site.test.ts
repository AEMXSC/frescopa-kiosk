import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SITE, siteFrom, splitProduct } from '../src/lib/site.ts';

test('a story path or SKU on its own is in the default site', () => {
  assert.deepEqual(splitProduct('/roasts/atelier-decaf'), { site: DEFAULT_SITE, product: '/roasts/atelier-decaf' });
  assert.deepEqual(splitProduct('CSM6001'), { site: DEFAULT_SITE, product: 'CSM6001' });
});

test('a story path after /<org>/<site> is read from that site', () => {
  assert.deepEqual(splitProduct('/aemxsc/frescopa26/roasts/atelier-decaf'), {
    site: { org: 'aemxsc', site: 'frescopa26' }, product: '/roasts/atelier-decaf',
  });
  assert.deepEqual(splitProduct('/adobe-rnd/frescopa-test/kiosk/menu').site, { org: 'adobe-rnd', site: 'frescopa-test' });
});

test('only AEM org and site names get into the URLs the kiosk fetches', () => {
  assert.deepEqual(splitProduct('/AEMXSC/frescopa26/roasts/x').site, DEFAULT_SITE);
  assert.deepEqual(siteFrom('adobe-rnd', 'frescopa-test'), { org: 'adobe-rnd', site: 'frescopa-test' });
  assert.deepEqual(siteFrom('../evil', 'x'), DEFAULT_SITE);
  assert.deepEqual(siteFrom(null, null), DEFAULT_SITE);
  assert.deepEqual(siteFrom('aemxsc', 'a.b'), DEFAULT_SITE);
});
