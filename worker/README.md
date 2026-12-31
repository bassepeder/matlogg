# The worker

The app runs in the browser, and a few things can't be done from there: VetDuAt and
Garmin refuse other sites, Kassalapp needs a secret key, and shared days need somewhere
to live. This Cloudflare Worker does those.

| Route       | What it does                                                   |
| ----------- | -------------------------------------------------------------- |
| `/api/*`    | Passes requests on to VetDuAt                                  |
| `/kassal/*` | Searches Kassalapp, looks up barcodes and fetches prices there |
| `/label`    | Reads a nutrition table off a photo                            |
| `/share/*`  | Stores shared days and backups                                 |
| `/mcp/*`    | Claude's connector                                             |
| `/inbox/*`  | Recipes and logged foods for Claude                            |
| `/garmin/*` | Passes requests on to Garmin                                   |

## VetDuAt

Tradesolution's API only answers requests that come from `vetduat.no`, so a browser on
any other site is refused. The worker forwards the request with that origin and hands
the answer back. Product images come the same way and are cached for a week.

## Kassalapp

Kassalapp has store brands the others miss. It needs an API key, and that can't be kept
secret in browser code. The free tier is 10,000 calls a month, so answers are cached at
Cloudflare's edge for 30 days, and prices for 12 hours.

## Labels

The photo goes to a vision model on Workers AI, which returns the values per 100 g.
This runs inside Cloudflare's free daily allowance.

## Sharing and backup

Both are rows in a D1 database. The app encrypts everything before sending it, so
what's stored is unreadable without the key in the share link or the recovery code. A
feed belongs to whoever wrote to it first, and after that writing needs the same write
key. Shared days older than three weeks are deleted. Once sharing is stopped, the feed's
id can't be used again.

## Claude

`/mcp/{token}` is an MCP server with four tools: search Matvaretabellen, VetDuAt and
Kassalapp, list the user's recipes, list the foods they've logged, and save a recipe or
replace one.

Claude can't reach the phone, so both directions go through D1. The app uploads its
recipes to `/inbox/{token}/recipes` whenever one changes, and that copy is what Claude
reads. If the user shares the foods they've logged, the app uploads those from the last
90 days to `/inbox/{token}/foods` the same way, and removes the copy when sharing is
turned off. A recipe Claude saves waits in a table until the app fetches it from
`/inbox/{token}` the next time it's opened, then it's deleted. Recipes nobody fetches
are deleted after 30 days.

The token is made by the app and is the only credential. It's part of the address you
paste into Claude as a custom connector, so anyone with the address can read and change
the recipes. None of this is encrypted, unlike shared days. Disconnecting in the app
deletes the token, the copy and anything still waiting.

Matvaretabellen is bundled into the worker from `public/data`, so deploy again after
updating it.

## Garmin

Garmin's [Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-api)
refuses calls from a browser. The worker passes on four of them: trading the user's key for
a token, weigh-ins, activities and daily summaries. It doesn't store the key, the token or
the answers.

## Deploying your own

```bash
pnpm add -g wrangler
cd worker
wrangler login
```

Create the database and its tables. Put the id that the first command prints into
`wrangler.toml`.

```bash
wrangler d1 create matlogg-share
wrangler d1 execute matlogg-share --remote --file schema.sql
```

Add your Kassalapp key, which is free from [kassal.app](https://kassal.app/api).
Without it the route answers 501 and the app leaves that source out.

```bash
wrangler secret put KASSAL_API_KEY
```

Then deploy.

```bash
wrangler deploy
```

Wrangler prints the worker's address. Two things have to match it:

- `ALLOW_ORIGINS` in `worker.ts` must list the origin your copy of the app is served
  from.
- `API` in `src/lib/lookup.ts` must hold the worker's address and those same origins.

Requests from any other origin are refused, apart from product images and `/mcp`. A
script can fake its origin, so each IP is also limited to 300 requests a minute, and to
20 for `/label` and Kassalapp searches and prices. The numbers are in `wrangler.toml`.
