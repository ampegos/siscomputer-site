# SIScomputer

Static presentation site for SIScomputer in Sidirokastro (Σιδηρόκαστρο). The pages are in Greek. The site introduces the store and how to visit. It is not a shop: there is no catalogue, cart, or checkout.

Built with [Astro](https://astro.build) as static HTML for Cloudflare Pages.

## Requirements

Node.js 22. The version is pinned in `.node-version`.

## Commands

Install dependencies:

```bash
npm ci
```

Local development:

```bash
npm run dev
```

Production build:

```bash
npm run build
```

**Build command:** `npm run build`  
**Build output directory:** `dist`

Preview the production build on your machine:

```bash
npm run preview
```

The preview server prints a local URL (by default `http://localhost:4321`).

## Cloudflare Pages

GitHub Actions deploys the site to Cloudflare Pages with `wrangler` (see below). This repository does not change DNS. The Cloudflare Pages project uses:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node.js version | 22 |

Canonical origin: `https://siscomputer.gr`

Unknown URLs use `dist/404.html`, which Cloudflare Pages serves as the 404 page.

## Pages

| Path | Page |
| --- | --- |
| `/` | Home |
| `/ypiresies/` | Services |
| `/prosfores/` | Current offers, from Sanity at build time |
| `/nea/` | News and announcements, from Sanity at build time |
| `/epikoinonia/` | Contact |
| `/studio` | Sanity Studio for writing posts. Not part of the public sitemap. |

## Sanity publish rebuild

Publishing a post in Studio stores the content in Sanity. The public HTML is rebuilt by GitHub Actions (`Deploy to Cloudflare Pages`) when:

- code is pushed to `main`
- the workflow is started by hand
- Sanity posts a `repository_dispatch` event of type `sanity-content-changed`
- every night after midnight Athens time, so expired offers disappear
- the scheduled check (`Check Sanity for published changes`, every few minutes) sees a new or changed published post or offer and starts the deploy. It runs apart from the deploy, so it never cancels one.

To wire the instant Sanity webhook (optional, faster than the schedule), create a GitHub PAT with `repo` scope and a Sanity token that can manage webhooks, then run:

```bash
SANITY_AUTH_TOKEN=... GITHUB_PAT=... npm run setup:sanity-webhook
```

Webhook target: `https://api.github.com/repos/ampegos/siscomputer-site/dispatches`  
Filter: `_type in ["post", "offer"]` · Dataset: `production` · Trigger: create, update, delete · Drafts off

## Offers

In `/studio` → «Προσφορές», create a document with the product, photo, offer price, optional original price (shown struck through with the discount percent), «Εμφάνιση από» and optional «Ισχύει έως». Publish it, and the site rebuilds as for a post.

Active offers (started, and not past their end date in Athens time) appear on `/prosfores/` and, up to 3, on the home page. «Σειρά» puts an offer first (smaller number first). An offer is hidden from the first day after «Ισχύει έως»: the deploy workflow also runs every night so this happens without an edit. With no end date it stays until it is unpublished or deleted.

## Weekly tech news drafts

Every Monday the `Weekly tech news drafts` workflow writes 1 tech news article and 2 practical guides (tricks and how-tos for Windows, Linux, Android and iOS), and saves them in Sanity as **drafts**: news of kind «Τεχνολογία», guides of kind «Συμβουλές». Nothing is published: open `/studio`, read and fix the drafts, then press Publish. The site rebuilds as for any other post.

How it chooses and writes:

- The feeds in `scripts/tech-news/feeds.json` are of type `news` or `tips`. `slots` says how many articles of each type to write; `maxAgeDays` how old a story may be (7 days for news, 30 for guides).
- DeepSeek picks the most useful stories of each type. It is given the titles of the last 60 days' articles so it does not repeat a topic, and the guides of one run cover different platforms.
- It writes from the source's full text (the feed's content or the page), in its own words, not as a translation. Guides have numbered steps, «Προσοχή» and «Χρήσιμο να ξέρετε».
- The photo: DeepSeek suggests searches for what the photo should show, the script gathers candidates from Pixabay (and Pexels), and DeepSeek picks the one that fits and writes its Greek alt text from the photo's tags.

To add a source, add `{ "type": "tips", "name": "...", "url": "<RSS URL>" }` to `feeds`.

One-time setup, in GitHub → Settings → Secrets and variables → Actions:

- Secret `DEEPSEEK_API_KEY`: the DeepSeek API key.
- Secret `SANITY_WRITE_TOKEN`: a Sanity token with the **Editor** role (sanity.io/manage → project → API → Tokens).
- Secret `PIXABAY_API_KEY` (optional): a free key from pixabay.com (log in, then see pixabay.com/api/docs). Each article then gets a landscape photo, downloaded into Sanity and credited at the end of the text as «Εικόνα: <author> στο Pixabay». Without a photo key, or when nothing fits, the article has no image and the site shows the logo.
- Secret `PEXELS_API_KEY` (optional): a Pexels key, used when Pixabay has no key or finds nothing.
- Variable `DEEPSEEK_MODEL` (optional): another DeepSeek model, default `deepseek-flash`.

A story is never written twice: each draft keeps its source in the read-only field «Πηγή (αυτόματο)».

Run it by hand from Actions → Weekly tech news drafts → Run workflow (tick the box for a dry run), or locally:

```bash
DEEPSEEK_API_KEY=... npm run tech-news -- --dry-run
```
