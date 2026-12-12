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

This repository does not deploy the site and does not change DNS. When the project is connected to Cloudflare Pages, use:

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

Publishing a post in Studio stores the content in Sanity. The public HTML is rebuilt by GitHub Actions (`Deploy to Cloudflare Pages`) when code is pushed to `main`, or when Sanity sends a `repository_dispatch` event of type `sanity-content-changed`.

Webhook target: `https://api.github.com/repos/ampegos/siscomputer-site/dispatches`  
Header: `Authorization: Bearer <github-pat-with-repo-scope>`  
Filter: `_type == "post"`  
Dataset: `production`  
Trigger: create, update, delete  

Projection:

```groq
{
  "event_type": "sanity-content-changed",
  "client_payload": {
    "documentId": _id,
    "documentType": _type
  }
}
```
