/**
 * The kiosk's screens as A2UI (pure, unit-tested; runs on the server and in the browser).
 *
 * A screen's layout is a structured content record (model `kiosk-screen`, at /kiosk/<screen>):
 * a list of sections, each a hero, a product rail or a banner. Its words and pictures come from
 * the roast and product-story records, and its prices and stock from Adobe Commerce, merged in
 * menu.ts. This file turns the two into A2UI v1.0 messages:
 *
 * - updateComponents: which of the kiosk's components, in which order (the layout);
 * - updateDataModel: the words, pictures and prices they show (the content).
 *
 * A native kiosk app would draw the same messages with its own components; the web kiosk draws
 * them with @a2ui/react (components/a2ui). An author who reorders sections changes only the
 * first; an author who edits a story changes only the second.
 */
import type { Category, MenuItem } from './types';
import { imageSrc, money } from './kiosk-state.ts';

export const CATALOG_ID = 'https://frescopa-kiosk.vercel.app/catalogs/kiosk/v1';
export const SCREENS = ['attract', 'menu'] as const;
export type ScreenName = typeof SCREENS[number];
export const SCREEN_ROOT = '/kiosk';

export type SectionType = 'hero' | 'rail' | 'banner';
export type Tone = 'light' | 'dark' | 'accent';

/** One section of a kiosk-screen record, as authored. */
export interface ScreenSection {
  type: SectionType;
  heading: string;
  text: string;
  button: string;
  product: string; // hero: a story path (/roasts/x) or a SKU; empty = the featured products in turn
  products: string[]; // rail: hand-picked story paths or SKUs, in order; empty = by category
  category: 'All' | Category;
  count: number;
  tone: Tone;
}

/** A kiosk-screen record. */
export interface ScreenRecord {
  path: string; // /kiosk/menu
  title: string;
  sections: ScreenSection[];
}

/** One product as the screen's components show it. */
export interface Card {
  id: string;
  name: string;
  subtitle: string;
  notes: string;
  price: string;
  image: string;
  alt: string;
  badge: string;
  soldOut: boolean;
  path: string; // the AEM story's record, '' without one
  schema: string;
  source: MenuItem['source'];
}

export interface SectionModel {
  type: SectionType;
  heading: string;
  text: string;
  button: string;
  tone: Tone;
  pinned: boolean; // a hero showing one chosen product (else: the featured products in turn)
  items: Card[];
}

/** The A2UI data model of one screen. */
export interface ScreenModel {
  screen: { path: string; title: string };
  sections: SectionModel[];
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export interface Component { id: string; component: string; [prop: string]: Json }
export type A2uiMessage =
  | { version: '1.0'; createSurface: { surfaceId: string; catalogId: string } }
  | { version: '1.0'; updateComponents: { surfaceId: string; components: Component[] } }
  | { version: '1.0'; updateDataModel: { surfaceId: string; path: string; value: ScreenModel } };

const TYPES: SectionType[] = ['hero', 'rail', 'banner'];
const TONES: Tone[] = ['light', 'dark', 'accent'];
const CATEGORIES = ['All', 'Machines', 'Coffee', 'Pods', 'Tea', 'Accessories'];
const DEFAULT_COUNT = 8;
const MAX_COUNT = 24;
const MAX_SECTIONS = 12;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function parseSection(raw: unknown): ScreenSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const type = str(s.type) as SectionType;
  if (!TYPES.includes(type)) return null;
  const category = CATEGORIES.find((c) => c.toLowerCase() === str(s.category).toLowerCase()) ?? 'All';
  const count = typeof s.count === 'number' && Number.isInteger(s.count) && s.count > 0
    ? Math.min(s.count, MAX_COUNT) : DEFAULT_COUNT;
  const tone = TONES.includes(str(s.tone) as Tone) ? str(s.tone) as Tone : 'light';
  return {
    type,
    heading: str(s.heading),
    text: str(s.text),
    button: str(s.button),
    product: str(s.product),
    products: (Array.isArray(s.products) ? s.products : []).map(str).filter(Boolean).slice(0, MAX_COUNT),
    category: category as ScreenSection['category'],
    count,
    tone,
  };
}

