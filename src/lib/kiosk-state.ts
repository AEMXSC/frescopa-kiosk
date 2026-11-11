import type {
  Cart, Category, LocalLine, MenuItem,
} from './types';
import { CATEGORY_ORDER } from './merge.ts';
import { MAX_QTY } from './cart-input.ts';

export type Filter = 'All' | Category;
export type View = 'attract' | 'menu' | 'product' | 'cart' | 'pay' | 'done';

export interface KioskState {
  items: MenuItem[];
  view: View;
  filter: Filter;
  current: string | null; // SKU
  draft: { qty: number; option: string | null };
  cart: Cart | null; // Adobe Commerce guest cart (source of truth)
  localLines: LocalLine[]; // AEM-only items (not in Commerce), carted kiosk-side
  busy: boolean;
  orderNo: string;
  paidAtCounter: boolean;
  flash: string[];
  toast: string;
}

export type Action =
  | { type: 'menuLoaded'; items: MenuItem[]; changed: string[] }
  | { type: 'go'; view: View }
  | { type: 'filter'; filter: Filter }
  | { type: 'open'; id: string }
  | { type: 'draft'; patch: Partial<KioskState['draft']> }
  | { type: 'busy'; busy: boolean }
  | { type: 'cartUpdated'; cart: Cart; toast?: string; view?: View }
  | { type: 'localAdd' }
  | { type: 'localQty'; key: string; qty: number }
  | { type: 'checkout'; orderNo: string }
  | { type: 'finish'; paidAtCounter: boolean }
  | { type: 'toast'; text: string }
  | { type: 'clearToast' }
  | { type: 'reset' };

export function initialState(items: MenuItem[], view: View = 'attract'): KioskState {
  return {
    items,
    view,
    filter: 'All',
    current: null,
    draft: { qty: 1, option: null },
    cart: null,
    localLines: [],
    busy: false,
    orderNo: '',
    paidAtCounter: false,
    flash: [],
    toast: '',
  };
}

export const findItem = (s: KioskState, id: string | null) => s.items.find((i) => i.id === id);

/** Basket = Commerce cart + kiosk-side AEM-only lines. */
export const basketCount = (s: KioskState) => (s.cart?.count ?? 0)
  + s.localLines.reduce((n, l) => n + l.qty, 0);
export const basketTotal = (s: KioskState) => (s.cart?.total ?? 0)
  + s.localLines.reduce((sum, l) => sum + l.price * l.qty, 0);

/** Categories that actually have items, in display order. */
export const filtersFor = (items: MenuItem[]): Filter[] => [
  'All', ...CATEGORY_ORDER.filter((c) => items.some((i) => i.category === c)),
];

/** Resolve a deep link: a SKU, or the AEM story path that enriches one. */
export const resolveDeepLink = (items: MenuItem[], ref: string) => items
  .find((i) => i.sku === ref || (i.storyPath && i.storyPath === ref))?.id ?? null;

export const fingerprint = (i: MenuItem) => JSON.stringify(i);

export function diffMenus(before: MenuItem[], after: MenuItem[]): string[] {
  if (!before.length) return [];
  const prev = new Map(before.map((i) => [i.id, fingerprint(i)]));
  return after.filter((i) => prev.get(i.id) !== fingerprint(i)).map((i) => i.id);
}

export function reducer(s: KioskState, a: Action): KioskState {
  switch (a.type) {
    case 'menuLoaded': {
      // AEM-only lines follow live AEM price/name changes and drop if unpublished.
      const localLines = s.localLines.flatMap((l) => {
        const item = a.items.find((i) => i.id === l.key);
        return item ? [{ ...l, name: item.name, price: item.price }] : [];
      });
      return {
        ...s, items: a.items, flash: a.changed, localLines,
      };
    }
    case 'go':
      return { ...s, view: a.view };
    case 'filter':
      return { ...s, filter: a.filter };
    case 'open': {
      const item = s.items.find((i) => i.id === a.id);
      if (!item) return s;
      const option = item.options[0]?.values[0]?.id ?? null;
      return { ...s, view: 'product', current: a.id, draft: { qty: 1, option } };
    }
    case 'draft':
      return { ...s, draft: { ...s.draft, ...a.patch } };
    case 'busy':
      return { ...s, busy: a.busy };
    case 'cartUpdated':
      return {
        ...s,
        cart: a.cart,
        busy: false,
        toast: a.toast ?? s.toast,
        ...(a.view ? { view: a.view, current: a.view === 'menu' ? null : s.current } : {}),
      };
    case 'localAdd': {
      const item = s.items.find((i) => i.id === s.current);
      if (!item || item.source !== 'aem') return s;
      const { qty } = s.draft;
      const exists = s.localLines.some((l) => l.key === item.id);
      const localLines = exists
        ? s.localLines.map((l) => (l.key === item.id ? { ...l, qty: Math.min(MAX_QTY, l.qty + qty) } : l))
        : [...s.localLines, {
          key: item.id, name: item.name, price: item.price, qty,
        }];
      return {
        ...s, localLines, view: 'menu', current: null, toast: `Added ${qty} × ${item.name}`,
      };
    }
    case 'localQty':
      return {
        ...s,
        localLines: a.qty < 1
          ? s.localLines.filter((l) => l.key !== a.key)
          : s.localLines.map((l) => (l.key === a.key ? { ...l, qty: Math.min(MAX_QTY, a.qty) } : l)),
      };
    case 'checkout':
      return { ...s, view: 'pay', orderNo: a.orderNo };
    case 'finish':
      return { ...s, view: 'done', paidAtCounter: a.paidAtCounter };
    case 'toast':
      return { ...s, toast: a.text, busy: false };
    case 'clearToast':
      return { ...s, toast: '', flash: [] };
    case 'reset':
      return initialState(s.items);
    default:
      return s;
  }
}

/** Short, speakable pickup code derived from the Commerce cart id. */
export function orderCode(cartId: string): string {
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  let h = 0;
  for (let i = 0; i < cartId.length; i += 1) h = (h * 31 + cartId.charCodeAt(i)) >>> 0;
  return `${letters[h % letters.length]}${(Math.floor(h / letters.length) % 90) + 10}`;
}

export const money = (n: number, currency = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);

/** EDS media supports on-the-fly resizing via query params; other URLs pass through. */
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
