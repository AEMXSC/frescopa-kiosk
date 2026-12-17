/**
 * Backend-for-frontend: the kiosk only talks to this app. This route merges
 * Adobe Commerce (products, prices, stock) with AEM structured content
 * (story, imagery) by SKU.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { getMenu } from '@/lib/menu';
import { siteFrom } from '@/lib/site';
import type { Tier } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tier: Tier = params.get('tier') === 'preview' ? 'preview' : 'live';
  try {
    const menu = await getMenu(tier, siteFrom(params.get('org'), params.get('site'), params.get('index')));
    return NextResponse.json(menu, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('menu: fetch failed', error);
    return NextResponse.json(
      { error: 'The menu is temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
