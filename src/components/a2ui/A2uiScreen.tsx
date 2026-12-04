'use client';

/**
 * One kiosk screen drawn from A2UI messages.
 *
 * - The server (and the browser's first render) draw it with StaticScreen, from the same
 *   components and data model, so the HTML carries the words before any script runs: what AI
 *   crawlers and other readers without JavaScript get. @a2ui/react can't render on the server.
 * - In the browser, a MessageProcessor with the kiosk's catalog then draws it and keeps it
 *   current: a new layout arrives as updateComponents, new words as updateDataModel (changes()).
 * - Every message sent is reported to onMessages, for the presenter drawer.
 */
import {
  useEffect, useRef, useState, type ReactNode,
} from 'react';
import { MessageProcessor } from '@a2ui/web_core';
import { A2uiSurface } from '@a2ui/react';
import {
  changes, components, resolve, type A2uiMessage, type Card, type Component, type ScreenModel,
} from '@/lib/a2ui';
import { kioskCatalog } from './catalog';
import {
  BannerView, CardView, HeroView, RailView, ScreenView,
} from './views';

export type A2uiAction = { name: string; context: Record<string, unknown> };

interface Props {
  surfaceId: string;
  model: ScreenModel;
  onAction: (action: A2uiAction) => void;
  onMessages?: (surfaceId: string, messages: A2uiMessage[]) => void;
}

/** The screen without the renderer: the same components, bound to the same data model. */
export function StaticScreen({ model, onAction }: { model: ScreenModel; onAction: (a: A2uiAction) => void }) {
  const byId = new Map(components(model).map((c) => [c.id, c]));
  const prop = (c: Component, key: string, scope: string) => resolve(c[key], model, scope);
  const tap = (c: Component, key: string, scope: string) => () => {
    const event = (c[key] as { event?: { name: string; context?: Record<string, unknown> } } | undefined)?.event;
    if (!event) return;
    const context = Object.fromEntries(Object.entries(event.context ?? {}).map(([k, v]) => [k, resolve(v, model, scope)]));
    onAction({ name: event.name, context });
  };
  const draw = (id: string, scope = ''): ReactNode => {
    const c = byId.get(id);
    if (!c) return null;
    const text = (key: string) => (prop(c, key, scope) as string | undefined) || undefined;
    const kids = (): ReactNode[] => {
      const list = c.children;
      if (Array.isArray(list)) return list.map((child) => <Slot key={String(child)}>{draw(String(child))}</Slot>);
      if (list && typeof list === 'object' && 'componentId' in list) {
        const at = String(list.path);
        const items = resolve({ '@path': at }, model) as unknown[] | undefined;
        return (items ?? []).map((_, i) => <Slot key={`${at}/${i}`}>{draw(String(list.componentId), `${at}/${i}`)}</Slot>);
      }
      return [];
    };
    switch (c.component) {
      case 'Screen': return <ScreenView screenPath={String(c.screenPath ?? '')}>{kids()}</ScreenView>;
      case 'Hero': return <HeroView heading={text('heading')} text={text('text')} button={text('button')} tone={text('tone')} items={(prop(c, 'items', scope) as Card[]) ?? []} onTap={tap(c, 'onTap', scope)} />;
      case 'Banner': return <BannerView heading={text('heading')} text={text('text')} button={text('button')} tone={text('tone')} />;
      case 'ProductRail': return <RailView heading={text('heading')} text={text('text')}>{kids()}</RailView>;
      case 'ProductCard': return <CardView card={resolve({ '@path': scope }, model) as Card} onOpen={tap(c, 'onOpen', scope)} />;
      default: return null;
    }
  };
  return <>{draw('root')}</>;
}

/** Keeps sibling keys stable without adding markup. */
function Slot({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export default function A2uiScreen({
  surfaceId, model, onAction, onMessages,
}: Props) {
  const act = useRef(onAction);
  act.current = onAction;
  const report = useRef(onMessages);
  report.current = onMessages;
  const sent = useRef<ScreenModel | null>(null);
  const [processor] = useState(() => new MessageProcessor([kioskCatalog], (action) => {
    act.current({ name: action.name, context: (action.context ?? {}) as Record<string, unknown> });
  }));
  const [live, setLive] = useState(false);

  useEffect(() => {
    const out = changes(sent.current, model, surfaceId);
    if (!out.length) return;
    try {
      processor.processMessages(out);
      sent.current = model;
      report.current?.(surfaceId, out);
      setLive(true);
    } catch (error) {
      // a screen the renderer refuses stays drawn as it was, without the renderer
      console.error(`a2ui: ${surfaceId} messages refused`, error);
      setLive(false);
    }
  }, [model, processor, surfaceId]);

  const surface = live ? processor.model.surfacesMap.get(surfaceId) : undefined;
  return surface ? <A2uiSurface surface={surface} /> : <StaticScreen model={model} onAction={onAction} />;
}
