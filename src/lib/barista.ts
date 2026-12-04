/**
 * "Ask the barista" (pure, unit-tested): an agent arranges a screen, AEM supplies every word.
 *
 * The agent (Claude, in /api/barista) is shown the products that have an AEM story and may only
 * answer by calling compose_screen with their ids: one pick and up to three alternatives. It
 * writes no copy. The screen it gets back is an ordinary kiosk-screen (a hero and a rail), so the
 * kiosk draws it as A2UI like any authored screen, with the words and pictures of the records.
 */
import { findByRef, type ScreenRecord } from './a2ui.ts';
import type { MenuItem } from './types';

export const BARISTA_PATH = '/kiosk/barista';
export const MAX_ALTERNATIVES = 3;
export const PRESETS = [
  'Something strong and bold',
  'Smooth, not too bitter',
  'Bright and fruity',
  'No caffeine tonight',
  'A machine for home',
  'A gift for a coffee lover',
];

/** What the agent may choose from: products in stock with an AEM story (governed words). */
export function candidates(items: MenuItem[]): MenuItem[] {
  return items.filter((i) => i.storyPath && i.inStock);
}

/** The list the agent reads: ids and the records' own words, nothing else. */
export function catalogFor(items: MenuItem[]): string {
  return JSON.stringify(candidates(items).map((i) => ({
    id: i.id, name: i.name, category: i.category, origin: i.subtitle, notes: i.notes, description: i.description.slice(0, 240),
  })));
}

/** The one tool the agent must call: only these ids are valid answers. */
export function composeTool(items: MenuItem[]) {
  const ids = candidates(items).map((i) => i.id);
  return {
    name: 'compose_screen',
    description: 'Show the shopper one product as the main pick and up to three alternatives, chosen only from the listed products by id.',
    input_schema: {
      type: 'object',
      properties: {
        pick: { type: 'string', enum: ids, description: 'The best match for the request.' },
        alternatives: { type: 'array', items: { type: 'string', enum: ids }, maxItems: MAX_ALTERNATIVES, description: 'Other good matches, best first.' },
      },
      required: ['pick'],
    },
  };
}

export const SYSTEM = 'You are the barista at a Fréscopa café kiosk. Recommend products only from the list you are given, by calling compose_screen with their ids. Match the shopper\'s request to the products\' notes, origin and description. Never invent products; if nothing fits well, pick the closest.';

/**
 * The agent's answer as a screen. Ids it may not use are dropped; with no valid pick there is no
 * screen. The only words that aren't from a record are the shopper's own request.
 */
export function screenFor(answer: unknown, items: MenuItem[], request: string): ScreenRecord | null {
  const a = (answer ?? {}) as { pick?: unknown; alternatives?: unknown };
  const allowed = new Set(candidates(items).map((i) => i.id));
  const pick = typeof a.pick === 'string' && allowed.has(a.pick) ? a.pick : '';
  if (!pick) return null;
  const alternatives = [...new Set((Array.isArray(a.alternatives) ? a.alternatives : [])
    .filter((id): id is string => typeof id === 'string' && allowed.has(id) && id !== pick))]
    .slice(0, MAX_ALTERNATIVES);
  const base = { text: '', button: '', product: '', products: [], category: 'All' as const, count: MAX_ALTERNATIVES, tone: 'dark' as const };
  return {
    path: BARISTA_PATH,
    title: 'Barista',
    sections: [
      { ...base, type: 'banner', heading: 'Our barista\'s pick', text: `You asked: “${request}”`, tone: 'light' },
      { ...base, type: 'hero', heading: 'For you', product: findByRef(items, pick)?.storyPath || pick, button: 'See it' },
      ...(alternatives.length ? [{ ...base, type: 'rail' as const, heading: 'Also try', products: alternatives }] : []),
    ],
  };
}

/** A request from the kiosk: a preset or a short typed line. */
export function cleanRequest(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
}
