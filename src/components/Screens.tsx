'use client';

/* eslint-disable @next/next/no-img-element -- images come resized from EDS media / AEM Assets */
import type { Dispatch, ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { MenuItem } from '@/lib/types';
import { MAX_QTY } from '@/lib/cart-input';
import {
  basketCount, basketTotal, filtersFor, findItem, imageSrc, money, type Action, type KioskState,
} from '@/lib/kiosk-state';
import { fieldAttrs, recordAttrs } from '@/lib/sc-studio';

interface Props { s: KioskState; dispatch: Dispatch<Action> }

function Logo({ dark = false }: { dark?: boolean }) {
  return <img className="logo" src={dark ? '/logo-light.svg' : '/logo.svg'} alt="Fréscopa" />;
}

function ItemImage({ item, className, width }: { item: MenuItem; className: string; width: number }) {
  if (item.image) {
    return <img className={className} src={imageSrc(item.image, width)} alt={item.imageAlt} draggable={false} {...fieldAttrs(item, 'image')} />;
  }
  return (
    <div className={`${className} ph cat-${item.category.toLowerCase()}`}>
      <span>{item.category}</span>
    </div>
  );
}

/** Availability from Adobe Commerce (inStock + lowStock; no quantities exposed). */
function StockLine({ item }: { item: MenuItem }) {
  if (item.source === 'aem') {
    return <p className="stock new"><i />New roast · available at this café</p>;
  }
  if (!item.inStock) return <p className="stock out"><i />Sold out · live from Adobe Commerce</p>;
  if (item.lowStock) return <p className="stock low"><i />Low stock · order soon · live from Adobe Commerce</p>;
  return <p className="stock in"><i />In stock · live from Adobe Commerce</p>;
}

function Bar({ title, dispatch }: { title: string; dispatch: Dispatch<Action> }) {
  return (
    <header className="bar">
      <Logo />
      <h2 className="bar-title">{title}</h2>
      <button type="button" className="ghost" onClick={() => dispatch({ type: 'reset' })}>Start over</button>
    </header>
  );
}

function Stepper({
  qty, onChange, small = false, disabled = false,
}: { qty: number; onChange: (n: number) => void; small?: boolean; disabled?: boolean }) {
  return (
    <div className={`stepper${small ? ' small' : ''}`}>
      <button type="button" aria-label="Fewer" disabled={disabled} onClick={() => onChange(qty - 1)}>−</button>
      <span>{qty}</span>
      <button type="button" aria-label="More" disabled={disabled || qty >= MAX_QTY} onClick={() => onChange(qty + 1)}>+</button>
    </div>
  );
}

export function Attract({ s, dispatch, slide }: Props & { slide: number }) {
  const withImages = s.items.filter((i) => i.image && i.inStock);
  const featured = withImages.filter((i) => i.featured);
  const slides = featured.length ? featured : withImages;
  const item = slides.length ? slides[slide % slides.length] : null;
  return (
    <section className="view attract" onClick={() => dispatch({ type: 'go', view: 'menu' })} {...(item ? recordAttrs(item) : {})}>
      {item && <img key={item.id} className="attract-bg" src={imageSrc(item.image, 1200)} alt="" />}
      <div className="attract-shade" />
      <header className="attract-top"><Logo dark /></header>
      {item && (
        <div className="attract-copy">
          <p className="eyebrow">{item.featured ? 'Most loved' : item.category}</p>
          <h1 {...fieldAttrs(item, 'name')}>{item.name}</h1>
          <p className="attract-notes">{item.notes.length ? item.notes.join(' · ') : money(item.price, item.currency)}</p>
        </div>
      )}
      <button type="button" className="attract-cta">Touch to order</button>
    </section>
  );
}

export function MenuScreen({ s, dispatch }: Props) {
  const list = s.filter === 'All' ? s.items : s.items.filter((i) => i.category === s.filter);
  return (
    <section className="view menu">
      <Bar title="What can we get you?" dispatch={dispatch} />
      <nav className="chips" aria-label="Category">
        {filtersFor(s.items).map((f) => (
          <button
            key={f}
            type="button"
            className={`chip${s.filter === f ? ' on' : ''}`}
            aria-pressed={s.filter === f}
            onClick={() => dispatch({ type: 'filter', filter: f })}
          >
            {f}
          </button>
        ))}
      </nav>
      <div className="grid">
        {list.map((i) => (
          <button
            key={i.id}
            type="button"
            className={`tile${s.flash.includes(i.id) ? ' flash' : ''}${i.inStock ? '' : ' soldout'}`}
            onClick={() => dispatch({ type: 'open', id: i.id })}
            {...recordAttrs(i)}
          >
            <ItemImage item={i} className="tile-img" width={600} />
            {i.featured && <span className="badge">Most loved</span>}
            {!i.inStock && <span className="badge out">Sold out</span>}
            {i.inStock && i.lowStock && <span className="badge out low">Low stock</span>}
            <span className="tile-origin" {...fieldAttrs(i, 'subtitle')}>{i.subtitle || i.category}</span>
            <span className="tile-name" {...fieldAttrs(i, 'name')}>{i.name}</span>
            <span className="tile-price">
              {i.options.length ? 'from ' : ''}
              {money(i.price, i.currency)}
            </span>
          </button>
        ))}
      </div>
      {!list.length && <p className="empty">Nothing here right now.</p>}
      <CartBar s={s} dispatch={dispatch} />
    </section>
  );
}

function CartBar({ s, dispatch }: Props) {
  const count = basketCount(s);
  if (!count) return null;
  return (
    <button type="button" className="cart-bar" onClick={() => dispatch({ type: 'go', view: 'cart' })}>
      <span className="cart-count">{count}</span>
      <span>Review order</span>
      <span className="cart-total">{money(basketTotal(s), s.cart?.currency)}</span>
    </button>
  );
}

/** The attract loop with its screen from A2UI (?ui=a2ui): a touch anywhere starts an order. */
export function A2uiAttract({ dispatch, children }: { dispatch: Dispatch<Action>; children: ReactNode }) {
  return (
    <section className="view attract a2" onClick={() => dispatch({ type: 'go', view: 'menu' })}>
      <header className="attract-top a2-top"><Logo dark /></header>
      {children}
    </section>
  );
}

/** The menu with its screen from A2UI (?ui=a2ui); the bar and the basket stay the kiosk's own. */
export function A2uiMenu({
  s, dispatch, children, onBarista,
}: Props & { children: ReactNode; onBarista?: () => void }) {
  return (
    <section className="view menu a2">
      <Bar title="What can we get you?" dispatch={dispatch} />
      <div className="a2-scroll">{children}</div>
      {onBarista && <button type="button" className="barista-open" onClick={onBarista}>Ask the barista</button>}
      <CartBar s={s} dispatch={dispatch} />
    </section>
  );
}

export function ProductScreen({ s, dispatch, onAdd }: Props & { onAdd: () => void }) {
  const item = findItem(s, s.current);
  if (!item) return <MenuScreen s={s} dispatch={dispatch} />;
  const { qty, option } = s.draft;
  return (
    <section className="view product" {...recordAttrs(item)}>
      <Bar title="" dispatch={dispatch} />
      <button type="button" className="back" onClick={() => dispatch({ type: 'go', view: 'menu' })}>← Back to menu</button>
      <ItemImage item={item} className="hero-img" width={1200} />
      <div className={`product-body${s.flash.includes(item.id) ? ' flash' : ''}`}>
        <p className="eyebrow" {...fieldAttrs(item, 'subtitle')}>{item.subtitle || item.category}</p>
        <h1 {...fieldAttrs(item, 'name')}>{item.name}</h1>
        {item.notes.length > 0 && <ul className="notes">{item.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {item.description && <p className="desc" {...fieldAttrs(item, 'description')}>{item.description}</p>}
        {item.options.map((o) => (
          <div key={o.id}>
            <p className="label">{o.title}</p>
            <div className="segmented" role="group" aria-label={o.title}>
              {o.values.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={option === v.id ? 'on' : ''}
                  aria-pressed={option === v.id}
                  onClick={() => dispatch({ type: 'draft', patch: { option: v.id } })}
                >
                  {v.title}
                </button>
              ))}
            </div>
          </div>
        ))}
        <StockLine item={item} />
        <div className="buy">
          <Stepper
            qty={qty}
            disabled={!item.inStock}
            onChange={(n) => dispatch({ type: 'draft', patch: { qty: Math.min(MAX_QTY, Math.max(1, n)) } })}
          />
          <button type="button" className="primary" disabled={!item.inStock || s.busy} onClick={onAdd}>
            {item.inStock ? `${s.busy ? 'Adding…' : 'Add to order'} · ${money(item.price * qty, item.currency)}` : 'Sold out'}
          </button>
        </div>
        <p className="fine">
          {item.source === 'aem'
            ? 'New roast · story and price from AEM (not in Adobe Commerce yet)'
            : `SKU ${item.sku} · price and stock live from Adobe Commerce`}
        </p>
      </div>
    </section>
  );
}

export function CartScreen({
  s, dispatch, onCheckout, onQty,
}: Props & { onCheckout: () => void; onQty: (uid: string, qty: number) => void }) {
  const lines = s.cart?.lines ?? [];
  return (
    <section className="view cart">
      <Bar title="Your order" dispatch={dispatch} />
      <ul className="lines">
        {lines.map((l) => {
          const item = s.items.find((i) => i.sku === l.sku);
          return (
            <li key={l.uid} className="line">
              {item ? <ItemImage item={item} className="line-img" width={300} /> : <div className="line-img ph" />}
              <div className="line-info">
                <strong>{l.name}</strong>
                <span>{l.options || item?.subtitle || l.sku}</span>
              </div>
              <Stepper small qty={l.qty} disabled={s.busy} onChange={(n) => onQty(l.uid, n)} />
              <span className="line-total">{money(l.rowTotal, s.cart?.currency)}</span>
            </li>
          );
        })}
        {s.localLines.map((l) => {
          const item = s.items.find((i) => i.id === l.key);
          return (
            <li key={l.key} className="line">
              {item ? <ItemImage item={item} className="line-img" width={300} /> : <div className="line-img ph" />}
              <div className="line-info">
                <strong>{l.name}</strong>
                <span>{item?.subtitle || 'Roasted this week'}</span>
              </div>
              <Stepper
                small
                qty={l.qty}
                disabled={s.busy}
                onChange={(n) => dispatch({ type: 'localQty', key: l.key, qty: n })}
              />
              <span className="line-total">{money(l.price * l.qty)}</span>
            </li>
          );
        })}
      </ul>
      {!lines.length && !s.localLines.length && <p className="empty">Your order is empty.</p>}
      <div className="totals">
        <span>Total</span>
        <strong>{money(basketTotal(s), s.cart?.currency)}</strong>
      </div>
      <div className="actions">
        <button type="button" className="ghost big" onClick={() => dispatch({ type: 'go', view: 'menu' })}>Add more</button>
        <button
          type="button"
          className="primary big"
          disabled={basketCount(s) === 0 || s.busy}
          onClick={onCheckout}
        >
          Checkout
        </button>
      </div>
    </section>
  );
}

export function PayScreen({ s, dispatch, payUrl }: Props & { payUrl: string }) {
  return (
    <section className="view pay">
      <Bar title="Pay" dispatch={dispatch} />
      <h1>{money(basketTotal(s), s.cart?.currency)}</h1>
      <p className="lead">Scan to pay on your phone</p>
      <div className="qr"><QRCodeSVG value={payUrl} size={360} fgColor="#2b2118" /></div>
      <p className="fine">Your Adobe Commerce cart follows you. Apple Pay, Google Pay or the Fréscopa app.</p>
      <div className="actions">
        <button type="button" className="ghost big" onClick={() => dispatch({ type: 'finish', paidAtCounter: true })}>
          Pay at the counter
        </button>
        <button type="button" className="primary big" onClick={() => dispatch({ type: 'finish', paidAtCounter: false })}>
          I’ve paid
        </button>
      </div>
    </section>
  );
}

export function DoneScreen({ s, dispatch }: Props) {
  return (
    <section className="view done" onClick={() => dispatch({ type: 'reset' })}>
      <Logo dark />
      <p className="eyebrow">{s.paidAtCounter ? 'Pay at the counter' : 'Paid · thank you'}</p>
      <p className="order-no">{s.orderNo}</p>
      <p className="lead">We’ll call your number when your order is ready.</p>
    </section>
  );
}

export function IdleOverlay({ seconds, onStay }: { seconds: number; onStay: () => void }) {
  return (
    <div className="idle" role="alertdialog" aria-label="Still ordering?">
      <div className="idle-card">
        <h2>Still ordering?</h2>
        <p>Starting over in {seconds}s</p>
        <button type="button" className="primary big" onClick={onStay}>Yes, keep my order</button>
      </div>
    </div>
  );
}
