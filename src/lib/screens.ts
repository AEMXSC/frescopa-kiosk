/**
 * The kiosk's screen layouts (server-side only): kiosk-screen records at /kiosk/<screen> in AEM
 * structured content, read like the stories (record.ts). A screen without a record, or
 * one AEM can't serve right now, falls back to the built-in layout, so the kiosk always draws.
 */
import 'server-only';

import { defaultScreen, parseScreen, SCREEN_ROOT, SCREENS, type ScreenName, type ScreenRecord } from './a2ui';
import { NotFound, readRecord } from './record';
import { DEFAULT_SITE, type Site } from './site';
import type { Tier } from './types';

export type Screens = Record<ScreenName, ScreenRecord & { fromAem: boolean }>;

async function getScreen(tier: Tier, name: ScreenName, site: Site) {
  const path = `${SCREEN_ROOT}/${name}`;
  try {
    const record = await readRecord(site, tier, path);
    const screen = record.metadata?.schemaName === 'kiosk-screen' ? parseScreen(path, record.data) : null;
    if (screen) return { ...screen, fromAem: true };
  } catch (error) {
    if (!(error instanceof NotFound)) console.warn(`screens: ${path} unavailable, using the built-in layout`, error);
  }
  return { ...defaultScreen(name), fromAem: false };
}

export async function getScreens(tier: Tier, site: Site = DEFAULT_SITE): Promise<Screens> {
  const list = await Promise.all(SCREENS.map((name) => getScreen(tier, name, site)));
  return Object.fromEntries(SCREENS.map((name, i) => [name, list[i]])) as Screens;
}
