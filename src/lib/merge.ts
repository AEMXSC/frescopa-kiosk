/**
 * Merge rule (pure, unit-tested):
 *   Commerce owns  → sku, name, price, currency, stock, purchasable options
 *   AEM owns       → story: subtitle, notes, description, image, featured
 * When AEM has no story for a SKU, Commerce's own description/image are used.
 */
import type { Category, CommerceProduct, MenuItem, Story } from './types';

const PREFIXES: [RegExp, Category][] = [
  [/^CSM/i, 'Machines'],
  [/^(HB|COF)/i, 'Coffee'],
  [/^POD/i, 'Pods'],
  [/^TEA/i, 'Tea'],
];

/** Drinks lead: coffee and tea first, then pods, machines, accessories. */
export const CATEGORY_ORDER: Category[] = ['Coffee', 'Tea', 'Pods', 'Machines', 'Accessories'];

export function categoryFor(sku: string): Category {
  return PREFIXES.find(([re]) => re.test(sku))?.[1] ?? 'Accessories';
}

export function mergeItem(p: CommerceProduct, s?: Story): MenuItem {
  return {
    id: p.sku,
    sku: p.sku,
    source: 'commerce',
    name: p.name,
    category: categoryFor(p.sku),
    price: p.price,
    currency: p.currency,
    inStock: p.inStock,
    lowStock: p.lowStock,
    options: p.options,
    subtitle: s?.subtitle ?? '',
    notes: s?.notes ?? [],
    description: s?.description || p.description,
    image: s?.image || p.image,
    imageAlt: s?.imageAlt || p.name,
    featured: s?.featured ?? false,
    storyPath: s?.path ?? '',
    storySchema: s?.schema ?? '',
  };
}

/**
 * An AEM-only item: content Commerce doesn't sell yet (e.g. a new roast). It
 * uses AEM's own name and price and is carted kiosk-side, not in Commerce.
 */
export function aemOnlyItem(s: Story): MenuItem | null {
  if (!s.name || s.price === null) return null;
  return {
    id: s.path,
    sku: `AEM${s.path.replace(/\//g, '-').toUpperCase()}`,
    source: 'aem',
    name: s.name,
    category: 'Coffee',
    price: s.price,
    currency: 'USD',
    inStock: true,
    lowStock: false,
    options: [],
    subtitle: s.subtitle,
    notes: s.notes,
    description: s.description,
    image: s.image,
    imageAlt: s.imageAlt,
    featured: s.featured,
    storyPath: s.path,
    storySchema: s.schema,
  };
}

/** Category order first, then featured, then in-stock, then name. */
export function mergeMenu(
  products: CommerceProduct[],
  stories: Map<string, Story>,
  extras: Story[] = [],
): MenuItem[] {
  const aemOnly = extras.map(aemOnlyItem).filter((i): i is MenuItem => i !== null);
  return [...products.map((p) => mergeItem(p, stories.get(p.sku))), ...aemOnly]
    .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)
      || Number(b.featured) - Number(a.featured)
      || Number(b.inStock) - Number(a.inStock)
      || a.name.localeCompare(b.name));
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * A story's draft from SC Studio (the record's data as the author types), applied to the product
 * it enriches, by the same rules as toStory (aem.ts) and mergeItem: AEM's words and pictures;
 * the name and price only for AEM-only items, since Commerce owns them otherwise.
 */
export function applyStoryDraft(item: MenuItem, data: Record<string, unknown>): MenuItem {
  const notes = Array.isArray(data.tastingNotes) ? data.tastingNotes : data.highlights;
  const image = text(data.image);
  const price = typeof data.price === 'number' && Number.isFinite(data.price) && data.price >= 0 ? data.price : null;
  return {
    ...item,
    subtitle: text(data.origin) || text(data.headline),
    notes: Array.isArray(notes) ? notes.filter((n): n is string => typeof n === 'string') : [],
    description: text(data.description) || text(data.story) || item.description,
    image: image.startsWith('https://') ? image : item.image,
    imageAlt: text(data.imageAlt) || item.imageAlt,
    featured: data.featured === true,
    ...(item.source === 'aem' ? { name: text(data.name) || item.name, price: price ?? item.price } : {}),
  };
}
