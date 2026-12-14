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
| `/nea/` | News and announcements, from Sanity at build time |
| `/epikoinonia/` | Contact |
| `/studio` | Sanity Studio for writing posts. Not part of the public sitemap. |

## Sanity publish rebuild

Publishing a post in Studio stores the content in Sanity. The public HTML is rebuilt by GitHub Actions (`Deploy to Cloudflare Pages`) when:

- code is pushed to `main`
- the workflow is started by hand
- Sanity posts a `repository_dispatch` event of type `sanity-content-changed`
- the scheduled check (`Check Sanity for published changes`, every few minutes) sees a new or changed published post and starts the deploy. It runs apart from the deploy, so it never cancels one.

To wire the instant Sanity webhook (optional, faster than the schedule), create a GitHub PAT with `repo` scope and a Sanity token that can manage webhooks, then run:

```bash
SANITY_AUTH_TOKEN=... GITHUB_PAT=... npm run setup:sanity-webhook
```

Webhook target: `https://api.github.com/repos/ampegos/siscomputer-site/dispatches`  
Filter: `_type == "post"` · Dataset: `production` · Trigger: create, update, delete · Drafts off
