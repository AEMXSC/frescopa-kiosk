/**
 * Real Adobe Commerce guest cart, proxied so the kiosk never talks to Commerce
 * directly. No checkout/placeOrder: payment happens on phone or at the counter.
 *
 *   POST  { cartId?, sku, qty, option? }  → add (creates the cart if needed)
 *   PATCH { cartId, uid, qty }            → set line quantity (0 removes)
 */
import { NextResponse, type NextRequest } from 'next/server';
import {
  addToCart, createCart, CommerceError, setLineQty,
} from '@/lib/commerce';
import { parseAdd, parseUpdate } from '@/lib/cart-input';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

function fail(error: unknown) {
  console.error('cart: commerce call failed', error);
  const known = error instanceof CommerceError;
  const message = known ? error.userFacing : 'Our store is not responding right now.';
  return NextResponse.json({ error: message }, { status: known ? error.status : 502, headers: NO_STORE });
}

async function body(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const input = parseAdd(await body(request));
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400, headers: NO_STORE });
  try {
    const cartId = input.value.cartId ?? await createCart();
    const cart = await addToCart(cartId, input.value.sku, input.value.qty, input.value.option);
    return NextResponse.json(cart, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: NextRequest) {
  const input = parseUpdate(await body(request));
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400, headers: NO_STORE });
  try {
    const cart = await setLineQty(input.value.cartId, input.value.uid, input.value.qty);
    return NextResponse.json(cart, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}
