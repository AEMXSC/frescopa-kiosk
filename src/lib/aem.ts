/**
 * AEM structured content client (server-side only).
 *
 * Catalogue: one GraphQL query against the Structured Content API query index
 *   https://www.aem.live/docs/ew/developing/structured-content-api
 * Freshness: each record is re-read from the da-sc delivery endpoint, which
 *   serves the published record directly, so a publish reaches the kiosk even
 *   before the index catches up.
 *
 * Note: GraphQL is sent as GET with the document in `q`. A POST to query.json
 * rebuilds the index instead, so never POST here.
 */
import 'server-only';

import type { Menu, Product, Tier } from './types';

export type { Menu, Product, Tier };

const SC_API = process.env.AEM_SC_API ?? 'https://sc-api.adobeaem.workers.dev';
const DA_SC = process.env.AEM_DA_SC ?? 'https://da-sc.adobeaem.workers.dev';
const ORG = process.env.AEM_ORG ?? 'aemxsc';
const SITE = process.env.AEM_SITE ?? 'frescopa26';
const SCHEMA = 'roast';
const TIMEOUT_MS = 8000;

export const GRAPHQL = `{
  results(q: "schemaName:${SCHEMA}", limit: 100) {
    total
    data { path lastModified metadata data }
  }
}`;

interface ScRecord {
  path: string;
  metadata?: { schemaName?: string };
  data?: Record<string, unknown>;
}

class NotFound extends Error {}

async function getJson<T>(url: string): Promise<T> {
  const resp = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (resp.status === 404) throw new NotFound(url);
  if (!resp.ok) throw new Error(`AEM returned ${resp.status} for ${url}`);
  return resp.json() as Promise<T>;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function toProduct(path: string, data: Record<string, unknown> | undefined): Product | null {
  if (!data) return null;
  const price = Number(data.price);
  const name = str(data.name);
  if (!name || !Number.isFinite(price)) return null;
  const image = str(data.image);
  return {
    id: path,
    name,
    origin: str(data.origin),
    roastLevel: str(data.roastLevel),
    notes: Array.isArray(data.tastingNotes) ? data.tastingNotes.filter((n): n is string => typeof n === 'string') : [],
    description: str(data.description),
    image: image.startsWith('https://') ? image : '',
    imageAlt: str(data.imageAlt) || name,
    price,
    bagSize: str(data.bagSize),
    featured: data.featured === true,
  };
}

export async function getMenu(tier: Tier = 'live'): Promise<Menu> {
  const url = new URL(`${SC_API}/${tier}/${ORG}/${SITE}/query.json`);
  url.searchParams.set('q', GRAPHQL);
  const result = await getJson<{ total: number; data: ScRecord[] }>(url.href);
  const records = (result.data ?? []).filter((r) => r.metadata?.schemaName === SCHEMA);

  const fresh = await Promise.all(records.map(async (r) => {
    try {
      const rec = await getJson<ScRecord>(`${DA_SC}/${tier}/${ORG}/${SITE}${r.path}`);
      return { path: r.path, record: rec };
    } catch (error) {
      // 404 = unpublished (or un-previewed): drop it even if the index lags.
      if (error instanceof NotFound) return null;
      return { path: r.path, record: r }; // transient error: use the index copy
    }
  }));

  const found = fresh.filter((f): f is { path: string; record: ScRecord } => f !== null);
  const products = found
    .map(({ path, record }) => toProduct(path, record.data))
    .filter((p): p is Product => p !== null)
    .sort((a, b) => Number(b.featured) - Number(a.featured) || a.name.localeCompare(b.name));

  return {
    products,
    source: {
      graphql: GRAPHQL,
      endpoint: `${SC_API}/${tier}/${ORG}/${SITE}/query.json?q=<graphql>`,
      record: `${DA_SC}/${tier}/${ORG}/${SITE}/<path>`,
      fetchedAt: new Date().toISOString(),
    },
    raw: Object.fromEntries(found.map(({ path, record }) => [path, record])),
  };
}
