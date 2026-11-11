/** Validation for cart requests (pure, unit-tested). Never trust the client. */
export const MAX_QTY = 9;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const SKU = /^[A-Za-z0-9-]{2,40}$/;
const CART_ID = /^[A-Za-z0-9]{8,64}$/;
const UID = /^[A-Za-z0-9+/=]{1,128}$/; // Commerce UIDs are base64

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function qtyOf(v: unknown, min: number): number | null {
  return Number.isInteger(v) && (v as number) >= min && (v as number) <= MAX_QTY ? v as number : null;
}

export function parseAdd(v: unknown): Result<{ cartId?: string; sku: string; qty: number; option?: string }> {
  if (!isObj(v)) return { ok: false, error: 'Invalid request.' };
  const { cartId, sku, qty, option } = v;
  if (typeof sku !== 'string' || !SKU.test(sku)) return { ok: false, error: 'Invalid product.' };
  const q = qtyOf(qty, 1);
  if (q === null) return { ok: false, error: `Quantity must be 1–${MAX_QTY}.` };
  if (cartId !== undefined && (typeof cartId !== 'string' || !CART_ID.test(cartId))) return { ok: false, error: 'Invalid cart.' };
  if (option !== undefined && (typeof option !== 'string' || !UID.test(option))) return { ok: false, error: 'Invalid option.' };
  return {
    ok: true,
    value: {
      sku, qty: q, ...(cartId ? { cartId: cartId as string } : {}), ...(option ? { option: option as string } : {}),
    },
  };
}

export function parseUpdate(v: unknown): Result<{ cartId: string; uid: string; qty: number }> {
  if (!isObj(v)) return { ok: false, error: 'Invalid request.' };
  const { cartId, uid, qty } = v;
  if (typeof cartId !== 'string' || !CART_ID.test(cartId)) return { ok: false, error: 'Invalid cart.' };
  if (typeof uid !== 'string' || !UID.test(uid)) return { ok: false, error: 'Invalid line.' };
  const q = qtyOf(qty, 0);
  if (q === null) return { ok: false, error: `Quantity must be 0–${MAX_QTY}.` };
  return { ok: true, value: { cartId, uid, qty: q } };
}
