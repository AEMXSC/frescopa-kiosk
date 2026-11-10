/**
 * Backend-for-frontend: the kiosk only ever talks to this route. Swapping the
 * content source, adding POS prices or stock, or caching all happen here
 * without touching the kiosk UI.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { getMenu, type Tier } from '@/lib/aem';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const tier: Tier = request.nextUrl.searchParams.get('tier') === 'preview' ? 'preview' : 'live';
  try {
    const menu = await getMenu(tier);
    return NextResponse.json(menu, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('menu: AEM fetch failed', error);
    return NextResponse.json(
      { error: 'The menu is temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
