'use client';

/**
 * The kiosk's A2UI catalog (catalog id CATALOG_ID in lib/a2ui.ts): the components a screen may use,
 * each with its properties (Zod) and its React view. AEM chooses and orders them; it never
 * redefines them. A native kiosk app would ship the same names and properties in its own toolkit.
 */
import { z } from 'zod';
import { Catalog } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { createComponentImplementation } from '@a2ui/react';
import { CATALOG_ID, type Card } from '@/lib/a2ui';
import {
  BannerView, CardView, HeroView, RailView, ScreenView,
} from './views';

const S = CommonSchemas.DynamicString.optional();

type ChildRef = string | { id: string; basePath: string };
const children = (refs: unknown, build: (id: string, basePath?: string) => React.ReactNode) => (
  (Array.isArray(refs) ? refs : []) as ChildRef[]
).map((ref) => (typeof ref === 'string' ? build(ref) : build(ref.id, ref.basePath)));

const Screen = createComponentImplementation({
  name: 'Screen',
  schema: z.object({ screenPath: z.string().optional(), children: CommonSchemas.ChildList }),
}, ({ props, buildChild }) => (
  <ScreenView screenPath={props.screenPath ?? ''}>{children(props.children, buildChild)}</ScreenView>
));

const Hero = createComponentImplementation({
  name: 'Hero',
  schema: z.object({
    screenPath: z.string().optional(), heading: S, text: S, button: S, tone: S,
    items: CommonSchemas.DynamicValue.optional(), onTap: CommonSchemas.Action.optional(),
  }),
}, ({ props }) => (
  <HeroView
    heading={props.heading}
    text={props.text}
    button={props.button}
    tone={props.tone}
    items={Array.isArray(props.items) ? props.items as Card[] : []}
    onTap={() => { props.onTap?.(); }}
  />
));

const Banner = createComponentImplementation({
  name: 'Banner',
  schema: z.object({ screenPath: z.string().optional(), heading: S, text: S, button: S, tone: S }),
}, ({ props }) => <BannerView heading={props.heading} text={props.text} button={props.button} tone={props.tone} />);

const ProductRail = createComponentImplementation({
  name: 'ProductRail',
  schema: z.object({
    screenPath: z.string().optional(), heading: S, text: S, tone: S, children: CommonSchemas.ChildList,
  }),
}, ({ props, buildChild }) => (
  <RailView heading={props.heading} text={props.text}>{children(props.children, buildChild)}</RailView>
));

const ProductCard = createComponentImplementation({
  name: 'ProductCard',
  schema: z.object({
    name: S, subtitle: S, price: S, image: S, alt: S, badge: S, path: S, schema: S, source: S,
    soldOut: CommonSchemas.DynamicBoolean.optional(), onOpen: CommonSchemas.Action.optional(),
  }),
}, ({ props }) => {
  const card: Card = {
    id: '',
    name: props.name ?? '',
    subtitle: props.subtitle ?? '',
    notes: '',
    price: props.price ?? '',
    image: props.image ?? '',
    alt: props.alt ?? '',
    badge: props.badge ?? '',
    soldOut: props.soldOut === true,
    path: props.path ?? '',
    schema: props.schema ?? '',
    source: props.source === 'aem' ? 'aem' : 'commerce',
  };
  return <CardView card={card} onOpen={() => { props.onOpen?.(); }} />;
});

export const kioskCatalog = new Catalog(CATALOG_ID, '1.0', [Screen, Hero, Banner, ProductRail, ProductCard], []);
