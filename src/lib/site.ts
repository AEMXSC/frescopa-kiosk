/**
 * Which AEM site the kiosk reads its records from (pure, unit-tested). The deploy sets the default
 * (AEM_ORG, AEM_SITE); a deep link can name another, ?product=/<org>/<site>/roasts/x, as a channel
 * URL of ?product=/{org}/{site}{path} fills it in SC Studio. The kiosk's own record paths are two
 * levels deep (/roasts/x, /kiosk/menu), so a deeper path starts with the org and the site.
 *
 * A site can name the sc-api query index its records are in, ?index=<name>. A Helix 6 site needs
 * one: its default index is built from sitemap.json, which lists the pages and not the records.
 * Without it, sc-api uses the default index.
 */
export interface Site { org: string; site: string; index?: string }

export const DEFAULT_SITE: Site = { org: process.env.AEM_ORG ?? 'aemxsc', site: process.env.AEM_SITE ?? 'frescopa26' };

// an AEM org or site name: it goes into the sc-api and da-sc URLs, so nothing else gets through
const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const isName = (v: unknown): v is string => typeof v === 'string' && NAME.test(v);

// an sc-api index name (sc-api's own rule), without .json
const INDEX = /^[a-z0-9_-]{1,64}$/;

/** The site with the query index a request names, if it is a valid index name. */
export function withIndex(site: Site, index: unknown): Site {
  const name = typeof index === 'string' ? index.replace(/\.json$/, '') : '';
  return INDEX.test(name) ? { ...site, index: name } : site;
}

/** The site a request names (?org=&site=&index=), else the default. */
export const siteFrom = (org: unknown, site: unknown, index?: unknown): Site => withIndex(
  isName(org) && isName(site) ? { org, site } : DEFAULT_SITE,
  index,
);

/** ?product=: a SKU or a story path in the default site, or /<org>/<site> then a story path. */
export function splitProduct(ref: string): { site: Site; product: string } {
  const parts = ref.split('/');
  if (ref.startsWith('/') && parts.length > 3 && isName(parts[1]) && isName(parts[2])) {
    return { site: { org: parts[1], site: parts[2] }, product: `/${parts.slice(3).join('/')}` };
  }
  return { site: DEFAULT_SITE, product: ref };
}
