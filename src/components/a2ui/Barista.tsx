'use client';

/**
 * The kiosk's "Ask the barista" sheet (?ui=a2ui): the shopper taps a request, the agent arranges
 * a screen from the records (/api/barista), and the kiosk draws it as A2UI like any other screen.
 */
import { useState } from 'react';
import { toModel, type A2uiMessage, type ScreenRecord } from '@/lib/a2ui';
import { PRESETS } from '@/lib/barista';
import type { Site } from '@/lib/site';
import type { MenuItem, Tier } from '@/lib/types';
import A2uiScreen, { type A2uiAction } from './A2uiScreen';

interface Props {
  items: MenuItem[];
  tier: Tier;
  site: Site;
  onAction: (action: A2uiAction) => void;
  onMessages: (surfaceId: string, messages: A2uiMessage[]) => void;
  onClose: () => void;
}

export default function Barista({
  items, tier, site, onAction, onMessages, onClose,
}: Props) {
  const [screen, setScreen] = useState<ScreenRecord | null>(null);
  const [asking, setAsking] = useState('');
  const [error, setError] = useState('');

  const ask = async (request: string) => {
    setAsking(request);
    setError('');
    try {
      const resp = await fetch('/api/barista', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request, tier, ...site }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json.error ?? 'The barista is busy. Try again in a moment.');
      setScreen(json.screen as ScreenRecord);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAsking('');
    }
  };

  return (
    <div className="barista" role="dialog" aria-label="Ask the barista" onClick={(e) => e.stopPropagation()}>
      <header className="barista-head">
        <h2>Ask the barista</h2>
        <button type="button" className="ghost" onClick={onClose}>Close</button>
      </header>
      <div className="barista-presets">
        {PRESETS.map((p) => (
          <button key={p} type="button" className={`chip${asking === p ? ' on' : ''}`} disabled={Boolean(asking)} onClick={() => ask(p)}>{p}</button>
        ))}
      </div>
      {asking && <p className="barista-note">The barista is choosing…</p>}
      {error && <p className="barista-note err">{error}</p>}
      {screen && !asking && (
        <div className="barista-screen">
          <A2uiScreen surfaceId="barista" model={toModel(screen, items)} onAction={onAction} onMessages={onMessages} />
        </div>
      )}
      <p className="barista-rule">The agent picks products; every word and picture comes from AEM.</p>
    </div>
  );
}
