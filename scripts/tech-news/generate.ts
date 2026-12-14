/**
 * Weekly tech articles → Sanity drafts.
 *
 * Reads the RSS/Atom feeds in feeds.json, which are of two types: "news" (tech
 * news) and "tips" (how-tos, tricks and hacks for Windows, Linux, Android and
 * iOS). For each slot in feeds.json, DeepSeek picks the most useful stories of
 * that type, avoiding topics written in the last 60 days, and writes an original
 * Greek article from the source's full text (not a translation). Articles are
 * saved in Sanity as drafts: news as «Τεχνολογία», tips as «Συμβουλές». Nothing
 * is published: a person reviews and publishes in Studio.
 *
 * Each article also gets a free photo. Candidates come from Pixabay first and
 * then Pexels, and DeepSeek picks the one that fits and describes it in Greek.
 * The photo is downloaded into Sanity (both forbid hotlinking) and credited at
 * the end of the text. Without either key, or when nothing fits, the article is
 * saved without an image and the site shows the logo.
 *
 * Env:
 *   DEEPSEEK_API_KEY    required
 *   SANITY_WRITE_TOKEN  required unless --dry-run (Editor token)
 *   PIXABAY_API_KEY     optional, for the article photo
 *   PEXELS_API_KEY      optional, for the article photo
 *   DEEPSEEK_MODEL      optional, default deepseek-flash
 *
 * Flags:
 *   --dry-run           print the articles instead of saving them
 */
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { apiVersion, dataset, projectId } from "../../src/sanity/api.ts";
import { greekSlug } from "../../src/sanity/slug.ts";
import type { PostKind } from "../../src/sanity/kinds.ts";

type StoryType = "news" | "tips";

type Config = {
  slots: { type: StoryType; count: number }[];
  maxAgeDays: Record<StoryType, number>;
  feeds: { type: StoryType; name: string; url: string }[];
};

type Candidate = {
  type: StoryType;
  source: string;
  title: string;
  url: string;
  summary: string;
  /** Full article text when the feed carries it (content:encoded). */
  content: string;
  date: Date;
};

type Section = {
  heading?: string;
  paragraphs?: string[];
  bullets?: string[];
  numbered?: string[];
};

type Draft = {
  title: string;
  excerpt: string;
  sections: Section[];
  imageQueries?: string[];
};

type Photo = {
  provider: "pixabay" | "pexels";
  id: string;
  /** The photo's page on the provider, for the credit. */
  pageUrl: string;
  author: string;
  downloadUrl: string;
  /** Tags or English description from the provider. */
  tags: string;
};

const providers = {
  pixabay: { name: "Pixabay", url: "https://pixabay.com" },
  pexels: { name: "Pexels", url: "https://www.pexels.com" },
} as const;

const kinds: Record<StoryType, PostKind> = { news: "technologia", tips: "symvoules" };
const MAX_CANDIDATES = 60;
const RECENT_DAYS = 60;
const SOURCE_TEXT_LIMIT = 12_000;
const USER_AGENT = "Mozilla/5.0 (compatible; tech-news-bot/1.0)";

const dryRun = process.argv.includes("--dry-run");
const deepseekKey = process.env.DEEPSEEK_API_KEY;
const sanityToken = process.env.SANITY_WRITE_TOKEN;
const pixabayKey = process.env.PIXABAY_API_KEY;
const pexelsKey = process.env.PEXELS_API_KEY;
const model = process.env.DEEPSEEK_MODEL || "deepseek-flash";

if (!deepseekKey) fail("Set DEEPSEEK_API_KEY.");
if (!dryRun && !sanityToken) fail("Set SANITY_WRITE_TOKEN, or run with --dry-run.");
if (!pixabayKey && !pexelsKey) {
  console.warn("Neither PIXABAY_API_KEY nor PEXELS_API_KEY is set: articles will have no image.");
}

const config: Config = JSON.parse(
  await readFile(new URL("./feeds.json", import.meta.url), "utf8"),
);