/** A kiosk-screen record's data, as read from AEM (or drafted in SC Studio); null when unusable. */
export function parseScreen(path: string, data: unknown): ScreenRecord | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const sections = (Array.isArray(d.sections) ? d.sections : [])
    .map(parseSection).filter((s): s is ScreenSection => s !== null).slice(0, MAX_SECTIONS);
  if (!sections.length) return null;
  return { path, title: str(d.title), sections };
}

const section = (s: Partial<ScreenSection> & { type: SectionType }): ScreenSection => ({
  heading: '', text: '', button: '', product: '', products: [], category: 'All', count: DEFAULT_COUNT, tone: 'light', ...s,
});

/** What a screen shows until its record exists (or when AEM can't be read): today's kiosk. */
export function defaultScreen(name: ScreenName): ScreenRecord {
  if (name === 'attract') {
    return {
      path: `${SCREEN_ROOT}/attract`,
      title: 'Attract loop',
      sections: [section({ type: 'hero', heading: 'Most loved', button: 'Touch to order', tone: 'dark' })],
    };
  }
  return {
    path: `${SCREEN_ROOT}/menu`,
    title: 'Menu',
    sections: [
      section({ type: 'banner', heading: 'Roasted to order', text: 'Every bag is tuned for the Atelier.', tone: 'light' }),
      section({ type: 'rail', heading: 'Coffee', category: 'Coffee' }),
      section({ type: 'rail', heading: 'Machines', category: 'Machines' }),
      section({ type: 'rail', heading: 'Everything else', category: 'All' }),
    ],
  };
}

function badgeOf(i: MenuItem): string {
  if (!i.inStock) return 'Sold out';
  if (i.lowStock) return 'Low stock';
  if (i.source === 'aem') return 'New';
  return i.featured ? 'Most loved' : '';
}

export function toCard(i: MenuItem, width = 600): Card {
  return {
    id: i.id,
    name: i.name,
    subtitle: i.subtitle || i.category,
    notes: i.notes.join(' · '),
    price: `${i.options.length ? 'from ' : ''}${money(i.price, i.currency)}`,
    image: imageSrc(i.image, width),
    alt: i.imageAlt,
    badge: badgeOf(i),
    soldOut: !i.inStock,
    path: i.storyPath,
    schema: i.storySchema,
    source: i.source,
  };
}

/** A product by its story path (/roasts/x) or SKU. */
export function findByRef(items: MenuItem[], ref: string): MenuItem | undefined {
  const r = ref.replace(/\.json$/, '');
  return items.find((i) => i.sku === r || i.id === r || (i.storyPath && i.storyPath === r));
}

/** The products a section shows. */
function itemsFor(s: ScreenSection, items: MenuItem[]): MenuItem[] {
  if (s.type === 'banner') return [];
  if (s.type === 'hero') {
    if (s.product) {
      const one = findByRef(items, s.product);
      return one ? [one] : [];
    }
    const shown = items.filter((i) => i.image && i.inStock);
    const featured = shown.filter((i) => i.featured);
    return (featured.length ? featured : shown).slice(0, s.count);
  }
  if (s.products.length) {
    const picked = s.products.map((ref) => findByRef(items, ref)).filter((i): i is MenuItem => Boolean(i));
    return [...new Map(picked.map((i) => [i.id, i])).values()].slice(0, s.count);
  }
  const inCategory = s.category === 'All' ? items : items.filter((i) => i.category === s.category);
  // what can be bought first, in the menu's own order (featured first within each category)
  return [...inCategory.filter((i) => i.inStock), ...inCategory.filter((i) => !i.inStock)].slice(0, s.count);
}

