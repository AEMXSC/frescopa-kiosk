'use client';

/* eslint-disable @next/next/no-img-element -- images are already resized by the EDS media service */
import type { Dispatch } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { Product } from '@/lib/types';
import {
  GRINDS, LEVELS, MAX_QTY, cartCount, cartTotal, findProduct, imageSrc, money,
  type Action, type KioskState,
} from '@/lib/kiosk-state';

interface Props { s: KioskState; dispatch: Dispatch<Action> }

function Logo({ dark = false }: { dark?: boolean }) {
  return <img className="logo" src={dark ? '/logo-light.svg' : '/logo.svg'} alt="Fréscopa" />;
}

function ProductImage({ p, className, width }: { p: Product; className: string; width: number }) {
  if (p.image) {
    return <img className={className} src={imageSrc(p.image, width)} alt={p.imageAlt} draggable={false} />;
  }
  return (
    <div className={`${className} ph roast-${p.roastLevel.toLowerCase()}`}>
      <span>{p.roastLevel} roast</span>
    </div>
  );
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

function Stepper({ qty, onChange, small = false }: { qty: number; onChange: (n: number) => void; small?: boolean }) {
  return (
    <div className={`stepper${small ? ' small' : ''}`}>
      <button type="button" aria-label="Fewer" onClick={() => onChange(qty - 1)}>−</button>
      <span>{qty}</span>
      <button type="button" aria-label="More" onClick={() => onChange(qty + 1)}>+</button>
    </div>
  );
}

export function Attract({ s, dispatch, slide }: Props & { slide: number }) {
  const withImages = s.products.filter((p) => p.image);
  const featured = withImages.filter((p) => p.featured);
  const slides = featured.length ? featured : withImages;
  const p = slides.length ? slides[slide % slides.length] : null;
  return (
    <section className="view attract" onClick={() => dispatch({ type: 'go', view: 'menu' })}>
      {p && <img key={p.id} className="attract-bg" src={imageSrc(p.image, 1200)} alt="" />}
      <div className="attract-shade" />
      <header className="attract-top"><Logo dark /></header>
      {p && (
        <div className="attract-copy">
          <p className="eyebrow">{p.featured ? 'Most loved' : p.origin}</p>
          <h1>{p.name}</h1>
          <p className="attract-notes">{p.notes.join(' · ')}</p>
        </div>
      )}
      <button type="button" className="attract-cta">Touch to order</button>
    </section>
  );
}

export function MenuScreen({ s, dispatch }: Props) {
  const list = s.filter === 'All' ? s.products : s.products.filter((p) => p.roastLevel === s.filter);
  const count = cartCount(s);
  return (
    <section className="view menu">
      <Bar title="Choose your roast" dispatch={dispatch} />
      <nav className="chips" aria-label="Roast level">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            className={`chip${s.filter === l ? ' on' : ''}`}
            aria-pressed={s.filter === l}
            onClick={() => dispatch({ type: 'filter', level: l })}
          >
            {l}
          </button>
        ))}
      </nav>
      <div className="grid">
        {list.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`tile${s.flash.includes(p.id) ? ' flash' : ''}`}
            onClick={() => dispatch({ type: 'open', id: p.id })}
          >
            <ProductImage p={p} className="tile-img" width={600} />
            {p.featured && <span className="badge">Most loved</span>}
            <span className="tile-origin">{p.origin}</span>
            <span className="tile-name">{p.name}</span>
            <span className="tile-price">{money(p.price)}</span>
          </button>
        ))}
      </div>
      {!list.length && <p className="empty">Nothing here right now. Try another roast level.</p>}
      {count > 0 && (
        <button type="button" className="cart-bar" onClick={() => dispatch({ type: 'go', view: 'cart' })}>
          <span className="cart-count">{count}</span>
          <span>Review order</span>
          <span className="cart-total">{money(cartTotal(s))}</span>
        </button>
      )}
    </section>
  );
}

export function ProductScreen({ s, dispatch }: Props) {
  const p = findProduct(s, s.current);
  if (!p) return <MenuScreen s={s} dispatch={dispatch} />;
  const { grind, qty } = s.draft;
  return (
    <section className="view product">
      <Bar title="" dispatch={dispatch} />
      <button type="button" className="back" onClick={() => dispatch({ type: 'go', view: 'menu' })}>← All roasts</button>
      <ProductImage p={p} className="hero-img" width={1200} />
      <div className={`product-body${s.flash.includes(p.id) ? ' flash' : ''}`}>
        <p className="eyebrow">{p.origin} · {p.roastLevel} roast</p>
        <h1>{p.name}</h1>
        <ul className="notes">{p.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        <p className="desc">{p.description}</p>
        <p className="label">Grind</p>
        <div className="segmented" role="group" aria-label="Grind">
          {GRINDS.map((g) => (
            <button
              key={g}
              type="button"
              className={grind === g ? 'on' : ''}
              aria-pressed={grind === g}
              onClick={() => dispatch({ type: 'draft', patch: { grind: g } })}
            >
              {g}
            </button>
          ))}
        </div>
        <div className="buy">
          <Stepper
            qty={qty}
            onChange={(n) => dispatch({ type: 'draft', patch: { qty: Math.min(MAX_QTY, Math.max(1, n)) } })}
          />
          <button type="button" className="primary" onClick={() => dispatch({ type: 'add' })}>
            Add to order · {money(p.price * qty)}
          </button>
        </div>
        <p className="fine">{p.bagSize || '250g'} bag, roasted this week</p>
      </div>
    </section>
  );
}

export function CartScreen({ s, dispatch, onCheckout }: Props & { onCheckout: () => void }) {
  const lines = s.cart.flatMap((l) => {
    const p = findProduct(s, l.id);
    return p ? [{ ...l, p }] : [];
  });
  return (
    <section className="view cart">
      <Bar title="Your order" dispatch={dispatch} />
      <ul className="lines">
        {lines.map((l) => (
          <li key={l.key} className={`line${s.flash.includes(l.id) ? ' flash' : ''}`}>
            <ProductImage p={l.p} className="line-img" width={300} />
            <div className="line-info">
              <strong>{l.p.name}</strong>
              <span>{l.grind} · {money(l.p.price)}</span>
            </div>
            <Stepper small qty={l.qty} onChange={(n) => dispatch({ type: 'qty', key: l.key, qty: n })} />
            <span className="line-total">{money(l.p.price * l.qty)}</span>
          </li>
        ))}
      </ul>
      {!lines.length && <p className="empty">Your order is empty.</p>}
      <div className="totals"><span>Total</span><strong>{money(cartTotal(s))}</strong></div>
      <div className="actions">
        <button type="button" className="ghost big" onClick={() => dispatch({ type: 'go', view: 'menu' })}>Add more</button>
        <button type="button" className="primary big" disabled={!lines.length} onClick={onCheckout}>Checkout</button>
      </div>
    </section>
  );
}

export function PayScreen({ s, dispatch, payUrl }: Props & { payUrl: string }) {
  return (
    <section className="view pay">
      <Bar title="Pay" dispatch={dispatch} />
      <h1>{money(cartTotal(s))}</h1>
      <p className="lead">Scan to pay on your phone</p>
      <div className="qr"><QRCodeSVG value={payUrl} size={360} fgColor="#2b2118" /></div>
      <p className="fine">Apple Pay, Google Pay or your Fréscopa app. Your order follows you.</p>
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
      <p className="lead">We’ll call your number when your coffee is bagged and ready.</p>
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
