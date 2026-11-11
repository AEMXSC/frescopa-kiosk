/**
 * Backend-for-frontend: the kiosk only talks to this app. This route merges
 * Adobe Commerce (products, prices, stock) with AEM structured content
 * (story, imagery) by SKU.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { getMenu } from '@/lib/menu';
import type { Tier } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const tier: Tier = request.nextUrl.searchParams.get('tier') === 'preview' ? 'preview' : 'live';
  try {
    const menu = await getMenu(tier);
    return NextResponse.json(menu, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('menu: fetch failed', error);
    return NextResponse.json(
      { error: 'The menu is temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
