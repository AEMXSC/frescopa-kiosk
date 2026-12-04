/**
 * A kiosk screen as A2UI v1.0 messages, one JSON object per line (JSONL): what a native kiosk
 * app would call. GET /api/a2ui/menu?tier=preview. The web kiosk builds the same messages itself
 * (lib/a2ui.ts), so it can also show SC Studio's drafts as an author types.
 */
import { type NextRequest } from 'next/server';
import { messages, SCREENS, toModel, type ScreenName } from '@/lib/a2ui';
import { getMenu } from '@/lib/menu';
import { getScreens } from '@/lib/screens';
import type { Tier } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params;
  const headers = { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' };
  if (!SCREENS.includes(screen as ScreenName)) {
    return Response.json({ error: `No screen "${screen}". Screens: ${SCREENS.join(', ')}.` }, { status: 404, headers });
  }
  const tier: Tier = request.nextUrl.searchParams.get('tier') === 'preview' ? 'preview' : 'live';
  try {
    const [menu, screens] = await Promise.all([getMenu(tier), getScreens(tier)]);
    const lines = messages(toModel(screens[screen as ScreenName], menu.items), screen);
    return new Response(`${lines.map((m) => JSON.stringify(m)).join('\n')}\n`, {
      headers: { ...headers, 'Content-Type': 'application/jsonl; charset=utf-8' },
    });
  } catch (error) {
    console.error('a2ui: screen failed', error);
    return Response.json({ error: 'The screen is temporarily unavailable.' }, { status: 502, headers });
  }
}