const sanityBase = `https://${projectId}.api.sanity.io/v${apiVersion}/data`;
const sanityHeaders: Record<string, string> = sanityToken
  ? { Authorization: `Bearer ${sanityToken}` }
  : {};

// 1. Collect stories from every feed.
const collected = (await Promise.all(config.feeds.map(readFeed))).flat();

// 2. What is already written: source URLs, slugs, photos, and recent titles.
const recentSince = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000).toISOString();
const existing = await sanityQuery<{
  urls: string[];
  slugs: string[];
  photos: string[];
  recent: string[];
}>(
  `{"urls": *[_type == "post" && defined(sourceUrl)].sourceUrl,
    "slugs": *[_type == "post" && defined(slug.current)].slug.current,
    "photos": *[_type == "sanity.imageAsset" && source.name in ["pixabay", "pexels"]]{
      "key": source.name + ":" + source.id
    }.key,
    "recent": *[_type == "post" && kind in ["technologia", "symvoules"] && publishedAt > "${recentSince}"]
      | order(publishedAt desc).title}`,
);
const usedUrls = new Set(existing.urls);
const usedSlugs = new Set(existing.slugs);
const usedPhotos = new Set(existing.photos);
const recentTitles = [...new Set(existing.recent)];

// 3. Pick stories for each slot.
const picks: Candidate[] = [];
for (const slot of config.slots) {
  const since = Date.now() - (config.maxAgeDays[slot.type] ?? 7) * 24 * 60 * 60 * 1000;
  const seen = new Set<string>();
  const candidates = collected
    .filter((item) => item.type === slot.type)
    .filter((item) => item.date.getTime() >= since && !usedUrls.has(item.url))
    .filter((item) => (seen.has(item.url) ? false : (seen.add(item.url), true)))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, MAX_CANDIDATES);

  console.log(`${slot.type}: ${candidates.length} new candidates.`);
  if (candidates.length === 0) continue;

  const avoid = [...recentTitles, ...picks.map((item) => item.title)];
  const chosen = await pickStories(slot.type, candidates, slot.count, avoid);
  picks.push(...chosen);
}

if (picks.length === 0) {
  console.log("Nothing new to write.");
  process.exit(0);
}
console.log(`Picked:\n${picks.map((item) => `  - [${item.type}] ${item.title} (${item.source})`).join("\n")}`);

// 4–6. Write each article and save it as a draft.
for (const story of picks) {
  const sourceText = await readSourceText(story);
  const draft = await writeArticle(story, sourceText);
  const slug = uniqueSlug(greekSlug(draft.title) || greekSlug(story.title));
  const chosen = await choosePhoto(draft);
  const mainImage = chosen && !dryRun ? await uploadPhoto(chosen.photo, chosen.alt) : undefined;
  const credited = dryRun ? chosen?.photo : mainImage ? chosen?.photo : undefined;
  const doc = {
    _id: `drafts.${randomUUID()}`,
    _type: "post",
    title: draft.title.trim(),
    slug: { _type: "slug", current: slug },
    kind: kinds[story.type],
    publishedAt: new Date().toISOString(),
    excerpt: clip(draft.excerpt.trim(), 220),
    ...(mainImage ? { mainImage } : {}),
    body: toPortableText(draft, story, credited),
    sourceUrl: story.url,
  };

  if (dryRun) {
    console.log(`\n=== [${doc.kind}] ${doc.title}\n/${slug}/\n${doc.excerpt}\n`);
    console.log(`Κείμενο πηγής: ${sourceText.length} χαρακτήρες`);
    console.log(
      chosen
        ? `Εικόνα (${providers[chosen.photo.provider].name}): ${chosen.photo.pageUrl}\nAlt: ${chosen.alt}\n`
        : "Εικόνα: καμία\n",
    );
    console.log(plainText(draft, story, credited));
    continue;
  }

  await sanityMutate([{ createIfNotExists: doc }]);
  console.log(`Saved draft: [${doc.kind}] ${doc.title}`);
}

