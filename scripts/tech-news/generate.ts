/**
 * Weekly tech news → Sanity drafts.
 *
 * Reads the RSS/Atom feeds in feeds.json, asks DeepSeek to pick the most useful
 * stories for the shop's customers, has it write an original Greek article for
 * each (not a translation), and saves them in Sanity as drafts of kind
 * "Τεχνολογία". Nothing is published: a person reviews and publishes in Studio.
 *
 * Each article also gets a free photo, from Pixabay first and then Pexels,
 * downloaded into Sanity (both forbid hotlinking) and credited at the end of
 * the text. Without either key, or when nothing fits, the article is saved
 * without an image and the site shows the logo.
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

type Config = {
  articlesPerRun: number;
  maxAgeDays: number;
  feeds: { name: string; url: string }[];
};

type Candidate = {
  source: string;
  title: string;
  url: string;
  summary: string;
  date: Date;
};

type Draft = {
  title: string;
  excerpt: string;
  sections: { heading?: string; paragraphs?: string[]; bullets?: string[] }[];
  imageQueries?: string[];
  imageAlt?: string;
};

type Photo = {
  provider: "pixabay" | "pexels";
  id: string;
  /** The photo's page on the provider, for the credit. */
  pageUrl: string;
  author: string;
  downloadUrl: string;
  alt: string;
};

const providers = {
  pixabay: { name: "Pixabay", url: "https://pixabay.com" },
  pexels: { name: "Pexels", url: "https://www.pexels.com" },
} as const;

const KIND: PostKind = "technologia";
const MAX_CANDIDATES = 60;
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

// 1. Collect recent stories from every feed.
const since = Date.now() - config.maxAgeDays * 24 * 60 * 60 * 1000;
const collected = (await Promise.all(config.feeds.map(readFeed))).flat();

// 2. Skip stories already written (published or draft).
const existing = await sanityQuery<{ urls: string[]; slugs: string[]; photos: string[] }>(
  `{"urls": *[_type == "post" && defined(sourceUrl)].sourceUrl,
    "slugs": *[_type == "post" && defined(slug.current)].slug.current,
    "photos": *[_type == "sanity.imageAsset" && source.name in ["pixabay", "pexels"]]{
      "key": source.name + ":" + source.id
    }.key}`,
);
const usedUrls = new Set(existing.urls);
const usedSlugs = new Set(existing.slugs);
const usedPhotos = new Set(existing.photos);

const seen = new Set<string>();
const candidates = collected
  .filter((item) => item.date.getTime() >= since && !usedUrls.has(item.url))
  .filter((item) => (seen.has(item.url) ? false : (seen.add(item.url), true)))
  .sort((a, b) => b.date.getTime() - a.date.getTime())
  .slice(0, MAX_CANDIDATES);

console.log(`${collected.length} stories read, ${candidates.length} new candidates.`);
if (candidates.length === 0) {
  console.log("Nothing new to write.");
  process.exit(0);
}

// 3. Pick the best stories.
const picks = await pickStories(candidates, config.articlesPerRun);
console.log(`Picked:\n${picks.map((item) => `  - ${item.title} (${item.source})`).join("\n")}`);

// 4–6. Write each article and save it as a draft.
for (const story of picks) {
  const draft = await writeArticle(story);
  const slug = uniqueSlug(greekSlug(draft.title) || greekSlug(story.title));
  const photo = await findPhoto(draft.imageQueries ?? []);
  const imageAlt = (draft.imageAlt || photo?.alt || draft.title).trim();
  const mainImage = photo && !dryRun ? await uploadPhoto(photo, imageAlt) : undefined;
  const doc = {
    _id: `drafts.${randomUUID()}`,
    _type: "post",
    title: draft.title.trim(),
    slug: { _type: "slug", current: slug },
    kind: KIND,
    publishedAt: new Date().toISOString(),
    excerpt: clip(draft.excerpt.trim(), 220),
    ...(mainImage ? { mainImage } : {}),
    body: toPortableText(draft, story, mainImage ? photo : undefined),
    sourceUrl: story.url,
  };

  if (dryRun) {
    console.log(`\n=== ${doc.title}\n/${slug}/\n${doc.excerpt}\n`);
    console.log(photo ? `Εικόνα (${providers[photo.provider].name}): ${photo.pageUrl}\nAlt: ${imageAlt}\n` : "Εικόνα: καμία\n");
    console.log(plainText(draft, story, photo));
    continue;
  }

  await sanityMutate([{ createIfNotExists: doc }]);
  console.log(`Saved draft: ${doc.title}`);
}

console.log(dryRun ? "\nDry run: nothing was saved." : "\nDone. Review the drafts in Studio and publish.");

// ---------------------------------------------------------------------------

async function readFeed(feed: Config["feeds"][number]): Promise<Candidate[]> {
  try {
    const response = await fetch(feed.url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; tech-news-bot/1.0)" },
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
        const summary = clip(
          stripHtml(text(item.description ?? item.summary ?? item.content ?? item["content:encoded"])),
          600,
        );
        const date = new Date(text(item.pubDate ?? item.published ?? item.updated ?? item["dc:date"]));
        if (!title || !url || Number.isNaN(date.getTime())) return null;
        return { source: feed.name, title, url: url.trim(), summary, date };
      })
      .filter((item): item is Candidate => item !== null);
  } catch (error) {
    console.warn(`Skipped ${feed.name}: ${(error as Error).message}`);
    return [];
  }
}

