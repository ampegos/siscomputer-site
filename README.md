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
| `/ypiresies/` | Services, with prices and questions from Sanity |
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
- the scheduled check (`Check Sanity for published changes`, every few minutes) sees new or changed published content and starts the deploy. It runs apart from the deploy, so it never cancels one.

To wire the instant Sanity webhook (optional, faster than the schedule), create a GitHub PAT with `repo` scope and a Sanity token that can manage webhooks, then run:

```bash
SANITY_AUTH_TOKEN=... GITHUB_PAT=... npm run setup:sanity-webhook
```

Webhook target: `https://api.github.com/repos/ampegos/siscomputer-site/dispatches`  
Filter: `_type in ["post", "offer", "specialHours", "service", "shopSettings"]` · Dataset: `production` · Trigger: create, update, delete · Drafts off

### Links from an article

Two optional fields at the end of an article lead readers to the shop. **«Σχετική υπηρεσία»** (one of the pages of `src/data/service-pages.ts`) changes the help card under the article to that service, and lists the article on the service's page. **«Σχετική προσφορά»** shows the offer under the article only while it runs.

### «Συμπλήρωσε με AI»

In an article, the actions menu next to Publish has **«Συμπλήρωσε με AI»**. It fills only what is empty in the draft: the short description, the description of the photo (DeepSeek looks at the photo) and «Σχετική υπηρεσία». Offers have **«Περιγραφή φωτογραφίας με AI»**. Check the text, then Publish. Like the AI description below, they work only on the deployed site (`functions/api/describe.ts`).

### Scheduling

An article dated ahead stays off the site until the nightly rebuild of that day, shortly after midnight in Athens. Only the day counts, not the time.

## Offers

In `/studio` → «Προσφορές», create a document with the product, photo, offer price, optional original price (shown struck through with the discount percent), «Εμφάνιση από» and optional «Ισχύει έως». Publish it, and the site rebuilds as for a post.

Active offers (started, and not past their end date in Athens time) appear on `/prosfores/` and, up to 3, on the home page. «Σειρά» puts an offer first (smaller number first). An offer is hidden from the first day after «Ισχύει έως»: the deploy workflow also runs every night so this happens without an edit. With no end date it stays until it is unpublished or deleted.

**«Εξαντλήθηκε»** (actions menu next to Publish) takes a published offer off the site without deleting it; the same button, «Ξανά διαθέσιμο», brings it back. **«Ανανέωση»** sets a new last day and clears «Εξαντλήθηκε». Both change only those fields, so other unpublished edits stay unpublished. «Τεμάχια» at 0 does not hide an offer; it only lists it under «Θέλουν προσοχή».

### AI description

In an offer, write the model in «Προϊόν ή υπηρεσία» (for example «BROTHER HL-L6450DW»), optionally paste the maker's product page in «Σελίδα κατασκευαστή», then choose **«Γράψε περιγραφή με AI»** from the actions menu next to Publish. In about 10–30 seconds DeepSeek fills «Σύντομη περιγραφή» (the card) and «Πλήρης περιγραφή» (the offer's own page, `/prosfores/<slug>/`) in the draft. Check the features, then Publish. With a maker's page the features come from it; without one DeepSeek writes only what it knows, so check carefully.

«Τεμάχια (εσωτερικό)» is for the shop only: the site never shows it. The Sanity dataset is public, though, so someone using the API could read it.

How it works: the button stores a one-time code in the draft, then calls the Cloudflare Pages Function `functions/api/offer-description.ts`, which checks the code in Sanity, asks DeepSeek and returns the text. The DeepSeek key never reaches the browser. The deploy workflow copies `DEEPSEEK_API_KEY` and `SANITY_WRITE_TOKEN` (as `SANITY_TOKEN`) from the GitHub secrets into the Pages project. If that step warns, add them by hand in Cloudflare → Pages → siscomputer-site → Settings → Variables and Secrets.

The button only works on the deployed site (`https://siscomputer.gr/studio`), or locally with `npx wrangler pages dev dist` and a `.dev.vars` file holding the two keys; `npm run studio` and `npm run dev` have no `/api`.

## Holidays and announcements

`/studio` → «Αργίες και έκτακτο ωράριο»: closed days, short days, or only an announcement, for one day or a range. After Publish the door sign, the hours list and the search-engine data follow it, and the site returns to the usual hours («Στοιχεία καταστήματος») by itself. The optional message shows above the header of every page, from 7 days before unless another day is set. When two entries cover the same day, the one that starts later wins. Google Maps hours are changed separately, in the Google Business Profile.

## Shop details

`/studio` → «Στοιχεία καταστήματος» is a single document with the shop's phone, email, usual hours and team. It opens with the values of `shopDefaults` in `src/data/site.ts`, which the site uses until it is published, and for any field left empty. The address, the name and the Facebook page stay in `src/data/site.ts`. Pages read it through `getShop()` in `src/sanity/shop.ts`.

If the Sanity webhook is set, run `npm run setup:sanity-webhook` once more after adding a document type to its filter.

## Services

`/studio` → «Υπηρεσίες και τιμές» has one fixed document per service of `src/data/site.ts`: texts, indicative prices and questions. Until a document is published, the site shows the text of `site.ts`. To add or remove a service, edit `site.ts` and `ServiceIcon.astro`.

## «Θέλουν προσοχή»

Ready lists in the Studio: article drafts to check, articles dated ahead, without a photo or its description, or without a related service; offers that end within 7 days, have ended, miss a photo, its description or a text, or are sold out.

