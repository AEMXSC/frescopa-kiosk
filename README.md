# Fréscopa Roast Bar: headless ordering kiosk

A touch ordering kiosk built with Next.js. It sells the **real Adobe Commerce catalog** (Adobe Commerce Optimizer storefront API) and enriches products with **AEM structured content** from Document Authoring. The two are joined by SKU.

| Owner | Owns |
|---|---|
| **Adobe Commerce** | SKU, name, price, stock, purchasable options (for example The Atelier's Finish), and the **cart** |
| **AEM** (DA structured content) | Story, headline, highlights or tasting notes, imagery, the "featured" flag. Any record with a `sku` field counts (schemas `roast` and `product-story`). |

```
Adobe Commerce ──GraphQL productSearch──────┐
                                            ├─ /api/menu (merge by SKU) ─┐
AEM structured content ──GraphQL + da-sc────┘                            ├─ Kiosk UI (React, PWA)
Adobe Commerce ──createGuestCart / addProductsToCart ── /api/cart ───────┘
```

- **The cart is a real Commerce guest cart.** The kiosk **does not place orders**: payment happens on the phone (QR code) or at the counter.
- **Commerce wins on facts.** Name, price and stock come from Commerce even if the AEM record says otherwise. Sold-out products can't be added.
- **AEM wins on experience.** Story, images and "featured" come from AEM. Products without an AEM story fall back to Commerce copy and a category placeholder.

The same AEM records also render on the EDS site: https://main--frescopa26--aemxsc.aem.live/our-roasts

## The queries

**Commerce** (POST to the storefront GraphQL endpoint, with the store headers in [src/lib/commerce.ts](src/lib/commerce.ts)):

```graphql
{ productSearch(phrase: "", page_size: 100) { items { productView { sku name inStock ... } } } }
```

**AEM** (one per schema; GET with the document in `q`):

```graphql
{ results(q: "schemaName:product-story", limit: 200) { total data { path metadata data } } }
```

Send the AEM query as `GET …/live/aemxsc/frescopa26/query.json?q=<graphql>`. **Don't POST** to that URL: a POST rebuilds the index. Each record is then re-read from `da-sc` so a publish shows up even before the index catches up. A 404 there means unpublished, so the story is dropped. See [src/lib/aem.ts](src/lib/aem.ts).

## URL parameters

| Param | Effect |
|---|---|
| `?start=menu` | Skip the attract loop |
| `?product=<SKU or story path>` | Open one product directly (`CSM6001` or `/product-stories/the-atelier`) |
| `?tier=preview` | Use previewed (unpublished) AEM stories. Commerce data is always live. The default is `live`. |
| `?index=<name>` | Find the AEM records in this sc-api query index (`/<name>.json` of the site) instead of the default one. Needed when the records aren't in the default index, as on a Helix 6 site, whose default index is built from `sitemap.json` (pages, not records). In SC Studio, add it to the kiosk's channel URL, e.g. `https://frescopa-kiosk.vercel.app/?tier={tier}&index=sc-index&product=/{org}/{site}{path}`. |
| `?poll=10` | Seconds between syncs (default 15) |
| `?ui=a2ui` | Draw the attract loop and the menu from A2UI (see [A2UI mode](#a2ui-mode-screens-without-a-release)) |

Press **J**, tap the status pill, or add `?payload=1` to show the drawer: AEM EDS and Adobe Commerce, each with its real GraphQL query and response for the product on screen.

## Edit in SC Studio

The kiosk is instrumented for [SC Studio](https://github.com/AEMXSC/sc-studio):

- **Visual editor:** open https://da.live/app/aemxsc/sc-studio/studio?app=https%3A%2F%2Ffrescopa-kiosk.vercel.app%2F%3Fstart%3Dmenu and click a tile or a product's text to edit its AEM record in place. Studio opens the kiosk with `?tier=preview`.
- **SC Editor:** a roast or product story opened from Experience Workspace (`/roasts`, `/product-stories` in `aemxsc/frescopa26`) shows the kiosk in its `kiosk` channel.

Only what AEM owns is editable (see [src/lib/sc-studio.ts](src/lib/sc-studio.ts)): the subtitle (`origin` or `headline`), the description (`description` or `story`) and the image, plus the name of AEM-only roasts. Names, prices and stock of Commerce products stay with Commerce. Tasting notes, highlights and "featured" are edited in Studio's panel.

`layout.tsx` adds `<meta name="sc:site" content="aemxsc/frescopa26">` and SC Studio's `bridge.js`, which does nothing unless Studio frames the page. Set `SC_BRIDGE_URL=http://localhost:3000/bridge.js` to try a local SC Studio.

## A2UI mode: screens without a release

With `?ui=a2ui`, the attract loop and the menu are sent to the kiosk as [A2UI](https://a2ui.org) v1.0 messages, the way an in-flight, in-car or native kiosk app would receive them. Marketing changes the layout and the words in AEM; the kiosk draws them with its own components. Product, cart and payment stay in the kiosk's code.

```
kiosk-screen record (layout) ──┐
roast / product-story records ─┼─ lib/a2ui.ts ─ /api/a2ui/[screen] ─ @a2ui/react + the kiosk catalog ─ attract, menu
Adobe Commerce (price, stock) ─┘                     (JSONL)                    taps → product, cart (kiosk code)
```

- **Layout is content.** Each screen is a `kiosk-screen` record in `aemxsc/frescopa26` (`/kiosk/attract`, `/kiosk/menu`): a list of sections, each a **hero** (one product, or the featured ones in turn), a **product rail** (a category, or hand-picked products) or a **banner**. A screen without a record uses the built-in layout.
- **Layout and words travel separately.** Reordering sections sends one `updateComponents`; editing a story or a heading sends only `updateDataModel`. Press **J** to see every message as it arrives.
- **Edit in SC Studio.** A `kiosk-screen` record's channel preview updates as you type, and so do product stories. In the visual editor, products are selectable and their AEM fields editable in place.
- **Readable without JavaScript.** The server draws each screen as HTML from the same messages, so AI crawlers and other readers get the words; the A2UI renderer takes over in the browser.
- **For a native app.** `GET /api/a2ui/menu?tier=live` returns the screen's messages as JSONL. A native kiosk implements the catalog's components (`Screen`, `Hero`, `ProductRail`, `ProductCard`, `Banner`, see [components/a2ui/catalog.tsx](src/components/a2ui/catalog.tsx)) in its own toolkit.

### Ask the barista

On the A2UI menu, **Ask the barista** lets a shopper tap a request ("Bright and fruity"). An agent (Claude) answers by choosing product ids through one forced tool call, and the kiosk draws the answer as an A2UI screen: a pick and up to three alternatives. **The agent arranges; every word and picture comes from AEM records.** Ids it may not use are dropped ([lib/barista.ts](src/lib/barista.ts)).

It needs `ANTHROPIC_API_KEY` (and optionally `BARISTA_MODEL`, default `claude-haiku-5-5`). Without it, the sheet says the barista is away. Each request is one model call.

## Develop

```
npm install
npm run dev        # http://localhost:3000
npm test           # merge, cart validation and state tests (node --test)
npm run build
```

Optional environment variables: `COMMERCE_ENDPOINT`, `COMMERCE_STORE`, `COMMERCE_STORE_CODE`, `COMMERCE_STORE_VIEW`, `COMMERCE_WEBSITE`, `AEM_SC_API`, `AEM_DA_SC`, `AEM_ORG`, `AEM_SITE`, `SC_BRIDGE_URL`, `ANTHROPIC_API_KEY`, `BARISTA_MODEL`. The defaults point to the frescopa.coffee Commerce tenant and `aemxsc/frescopa26`.

## Caveats
- The AEM Structured Content API and its GraphQL are an experimental worker from David Nuescheler, not a supported product API. The endpoints may change, which is why they're isolated in `src/lib/aem.ts`.
- The Commerce tenant is the shared frescopa.coffee demo store. The kiosk creates guest carts but never places orders.
