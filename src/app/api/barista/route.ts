/**
 * "Ask the barista": POST { request, tier, org?, site? } → { screen, messages }.
 *
 * Claude chooses products by id through one forced tool call (lib/barista.ts); the screen is built
 * from the records, and its A2UI messages are what a native kiosk would draw. Needs
 * ANTHROPIC_API_KEY; without it the kiosk hides nothing but shows "The barista is away".
 * ANTHROPIC_BASE_URL (optional) points the call elsewhere, for example a local stub in tests.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { messages, toModel } from '@/lib/a2ui';
import {
  catalogFor, cleanRequest, composeTool, screenFor, SYSTEM,
} from '@/lib/barista';
import { getMenu } from '@/lib/menu';
import { siteFrom } from '@/lib/site';
import type { Tier } from '@/lib/types';

export const dynamic = 'force-dynamic';

const MODEL = process.env.BARISTA_MODEL ?? 'claude-haiku-5-5';
const API = process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com';
const TIMEOUT_MS = 20_000;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: NextRequest) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return fail('The barista is away right now.', 503);
  const body = await request.json().catch(() => ({})) as { request?: unknown; tier?: unknown; org?: unknown; site?: unknown; index?: unknown };
  const ask = cleanRequest(body.request);
  if (!ask) return fail('Tell the barista what you feel like.', 400);
  const tier: Tier = body.tier === 'preview' ? 'preview' : 'live';
  try {
    const menu = await getMenu(tier, siteFrom(body.org, body.site, body.index));
    const tool = composeTool(menu.items);
    const resp = await fetch(`${API}/v1/messages`, {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 300,
        system: SYSTEM,
        tools: [tool],
        tool_choice: { type: 'tool', name: tool.name },
        messages: [{ role: 'user', content: `Products:\n${catalogFor(menu.items)}\n\nThe shopper asks: ${ask}` }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!resp.ok) {
      console.error('barista: model call failed', resp.status, (await resp.text()).slice(0, 300));
      return fail('The barista is busy. Try again in a moment.', 502);
    }
    const out = await resp.json() as { content?: { type: string; input?: unknown }[] };
    const answer = out.content?.find((c) => c.type === 'tool_use')?.input;
    const screen = screenFor(answer, menu.items, ask);
    if (!screen) return fail('The barista couldn\'t find a match. Try another request.', 502);
    return NextResponse.json({ screen, messages: messages(toModel(screen, menu.items), 'barista') }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('barista: failed', error);
    return fail('The barista is busy. Try again in a moment.', 502);
  }
}
