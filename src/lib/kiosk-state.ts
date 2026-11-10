import type { Product } from './types';

export const GRINDS = ['Whole bean', 'Espresso', 'Filter'] as const;
export const LEVELS = ['All', 'Light', 'Medium', 'Dark'] as const;
export type Grind = (typeof GRINDS)[number];
export type Level = (typeof LEVELS)[number];
export type View = 'attract' | 'menu' | 'product' | 'cart' | 'pay' | 'done';

export interface CartLine { key: string; id: string; grind: Grind; qty: number }

export interface KioskState {
  products: Product[];
  view: View;
  filter: Level;
  current: string | null;
  draft: { grind: Grind; qty: number };
  cart: CartLine[];
  orderNo: string;
  paidAtCounter: boolean;
  flash: string[];
  toast: string;
}

export type Action =
  | { type: 'menuLoaded'; products: Product[]; changed: string[] }
  | { type: 'go'; view: View }
  | { type: 'filter'; level: Level }
  | { type: 'open'; id: string }
  | { type: 'draft'; patch: Partial<KioskState['draft']> }
  | { type: 'add' }
  | { type: 'qty'; key: string; qty: number }
  | { type: 'checkout'; orderNo: string }
  | { type: 'finish'; paidAtCounter: boolean }
  | { type: 'toast'; text: string }
  | { type: 'clearToast' }
  | { type: 'reset' };

export const MAX_QTY = 9;

export function initialState(products: Product[], view: View = 'attract'): KioskState {
  return {
    products,
    view,
    filter: 'All',
    current: null,
    draft: { grind: GRINDS[0], qty: 1 },
    cart: [],
    orderNo: '',
    paidAtCounter: false,
    flash: [],
    toast: '',
  };
}

export const findProduct = (s: KioskState, id: string | null) => s.products.find((p) => p.id === id);

export const cartTotal = (s: KioskState) => s.cart.reduce((sum, l) => {
  const p = findProduct(s, l.id);
  return p ? sum + p.price * l.qty : sum;
}, 0);

export const cartCount = (s: KioskState) => s.cart.reduce((n, l) => n + l.qty, 0);

/** Fingerprint of what's on screen for a product, for change detection. */
export const fingerprint = (p: Product) => JSON.stringify(p);

export function diffMenus(before: Product[], after: Product[]): string[] {
  if (!before.length) return [];
  const prev = new Map(before.map((p) => [p.id, fingerprint(p)]));
  return after.filter((p) => prev.get(p.id) !== fingerprint(p)).map((p) => p.id);
}

export function reducer(s: KioskState, a: Action): KioskState {
  switch (a.type) {
    case 'menuLoaded':
      return {
        ...s,
        products: a.products,
        flash: a.changed,
        // Drop cart lines whose product was removed from the menu.
        cart: s.cart.filter((l) => a.products.some((p) => p.id === l.id)),
      };
    case 'go':
      return { ...s, view: a.view };
    case 'filter':
      return { ...s, filter: a.level };
    case 'open':
      return { ...s, view: 'product', current: a.id, draft: { grind: GRINDS[0], qty: 1 } };
    case 'draft':
      return { ...s, draft: { ...s.draft, ...a.patch } };
    case 'add': {
      if (!s.current) return s;
      const { grind, qty } = s.draft;
      const key = `${s.current}|${grind}`;
      const exists = s.cart.some((l) => l.key === key);
      const cart = exists
        ? s.cart.map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY, l.qty + qty) } : l))
        : [...s.cart, { key, id: s.current, grind, qty }];
      const name = findProduct(s, s.current)?.name ?? 'item';
      return { ...s, cart, view: 'menu', current: null, toast: `Added ${qty} × ${name}` };
    }
    case 'qty':
      return {
        ...s,
        cart: a.qty < 1
          ? s.cart.filter((l) => l.key !== a.key)
          : s.cart.map((l) => (l.key === a.key ? { ...l, qty: Math.min(MAX_QTY, a.qty) } : l)),
      };
    case 'checkout':
      return { ...s, view: 'pay', orderNo: a.orderNo };
    case 'finish':
      return { ...s, view: 'done', paidAtCounter: a.paidAtCounter };
    case 'toast':
      return { ...s, toast: a.text };
    case 'clearToast':
      return { ...s, toast: '', flash: [] };
    case 'reset':
      return initialState(s.products);
    default:
      return s;
  }
}

export function newOrderNo(random = Math.random): string {
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  return `${letters[Math.floor(random() * letters.length)]}${Math.floor(random() * 90) + 10}`;
}

export const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

/** EDS media supports on-the-fly resizing via query params. */
export function imageSrc(url: string, width = 750): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (/\/media_[0-9a-f]+\.(jpe?g|png|webp)$/i.test(u.pathname)) {
      u.search = new URLSearchParams({ width: String(width), format: 'webply', optimize: 'medium' }).toString();
    }
    return u.href;
  } catch {
    return '';
  }
}
