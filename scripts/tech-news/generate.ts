/**
 * Weekly tech articles → Sanity drafts.
 *
 * Reads the RSS/Atom feeds in feeds.json, which are of two types: "news" (tech
 * news) and "tips" (how-tos, tricks and hacks for Windows, Linux, Android and
 * iOS). For each slot in feeds.json, DeepSeek shortlists stories from all the
 * titles of that type and then scores the shortlist. The best ones above
 * minScore are written, one per source, and guides on different platforms. When
 * a story cannot be read or written, the next in the ranking takes its place.
 *
 * Each article is an original Greek text based on the source's full text (not a
 * translation), saved in Sanity as a draft: news as «Τεχνολογία», tips as
 * «Συμβουλές». Nothing is published: a person reviews and publishes in Studio.
 * Every saved story is also kept in the "techNews.log" document, so a draft that
 * was deleted is not proposed again.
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
import { deepseekJson } from "../../server/deepseek.ts";
import { apiVersion, dataset, projectId } from "../../src/sanity/api.ts";
import { greekSlug } from "../../src/sanity/slug.ts";
import type { PostKind } from "../../src/sanity/kinds.ts";

type StoryType = "news" | "tips";

type Config = {
  slots: { type: StoryType; count: number }[];
  maxAgeDays: Record<StoryType, number>;
  /** Lowest total score (out of 20) for a story to be written. */
  minScore: number;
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

/** A shortlisted story with its total score and the reason, in Greek. */
type Ranked = { story: Candidate; score: number; platform: string; reason: string };

/** A story already saved as a draft, kept even if the draft is deleted. */
type LoggedStory = { _key: string; url: string; title: string; date: string };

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
const SHORTLIST_SIZE = 25;
const CRITERIA = ["useful", "shop", "greece", "lasting"] as const;
const MAX_SCORE = CRITERIA.length * 5;
// The dot in the id keeps the document out of the dataset's public reads.
const LOG_ID = "techNews.log";
const LOG_SIZE = 200;
const MIN_SOURCE_TEXT = 500;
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
if (collected.length === 0) fail("No feed could be read.");

// 2. What is already written or was proposed before: source URLs, slugs, photos,
// and recent titles.
const recentSince = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000).toISOString();
const existing = await sanityQuery<{
  urls: string[];
  slugs: string[];
  photos: string[];
  recent: string[];
  log: LoggedStory[] | null;
}>(
  `{"urls": *[_type == "post" && defined(sourceUrl)].sourceUrl,
    "slugs": *[_type == "post" && defined(slug.current)].slug.current,
    "photos": *[_type == "sanity.imageAsset" && source.name in ["pixabay", "pexels"]]{
      "key": source.name + ":" + source.id
    }.key,
    "recent": *[_type == "post" && kind in ["technologia", "symvoules"] && publishedAt > "${recentSince}"]
      | order(publishedAt desc).title,
    "log": *[_id == "${LOG_ID}"][0].stories}`,
);
let log = existing.log ?? [];
const usedUrls = new Set([...existing.urls, ...log.map((item) => item.url)].map(normalizeUrl));
const usedSlugs = new Set(existing.slugs);
const usedPhotos = new Set(existing.photos);
const avoidTitles = new Set([
  ...existing.recent,
  ...log.filter((item) => item.date > recentSince).map((item) => item.title),
]);

// 3. For each slot, rank the stories and write the best ones.
const usedSources = new Set<string>();
let written = 0;
let errors = 0;

