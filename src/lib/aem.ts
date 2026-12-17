/**
 * AEM structured content client (server-side only): the story layer.
 *
 * Any structured content record with a `sku` field enriches that Commerce
 * product (roast, product-story, …). One GraphQL query per schema against the
 * Structured Content API query index, then each record is re-read from its
 * delivery (record.ts: Edge Delivery on a Helix 6 site, else da-sc),
 * which serves the published record directly, so a publish reaches the kiosk
 * even before the index catches up. A 404 there means unpublished: drop it.
 *
 * Note: GraphQL is sent as GET with the document in `q`. A POST to query.json
 * rebuilds the index instead, so never POST here.
 */
import 'server-only';

import { NotFound, readRecord } from './record';
import { DEFAULT_SITE, type Site } from './site';
import type { Story, Tier } from './types';

const SC_API = process.env.AEM_SC_API ?? 'https://sc-api.adobeaem.workers.dev';
const SCHEMAS = ['roast', 'product-story'];
const TIMEOUT_MS = 8000;

export const aemEndpoint = ({ org, site, index }: Site) => `${SC_API}/<tier>/${org}/${site}/query.json?${index ? `index=${index}&` : ''}q=<graphql>`;

export const storyQuery = (schema: string) => `{
  results(q: "schemaName:${schema}", limit: 200) {
    total
    data { path metadata data }
  }
}`;

interface ScRecord {
  path: string;
  metadata?: { schemaName?: string };
  data?: Record<string, unknown>;
}

async function getJson<T>(url: string): Promise<T> {
  const resp = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (resp.status === 404) throw new NotFound(url);
  if (!resp.ok) throw new Error(`AEM returned ${resp.status} for ${url}`);
  return resp.json() as Promise<T>;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * A record with a `sku` enriches that Commerce product. A record without one
 * (e.g. a roast Commerce doesn't sell yet) becomes AEM-only, sold from its own
 * name and price; it needs both or it is dropped.
 */
export function toStory(path: string, schema: string, d: Record<string, unknown> | undefined): Story | null {
  if (!d) return null;
  const sku = str(d.sku);
  const name = str(d.name);
  const price = typeof d.price === 'number' && Number.isFinite(d.price) && d.price >= 0 ? d.price : null;
  if (!sku && (!name || price === null)) return null;
  const image = str(d.image);
  const notes = Array.isArray(d.tastingNotes) ? d.tastingNotes : d.highlights;
  return {
    sku,
    name,
    price,
    path,
    schema,
    subtitle: str(d.origin) || str(d.headline),
    notes: Array.isArray(notes) ? notes.filter((n): n is string => typeof n === 'string') : [],
    description: str(d.description) || str(d.story),
    image: image.startsWith('https://') ? image : '',
    imageAlt: str(d.imageAlt) || str(d.name) || sku,
    featured: d.featured === true,
  };
}

async function schemaStories(tier: Tier, schema: string, site: Site) {
  const url = new URL(`${SC_API}/${tier}/${site.org}/${site.site}/query.json`);
  if (site.index) url.searchParams.set('index', site.index);
  url.searchParams.set('q', storyQuery(schema));
  const index = await getJson<{ data: ScRecord[] }>(url.href);
  const records = (index.data ?? []).filter((r) => r.metadata?.schemaName === schema);
  return Promise.all(records.map(async (r) => {
    try {
      const fresh = await readRecord(site, tier, r.path);
      return { story: toStory(r.path, schema, fresh.data), raw: fresh };
    } catch (error) {
      if (error instanceof NotFound) return { story: null, raw: null };
      return { story: toStory(r.path, schema, r.data), raw: r };
    }
  }));
}

export interface Stories {
  stories: Map<string, Story>; // keyed by SKU: enrich Commerce products
  extras: Story[]; // AEM-only: no Commerce product (sold kiosk-side)
  raw: Record<string, unknown>; // keyed by SKU or story path
}

/** A failing schema is skipped so Commerce still sells. */
export async function getStories(tier: Tier, site: Site = DEFAULT_SITE): Promise<Stories> {
  const results = await Promise.allSettled(SCHEMAS.map((s) => schemaStories(tier, s, site)));
  const stories = new Map<string, Story>();
  const extras: Story[] = [];
  const raw: Record<string, unknown> = {};
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      console.warn(`aem: ${SCHEMAS[i]} stories unavailable`, r.reason);
      return;
    }
    r.value.forEach(({ story, raw: rec }) => {
      if (!story) return;
      if (!story.sku) {
        extras.push(story);
        raw[story.path] = rec;
      } else if (!stories.has(story.sku)) {
        stories.set(story.sku, story);
        raw[story.sku] = rec;
      }
    });
  });
  return { stories, extras, raw };
}