async function pickStories(list: Candidate[], count: number): Promise<Candidate[]> {
  const numbered = list
    .map((item, index) => `[${index}] ${item.source}: ${item.title}\n${item.summary}`)
    .join("\n\n");

  const result = await deepseek<{ picks: number[] }>(
    `You choose tech news for the blog of SIScomputer, a computer shop in Greece that sells and repairs PCs, laptops, phones and peripherals.
Pick the ${count} stories most useful or interesting to its everyday customers: new hardware, prices, security warnings, Windows/Android/iPhone updates, practical tips.
Avoid pure business news (funding, lawsuits, layoffs), politics and very niche topics. Prefer stories on different subjects.
Reply only with JSON, for example: {"picks": [3, 17]}`,
    numbered,
  );

  const picked = (result.picks ?? [])
    .filter((index) => Number.isInteger(index) && list[index])
    .map((index) => list[index]);
  if (picked.length === 0) fail("DeepSeek picked no stories.");
  return [...new Set(picked)].slice(0, count);
}

async function writeArticle(story: Candidate): Promise<Draft> {
  const draft = await deepseek<Draft>(
    `You write short tech articles in Greek for the blog of SIScomputer, a computer shop in Greece.
Write an ORIGINAL article in natural, simple Greek about the news story you are given. Do not translate the source text sentence by sentence and do not copy its wording: explain the news in your own words, add context, and say what it means for an ordinary user in Greece.
Length 300–500 words. No made-up facts, prices or dates beyond what the story says; if something is unknown, say so.
Do not mention the shop or sell anything. Do not include a source line; it is added automatically.
The last section must have the heading "Τι σημαίνει για εσάς" with practical advice.
Also suggest stock photo searches in English for a generic photo that fits the article (objects and scenes, not brand logos or specific people), from most specific to most general, e.g. ["graphics card pc", "computer hardware", "technology"], and a short Greek alt text describing such a photo.

Reply only with JSON in this shape:
{
  "title": "Greek headline, max 90 characters",
  "excerpt": "Greek summary, max 200 characters",
  "imageQueries": ["specific search", "broader search", "general search"],
  "imageAlt": "Greek description of the photo",
  "sections": [
    { "paragraphs": ["intro paragraph", "..."] },
    { "heading": "Greek subheading", "paragraphs": ["..."], "bullets": ["optional list item"] },
    { "heading": "Τι σημαίνει για εσάς", "paragraphs": ["..."] }
  ]
}`,
    `Source: ${story.source}\nTitle: ${story.title}\nURL: ${story.url}\nSummary: ${story.summary}`,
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
      max_tokens: 4000,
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

/** First landscape photo not used before: each search on Pixabay, then on Pexels. */
async function findPhoto(queries: string[]): Promise<Photo | undefined> {
  const searches = [...queries, "technology"].filter((item) => item?.trim());
  const sources = [
    pixabayKey ? searchPixabay : undefined,
    pexelsKey ? searchPexels : undefined,
  ].filter((item) => item !== undefined);

  for (const search of sources) {
    for (const query of searches) {
      try {
        const photo = (await search(query)).find(
          (item) => !usedPhotos.has(`${item.provider}:${item.id}`),
        );
        if (photo) {
          usedPhotos.add(`${photo.provider}:${photo.id}`);
          return photo;
        }
      } catch (error) {
        console.warn(`Photo search "${query}" failed: ${(error as Error).message}`);
      }
    }
  }
  if (sources.length > 0) console.warn("No photo found: the article will have no image.");
  return undefined;
}

async function searchPixabay(query: string): Promise<Photo[]> {
  const params = new URLSearchParams({
    key: pixabayKey ?? "",
    q: query.slice(0, 100),
    image_type: "photo",
    orientation: "horizontal",
    safesearch: "true",
    min_width: "1200",
    per_page: "20",
  });
  const response = await fetch(`https://pixabay.com/api/?${params}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Pixabay HTTP ${response.status}`);
  const hits: any[] = (await response.json()).hits ?? [];
  return hits.map((hit) => ({
    provider: "pixabay",
    id: String(hit.id),
    pageUrl: hit.pageURL,
    author: hit.user,
    downloadUrl: hit.largeImageURL,
    alt: hit.tags ?? "",
  }));
}

async function searchPexels(query: string): Promise<Photo[]> {
  const params = new URLSearchParams({ query, orientation: "landscape", per_page: "15" });
  const response = await fetch(`https://api.pexels.com/v1/search?${params}`, {
    headers: { Authorization: pexelsKey ?? "" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Pexels HTTP ${response.status}`);
  const photos: any[] = (await response.json()).photos ?? [];
  return photos.map((photo) => ({
    provider: "pexels",
    id: String(photo.id),
    pageUrl: photo.url,
    author: photo.photographer,
    downloadUrl: photo.src.large2x,
    alt: photo.alt ?? "",
  }));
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
      if (paragraph.trim()) blocks.push(block(paragraph));
    }
    for (const bullet of section.bullets ?? []) {
      if (bullet.trim()) blocks.push(block(bullet, "normal", { listItem: "bullet", level: 1 }));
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
  }
  lines.push(`Πηγή: ${story.source} — ${story.url}`);
  if (photo) lines.push(`Εικόνα: ${photo.author} στο ${providers[photo.provider].name} — ${photo.pageUrl}`);
  return lines.join("\n\n");
}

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
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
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
