'use client';

import type { Menu, MenuItem } from '@/lib/types';
import type { A2uiMessage } from '@/lib/a2ui';
import type { Screens } from '@/lib/screens';

export interface A2uiLogEntry { surfaceId: string; at: number; message: A2uiMessage }

const KIND: Record<string, string> = {
  createSurface: 'new screen',
  updateComponents: 'layout',
  updateDataModel: 'words & pictures',
};
const kindOf = (m: A2uiMessage) => Object.keys(m).find((k) => k !== 'version') ?? '';

/** What the A2UI kiosk received: each message, newest first, by kind. */
function A2uiLog({ log, screens }: { log: A2uiLogEntry[]; screens: Screens | null }) {
  return (
    <section className="src a2ui">
      <div className="src-head">
        <span className="src-tag">A2UI</span>
        <strong>Screens sent as A2UI v1.0 · layout from AEM, drawn by the kiosk&apos;s own components</strong>
      </div>
      <p className="src-label">
        Layout records:
        {' '}
        {screens ? Object.values(screens).map((sc) => `${sc.path}${sc.fromAem ? '' : ' (built-in)'}`).join(' · ') : '–'}
        {' · '}
        <code>GET /api/a2ui/menu</code>
        {' '}
        for the same messages as JSONL
      </p>
      <ol className="a2ui-log">
        {log.map((e, i) => {
          const kind = kindOf(e.message);
          return (
            <li key={`${e.at}-${i}`} className={`a2ui-msg ${kind}`}>
              <header>
                <b>{KIND[kind] ?? kind}</b>
                <code>{kind}</code>
                <span>{e.surfaceId} · {new Date(e.at).toLocaleTimeString()}</span>
              </header>
              <pre>{JSON.stringify(e.message, null, 2)}</pre>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Presenter drawer: the headless story in one glance. Two GraphQL sources
 * (AEM Edge Delivery Services structured content + Adobe Commerce), merged by
 * SKU in this app's /api/menu. Shows the real query and the real response for
 * the product on screen (or a featured example).
 */

type Raw = { commerce: unknown; story: unknown };

const schemaOf = (story: unknown) => (story as { metadata?: { schemaName?: string } } | null)
  ?.metadata?.schemaName ?? 'roast';

const aemQuery = (schema: string) => `{
  results(q: "schemaName:${schema}") {
    total
    data { path metadata data }
  }
}`;

// Verified against the live Commerce endpoint (copy-paste runnable).
const commerceQuery = (sku: string) => `{
  productSearch(phrase: "",
    filter: [{ attribute: "sku", eq: "${sku}" }]) {
    items { productView {
      sku name inStock lowStock
      ... on SimpleProductView {
        price { final { amount { value currency } } } }
      ... on ComplexProductView {
        priceRange { minimum { final { amount { value } } } }
        options { title values { title } } }
    } }
  }
}`;

function Source({
  tag, title, method, url, query, response, empty,
}: {
  tag: string; title: string; method: 'GET' | 'POST'; url: string; query: string; response: unknown; empty: string;
}) {
  return (
    <section className={`src ${tag === 'AEM EDS' ? 'aem' : 'commerce'}`}>
      <div className="src-head">
        <span className="src-tag">{tag}</span>
        <strong>{title}</strong>
      </div>
      <code className="src-url">
        <b>{method}</b>
        {' '}
        {url}
      </code>
      <p className="src-label">GraphQL</p>
      <pre className="src-query">{query}</pre>
      <p className="src-label">Response</p>
      <pre className="src-resp">{response ? JSON.stringify(response, null, 2) : empty}</pre>
    </section>
  );
}

export default function PayloadDrawer({
  menu, item, tier, a2ui, onClose,
}: {
  menu: Menu; item?: MenuItem; tier: string; onClose: () => void;
  a2ui?: { log: A2uiLogEntry[]; screens: Screens | null };
}) {
  const example = item ?? menu.items.find((i) => i.featured && i.source === 'commerce') ?? menu.items[0];
  const raw: Raw = (example && menu.raw[example.id]) || { commerce: null, story: null };
  const isAemOnly = example?.source === 'aem';
  const withStory = menu.items.filter((i) => i.storyPath).length;
  const aemOnly = menu.items.filter((i) => i.source === 'aem').length;

  return (
    <aside className="payload" aria-label="Headless payload">
      <header className="payload-head">
        <div>
          <p className="payload-eyebrow">
            Headless ·
            {' '}
            {tier === 'preview' ? 'Preview content' : 'Published content'}
          </p>
          <h3>Content from AEM Edge Delivery Services + Adobe Commerce</h3>
          <p className="payload-sub">
            Both over GraphQL · merged by SKU · showing
            {' '}
            <b>{example?.name ?? '–'}</b>
            {item ? '' : ' (example)'}
          </p>
        </div>
        <button type="button" className="ghost" onClick={onClose}>Close</button>
      </header>

      <div className="payload-grid">
        <Source
          tag="AEM EDS"
          title="Story & imagery"
          method="GET"
          url={menu.source.aemEndpoint}
          query={aemQuery(schemaOf(raw.story))}
          response={raw.story}
          empty="No AEM story for this SKU: Commerce copy is used."
        />
        <Source
          tag="Adobe Commerce"
          title="Price, stock & cart"
          method="POST"
          url={menu.source.commerceEndpoint}
          query={isAemOnly ? '# Not in Adobe Commerce yet' : commerceQuery(example?.sku ?? '')}
          response={isAemOnly ? null : raw.commerce}
          empty="AEM-only item: not sold in Adobe Commerce yet (carted kiosk-side)."
        />
      </div>

      {a2ui && <A2uiLog log={a2ui.log} screens={a2ui.screens} />}

      <footer className="payload-foot">
        <span>
          <b>{menu.items.length}</b>
          {' '}
          items
        </span>
        <span>
          <b>{withStory}</b>
          {' '}
          with AEM story
        </span>
        <span>
          <b>{aemOnly}</b>
          {' '}
          AEM-only
        </span>
        <span className="payload-rule">Commerce owns price &amp; stock · AEM owns story &amp; imagery</span>
      </footer>
    </aside>
  );
}
