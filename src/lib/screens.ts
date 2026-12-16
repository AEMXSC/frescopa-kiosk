/**
 * The kiosk's screen layouts (server-side only): kiosk-screen records at /kiosk/<screen> in AEM
 * structured content, read from da-sc like the stories (aem.ts). A screen without a record, or
 * one AEM can't serve right now, falls back to the built-in layout, so the kiosk always draws.
 */
import 'server-only';

import { defaultScreen, parseScreen, SCREEN_ROOT, SCREENS, type ScreenName, type ScreenRecord } from './a2ui';
import { DEFAULT_SITE, type Site } from './site';
import type { Tier } from './types';

const DA_SC = process.env.AEM_DA_SC ?? 'https://da-sc.adobeaem.workers.dev';
const TIMEOUT_MS = 8000;

export type Screens = Record<ScreenName, ScreenRecord & { fromAem: boolean }>;

async function getScreen(tier: Tier, name: ScreenName, { org, site }: Site) {
  const path = `${SCREEN_ROOT}/${name}`;
  try {
    const resp = await fetch(`${DA_SC}/${tier}/${org}/${site}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (resp.ok) {
      const record = await resp.json() as { metadata?: { schemaName?: string }; data?: unknown };
      const screen = record.metadata?.schemaName === 'kiosk-screen' ? parseScreen(path, record.data) : null;
      if (screen) return { ...screen, fromAem: true };
    } else if (resp.status !== 404) {
      console.warn(`screens: ${path} returned ${resp.status}, using the built-in layout`);
    }
  } catch (error) {
    console.warn(`screens: ${path} unavailable, using the built-in layout`, error);
  }
  return { ...defaultScreen(name), fromAem: false };
}

export async function getScreens(tier: Tier, site: Site = DEFAULT_SITE): Promise<Screens> {
  const list = await Promise.all(SCREENS.map((name) => getScreen(tier, name, site)));
  return Object.fromEntries(SCREENS.map((name, i) => [name, list[i]])) as Screens;
}
