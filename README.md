# Fréscopa Roast Bar: headless ordering kiosk

A touch ordering kiosk built with Next.js. All of its content comes from **AEM structured content** in Document Authoring. Marketing edits roasts in a form in DA, and this app only reads the result through queries.

```
DA form editor ──publish──▶ AEM structured content
                                │
     GraphQL (query index) ─────┤  sc-api.adobeaem.workers.dev
     per-record JSON ───────────┘  da-sc.adobeaem.workers.dev
                                │
                    /api/menu  (this app's own backend route)
                                │
             Kiosk UI (React, PWA) polls every 15 s
```

The same records also render on the EDS site: https://main--frescopa26--aemxsc.aem.live/our-roasts

## The query

```graphql
{
  results(q: "schemaName:roast", limit: 100) {
    total
    data { path lastModified metadata data }
  }
}
```

Send it as `GET …/live/aemxsc/frescopa26/query.json?q=<graphql>`. **Don't POST** to that URL: a POST rebuilds the index. Each record is then re-read from `da-sc` so a publish shows up even before the index catches up. See [src/lib/aem.ts](src/lib/aem.ts).

## URL parameters

| Param | Effect |
|---|---|
| `?start=menu` | Skip the attract loop |
| `?product=/roasts/<slug>` | Open one roast directly |
| `?tier=preview` | Show previewed (unpublished) content. The default is `live`. |
| `?poll=10` | Seconds between syncs (default 15) |

Press **J**, or tap the status pill, to show the GraphQL query and the JSON behind the screen.

## Develop

```
npm install
npm run dev        # http://localhost:3000
npm test           # reducer unit tests (node --test)
npm run build
```

Optional environment variables: `AEM_SC_API`, `AEM_DA_SC`, `AEM_ORG`, `AEM_SITE`. The defaults point to `aemxsc/frescopa26`.

## Caveats
- The Structured Content API and its GraphQL are an experimental worker from David Nuescheler, not a supported product API. The endpoints may change, which is why they're isolated in `src/lib/aem.ts`.
- The checkout and payment QR code are mocks. No real orders or payments are made.
