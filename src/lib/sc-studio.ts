/**
 * SC Studio markup (pure, unit-tested): which AEM record a part of the screen shows, and which
 * of its fields, as Universal Editor's attributes. SC Studio's visual editor reads them through
 * bridge.js (loaded in layout.tsx): click to select the record, type to edit it in place.
 *
 * Only what AEM owns is marked (see merge.ts): Commerce owns the name and price of the products
 * it sells, so those stay unmarked; an AEM-only roast's name is AEM's and is editable.
 */
import type { MenuItem } from './types';

export type Part = 'name' | 'subtitle' | 'description' | 'image';

interface Field { prop: string; label: string; type: 'text' | 'media' }

/** The record field behind each part of the screen, per model (toStory in aem.ts). */
const FIELDS: Record<string, Partial<Record<Part, Field>>> = {
  roast: {
    name: { prop: 'name', label: 'Name', type: 'text' },
    subtitle: { prop: 'origin', label: 'Origin', type: 'text' },
    description: { prop: 'description', label: 'Description', type: 'text' },
    image: { prop: 'image', label: 'Image', type: 'media' },
  },
  'product-story': {
    subtitle: { prop: 'headline', label: 'Headline', type: 'text' },
    description: { prop: 'story', label: 'Story', type: 'text' },
    image: { prop: 'image', label: 'Image', type: 'media' },
  },
};

/** On the element that shows one record; nothing for products without an AEM story. */
export function recordAttrs(item: MenuItem): Record<string, string> {
  return item.storyPath ? { 'data-content-path': item.storyPath } : {};
}

/** On the element that shows one field of that record; nothing when AEM doesn't own it. */
export function fieldAttrs(
  item: Pick<MenuItem, 'storyPath' | 'storySchema' | 'source'>, part: Part,
): Record<string, string> {
  if (!item.storyPath) return {};
  if (part === 'name' && item.source !== 'aem') return {};
  const field = FIELDS[item.storySchema]?.[part];
  if (!field) return {};
  return { 'data-aue-prop': field.prop, 'data-aue-type': field.type, 'data-aue-label': field.label };
}

/**
 * SC Studio's origins (as bridge.js checks them): AEMXSC/sc-studio, or adobe-rnd/aem-apps where it
 * is moving (PR #102). The da.live form editor, whose Preview and Split views send the same drafts.
 * And localhost when the kiosk runs locally too.
 */
const STUDIO = /^https:\/\/[a-z0-9-]+--(sc-studio--aemxsc|aem-apps--adobe-rnd)\.(preview\.da\.live|aem\.(page|live))$/;
const DA = 'https://da.live';
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
export const isStudioOrigin = (origin: string, self: string) => origin === DA || STUDIO.test(origin)
  || (LOCAL.test(self) && LOCAL.test(origin));

/**
 * A record draft from SC Editor's channel preview (Frescopa Studio's message:
 * { type: 'structured-content', path, data }), or null for any other message.
 */
export function studioDraft(message: unknown): { path: string; data: Record<string, unknown> } | null {
  const m = message as { type?: unknown; path?: unknown; data?: unknown } | null;
  if (m?.type !== 'structured-content' || typeof m.path !== 'string' || !m.path.startsWith('/')) return null;
  if (!m.data || typeof m.data !== 'object' || Array.isArray(m.data)) return null;
  return { path: m.path, data: m.data as Record<string, unknown> };
}
