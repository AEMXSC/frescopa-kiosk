'use client';

/* eslint-disable @next/next/no-img-element -- images come resized from EDS media / AEM Assets */
/**
 * The kiosk's A2UI components as plain React views: what each catalog component draws, given its
 * resolved properties. catalog.tsx registers them with the A2UI renderer; StaticScreen draws them
 * on the server from the same messages, so the HTML carries the words before the renderer runs.
 *
 * SC Studio markup: the screen is its kiosk-screen record (select it to edit the layout); a
 * product is its story record, with the fields AEM owns editable in place (sc-studio.ts).
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { Card } from '@/lib/a2ui';
import { fieldAttrs } from '@/lib/sc-studio';

const SLIDE_MS = 5000;

const owner = (c: Card) => ({ storyPath: c.path, storySchema: c.schema, source: c.source });
const recordOf = (c: Card) => (c.path ? { 'data-content-path': c.path } : {});

export function ScreenView({ screenPath, children }: { screenPath: string; children: ReactNode }) {
  return <div className="a2-screen" data-content-path={screenPath} data-a2ui-surface="">{children}</div>;
}

export function HeroView({
  heading, text, button, tone, items, onTap,
}: {
  heading?: string; text?: string; button?: string; tone?: string; items: Card[]; onTap?: () => void;
}) {
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    if (items.length < 2) return undefined;
    const id = setInterval(() => setSlide((n) => n + 1), SLIDE_MS);
    return () => clearInterval(id);
  }, [items.length]);
  const card = items.length ? items[slide % items.length] : null;
  return (
    <section className={`a2-hero tone-${tone || 'dark'}`} onClick={onTap} {...(card ? recordOf(card) : {})}>
      {card?.image && <img key={card.id} className="a2-hero-bg" src={card.image} alt={card.alt} {...fieldAttrs(owner(card), 'image')} />}
      <div className="a2-hero-shade" />
      <div className="a2-hero-copy">
        {heading && <p className="eyebrow">{heading}</p>}
        {card && <h1 {...fieldAttrs(owner(card), 'name')}>{card.name}</h1>}
        {card && <p className="a2-hero-notes" {...fieldAttrs(owner(card), 'subtitle')}>{card.notes || card.subtitle}</p>}
        {text && <p className="a2-hero-text">{text}</p>}
        {card && <p className="a2-hero-price">{card.price}</p>}
      </div>
      {button && <button type="button" className="a2-hero-cta">{button}</button>}
    </section>
  );
}

export function BannerView({
  heading, text, button, tone,
}: { heading?: string; text?: string; button?: string; tone?: string }) {
  return (
    <section className={`a2-banner tone-${tone || 'light'}`}>
      {heading && <h2>{heading}</h2>}
      {text && <p>{text}</p>}
      {button && <span className="a2-banner-button">{button}</span>}
    </section>
  );
}

export function RailView({ heading, text, children }: { heading?: string; text?: string; children: ReactNode }) {
  return (
    <section className="a2-rail">
      {(heading || text) && (
        <header>
          {heading && <h2>{heading}</h2>}
          {text && <p>{text}</p>}
        </header>
      )}
      <div className="a2-rail-items">{children}</div>
    </section>
  );
}

export function CardView({ card, onOpen }: { card: Card; onOpen?: () => void }) {
  return (
    <button type="button" className={`tile a2-card${card.soldOut ? ' soldout' : ''}`} onClick={onOpen} {...recordOf(card)}>
      {card.image
        ? <img className="tile-img" src={card.image} alt={card.alt} draggable={false} {...fieldAttrs(owner(card), 'image')} />
        : <div className="tile-img ph"><span>{card.subtitle}</span></div>}
      {card.badge && <span className={`badge${card.soldOut || card.badge === 'Low stock' ? ' out' : ''}${card.badge === 'Low stock' ? ' low' : ''}`}>{card.badge}</span>}
      <span className="tile-origin" {...fieldAttrs(owner(card), 'subtitle')}>{card.subtitle}</span>
      <span className="tile-name" {...fieldAttrs(owner(card), 'name')}>{card.name}</span>
      <span className="tile-price">{card.price}</span>
    </button>
  );
}
