'use client';

import {
  useCallback, useEffect, useReducer, useRef, useState,
} from 'react';
import type { Cart, Menu, Tier } from '@/lib/types';
import {
  basketCount, diffMenus, findItem, initialState, orderCode, reducer, resolveDeepLink, type View,
} from '@/lib/kiosk-state';
import {
  Attract, CartScreen, DoneScreen, IdleOverlay, MenuScreen, PayScreen, ProductScreen,
} from './Screens';

const STAGE = { w: 1080, h: 1920 };
const IDLE_MS = 45_000;
const IDLE_COUNTDOWN = 10;
const SLIDE_MS = 5_000;
const DONE_MS = 12_000;
const TOAST_MS = 4_000;
const PAY_BASE = 'https://www.frescopa.coffee/shop';

interface Props {
  initialMenu: Menu | null;
  tier: Tier;
  startView: View;
  startProduct?: string;
  pollSeconds: number;
}

async function cartCall(method: 'POST' | 'PATCH', body: unknown): Promise<Cart> {
  const resp = await fetch('/api/cart', {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json.error ?? 'Our store is not responding right now.');
  return json as Cart;
}

export default function Kiosk({
  initialMenu, tier, startView, startProduct, pollSeconds,
}: Props) {
  const [s, dispatch] = useReducer(reducer, undefined, () => {
    const items = initialMenu?.items ?? [];
    const start = initialState(items, startView);
    // Deep link (e.g. from DA Channel Preview): ?product=<sku or story path>.
    const id = startProduct ? resolveDeepLink(items, startProduct) : null;
    return id ? reducer(start, { type: 'open', id }) : start;
  });
  const [menu, setMenu] = useState<Menu | null>(initialMenu);
  const [syncedAt, setSyncedAt] = useState(() => (initialMenu ? Date.now() : 0));
  const [syncError, setSyncError] = useState(!initialMenu);
  const [now, setNow] = useState(() => Date.now());
  const [slide, setSlide] = useState(0);
  const [idle, setIdle] = useState(0);
  const [showJson, setShowJson] = useState(false);
  const [scale, setScale] = useState(0.4);
  const lastTouch = useRef(Date.now());
  const latest = useRef(s);
  latest.current = s;

  /* ---- Menu sync: poll the BFF (Commerce + AEM), diff, flash changes ---- */
  const sync = useCallback(async () => {
    try {
      const resp = await fetch(`/api/menu?tier=${tier}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`menu ${resp.status}`);
      const next = (await resp.json()) as Menu;
      const before = latest.current.items;
      const changed = diffMenus(before, next.items);
      const removed = before.filter((i) => !next.items.some((n) => n.id === i.id));
      setMenu(next);
      setSyncedAt(Date.now());
      setSyncError(false);
      if (changed.length || removed.length || !before.length) {
        dispatch({ type: 'menuLoaded', items: next.items, changed });
      }
      if (changed.length || removed.length) {
        const names = [...next.items.filter((i) => changed.includes(i.id)), ...removed].map((i) => i.name);
        dispatch({ type: 'toast', text: `Menu updated · ${names.join(', ')}` });
      }
    } catch (error) {
      console.error('kiosk: sync failed, keeping last menu', error);
      setSyncError(true);
    }
  }, [tier]);

  useEffect(() => {
    if (!initialMenu) sync();
    const id = setInterval(sync, pollSeconds * 1000);
    return () => clearInterval(id);
  }, [sync, pollSeconds, initialMenu]);

  /* ---- Real Adobe Commerce cart ---- */
  const addToCart = useCallback(async () => {
    const st = latest.current;
    const item = findItem(st, st.current);
    if (!item || st.busy) return;
    if (item.source === 'aem') {
      // Not in Commerce yet: carted kiosk-side, totalled with the Commerce cart.
      dispatch({ type: 'localAdd' });
      return;
    }
    dispatch({ type: 'busy', busy: true });
    try {
      const cart = await cartCall('POST', {
        cartId: st.cart?.id,
        sku: item.sku,
        qty: st.draft.qty,
        ...(item.options.length && st.draft.option ? { option: st.draft.option } : {}),
      });
      dispatch({
        type: 'cartUpdated', cart, view: 'menu', toast: `Added ${st.draft.qty} × ${item.name}`,
      });
    } catch (error) {
      dispatch({ type: 'toast', text: (error as Error).message });
    }
  }, []);

  const setQty = useCallback(async (uid: string, qty: number) => {
    const st = latest.current;
    if (!st.cart || st.busy) return;
    dispatch({ type: 'busy', busy: true });
    try {
      const cart = await cartCall('PATCH', { cartId: st.cart.id, uid, qty: Math.max(0, qty) });
      dispatch({ type: 'cartUpdated', cart });
    } catch (error) {
      dispatch({ type: 'toast', text: (error as Error).message });
    }
  }, []);

  const checkout = () => {
    if (!basketCount(s)) return;
    // Pickup code from the Commerce cart id; AEM-only baskets use a time seed.
    dispatch({ type: 'checkout', orderNo: orderCode(s.cart?.id ?? `kiosk${Date.now()}`) });
  };

  /* ---- Clocks: status pill, attract slideshow, idle countdown ---- */
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const busy = !['attract', 'done'].includes(s.view);
      const idleFor = t - lastTouch.current;
      if (!busy || idleFor < IDLE_MS) {
        setIdle(0);
        return;
      }
      const remaining = IDLE_COUNTDOWN - Math.floor((idleFor - IDLE_MS) / 1000);
      if (remaining <= 0) {
        setIdle(0);
        dispatch({ type: 'reset' });
      } else {
        setIdle(remaining);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [s.view]);

  useEffect(() => {
    if (s.view !== 'attract') return undefined;
    const id = setInterval(() => setSlide((n) => n + 1), SLIDE_MS);
    return () => clearInterval(id);
  }, [s.view]);

  useEffect(() => {
    if (s.view !== 'done') return undefined;
    const id = setTimeout(() => dispatch({ type: 'reset' }), DONE_MS);
    return () => clearTimeout(id);
  }, [s.view]);

  useEffect(() => {
    if (!s.toast) return undefined;
    const id = setTimeout(() => dispatch({ type: 'clearToast' }), TOAST_MS);
    return () => clearTimeout(id);
  }, [s.toast]);

  /* ---- Touch tracking, presenter key, stage scaling, PWA ---- */
  useEffect(() => {
    const touch = () => { lastTouch.current = Date.now(); };
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'j') setShowJson((v) => !v); };
    const fit = () => setScale(Math.min(window.innerWidth / STAGE.w, window.innerHeight / STAGE.h));
    fit();
    window.addEventListener('pointerdown', touch, { capture: true });
    window.addEventListener('keydown', touch, { capture: true });
    window.addEventListener('keydown', key);
    window.addEventListener('resize', fit);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('kiosk: no service worker', e));
    }
    return () => {
      window.removeEventListener('pointerdown', touch, { capture: true });
      window.removeEventListener('keydown', touch, { capture: true });
      window.removeEventListener('keydown', key);
      window.removeEventListener('resize', fit);
    };
  }, []);

  const payUrl = `${PAY_BASE}?kiosk_order=${s.orderNo}`;
  const ago = syncedAt ? Math.max(0, Math.round((now - syncedAt) / 1000)) : null;
  const current = findItem(s, s.current);

  const screens: Record<View, React.ReactNode> = {
    attract: <Attract s={s} dispatch={dispatch} slide={slide} />,
    menu: <MenuScreen s={s} dispatch={dispatch} />,
    product: <ProductScreen s={s} dispatch={dispatch} onAdd={addToCart} />,
    cart: <CartScreen s={s} dispatch={dispatch} onCheckout={checkout} onQty={setQty} />,
    pay: <PayScreen s={s} dispatch={dispatch} payUrl={payUrl} />,
    done: <DoneScreen s={s} dispatch={dispatch} />,
  };

  return (
    <main className="stage" style={{ '--scale': scale } as React.CSSProperties} aria-live="polite">
      {s.items.length || s.view !== 'attract'
        ? screens[s.view]
        : <p className="boot">{syncError ? 'The menu is unavailable. Retrying…' : 'Loading the menu…'}</p>}

      <button
        type="button"
        className={`status${syncError ? ' err' : ''}`}
        onClick={(e) => { e.stopPropagation(); setShowJson((v) => !v); }}
        title="Show the Commerce + AEM data behind this screen"
      >
        <i />
        {syncError ? 'Offline · showing last menu' : `Adobe Commerce + AEM ${tier} · synced ${ago ?? '–'}s ago`}
      </button>

      {showJson && menu && (
        <aside className="json">
          <div className="json-head">
            <strong>Headless payload: Commerce owns price, AEM owns story</strong>
            <button type="button" className="ghost" onClick={() => setShowJson(false)}>Close</button>
          </div>
          <code className="json-url">POST {menu.source.commerceEndpoint}</code>
          <code className="json-url">GET {menu.source.aemEndpoint}</code>
          <pre>
            {JSON.stringify(current ? menu.raw[current.id] : {
              commerceQuery: menu.source.commerceQuery,
              aemQuery: menu.source.aemQuery,
              items: menu.items.length,
              withStory: menu.items.filter((i) => i.storyPath).length,
            }, null, 2)}
          </pre>
        </aside>
      )}
      {tier === 'preview' && (
        <div className="preview-banner" role="note">Preview · unpublished content, not visible in stores</div>
      )}
      {s.toast && <div className="toast" role="status">{s.toast}</div>}
      {idle > 0 && (
        <IdleOverlay
          seconds={idle}
          onStay={() => { lastTouch.current = Date.now(); setIdle(0); }}
        />
      )}
    </main>
  );
}