for (const slot of config.slots) {
  const since = Date.now() - (config.maxAgeDays[slot.type] ?? 7) * 24 * 60 * 60 * 1000;
  const seen = new Set<string>();
  const candidates = collected
    .filter((item) => item.type === slot.type && item.date.getTime() >= since)
    .filter((item) => {
      const url = normalizeUrl(item.url);
      if (usedUrls.has(url) || seen.has(url)) return false;
      seen.add(url);
      return true;
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  console.log(`\n${slot.type}: ${candidates.length} new candidates.`);
  if (candidates.length === 0) continue;

  let ranking: Ranked[];
  try {
    ranking = await rankStories(slot.type, candidates, [...avoidTitles]);
  } catch (error) {
    errors += 1;
    console.warn(`Could not choose ${slot.type} stories: ${(error as Error).message}`);
    continue;
  }
  for (const item of ranking.slice(0, 5)) {
    console.log(`  ${item.score}/${MAX_SCORE} ${item.story.title} (${item.story.source}, ${item.platform}): ${item.reason}`);
  }

  const usedPlatforms = new Set<string>();
  let count = 0;
  for (const item of ranking) {
    if (count === slot.count || item.score < config.minScore) break;
    if (usedSources.has(item.story.source)) continue;
    if (slot.type === "tips" && usedPlatforms.has(item.platform)) continue;

    try {
      await createArticle(item);
    } catch (error) {
      errors += 1;
      console.warn(`Skipped "${item.story.title}": ${(error as Error).message}`);
      continue;
    }
    usedSources.add(item.story.source);
    usedPlatforms.add(item.platform);
    usedUrls.add(normalizeUrl(item.story.url));
    avoidTitles.add(item.story.title);
    count += 1;
    written += 1;
  }
  if (count < slot.count) {
    console.log(`${slot.type}: ${count} of ${slot.count} written; no other suitable story with at least ${config.minScore}/${MAX_SCORE}.`);
  }
}

if (written === 0 && errors > 0) fail("No article was written because of the errors above.");
if (written === 0) console.log("\nNothing worth writing this time.");
else console.log(dryRun ? "\nDry run: nothing was saved." : "\nDone. Review the drafts in Studio and publish.");

/** Writes one article and saves it as a draft. Throws when it cannot be written. */
async function createArticle({ story, score, reason }: Ranked): Promise<void> {
  const sourceText = await readSourceText(story);
  const draft = await writeArticle(story, sourceText);
  const slug = uniqueSlug(greekSlug(draft.title) || greekSlug(story.title));
  const chosen = await choosePhoto(draft).catch((error: Error) => {
    console.warn(`Photo choice failed, continuing without image: ${error.message}`);
    return undefined;
  });
  const mainImage = chosen && !dryRun ? await uploadPhoto(chosen.photo, chosen.alt) : undefined;
  const credited = dryRun ? chosen?.photo : mainImage ? chosen?.photo : undefined;
  const now = new Date().toISOString();
  const doc = {
    _id: `drafts.${randomUUID()}`,
    _type: "post",
    title: draft.title.trim(),
    slug: { _type: "slug", current: slug },
    kind: kinds[story.type],
    publishedAt: now,
    excerpt: clip(draft.excerpt.trim(), 220),
    ...(mainImage ? { mainImage } : {}),
    body: toPortableText(draft, story, credited),
    sourceUrl: story.url,
    selectionReason: `${score}/${MAX_SCORE} · ${reason}`,
  };

  if (dryRun) {
    console.log(`\n=== [${doc.kind}] ${doc.title}\n/${slug}/\n${doc.excerpt}\n`);
    console.log(`Γιατί επιλέχθηκε: ${doc.selectionReason}`);
    console.log(`Κείμενο πηγής: ${sourceText.length} χαρακτήρες`);
    console.log(
      chosen
        ? `Εικόνα (${providers[chosen.photo.provider].name}): ${chosen.photo.pageUrl}\nAlt: ${chosen.alt}\n`
        : "Εικόνα: καμία\n",
    );
    console.log(plainText(draft, story, credited));
    return;
  }

  // Both in one transaction, so a draft is never saved without its log entry.
  log = [{ _key: key(), url: story.url, title: story.title, date: now }, ...log].slice(0, LOG_SIZE);
  await sanityMutate([
    { createIfNotExists: doc },
    { createOrReplace: { _id: LOG_ID, _type: "techNewsLog", stories: log } },
  ]);
  console.log(`Saved draft: [${doc.kind}] ${doc.title}`);
}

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
 * short summary: the feed's own content when long enough, else the page. Throws
 * when neither has enough text.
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
    if (pageText.length >= MIN_SOURCE_TEXT) return clip(pageText, SOURCE_TEXT_LIMIT);
    throw new Error("too little text on the page");
  } catch (error) {
    if (story.content.length >= MIN_SOURCE_TEXT) return story.content;
    throw new Error(`source text not available (${(error as Error).message})`);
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

/** Shortlists from all the titles, then scores the shortlist. Best first. */
async function rankStories(type: StoryType, list: Candidate[], avoid: string[]): Promise<Ranked[]> {
  const avoidText = avoid.length > 0
    ? `\n\nAlready written or proposed recently (do NOT choose the same or a very similar topic):\n${avoid.map((title) => `- ${title}`).join("\n")}`
    : "";
  const shop = "the blog of SIScomputer, a computer shop in Greece that sells and repairs PCs, laptops, phones and peripherals";
  const wanted = type === "news"
    ? `You choose tech news for ${shop}.
Wanted: stories about something that JUST HAPPENED or was just announced, useful or interesting to its everyday customers: new hardware, prices, security warnings and scams, Windows/Android/iPhone updates.
Not wanted: how-tos, tips, general advice and explainers that could have been published at any time (guides are chosen separately), pure business news (funding, lawsuits, layoffs), deals and sales, politics, very niche topics, and temporary problems such as service outages that will be over in a few days.`
    : `You choose practical guides for ${shop}.
Wanted: articles that teach an everyday user something they can do themselves: how-tos, tricks, hidden settings, keyboard shortcuts, fixes for common problems, ways to speed up, secure or back up a device.
Not wanted: product reviews, buying guides, deals, news, opinion pieces, and anything for developers or system administrators.`;

  let shortlist = list;
  if (list.length > SHORTLIST_SIZE) {
    const titles = list
      .map((item, index) => `[${index}] ${item.date.toISOString().slice(0, 10)} ${item.source}: ${clip(item.title, 160)}`)
      .join("\n");
    const result = await askDeepseek<{ picks: number[] }>(
      `${wanted}
From the titles below choose the ${SHORTLIST_SIZE} most promising, on different subjects and platforms and from different sources. Judge by the subject, not by the position in the list or by how recent it is.
Reply only with JSON, for example: {"picks": [3, 17, 42]}`,
      `${titles}${avoidText}`,
    );
    shortlist = [...new Set(asArray(result.picks))]
      .filter((index) => Number.isInteger(index) && list[index])
      .slice(0, SHORTLIST_SIZE)
      .map((index) => list[index]);
    if (shortlist.length === 0) throw new Error("DeepSeek shortlisted no stories");
  }

  const details = shortlist
    .map((item, index) => `[${index}] ${item.source}: ${item.title}\n${clip(item.summary, 400)}`)
    .join("\n\n");
  const result = await askDeepseek<{ scores: Record<string, unknown>[] }>(
    `${wanted}
Score EVERY story below from 0 to 5 on each of these:
- "useful": how much it helps or interests an everyday customer;
- "shop": how close it is to what the shop sells, repairs or is asked about;
- "greece": whether it applies in Greece (product or feature available there, not tied to US stores, carriers or laws);
- "lasting": whether it will still be true and useful in two weeks.
Be strict: 3 is average and 5 is rare. A story that is not wanted, or on the same topic as one already written, gets 0 in "useful" and "shop".
"platform" is the main one it is about: "windows", "android", "ios", "mac", "linux" or "general".
"reason" is one short sentence in Greek (max 120 characters) saying why it suits the shop's customers or not.
Reply only with JSON, for example: {"scores": [{"index": 0, "useful": 4, "shop": 3, "greece": 5, "lasting": 4, "platform": "windows", "reason": "Λύνει ένα συχνό πρόβλημα χώρου στον δίσκο."}]}`,
    `${details}${avoidText}`,
    8000,
  );

  const scored = new Map<number, Ranked>();
  for (const item of asArray(result.scores)) {
    const index = item?.index;
    if (typeof index !== "number" || !shortlist[index] || scored.has(index)) continue;
    scored.set(index, {
      story: shortlist[index],
      score: CRITERIA.reduce((sum, name) => sum + Math.min(5, Math.max(0, Number(item[name]) || 0)), 0),
      platform: String(item.platform || "general").toLowerCase(),
      reason: clip(String(item.reason ?? "").trim(), 200),
    });
  }
  if (scored.size === 0) throw new Error("DeepSeek scored no stories");
  return [...scored.values()].sort((a, b) => b.score - a.score);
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
  const draft = await askDeepseek<Draft>(
    story.type === "tips" ? tipsPrompt() : newsPrompt(),
    `Source: ${story.source}\nTitle: ${story.title}\nURL: ${story.url}\n\nSource text:\n${sourceText}`,
  );

  if (!draft.title || !draft.excerpt || !Array.isArray(draft.sections) || draft.sections.length === 0) {
    throw new Error("DeepSeek returned an incomplete article");
  }
  return draft;
}

async function askDeepseek<T>(system: string, user: string, maxTokens?: number): Promise<T> {
  const env = { DEEPSEEK_API_KEY: deepseekKey, DEEPSEEK_MODEL: model };
  return (await deepseekJson(env, system, user, maxTokens)) as T;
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
  const result = await askDeepseek<{ pick: number | null; alt?: string }>(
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

/** The URL without tracking parameters, hash and final slash, for comparisons. */
function normalizeUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = "";
    for (const name of [...url.searchParams.keys()]) {
      if (name.toLowerCase().startsWith("utm_")) url.searchParams.delete(name);
    }
    return url.href.replace(/\/(?=$|\?)/, "");
  } catch {
    return value;
  }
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