console.log(dryRun ? "\nDry run: nothing was saved." : "\nDone. Review the drafts in Studio and publish.");

// ---------------------------------------------------------------------------
// Feeds and source text

async function readFeed(feed: Config["feeds"][number]): Promise<Candidate[]> {
  try {
    const response = await fetch(feed.url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" }).parse(
      await response.text(),
    );

    const rssItems = asArray(xml?.rss?.channel?.item);
    const atomItems = asArray(xml?.feed?.entry);
    const items = rssItems.length > 0 ? rssItems : atomItems;

    return items
      .map((item: any): Candidate | null => {
        const title = stripHtml(text(item.title));
        const url = rssItems.length > 0 ? text(item.link) : atomLink(item.link);
        const summary = clip(stripHtml(text(item.description ?? item.summary ?? item.content)), 600);
        const content = htmlToText(text(item["content:encoded"] ?? item.content));
        const date = new Date(text(item.pubDate ?? item.published ?? item.updated ?? item["dc:date"]));
        if (!title || !url || Number.isNaN(date.getTime())) return null;
        return {
          type: feed.type,
          source: feed.name,
          title,
          url: url.trim(),
          summary: summary || clip(content, 600),
          content,
          date,
        };
      })
      .filter((item): item is Candidate => item !== null);
  } catch (error) {
    console.warn(`Skipped ${feed.name}: ${(error as Error).message}`);
    return [];
  }
}

/**
 * Full text of the source article, so DeepSeek writes from facts and not from a
 * short summary: the feed's own content when long enough, else the page.
 */
