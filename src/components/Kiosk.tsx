'use client';

import {
  useCallback, useEffect, useMemo, useReducer, useRef, useState,
} from 'react';
import type { Cart, Menu, MenuItem, Tier } from '@/lib/types';
import { parseScreen, toModel, type A2uiMessage } from '@/lib/a2ui';
import { applyStoryDraft } from '@/lib/merge';
import type { Screens } from '@/lib/screens';
import { isStudioOrigin, studioDraft } from '@/lib/sc-studio';
import type { Site } from '@/lib/site';
import {
  basketCount, diffMenus, findItem, initialState, orderCode, reducer, resolveDeepLink, type View,
} from '@/lib/kiosk-state';
import {
  A2uiAttract, A2uiMenu, Attract, CartScreen, DoneScreen, IdleOverlay, MenuScreen, PayScreen, ProductScreen,
} from './Screens';
import PayloadDrawer, { type A2uiLogEntry } from './PayloadDrawer';
import A2uiScreen, { type A2uiAction } from './a2ui/A2uiScreen';
import Barista from './a2ui/Barista';

const STAGE = { w: 1080, h: 1920 };
const IDLE_MS = 45_000;
const IDLE_COUNTDOWN = 10;
const SLIDE_MS = 5_000;
const DONE_MS = 12_000;
const TOAST_MS = 4_000;
const PAY_BASE = 'https://www.frescopa.coffee/shop';
const LOG_MAX = 40;

type Drafts = Map<string, Record<string, unknown>>;

/** SC Studio's drafts (record path → data) on top of the synced menu: stories enrich products. */
function withDrafts(items: MenuItem[], drafts: Drafts): MenuItem[] {
  return drafts.size ? items.map((i) => {
    const d = i.storyPath ? drafts.get(i.storyPath) : undefined;
    return d ? applyStoryDraft(i, d) : i;
  }) : items;
}

/** …and on top of the synced screens: a draft of a kiosk-screen record replaces its layout. */
function screensWithDrafts(screens: Screens, drafts: Drafts): Screens {
  if (!drafts.size) return screens;
  return Object.fromEntries(Object.entries(screens).map(([name, sc]) => {
    const d = drafts.get(sc.path);
    const parsed = d ? parseScreen(sc.path, d) : null;
    return [name, parsed ? { ...parsed, fromAem: true } : sc];
  })) as Screens;
}

