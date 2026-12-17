import type { Metadata } from 'next';
import Kiosk from '@/components/Kiosk';
import { getMenu } from '@/lib/menu';
import { getScreens, type Screens } from '@/lib/screens';
import { DEFAULT_SITE, splitProduct, withIndex } from '@/lib/site';
import type { Menu, Tier } from '@/lib/types';

export const dynamic = 'force-dynamic';

type Search = Promise<Record<string, string | string[] | undefined>>;

// ?product= accepts a Commerce SKU (CSM6001) or an AEM story path (/roasts/x), optionally after
// the site it lives in (/aemxsc/frescopa26/roasts/x): the kiosk then reads that site.
function deepLink(params: Awaited<Search>) {
  const ref = typeof params.product === 'string' && /^\/?[A-Za-z0-9/-]{2,160}$/.test(params.product)
    ? params.product : undefined;
  return ref ? splitProduct(ref) : { site: DEFAULT_SITE, product: undefined };
}

// the site the records come from, for SC Studio's bridge
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { site } = deepLink(await searchParams);
  return { other: { 'sc:site': `${site.org}/${site.site}` } };
}

export default async function Page({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const tier: Tier = params.tier === 'preview' ? 'preview' : 'live';
  const poll = Math.max(5, Number(params.poll) || 15);
  const { site: linked, product } = deepLink(params);
  const site = withIndex(linked, params.index);
  // Server-render the first menu so the kiosk is never blank on boot.
  let menu: Menu | null = null;
  try {
    menu = await getMenu(tier, site);
  } catch (error) {
    console.error('page: initial menu failed, client will retry', error);
  }
  // ?ui=a2ui: the attract loop and the menu come from kiosk-screen records, drawn as A2UI.
  const ui = params.ui === 'a2ui' ? 'a2ui' : 'react';
  let screens: Screens | null = null;
  if (ui === 'a2ui') {
    try {
      screens = await getScreens(tier, site);
    } catch (error) {
      console.error('page: screens failed, the kiosk draws its own', error);
    }
  }
  return (
    <Kiosk
      initialMenu={menu}
      tier={tier}
      site={site}
      startView={params.start === 'menu' ? 'menu' : 'attract'}
      startProduct={product}
      pollSeconds={poll}
      openPayload={params.payload === '1'}
      ui={ui}
      initialScreens={screens}
    />
  );
}
