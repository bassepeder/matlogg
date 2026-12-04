<p align="center"><img src="public/favicon.svg" width="96" alt=""></p>

# Matlogg

A food and calorie diary for people who shop in Norwegian grocery stores.

<p align="center">
  <img src="docs/screenshots/dagbok.jpg" width="24%" alt="Diary">
  <img src="docs/screenshots/sok.jpg" width="24%" alt="Search">
  <img src="docs/screenshots/uke.jpg" width="24%" alt="Week">
  <img src="docs/screenshots/kropp.jpg" width="24%" alt="Weight">
</p>

I built it because the big calorie apps are made for the American market. Scan a
Norwegian barcode in one of them and you'll usually find something, but Norwegian
groceries are an afterthought there. Matlogg puts Norway first. It searches
Matvaretabellen, VetDuAt, Kassalapp and Open Food Facts together, which covers more of
what's on Norwegian shelves than any one of them does alone.

It runs in the browser and installs to the home screen like an app. There is no
account. Your diary lives on your phone.

It's at [bassepeder.github.io/matlogg](https://bassepeder.github.io/matlogg/). Open
it on your phone and pick _Add to Home Screen_ (Safari) or _Install app_ (Chrome). If
you only want a look, Settings > About has a demo mode with six months of made-up
data, which is where the screenshots above come from.

## What it does

You log what you eat, by searching, scanning a barcode, or picking from what you ate
before. Each day shows calories and macros against your goals. That part is the same
as any other tracker. What I added on top:

- Product search across VetDuAt, Kassalapp and Open Food Facts, plus the 2,100 basic
  foods in Matvaretabellen, which work offline.
- If a product is missing its nutrition, take a photo of the table on the package and
  the fields fill in.
- Recipes, your own foods, and a quick "just add 400 kcal" for the days you can't be
  bothered.
- It learns your usual breakfast and offers it in one tap.
- Weight and body measurements with a trend line that ignores daily noise. After a
  few weeks it works out how many calories you really burn, from what you ate and
  what the scale did, and suggests a calorie goal from that.
- Share your days with a friend by sending a link. You see each other's days side by
  side and can copy a meal or a recipe across.
- Automatic backup, restored on a new phone with a recovery code.
- Import your history from MyFitnessPal. Its export has meal totals and weigh-ins, but
  not the foods themselves.
- Norwegian and English, light and dark.

## About your data

Everything is stored in the browser on your device. Nothing is sent anywhere unless
you turn on sharing or backup, and both of those are encrypted on the phone before
they leave it. The server stores text it can't read. The key is in the link you send
your friend, or in your recovery code, and nowhere else.

That has a cost: if you lose the phone and never saved the recovery code, the diary
is gone and nobody can get it back for you. The app nags you about this on purpose.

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

A few things can't be done from a browser alone: VetDuAt only answers its own
website, Kassalapp needs an API key, reading a label needs a vision model, and
sharing needs somewhere to put the encrypted days. A small Cloudflare Worker in
[`worker/`](worker/) does those four jobs. It fits in Cloudflare's free plan.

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

Matlogg isn't affiliated with any of them. The maintenance estimate and the calorie
suggestion are arithmetic on your own numbers, not medical advice.
