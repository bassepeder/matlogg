<p align="center"><img src="public/favicon.svg" width="96" alt=""></p>

# Matlogg

A food and calorie diary for people who shop in Norwegian grocery stores.

<p align="center">
  <img src="docs/screenshots/dagbok.webp" width="19%" alt="Diary">
  <img src="docs/screenshots/sok.webp" width="19%" alt="Search">
  <img src="docs/screenshots/uke.webp" width="19%" alt="Week">
  <img src="docs/screenshots/kropp.webp" width="19%" alt="Weight">
  <img src="docs/screenshots/handleliste.webp" width="19%" alt="Shopping list">
</p>

I built it because the big calorie apps are made for the American market. Scan a
Norwegian barcode in one of them and you'll usually find something, but Norwegian
groceries are an afterthought there. Matlogg searches Matvaretabellen, VetDuAt,
Kassalapp and Open Food Facts together, which covers more of what's on Norwegian
shelves than any one of them does alone.

It runs in the browser and installs to the home screen like an app. There is no
account, and the diary is stored on your phone.

It's at [bassepeder.github.io/matlogg](https://bassepeder.github.io/matlogg/). Open
it on your phone and pick _Add to Home Screen_ (Safari) or _Install app_ (Chrome). If
you only want a look, Settings > About has a demo mode with six months of made-up
data, which is where the screenshots above come from.

## What it does

You log what you eat by searching, scanning a barcode or picking something you had
before. Each day shows calories and macros against your goals, like in any other
tracker.

- Product search across VetDuAt, Kassalapp and Open Food Facts, plus the 2,100 basic
  foods in Matvaretabellen, which work offline. You can hide sources and change their
  order.
- If a product is missing its nutrition, take a photo of the table on the package and
  the fields fill in.
- Recipes, your own foods, and a quick "just add 400 kcal" for the days you can't be
  bothered.
- It picks up your usual breakfast and suggests it. You can also save a meal and log all
  of it in one tap.
- A shopping list you can fill from a recipe. It shows prices for products in the stores
  that publish them.
- Weight and body measurements with a trend line that ignores daily noise. After a
  few weeks it works out how many calories you really burn, from what you ate and
  what the scale did, and suggests a calorie goal from that. Until then you can get a
  rough estimate from your height, age, sex and activity.
- Share your days with a friend by sending a link. You see each other's days side by
  side and can copy a meal or a recipe across.
- Automatic backup, restored on a new phone with a recovery code.
- Connect Claude, and it can look up foods and save meals as recipes while you plan
  what to eat. It sees your recipes, and the foods you've logged if you choose to share
  them.
- Connect Garmin, and weigh-ins and workouts come in from Garmin Connect. A day with a
  workout gets your training day goal. The calorie goal can also follow how much you burn,
  if you turn that on.
- Import your history from MyFitnessPal. Its export has meal totals and weigh-ins, but
  not the foods themselves.
- Norwegian and English, light and dark.

## About your data

Everything is stored in the browser on your device. Nothing is sent anywhere unless
you turn on sharing or backup, and both of those are encrypted on the phone before
they leave it. The server can't read what it stores, because the key is only in the
link you send your friend or in your recovery code.

The exception is Claude. While it's connected, a copy of your recipes is kept on the
server unencrypted so Claude can read them, and recipes it saves wait there until your
phone collects them. If you turn on sharing the foods you've logged, a list of those
from the last 90 days is kept there too, without dates or amounts. Disconnecting
deletes all of it.

Garmin only goes one way. The app fetches your weigh-ins, workouts and calories burned
with a key you make in Garmin Connect, and sends nothing about you back. The key is kept
on the phone and in the encrypted backup. Requests pass through the server, which doesn't
store them.

Prices on the shopping list come from Kassalapp. The server passes on the barcodes on
your list, and nothing about who asked.

If you lose the phone and never saved the recovery code, the diary is gone and nobody
can get it back for you. The app nags you about this on purpose.

This is what leaves the phone and where it goes.

```mermaid
flowchart LR
  phone["Matlogg on your phone<br/>(everything is stored here)"]
  worker["Cloudflare Worker"]
  d1[("D1")]
  sources["VetDuAt, Kassalapp,<br/>Workers AI"]
  off["Open Food Facts"]
  claude["Claude"]
  garmin["Garmin Connect"]

  phone -- "search, barcodes, label photos" --> worker --> sources
  phone -- "search, barcodes" --> off
  phone -- "shared days and backup, encrypted" --> worker
  phone -- "Garmin key" --> worker --> garmin
  claude -- "search, recipes, logged foods" --> worker
  phone -- "recipes to and from Claude,<br/>logged foods if shared" --> worker
  worker --- d1
```

## Running it yourself

You need Node 26 and pnpm.

```bash
pnpm install
pnpm dev
```

Then open `http://localhost:5173`. Other commands:

|                  |                                                                       |
| ---------------- | --------------------------------------------------------------------- |
| `pnpm test`      | Unit tests                                                            |
| `pnpm check`     | Formatting, lint and types, the way CI runs them                      |
| `pnpm format`    | Format everything with oxfmt                                          |
| `pnpm build`     | Typecheck and build to `dist/`                                        |
| `pnpm dev:phone` | Dev server over HTTPS on your network, so the camera works on a phone |
| `pnpm foods`     | Fetch Matvaretabellen again into `public/data/` and list what changed |

It's Preact and TypeScript, built with Vite, with Dexie on top of IndexedDB for
storage.

## The worker

Some of it needs a server. A small Cloudflare Worker in [`worker/`](worker/) does the
VetDuAt and Kassalapp lookups, reads labels, stores shared days and talks to Claude and
Garmin, all on Cloudflare's free plan.

The worker only answers the app at `bassepeder.github.io` and local dev. If you host
your own copy, deploy your own worker and change `API` in `src/lib/lookup.ts`. The
steps are in [`worker/README.md`](worker/README.md).

## Where the numbers come from

- [Matvaretabellen](https://www.matvaretabellen.no), the Norwegian Food Safety
  Authority's food composition table
- [VetDuAt](https://vetduat.no), Tradesolution's product register for Norwegian
  groceries
- [Kassalapp](https://kassal.app)
- [Open Food Facts](https://openfoodfacts.org), under the ODbL
- [Garmin Connect](https://connect.garmin.com), for weigh-ins, workouts and calories
  burned if you connect it

Matlogg isn't affiliated with any of them. The maintenance estimate and the calorie
suggestion are arithmetic on your own numbers, not medical advice.

## AI policy

If your code was summoned by a prompt, don't bring it to me. Seriously, go rethink your
life decisions.

## License

Copyright (C) 2026 bassepeder. Matlogg is under the [AGPL-3.0](LICENSE): if you host a
changed copy, you have to publish your changes under the same license.