interface Props {
  initialMenu: Menu | null;
  tier: Tier;
  /** The AEM site the records come from (lib/site.ts). */
  site: Site;
  startView: View;
  startProduct?: string;
  pollSeconds: number;
  openPayload?: boolean;
  /** 'a2ui': the attract loop and the menu are drawn from A2UI messages (lib/a2ui.ts). */
  ui?: 'react' | 'a2ui';
  initialScreens?: Screens | null;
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
  initialMenu, tier, site, startView, startProduct, pollSeconds, openPayload = false, ui = 'react', initialScreens = null,
}: Props) {
  const a2ui = ui === 'a2ui';
  const query = `tier=${tier}&org=${site.org}&site=${site.site}${site.index ? `&index=${site.index}` : ''}`;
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
  const [showJson, setShowJson] = useState(openPayload);
  const [scale, setScale] = useState(0.4);
  const lastTouch = useRef(Date.now());
  const latest = useRef(s);
  latest.current = s;
  const [screens, setScreens] = useState<Screens | null>(initialScreens);
  const [a2log, setA2log] = useState<A2uiLogEntry[]>([]);
  const [barista, setBarista] = useState(false);
  const drafts = useRef<Drafts>(new Map());
  const synced = useRef<MenuItem[]>(initialMenu?.items ?? []);

  /* ---- Menu sync: poll the BFF (Commerce + AEM), diff, flash changes ---- */
  const sync = useCallback(async () => {
    try {
      const resp = await fetch(`/api/menu?${query}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`menu ${resp.status}`);
      const next = (await resp.json()) as Menu;
      synced.current = next.items;
      next.items = withDrafts(next.items, drafts.current);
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
    if (a2ui) {
      try {
        const resp = await fetch(`/api/screens?${query}`, { cache: 'no-store' });
        if (resp.ok) {
          const next = (await resp.json()) as Screens;
          setScreens((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
        }
      } catch (error) {
        console.error('kiosk: screens sync failed, keeping the last layout', error);
      }
    }
  }, [query, a2ui]);

  /* ---- SC Studio drafts (bridge.js re-dispatches them as a window event) ---- */
  useEffect(() => {
    if (!a2ui) return undefined;
    const onDraft = (e: Event) => {
      const { path, data } = (e as CustomEvent<{ path?: unknown; data?: unknown }>).detail ?? {};
      if (typeof path !== 'string' || !data || typeof data !== 'object') return;
      drafts.current.set(path, data as Record<string, unknown>);
      const items = withDrafts(synced.current, drafts.current);
      const changed = diffMenus(latest.current.items, items);
      if (changed.length) dispatch({ type: 'menuLoaded', items, changed: [] });
      setScreens((prev) => (prev ? { ...prev } : prev)); // re-applies the screen drafts below
    };
    window.addEventListener('sc:draft', onDraft);
    // SC Editor's channel preview speaks Frescopa Studio's protocol, not bridge.js's: say we're
    // ready (no data), then take its drafts as the same event
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || !isStudioOrigin(e.origin, window.location.origin)) return;
      const draft = studioDraft(e.data);
      if (draft) window.dispatchEvent(new CustomEvent('sc:draft', { detail: draft }));
    };
    window.addEventListener('message', onMessage);
    if (window.parent !== window) window.parent.postMessage({ type: 'structured-content-ready' }, '*');
    return () => {
      window.removeEventListener('sc:draft', onDraft);
      window.removeEventListener('message', onMessage);
    };
  }, [a2ui]);

  const shownScreens = useMemo(() => (screens ? screensWithDrafts(screens, drafts.current) : null), [screens]);
  const attractModel = useMemo(() => (shownScreens ? toModel(shownScreens.attract, s.items) : null), [shownScreens, s.items]);
  const menuModel = useMemo(() => (shownScreens ? toModel(shownScreens.menu, s.items) : null), [shownScreens, s.items]);

  const onA2uiAction = useCallback(({ name, context }: A2uiAction) => {
    if (name === 'open_product' && typeof context.id === 'string') {
      setBarista(false);
      dispatch({ type: 'open', id: context.id });
    }
    else if (name === 'start_order') dispatch({ type: 'go', view: 'menu' });
  }, []);
  const onA2uiMessages = useCallback((surfaceId: string, msgs: A2uiMessage[]) => {
    const at = Date.now();
    setA2log((log) => [...msgs.map((message) => ({ surfaceId, at, message })).reverse(), ...log].slice(0, LOG_MAX));
  }, []);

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

  const views: Record<View, React.ReactNode> = {
    attract: a2ui && attractModel
      ? <A2uiAttract dispatch={dispatch}><A2uiScreen surfaceId="attract" model={attractModel} onAction={onA2uiAction} onMessages={onA2uiMessages} /></A2uiAttract>
      : <Attract s={s} dispatch={dispatch} slide={slide} />,
    menu: a2ui && menuModel
      ? <A2uiMenu s={s} dispatch={dispatch} onBarista={() => setBarista(true)}><A2uiScreen surfaceId="menu" model={menuModel} onAction={onA2uiAction} onMessages={onA2uiMessages} /></A2uiMenu>
      : <MenuScreen s={s} dispatch={dispatch} />,
    product: <ProductScreen s={s} dispatch={dispatch} onAdd={addToCart} />,
    cart: <CartScreen s={s} dispatch={dispatch} onCheckout={checkout} onQty={setQty} />,
    pay: <PayScreen s={s} dispatch={dispatch} payUrl={payUrl} />,
    done: <DoneScreen s={s} dispatch={dispatch} />,
  };

  return (
    <main className="stage" style={{ '--scale': scale } as React.CSSProperties} aria-live="polite">
      {s.items.length || s.view !== 'attract'
        ? views[s.view]
        : <p className="boot">{syncError ? 'The menu is unavailable. Retrying…' : 'Loading the menu…'}</p>}

      <button
        type="button"
        className={`status${syncError ? ' err' : ''}`}
        onClick={(e) => { e.stopPropagation(); setShowJson((v) => !v); }}
        title="Show the Commerce + AEM data behind this screen"
      >
        <i />
        {syncError ? 'Offline · showing last menu' : `AEM EDS + Adobe Commerce · ${a2ui ? 'A2UI' : 'GraphQL'} · ${tier} · synced ${ago ?? '–'}s ago`}
      </button>

      {showJson && menu && (
        <PayloadDrawer menu={menu} item={current} tier={tier} a2ui={a2ui ? { log: a2log, screens: shownScreens } : undefined} onClose={() => setShowJson(false)} />
      )}
      {barista && s.view === 'menu' && (
        <Barista items={s.items} tier={tier} site={site} onAction={onA2uiAction} onMessages={onA2uiMessages} onClose={() => setBarista(false)} />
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
