export type Tier = 'live' | 'preview';

export interface ProductOption {
  id: string;
  title: string;
  values: { id: string; title: string }[];
}

/** What Adobe Commerce owns: identity, price, stock, purchasable options. */
export interface CommerceProduct {
  sku: string;
  name: string;
  price: number;
  currency: string;
  inStock: boolean;
  lowStock: boolean;
  description: string;
  image: string;
  options: ProductOption[];
}

/** What AEM (DA structured content) owns: the story and imagery, keyed by SKU. */
export interface Story {
  sku: string; // '' = AEM-only (no Commerce product): sold from AEM's own name/price
  name: string;
  price: number | null;
  path: string;
  schema: string;
  subtitle: string;
  notes: string[];
  description: string;
  image: string;
  imageAlt: string;
  featured: boolean;
}

export type Category = 'Machines' | 'Coffee' | 'Pods' | 'Tea' | 'Accessories';

/** The kiosk's view: Commerce truth + AEM story. */
export interface MenuItem {
  id: string; // = SKU, or the story path for AEM-only items
  sku: string;
  source: 'commerce' | 'aem'; // 'aem' = not in Commerce yet; carted kiosk-side
  name: string;
  category: Category;
  price: number;
  currency: string;
  inStock: boolean;
  lowStock: boolean; // from Commerce; no quantities are exposed
  options: ProductOption[];
  subtitle: string;
  notes: string[];
  description: string;
  image: string;
  imageAlt: string;
  featured: boolean;
  storyPath: string; // '' when AEM has no story for this SKU
  storySchema: string; // the story's model (roast, product-story); '' without a story
}

export interface Menu {
  items: MenuItem[];
  source: {
    commerceEndpoint: string;
    commerceQuery: string;
    aemQuery: string;
    aemEndpoint: string;
    fetchedAt: string;
  };
  raw: Record<string, { commerce: unknown; story: unknown }>;
}

export interface CartLine {
  uid: string;
  sku: string;
  name: string;
  qty: number;
  rowTotal: number;
  options: string;
}

/** Kiosk-side line for AEM-only items (not purchasable in Commerce). */
export interface LocalLine {
  key: string; // = item id
  name: string;
  price: number;
  qty: number;
}

export interface Cart {
  id: string;
  count: number;
  total: number;
  currency: string;
  lines: CartLine[];
}
