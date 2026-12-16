/**
 * One structured content record, from whichever delivery serves its site. A Helix 6 site (the
 * Source Bus) serves the record itself as JSON, at main--<site>--<org>.aem.page<path>.json (live:
 * aem.live); a DA site serves it through the da-sc worker. Both return { metadata, data }. The
 * first record a site answers decides which one it is, and it is remembered, so each record costs
 * one request after that. Unit-tested with a stub fetch (tests/record.test.ts).
 */
import type { Site } from './site';
import type { Tier } from './types';

const DA_SC = process.env.AEM_DA_SC ?? 'https://da-sc.adobeaem.workers.dev';
const TIMEOUT_MS = 8000;

export interface ScRecord {
  metadata?: { schemaName?: string };
  data?: Record<string, unknown>;
}

/** Neither delivery has the record on this tier: not previewed (or published) yet. */
export class NotFound extends Error {}

type Kind = 'helix6' | 'da';
const kinds = new Map<string, Kind>();

export const helix6Url = ({ org, site }: Site, tier: Tier, path: string) => `https://main--${site}--${org}.aem.${tier === 'live' ? 'live' : 'page'}${path}.json`;
export const daScUrl = ({ org, site }: Site, tier: Tier, path: string) => `${DA_SC}/${tier}/${org}/${site}${path}`;

// a record, not a sheet: a sheet at the same .json path has a list for its data
const isRecord = (json: unknown): json is ScRecord => {
  const data = (json as ScRecord | null)?.data;
  return Boolean(data) && typeof data === 'object' && !Array.isArray(data);
};

async function read(url: string, fetchFn: typeof fetch): Promise<ScRecord | null> {
  const resp = await fetchFn(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error(`AEM returned ${resp.status} for ${url}`);
  const json: unknown = await resp.json();
  return isRecord(json) ? json : null;
}

export async function readRecord(site: Site, tier: Tier, path: string, fetchFn: typeof fetch = fetch): Promise<ScRecord> {
  const key = `${site.org}/${site.site}`;
  const known = kinds.get(key);
  const order: Kind[] = known ? [known] : ['helix6', 'da'];
  for (const kind of order) {
    const record = await read(kind === 'helix6' ? helix6Url(site, tier, path) : daScUrl(site, tier, path), fetchFn);
    if (record) {
      kinds.set(key, kind);
      return record;
    }
  }
  throw new NotFound(`${key}${path} (${tier})`);
}

/** For tests: forget what each site turned out to be. */
export const resetKinds = () => kinds.clear();
