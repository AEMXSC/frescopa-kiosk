/**
 * Adobe Commerce Optimizer storefront client (server-side only).
 * Commerce owns products, prices, stock and the cart. Never place orders here:
 * the kiosk stops at a real guest cart (payment happens on phone or at counter).
 */
import 'server-only';

import type { Cart, CommerceProduct, ProductOption } from './types';

const ENDPOINT = process.env.COMMERCE_ENDPOINT
  ?? 'https://na1.api.commerce.adobe.com/L54FdPU9mRQh5Ng7BBuvT4/graphql';
const HEADERS = {
  'Content-Type': 'application/json',
  Store: process.env.COMMERCE_STORE ?? 'default',
  'Magento-Store-Code': process.env.COMMERCE_STORE_CODE ?? 'main_website_store',
  'Magento-Store-View-Code': process.env.COMMERCE_STORE_VIEW ?? 'default',
  'Magento-Website-Code': process.env.COMMERCE_WEBSITE ?? 'base',
};
const TIMEOUT_MS = 10_000;

export const COMMERCE_ENDPOINT = ENDPOINT;

export const CATALOG_QUERY = `{
  productSearch(phrase: "", page_size: 100) {
    items {
      productView {
        __typename sku name inStock lowStock shortDescription
        images(roles: ["image"]) { url label }
        ... on SimpleProductView { price { final { amount { value currency } } } }
        ... on ComplexProductView {
          priceRange { minimum { final { amount { value currency } } } }
          options { id title required values { id title } }
        }
      }
    }
  }
}`;

export class CommerceError extends Error {
  constructor(
    message: string,
    readonly userFacing = 'Our store is not responding right now.',
    readonly status = 502, // 409 = Commerce rejected the request (e.g. out of stock)
  ) {
    super(message);
  }
}

async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const resp = await fetch(ENDPOINT, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!resp.ok) throw new CommerceError(`Commerce returned ${resp.status}`);
  const json = await resp.json() as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length) throw new CommerceError(`Commerce GraphQL: ${json.errors.map((e) => e.message).join('; ')}`);
  if (!json.data) throw new CommerceError('Commerce returned no data');
  return json.data;
}

type Money = { amount?: { value?: number; currency?: string } };
interface RawView {
  __typename: string;
  sku: string;
  name: string;
  inStock: boolean;
  lowStock?: boolean;
  shortDescription?: string;
  images?: { url: string; label?: string }[];
  price?: { final?: Money };
  priceRange?: { minimum?: { final?: Money } };
  options?: { id: string; title: string; values?: { id: string; title: string }[] }[];
}

const stripHtml = (s = '') => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function toCommerceProduct(v: RawView): CommerceProduct | null {
  const money = v.price?.final?.amount ?? v.priceRange?.minimum?.final?.amount;
  if (!v.sku || !v.name || typeof money?.value !== 'number') return null;
  const options: ProductOption[] = (v.options ?? [])
    .filter((o) => o.values?.length)
    .map((o) => ({ id: o.id, title: o.title, values: o.values!.map((x) => ({ id: x.id, title: x.title })) }));
  return {
    sku: v.sku,
    name: v.name,
    price: money.value,
    currency: money.currency ?? 'USD',
    inStock: v.inStock,
    lowStock: v.inStock && v.lowStock === true,
    description: stripHtml(v.shortDescription),
    image: v.images?.[0]?.url ?? '',
    options,
  };
}

export async function getCatalog(): Promise<{ products: CommerceProduct[]; raw: Record<string, unknown> }> {
  const data = await gql<{ productSearch: { items: { productView: RawView }[] } }>(CATALOG_QUERY);
  const views = data.productSearch.items.map((i) => i.productView);
  const products = views
    .filter((v) => !/retired product/i.test(v.shortDescription ?? ''))
    .map(toCommerceProduct)
    .filter((p): p is CommerceProduct => p !== null);
  return { products, raw: Object.fromEntries(views.map((v) => [v.sku, v])) };
}

/* ---------------- Cart ---------------- */

const CART_FIELDS = `
  id total_quantity
  itemsV2 { items {
    uid quantity
    product { sku name }
    prices { row_total { value currency } }
    ... on ConfigurableCartItem { configurable_options { option_label value_label } }
  } }
  prices { grand_total { value currency } }
`;

interface RawCart {
  id: string;
  total_quantity: number;
  itemsV2?: { items: {
    uid: string;
    quantity: number;
    product: { sku: string; name: string };
    prices?: { row_total?: { value: number; currency: string } };
    configurable_options?: { option_label: string; value_label: string }[];
  }[] };
  prices?: { grand_total?: { value: number; currency: string } };
}

export function toCart(c: RawCart): Cart {
  return {
    id: c.id,
    count: c.total_quantity,
    total: c.prices?.grand_total?.value ?? 0,
    currency: c.prices?.grand_total?.currency ?? 'USD',
    lines: (c.itemsV2?.items ?? []).map((i) => ({
      uid: i.uid,
      sku: i.product.sku,
      name: i.product.name,
      qty: i.quantity,
      rowTotal: i.prices?.row_total?.value ?? 0,
      options: (i.configurable_options ?? []).map((o) => `${o.option_label}: ${o.value_label}`).join(', '),
    })),
  };
}

type UserErrors = { user_errors?: { message: string }[] };

function throwUserErrors(result: UserErrors) {
  if (result.user_errors?.length) {
    const msg = result.user_errors.map((e) => e.message).join('; ');
    throw new CommerceError(`Cart: ${msg}`, msg, 409);
  }
}

export async function createCart(): Promise<string> {
  const d = await gql<{ createGuestCart: { cart: { id: string } } }>('mutation { createGuestCart { cart { id } } }');
  return d.createGuestCart.cart.id;
}

export async function addToCart(cartId: string, sku: string, qty: number, option?: string): Promise<Cart> {
  const item = option ? { sku, quantity: qty, selected_options: [option] } : { sku, quantity: qty };
  const d = await gql<{ addProductsToCart: { cart: RawCart } & UserErrors }>(
    `mutation($id: String!, $items: [CartItemInput!]!) {
      addProductsToCart(cartId: $id, cartItems: $items) { cart { ${CART_FIELDS} } user_errors { message } }
    }`,
    { id: cartId, items: [item] },
  );
  throwUserErrors(d.addProductsToCart);
  return toCart(d.addProductsToCart.cart);
}

export async function setLineQty(cartId: string, uid: string, qty: number): Promise<Cart> {
  if (qty < 1) {
    const d = await gql<{ removeItemFromCart: { cart: RawCart } }>(
      `mutation($id: String!, $uid: ID!) { removeItemFromCart(input: { cart_id: $id, cart_item_uid: $uid }) { cart { ${CART_FIELDS} } } }`,
      { id: cartId, uid },
    );
    return toCart(d.removeItemFromCart.cart);
  }
  const d = await gql<{ updateCartItems: { cart: RawCart } }>(
    `mutation($id: String!, $uid: ID!, $qty: Float!) {
      updateCartItems(input: { cart_id: $id, cart_items: [{ cart_item_uid: $uid, quantity: $qty }] }) { cart { ${CART_FIELDS} } }
    }`,
    { id: cartId, uid, qty },
  );
  return toCart(d.updateCartItems.cart);
}