/** The screen's data model: the authored words, and the products each section shows. */
export function toModel(screen: ScreenRecord, items: MenuItem[]): ScreenModel {
  return {
    screen: { path: screen.path, title: screen.title },
    sections: screen.sections.map((s) => ({
      type: s.type,
      heading: s.heading,
      text: s.text,
      button: s.button,
      tone: s.tone,
      pinned: s.type === 'hero' && Boolean(s.product),
      items: itemsFor(s, items).map((i) => toCard(i, s.type === 'hero' ? 1200 : 600)),
    })),
  };
}

const COMPONENT: Record<SectionType, string> = { hero: 'Hero', rail: 'ProductRail', banner: 'Banner' };

/**
 * The screen's layout: one component per section, bound to its slice of the data model. A rail's
 * cards are a template: one ProductCard per item, each bound to its own item (relative paths).
 */
export function components(model: ScreenModel): Component[] {
  const out: Component[] = [{
    id: 'root', component: 'Screen', screenPath: model.screen.path, children: model.sections.map((_, i) => `s${i}`),
  }];
  model.sections.forEach((s, i) => {
    const at = (key: string) => ({ '@path': `/sections/${i}/${key}` });
    const common = {
      id: `s${i}`, component: COMPONENT[s.type], screenPath: model.screen.path, heading: at('heading'), text: at('text'), tone: at('tone'),
    };
    if (s.type === 'banner') out.push({ ...common, button: at('button') });
    if (s.type === 'hero') {
      out.push({
        ...common,
        button: at('button'),
        items: at('items'),
        // a hero with one product opens it; the attract loop's rotating hero starts an order
        onTap: { event: { name: s.pinned ? 'open_product' : 'start_order', context: { id: { '@path': `/sections/${i}/items/0/id` } } } },
      });
    }
    if (s.type === 'rail') {
      out.push({ ...common, children: { componentId: `s${i}Card`, path: `/sections/${i}/items` } });
      out.push({
        id: `s${i}Card`,
        component: 'ProductCard',
        name: { '@path': 'name' },
        subtitle: { '@path': 'subtitle' },
        price: { '@path': 'price' },
        image: { '@path': 'image' },
        alt: { '@path': 'alt' },
        badge: { '@path': 'badge' },
        soldOut: { '@path': 'soldOut' },
        path: { '@path': 'path' },
        schema: { '@path': 'schema' },
        source: { '@path': 'source' },
        onOpen: { event: { name: 'open_product', context: { id: { '@path': 'id' } } } },
      });
    }
  });
  return out;
}

/** Everything a renderer needs to draw the screen from nothing. */
export function messages(model: ScreenModel, surfaceId: string): A2uiMessage[] {
  return [
    { version: '1.0', createSurface: { surfaceId, catalogId: CATALOG_ID } },
    { version: '1.0', updateComponents: { surfaceId, components: components(model) } },
    { version: '1.0', updateDataModel: { surfaceId, path: '/', value: model } },
  ];
}

/**
 * What changed between two versions of a screen, as the messages to send: a new layout is an
 * updateComponents, new content an updateDataModel, and nothing changed sends nothing.
 */
export function changes(before: ScreenModel | null, after: ScreenModel, surfaceId: string): A2uiMessage[] {
  if (!before) return messages(after, surfaceId);
  const out: A2uiMessage[] = [];
  if (JSON.stringify(components(before)) !== JSON.stringify(components(after))) {
    out.push({ version: '1.0', updateComponents: { surfaceId, components: components(after) } });
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    out.push({ version: '1.0', updateDataModel: { surfaceId, path: '/', value: after } });
  }
  return out;
}

/** Resolves a binding (or a literal) against a data model: for the server-rendered screen. */
export function resolve(value: unknown, model: unknown, scope = ''): unknown {
  if (!value || typeof value !== 'object' || !('@path' in value)) return value;
  const p = String((value as { '@path': string })['@path']);
  const full = p.startsWith('/') ? p : `${scope}/${p}`;
  return full.split('/').filter(Boolean).reduce<unknown>((at, key) => (
    at && typeof at === 'object' ? (at as Record<string, unknown>)[key] : undefined
  ), model);
}
