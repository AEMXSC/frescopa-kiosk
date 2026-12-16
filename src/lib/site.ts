/**
 * Which AEM site the kiosk reads its records from (pure, unit-tested). The deploy sets the default
 * (AEM_ORG, AEM_SITE); a deep link can name another, ?product=/<org>/<site>/roasts/x, as a channel
 * URL of ?product=/{org}/{site}{path} fills it in SC Studio. The kiosk's own record paths are two
 * levels deep (/roasts/x, /kiosk/menu), so a deeper path starts with the org and the site.
 */
export interface Site { org: string; site: string }

export const DEFAULT_SITE: Site = { org: process.env.AEM_ORG ?? 'aemxsc', site: process.env.AEM_SITE ?? 'frescopa26' };

// an AEM org or site name: it goes into the sc-api and da-sc URLs, so nothing else gets through
const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const isName = (v: unknown): v is string => typeof v === 'string' && NAME.test(v);

/** The site a request names (?org=&site=), else the default. */
export const siteFrom = (org: unknown, site: unknown): Site => (isName(org) && isName(site) ? { org, site } : DEFAULT_SITE);

/** ?product=: a SKU or a story path in the default site, or /<org>/<site> then a story path. */
export function splitProduct(ref: string): { site: Site; product: string } {
  const parts = ref.split('/');
  if (ref.startsWith('/') && parts.length > 3 && isName(parts[1]) && isName(parts[2])) {
    return { site: { org: parts[1], site: parts[2] }, product: `/${parts.slice(3).join('/')}` };
  }
  return { site: DEFAULT_SITE, product: ref };
}
