import Kiosk from '@/components/Kiosk';
import { getMenu } from '@/lib/menu';
import type { Menu, Tier } from '@/lib/types';

export const dynamic = 'force-dynamic';

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function Page({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const tier: Tier = params.tier === 'preview' ? 'preview' : 'live';
  const poll = Math.max(5, Number(params.poll) || 15);
  // Server-render the first menu so the kiosk is never blank on boot.
  let menu: Menu | null = null;
  try {
    menu = await getMenu(tier);
  } catch (error) {
    console.error('page: initial menu failed, client will retry', error);
  }
  // ?product= accepts a Commerce SKU (CSM6001) or an AEM story path (/roasts/x).
  const product = typeof params.product === 'string' && /^\/?[A-Za-z0-9/-]{2,80}$/.test(params.product)
    ? params.product : undefined;
  return (
    <Kiosk
      initialMenu={menu}
      tier={tier}
      startView={params.start === 'menu' ? 'menu' : 'attract'}
      startProduct={product}
      pollSeconds={poll}
      openPayload={params.payload === '1'}
    />
  );
}