## Daily blog drafts

The blog explains technology and AI to people who are not technical. Every morning the `Daily blog draft` workflow writes **one article** and saves it in Sanity as a **draft**, each day in another column. Nothing is published: open `/studio`, read and fix the draft, then press Publish. The site rebuilds as for any other post.

| Column (kind) | Written from | Type in `feeds.json` |
|---|---|---|
| «Από τον πάγκο» | The oldest unused note in Studio → «Σημειώσεις για άρθρα» | – |
| «Συμβουλές», «AI στην πράξη» | First the shop's topics in Studio → «Θέματα για άρθρα», then the feeds | – |
| «AI στην πράξη» | The best AI how-to | `tips` |
| «Συμβουλές» | The best advice for computers and phones, not about AI | `advice` |
| «Τι αλλάζει» | The best AI news | `news` |
| «Τεχνολογία» | The best technology news, not about AI | `tech` |

**Order** (`scripts/tech-news/rotation.ts`). A note goes first, unless the latest article was from a note too. Otherwise it is the turn of the column that has waited the longest. When it has nothing good enough, the next one is tried, but never the column of the latest article. A day when none has anything good ends without an article.

**Topics.** A subject customers ask about, its column, optionally what you tell them («Τι λέμε στους πελάτες») and the months it is for. In their column, topics come before the feeds: this month's first, then the oldest. A topic with your lines is written from them and from any sources found in the feeds, even with none; a topic without lines waits until two sources are found. Up to 3 topics are tried per run. Topics have no Publish button, like notes. The first run adds 20 starting topics from `scripts/tech-news/topics.json` once; edit or delete them freely.

**Notes.** A few lines on what happened or what a customer asked, what you found, and what you advise (required), with an optional photo. Notes have no Publish button: they stay drafts, which the public Sanity API does not show. Do not write customers' names or details. A used note is marked «Έγινε άρθρο».

**Voice.** `scripts/tech-news/voice.md` (in Greek) says who speaks, how, and what is never written. Edit it to change how the articles sound; no code changes are needed.

How it chooses and writes:

- One article a day, by the date in Greece, runs by hand included. Tick `ignore_limit` to write another. A dry run ignores the limit.
- Scoring favours Windows, Android and iPhone or iPad, the month in Greece, and how-tos over first-person pieces. Greek sources are in the feeds too; nothing of their wording may stay in an article.
- DeepSeek reads the titles of all the stories of `maxAgeDays`, shortlists up to 25, and scores each from 0 to 5 on four things: useful in daily life, fits the column and ordinary people, applies in Greece, still true in two weeks. Under `minScore` (15 of 20 for `tips` and `advice`, 16 for `news`, 17 for `tech`) nothing is written.
- An article from the feeds combines 2–4 sources: the chosen story and others on the same subject, each from another site. A subject that only one site covers is skipped. So is a feature that has not come to Greece yet, judged first from the title and then from the sources' texts. The sources used are linked at the end of the article.
- It writes from the note or the sources' full texts, in the voice of `voice.md`, as a new article and not a translation. Then a second pass, the editor, removes what the material does not support and rewrites what breaks the guide. An article from the feeds that claims experience of the shop («δοκιμάσαμε», «μας έφεραν») is dropped.
- When a source cannot be read, or the writing fails or is rejected, the next story takes its place. A note that fails stays for the next run. If errors leave the run with no article at all, the workflow fails.
- The last lines of the log say how many tokens the run used and about what it cost. The prices are in `scripts/tech-news/cost.ts`. The workflow starts at 04:30 UTC, before DeepSeek's expensive hours.
- The reason is in the draft's read-only field «Γιατί επιλέχθηκε (αυτόματο)», and the top 5 of each type in the workflow's log.
- The photo: the note's own, or a stock one. DeepSeek suggests searches for what the photo should show, the script gathers candidates from Pixabay (and Pexels), and DeepSeek picks the one that fits and writes its Greek alt text from the photo's tags.

To add a source, add `{ "type": "tips", "name": "...", "url": "<RSS URL>" }` to `feeds`. The type is `tips`, `advice`, `news`, `tech` or `extra`, or a list like `["news", "tech"]`; an `extra` feed never gives a subject, only more sources for one.

One-time setup, in GitHub → Settings → Secrets and variables → Actions:

- Secret `DEEPSEEK_API_KEY`: the DeepSeek API key.
- Secret `SANITY_WRITE_TOKEN`: a Sanity token with the **Editor** role (sanity.io/manage → project → API → Tokens).
- Secret `PIXABAY_API_KEY` (optional): a free key from pixabay.com (log in, then see pixabay.com/api/docs). Each article then gets a landscape photo, downloaded into Sanity and credited at the end of the text as «Εικόνα: <author> στο Pixabay». Without a photo key, or when nothing fits, the article has no image and the site shows the logo.
- Secret `PEXELS_API_KEY` (optional): a Pexels key, used when Pixabay has no key or finds nothing.
- Variable `DEEPSEEK_MODEL` (optional): another DeepSeek model, default `deepseek-flash`.

A story is never written twice: each draft from the feeds keeps its main source in the read-only field «Πηγή (αυτόματο)», and the last 400 stories are also kept in the private Sanity document `techNews.log`, so a draft you delete is not proposed again.

Run it by hand from Actions → Daily blog draft → Run workflow (tick the box for a dry run, or choose a column), or locally:

```bash
DEEPSEEK_API_KEY=... npm run tech-news -- --dry-run --kind=advice
```
