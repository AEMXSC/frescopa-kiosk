/** The kiosk-screen records behind the A2UI kiosk (?ui=a2ui), polled with the menu. */
import { NextResponse, type NextRequest } from 'next/server';
import { getScreens } from '@/lib/screens';
import type { Tier } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const tier: Tier = request.nextUrl.searchParams.get('tier') === 'preview' ? 'preview' : 'live';
  return NextResponse.json(await getScreens(tier), { headers: { 'Cache-Control': 'no-store' } });
}
