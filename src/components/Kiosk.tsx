'use client';

import {
  useCallback, useEffect, useReducer, useRef, useState,
} from 'react';
import type { Menu, Tier } from '@/lib/types';
import {
  diffMenus, initialState, newOrderNo, reducer, cartTotal, findProduct, type View,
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
const PAY_BASE = 'https://main--frescopa26--aemxsc.aem.live/our-roasts';

interface Props {
  initialMenu: Menu | null;
  tier: Tier;
  startView: View;
  startProduct?: string;
  pollSeconds: number;
}

export default function Kiosk({
  initialMenu, tier, startView, startProduct, pollSeconds,
}: Props) {
  const [s, dispatch] = useReducer(reducer, undefined, () => {
    const start = initialState(initialMenu?.products ?? [], startView);
    // Deep link (e.g. from DA): ?product=/roasts/<slug> opens that roast directly.
    return startProduct ? reducer(start, { type: 'open', id: startProduct }) : start;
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
  const products = useRef(s.products);
  products.current = s.products;

  /* ---- Content sync: poll the BFF, diff, flash what changed ---- */
  const sync = useCallback(async () => {
    try {
      const resp = await fetch(`/api/menu?tier=${tier}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`menu ${resp.status}`);
      const next = (await resp.json()) as Menu;
      const changed = diffMenus(products.current, next.products);
      const removed = products.current.filter((p) => !next.products.some((n) => n.id === p.id));
      setMenu(next);
      setSyncedAt(Date.now());
      setSyncError(false);
      if (changed.length || removed.length || !products.current.length) {
        dispatch({ type: 'menuLoaded', products: next.products, changed });
      }
      if (changed.length || removed.length) {
        const names = [...next.products.filter((p) => changed.includes(p.id)), ...removed].map((p) => p.name);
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

  const checkout = () => dispatch({ type: 'checkout', orderNo: newOrderNo() });
  const payUrl = `${PAY_BASE}?order=${s.orderNo}&total=${cartTotal(s).toFixed(2)}`;
  const ago = syncedAt ? Math.max(0, Math.round((now - syncedAt) / 1000)) : null;
  const current = findProduct(s, s.current);

  const screens: Record<View, React.ReactNode> = {
    attract: <Attract s={s} dispatch={dispatch} slide={slide} />,
    menu: <MenuScreen s={s} dispatch={dispatch} />,
    product: <ProductScreen s={s} dispatch={dispatch} />,
    cart: <CartScreen s={s} dispatch={dispatch} onCheckout={checkout} />,
    pay: <PayScreen s={s} dispatch={dispatch} payUrl={payUrl} />,
    done: <DoneScreen s={s} dispatch={dispatch} />,
  };

  return (
    <main className="stage" style={{ '--scale': scale } as React.CSSProperties} aria-live="polite">
      {s.products.length || s.view !== 'attract'
        ? screens[s.view]
        : <p className="boot">{syncError ? 'The menu is unavailable. Retrying…' : 'Loading the menu…'}</p>}

      <button
        type="button"
        className={`status${syncError ? ' err' : ''}`}
        onClick={(e) => { e.stopPropagation(); setShowJson((v) => !v); }}
        title="Show the AEM content behind this screen"
      >
        <i />
        {syncError ? 'Offline · showing last menu' : `AEM ${tier} · GraphQL · synced ${ago ?? '–'}s ago`}
      </button>

      {showJson && menu && (
        <aside className="json">
          <div className="json-head">
            <strong>Headless payload from AEM</strong>
            <button type="button" className="ghost" onClick={() => setShowJson(false)}>Close</button>
          </div>
          <code className="json-url">GET {menu.source.endpoint}</code>
          <pre className="json-query">{menu.source.graphql}</pre>
          <pre>{JSON.stringify(current ? menu.raw[current.id] : menu.products, null, 2)}</pre>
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