async function readSourceText(story: Candidate): Promise<string> {
  if (story.content.length >= 1500) return clip(story.content, SOURCE_TEXT_LIMIT);
  try {
    const response = await fetch(story.url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const pageText = htmlToText(await response.text());
    if (pageText.length >= 500) return clip(pageText, SOURCE_TEXT_LIMIT);
    throw new Error("too little text on the page");
  } catch (error) {
    console.warn(`Using the feed summary for "${story.title}": ${(error as Error).message}`);
    return story.content || story.summary;
  }
}

/** Readable text of an HTML page or fragment: headings, paragraphs and list items. */
function htmlToText(html: string): string {
  if (!html) return "";
  const cleaned = html.replace(/<(script|style|noscript|svg|nav|footer|aside|form)\b[\s\S]*?<\/\1>/gi, " ");
  const articles = [...cleaned.matchAll(/<article\b[\s\S]*?<\/article>/gi)].map((match) => match[0]);
  const scope = articles.length > 0
    ? articles.reduce((longest, item) => (item.length > longest.length ? item : longest))
    : cleaned;

  const parts = [...scope.matchAll(/<(h2|h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((match) => {
      const value = stripHtml(match[2]);
      if (!value) return "";
      const tag = match[1].toLowerCase();
      return tag === "li" ? `- ${value}` : tag.startsWith("h") ? `## ${value}` : value;
    })
    .filter((value) => value.length > 1);

  return parts.length > 0 ? parts.join("\n") : stripHtml(scope);
}

// ---------------------------------------------------------------------------
// DeepSeek: picking and writing

async function pickStories(
  type: StoryType,
  list: Candidate[],
  count: number,
  avoid: string[],
): Promise<Candidate[]> {
  const numbered = list
    .map((item, index) => `[${index}] ${item.source}: ${item.title}\n${clip(item.summary, 300)}`)
    .join("\n\n");
  const avoidText = avoid.length > 0
    ? `\n\nAlready written recently (do NOT pick the same or a very similar topic):\n${avoid.map((title) => `- ${title}`).join("\n")}`
    : "";

  const instructions = type === "news"
    ? `You choose tech news for the blog of SIScomputer, a computer shop in Greece that sells and repairs PCs, laptops, phones and peripherals.
Pick the ${count} stories most useful or interesting to its everyday customers: new hardware, prices, security warnings and scams, Windows/Android/iPhone updates.
Avoid pure business news (funding, lawsuits, layoffs), deals and sales, politics and very niche topics. Prefer stories on different subjects.`
    : `You choose practical guides for the blog of SIScomputer, a computer shop in Greece that sells and repairs PCs, laptops, phones and peripherals.
Pick the ${count} articles that teach an everyday user something they can do themselves: how-tos, tricks, hidden settings, keyboard shortcuts, fixes for common problems, ways to speed up, secure or back up a device.
Avoid product reviews, buying guides, deals, news, opinion pieces, and anything for developers or system administrators.
The picks must be about DIFFERENT platforms (Windows, Android, iPhone/iOS, Linux, or general) and, when possible, a platform not covered by the recent articles below.`;

  const result = await deepseek<{ picks: { index: number; platform?: string }[] }>(
    `${instructions}
Reply only with JSON, for example: {"picks": [{"index": 3, "platform": "windows"}, {"index": 17, "platform": "android"}]}`,
    `${numbered}${avoidText}`,
  );

  const picked = (result.picks ?? [])
    .filter((pick) => Number.isInteger(pick?.index) && list[pick.index])
    .map((pick) => {
      console.log(`  ${type} pick: ${list[pick.index].title}${pick.platform ? ` [${pick.platform}]` : ""}`);
      return list[pick.index];
    });
  if (picked.length === 0) console.warn(`DeepSeek picked no ${type} stories.`);
  return [...new Set(picked)].slice(0, count);
}

function commonRules(): string {
  return `Do not translate the source sentence by sentence and do not copy its wording: write it in your own words, in natural, simple Greek.
Use only facts from the source text; no made-up facts, prices, dates or steps. If something is unknown, say so.
Do not mention the shop or sell anything. Do not include a source line; it is added automatically.
Also suggest 3 stock photo searches in English that describe what a fitting photo SHOWS (concrete objects and scenes, 2–4 words, no brand names, logos or specific people), from most specific to most general, e.g. ["hand holding smartphone qr code", "smartphone camera scanning", "smartphone"].`;
}

function newsPrompt(): string {
  return `You write short tech articles in Greek for the blog of SIScomputer, a computer shop in Greece.
Write an ORIGINAL article about the news story you are given: explain it, add context, and say what it means for an ordinary user in Greece.
Length 300–500 words. The last section must have the heading "Τι σημαίνει για εσάς" with practical advice.
${commonRules()}

Reply only with JSON in this shape:
{
  "title": "Greek headline, max 90 characters",
  "excerpt": "Greek summary, max 200 characters",
  "imageQueries": ["specific search", "broader search", "general search"],
  "sections": [
    { "paragraphs": ["intro paragraph", "..."] },
    { "heading": "Greek subheading", "paragraphs": ["..."], "bullets": ["optional list item"] },
    { "heading": "Τι σημαίνει για εσάς", "paragraphs": ["..."] }
  ]
}`;
}

function tipsPrompt(): string {
  return `You write practical guides in Greek for the blog of SIScomputer, a computer shop in Greece, for everyday users who are not technical.
Write an ORIGINAL step-by-step guide based on the article you are given. Title like «Πώς να …» or «N κόλπα για …».
Length 300–600 words. Structure:
- a short intro: what the reader will achieve and on which device or system (e.g. Windows 11, Android, iPhone);
- "Τι θα χρειαστείτε" only if something is needed;
- the steps as a numbered list, one action per step. Name menus, settings and buttons as they appear in the Greek version of Windows, Android or iOS, and put the English name in parentheses when you are not sure of the Greek one;
- "Προσοχή" when a step has a risk (registry, deleting data, root, warranty);
- "Χρήσιμο να ξέρετε" with one or two related tips from the source.
If the source has several tricks, keep the most useful ones, each with its own subheading and steps.
${commonRules()}

Reply only with JSON in this shape:
{
  "title": "Greek title, max 90 characters",
  "excerpt": "Greek summary, max 200 characters",
  "imageQueries": ["specific search", "broader search", "general search"],
  "sections": [
    { "paragraphs": ["intro paragraph"] },
    { "heading": "Τι θα χρειαστείτε", "bullets": ["..."] },
    { "heading": "Greek subheading", "paragraphs": ["optional"], "numbered": ["step 1", "step 2"] },
    { "heading": "Προσοχή", "paragraphs": ["..."] },
    { "heading": "Χρήσιμο να ξέρετε", "paragraphs": ["..."] }
  ]
}`;
}

async function writeArticle(story: Candidate, sourceText: string): Promise<Draft> {
  const draft = await deepseek<Draft>(
    story.type === "tips" ? tipsPrompt() : newsPrompt(),
    `Source: ${story.source}\nTitle: ${story.title}\nURL: ${story.url}\n\nSource text:\n${sourceText}`,
  );

  if (!draft.title || !draft.excerpt || !Array.isArray(draft.sections) || draft.sections.length === 0) {
    fail(`DeepSeek returned an incomplete article for: ${story.title}`);
  }
  return draft;
}

async function deepseek<T>(system: string, user: string): Promise<T> {
  const response = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${deepseekKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
      max_tokens: 6000,
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok) fail(`DeepSeek error ${response.status}: ${await response.text()}`);

  const data = await response.json();
  const content: string = data?.choices?.[0]?.message?.content ?? "";
  if (!content.trim()) fail(`DeepSeek returned an empty reply (finish_reason: ${data?.choices?.[0]?.finish_reason}).`);
  try {
    return JSON.parse(content) as T;
  } catch {
    fail(`DeepSeek reply was not valid JSON:\n${content.slice(0, 500)}`);
  }
}

// ---------------------------------------------------------------------------
// Photos

/**
 * Gathers unused photos for the article's searches, lets DeepSeek pick the one
 * that fits and describe it in Greek. If none fits, tries broader fallbacks.
 */
async function choosePhoto(draft: Draft): Promise<{ photo: Photo; alt: string } | undefined> {
  if (!pixabayKey && !pexelsKey) return undefined;
  const queries = (draft.imageQueries ?? []).filter((item) => item?.trim()).slice(0, 3);
  const general = queries.at(-1) ?? "computer";

  const rounds: { label: string; strict: boolean; searches: () => Promise<Photo[]>[] }[] = [
    {
      label: "article searches",
      strict: true,
      searches: () => queries.flatMap((query) => [searchPixabay(query), searchPexels(query)]),
    },
    {
      label: "fallback searches",
      strict: false,
      searches: () => [
        searchPixabay(general, "computer"),
        searchPixabay("technology", "computer"),
        searchPexels("technology"),
      ],
    },
  ];

  for (const round of rounds) {
    const seen = new Set<string>();
    const found = (await Promise.all(round.searches())).flat().filter((photo) => {
      const id = `${photo.provider}:${photo.id}`;
      if (usedPhotos.has(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    const options = found.slice(0, 30);
    if (options.length === 0) continue;

    const chosen = await pickPhoto(draft, options, round.strict);
    if (chosen) {
      usedPhotos.add(`${chosen.photo.provider}:${chosen.photo.id}`);
      return chosen;
    }
    console.warn(`No fitting photo in the ${round.label}.`);
  }
  console.warn("No photo found: the article will have no image.");
  return undefined;
}

async function pickPhoto(
  draft: Draft,
  options: Photo[],
  strict: boolean,
): Promise<{ photo: Photo; alt: string } | undefined> {
  const list = options.map((photo, index) => `[${index}] ${photo.tags}`).join("\n");
  const result = await deepseek<{ pick: number | null; alt?: string }>(
    `You choose the main photo for a Greek tech article. Each photo is described only by its tags.
Pick the photo whose tags best match the article's subject and would look right at the top of it.
${strict
      ? "If none of them fits the subject, reply with \"pick\": null."
      : "Pick the closest one; reply with \"pick\": null only if every photo would be misleading or unrelated to technology."}
Then write a short Greek alt text (max 120 characters) describing what THAT photo shows, using only its tags; do not describe the article.
Reply only with JSON, for example: {"pick": 4, "alt": "Χέρι κρατά κινητό τηλέφωνο μπροστά σε laptop"}`,
    `Article title: ${draft.title}\nArticle summary: ${draft.excerpt}\n\nPhotos:\n${list}`,
  );

  const photo = Number.isInteger(result.pick) ? options[result.pick as number] : undefined;
  if (!photo) return undefined;
  return { photo, alt: clip((result.alt || draft.title).trim(), 160) };
}

async function searchPixabay(query: string, category?: string): Promise<Photo[]> {
  if (!pixabayKey) return [];
  const params = new URLSearchParams({
    key: pixabayKey,
    q: query.slice(0, 100),
    image_type: "photo",
    orientation: "horizontal",
    safesearch: "true",
    min_width: "1200",
    per_page: "10",
    ...(category ? { category } : {}),
  });
  try {
    const response = await fetch(`https://pixabay.com/api/?${params}`, {
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const hits: any[] = (await response.json()).hits ?? [];
    return hits.map((hit) => ({
      provider: "pixabay",
      id: String(hit.id),
      pageUrl: hit.pageURL,
      author: hit.user,
      downloadUrl: hit.largeImageURL,
      tags: hit.tags ?? "",
    }));
  } catch (error) {
    console.warn(`Pixabay search "${query}" failed: ${(error as Error).message}`);
    return [];
  }
}

async function searchPexels(query: string): Promise<Photo[]> {
  if (!pexelsKey) return [];
  const params = new URLSearchParams({ query, orientation: "landscape", per_page: "10" });
  try {
    const response = await fetch(`https://api.pexels.com/v1/search?${params}`, {
      headers: { Authorization: pexelsKey },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const photos: any[] = (await response.json()).photos ?? [];
    return photos.map((photo) => ({
      provider: "pexels",
      id: String(photo.id),
      pageUrl: photo.url,
      author: photo.photographer,
      downloadUrl: photo.src.large2x,
      tags: photo.alt ?? "",
    }));
  } catch (error) {
    console.warn(`Pexels search "${query}" failed: ${(error as Error).message}`);
    return [];
  }
}

/** Uploads the photo to Sanity and returns the value for the mainImage field. */
async function uploadPhoto(photo: Photo, alt: string) {
  try {
    const image = await fetch(photo.downloadUrl, { signal: AbortSignal.timeout(60_000) });
    if (!image.ok) throw new Error(`download HTTP ${image.status}`);

    const params = new URLSearchParams({
      filename: `${photo.provider}-${photo.id}.jpg`,
      creditLine: `${photo.author} / ${providers[photo.provider].name}`,
      sourceName: photo.provider,
      sourceId: photo.id,
      sourceUrl: photo.pageUrl,
    });
    const response = await fetch(`https://${projectId}.api.sanity.io/v${apiVersion}/assets/images/${dataset}?${params}`, {
      method: "POST",
      headers: { ...sanityHeaders, "Content-Type": image.headers.get("content-type") || "image/jpeg" },
      body: Buffer.from(await image.arrayBuffer()),
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`upload HTTP ${response.status}: ${await response.text()}`);

    const asset = (await response.json()).document;
    return { _type: "image", asset: { _type: "reference", _ref: asset._id }, alt };
  } catch (error) {
    console.warn(`Photo upload failed, saving without image: ${(error as Error).message}`);
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Sanity

async function sanityQuery<T>(query: string): Promise<T> {
  const params = new URLSearchParams({ query, perspective: sanityToken ? "raw" : "published" });
  const response = await fetch(`${sanityBase}/query/${dataset}?${params}`, { headers: sanityHeaders });
  if (!response.ok) fail(`Sanity query failed ${response.status}: ${await response.text()}`);
  return (await response.json()).result as T;
}

async function sanityMutate(mutations: unknown[]): Promise<void> {
  const response = await fetch(`${sanityBase}/mutate/${dataset}`, {
    method: "POST",
    headers: { ...sanityHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({ mutations }),
  });
  if (!response.ok) fail(`Sanity write failed ${response.status}: ${await response.text()}`);
}

function toPortableText(draft: Draft, story: Candidate, photo?: Photo) {
  const blocks: unknown[] = [];
  const block = (value: string, style = "normal", extra: object = {}) => ({
    _type: "block",
    _key: key(),
    style,
    markDefs: [],
    children: [{ _type: "span", _key: key(), text: value.trim(), marks: [] }],
    ...extra,
  });

  for (const section of draft.sections) {
    if (section.heading?.trim()) blocks.push(block(section.heading, "h2"));
    for (const paragraph of section.paragraphs ?? []) {
      if (paragraph?.trim()) blocks.push(block(paragraph));
    }
    for (const bullet of section.bullets ?? []) {
      if (bullet?.trim()) blocks.push(block(bullet, "normal", { listItem: "bullet", level: 1 }));
    }
    for (const step of section.numbered ?? []) {
      if (step?.trim()) blocks.push(block(step, "normal", { listItem: "number", level: 1 }));
    }
  }

  const linkKey = key();
  blocks.push({
    _type: "block",
    _key: key(),
    style: "normal",
    markDefs: [{ _type: "link", _key: linkKey, href: story.url }],
    children: [
      { _type: "span", _key: key(), text: "Πηγή: ", marks: ["em"] },
      { _type: "span", _key: key(), text: story.source, marks: ["em", linkKey] },
    ],
  });

  if (photo) {
    const photoKey = key();
    const providerKey = key();
    const provider = providers[photo.provider];
    blocks.push({
      _type: "block",
      _key: key(),
      style: "normal",
      markDefs: [
        { _type: "link", _key: photoKey, href: photo.pageUrl },
        { _type: "link", _key: providerKey, href: provider.url },
      ],
      children: [
        { _type: "span", _key: key(), text: "Εικόνα: ", marks: ["em"] },
        { _type: "span", _key: key(), text: photo.author, marks: ["em", photoKey] },
        { _type: "span", _key: key(), text: " στο ", marks: ["em"] },
        { _type: "span", _key: key(), text: provider.name, marks: ["em", providerKey] },
      ],
    });
  }
  return blocks;
}

function plainText(draft: Draft, story: Candidate, photo?: Photo): string {
  const lines: string[] = [];
  for (const section of draft.sections) {
    if (section.heading) lines.push(`## ${section.heading}`);
    lines.push(...(section.paragraphs ?? []));
    lines.push(...(section.bullets ?? []).map((bullet) => `  • ${bullet}`));
    lines.push(...(section.numbered ?? []).map((step, index) => `  ${index + 1}. ${step}`));
  }
  lines.push(`Πηγή: ${story.source} — ${story.url}`);
  if (photo) lines.push(`Εικόνα: ${photo.author} στο ${providers[photo.provider].name} — ${photo.pageUrl}`);
  return lines.join("\n\n");
}

// ---------------------------------------------------------------------------
// Helpers

function uniqueSlug(base: string): string {
  let slug = base || "neo-texnologias";
  for (let n = 2; usedSlugs.has(slug); n += 1) slug = `${base}-${n}`;
  usedSlugs.add(slug);
  return slug;
}

function atomLink(link: unknown): string {
  const links = asArray(link);
  const alternate = links.find((item: any) => !item?.["@_rel"] || item["@_rel"] === "alternate");
  return text((alternate as any)?.["@_href"] ?? alternate);
}

function text(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "object" && "#text" in (value as object)) return String((value as any)["#text"]);
  return "";
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&hellip;/g, "…")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}

function asArray<T>(value: T | T[] | undefined): T[] {
  return value == null ? [] : Array.isArray(value) ? value : [value];
}

function key(): string {
  return randomUUID().replace(/-/g, "").slice(0, 12);
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
