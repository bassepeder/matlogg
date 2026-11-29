# The worker

One Cloudflare Worker, written in TypeScript, that does what the app can't do from a
browser. It has four routes.

| Route       | What it does                                   |
| ----------- | ---------------------------------------------- |
| `/api/*`    | Passes requests on to VetDuAt                  |
| `/kassal/*` | Searches Kassalapp and looks up barcodes there |
| `/label`    | Reads a nutrition table off a photo            |
| `/share/*`  | Stores shared days and backups                 |

## VetDuAt

Tradesolution's API only answers requests that come from `vetduat.no`, so a browser on
any other site is refused. The worker forwards the request with that origin and hands
the answer back. Product images come the same way and are cached for a week.

## Kassalapp

Kassalapp covers store brands the others miss, but it needs an API key, and a key in
browser code is a key everyone has. So the key stays on the worker as a secret. The
free tier is 10,000 calls a month, which is why answers are kept at Cloudflare's edge
for 30 days.

## Labels

The photo goes to a vision model on Workers AI, which returns the values per 100 g.
This runs inside Cloudflare's free daily allowance.

## Sharing and backup

Both are rows in a D1 database. The app encrypts everything before sending it, so
what's stored is unreadable without the key in the share link or the recovery code. A
feed belongs to whoever wrote to it first, and after that writing needs the same write
key. Shared days older than three weeks are deleted.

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

`ALLOW_ORIGINS` only stops browsers on other sites from reading the answers. Scripts
can still call the worker, so keep an eye on the free plan's 100,000 requests a day.

## Tests

`pnpm test` from the repository root runs `worker.test.ts` along with the app's tests.
`pnpm typecheck` checks the worker against Cloudflare's own type definitions.
