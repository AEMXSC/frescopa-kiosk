import 'server-only';

import { AEM_ENDPOINT, getStories, storyQuery } from './aem';
import { CATALOG_QUERY, COMMERCE_ENDPOINT, getCatalog } from './commerce';
import { mergeMenu } from './merge';
import type { Menu, Tier } from './types';

/** Commerce is required (no catalog, no kiosk). AEM stories are best-effort. */
export async function getMenu(tier: Tier = 'live'): Promise<Menu> {
  const [catalog, aem] = await Promise.all([
    getCatalog(),
    getStories(tier).catch((error) => {
      console.warn('menu: AEM stories unavailable, selling from Commerce only', error);
      return { stories: new Map(), extras: [], raw: {} as Record<string, unknown> };
    }),
  ]);
  const items = mergeMenu(catalog.products, aem.stories, aem.extras);
  return {
    items,
    source: {
      commerceEndpoint: COMMERCE_ENDPOINT,
      commerceQuery: CATALOG_QUERY,
      aemEndpoint: AEM_ENDPOINT.replace('<tier>', tier),
      aemQuery: storyQuery('roast'),
      fetchedAt: new Date().toISOString(),
    },
    raw: Object.fromEntries(items.map((i) => [i.id, {
      commerce: i.source === 'aem' ? 'AEM-only: not in Adobe Commerce (carted kiosk-side)' : catalog.raw[i.sku] ?? null,
      story: aem.raw[i.id] ?? null,
    }])),
  };
}
