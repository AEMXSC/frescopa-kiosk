/** The kiosk-screen records behind the A2UI kiosk (?ui=a2ui), polled with the menu. */
import { NextResponse, type NextRequest } from 'next/server';
import { getScreens } from '@/lib/screens';
import { siteFrom } from '@/lib/site';
import type { Tier } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tier: Tier = params.get('tier') === 'preview' ? 'preview' : 'live';
  return NextResponse.json(await getScreens(tier, siteFrom(params.get('org'), params.get('site'), params.get('index'))), { headers: { 'Cache-Control': 'no-store' } });
}
