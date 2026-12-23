/**
 * The day's blog article → one Sanity draft, each day in another column:
 *
 * - «Από τον πάγκο», from the oldest unused «Σημείωση για άρθρο» in Studio, when
 *   there is one and the latest article was not from a note too.
 * - Otherwise the column that has waited the longest (rotation.ts): «AI στην πράξη»
 *   (feeds "tips"), «Συμβουλές» ("advice"), «Τι αλλάζει» ("news", about AI) or
 *   «Τεχνολογία» ("tech", not about AI). When it has nothing good enough, the next
 *   one, but never the column of the latest article.
 *
 * Stories are shortlisted from all the titles and then scored; nothing under
 * minScore is written. When a story cannot be read or written, the next in the
 * ranking takes its place. Some days can end without an article.
 *
 * An article from the feeds combines 2 to 4 sources: the chosen story and others
 * on the same subject, from any feed. A subject that only one source covers is
 * skipped, and so is anything readers in Greece cannot use yet. Each article is an original Greek text in the voice of voice.md, based
 * only on the note or on the sources' full texts. A second pass, the editor, checks it
 * against both and rewrites it. Nothing is published: a person reviews the draft
 * and publishes it in Studio. Everything saved is also kept in the
 * "techNews.log" document, for the order of the columns and so that a draft that was
 * deleted is not proposed again.
 *
 * Each article also gets a photo: the note's own, or a free one. Candidates come
 * from Pixabay first and then Pexels, and DeepSeek picks the one that fits and
 * describes it in Greek. The photo is downloaded into Sanity (both forbid
 * hotlinking) and credited at the end of the text. Without either key, or when
 * nothing fits, the article is saved without an image and the site shows the logo.
 *
 * Env:
 *   DEEPSEEK_API_KEY    required
 *   SANITY_WRITE_TOKEN  required unless --dry-run (Editor token); without it a
 *                       dry run cannot see the notes or the log
 *   PIXABAY_API_KEY     optional, for the article photo
 *   PEXELS_API_KEY      optional, for the article photo
 *   DEEPSEEK_MODEL      optional, default deepseek-flash
 *
 * Flags:
 *   --dry-run           print the article instead of saving it; ignores the limit
 *   --ignore-limit      write even if today's article is already written
 *   --kind=<type>       only this type of story: tips, advice, news or tech
 */
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { deepseekJson } from "../../server/deepseek.ts";
import { apiVersion, dataset, projectId } from "../../src/sanity/api.ts";
import { greekSlug } from "../../src/sanity/slug.ts";
import type { PostKind } from "../../src/sanity/kinds.ts";
import { createMeter } from "./cost.ts";
import { athensMonth, topicsInOrder, uniqueTopics, type Topic } from "./topics.ts";
import { relatedList, relatedPicks, relatedQuestion, relatedSystem } from "./related.ts";
import { kinds, NOTE_KIND, planDay, storyTypes, writtenToday, type StoryType } from "./rotation.ts";

type FeedType = StoryType | "extra";

type Config = {
  /** Lowest total score (out of 20) for a story to be written. */
  minScore: Record<StoryType, number>;
  maxAgeDays: Record<StoryType, number>;
  /** "extra" feeds never give a subject, only more sources for one. */
  feeds: { type: FeedType | FeedType[]; name: string; url: string }[];
};

/** A «Σημείωση για άρθρο» of the shop. */
type Note = { _id: string; happened: string; found?: string; advice: string; photo?: { asset?: unknown } };

type Candidate = {
  types: FeedType[];
  source: string;
  title: string;
  url: string;
  summary: string;
  /** Full article text when the feed carries it (content:encoded). */
  content: string;
  date: Date;
};

/** A shortlisted story with its total score and the reason, in Greek. */
type Ranked = { story: Candidate; score: number; greece: number; reason: string };

/** The story does not suit the blog; not an error of the run. */
class NotSuitable extends Error {}

/** What an article is written from: a story of the feeds or a note of the shop. */
type Assignment = {
  kind: PostKind;
  brief: string;
  /** Everything the article may state as fact. */
  material: string;
  reason: string;
  /** For the log: the story's URL, or note:<id>. */
  logUrl: string;
  logTitle: string;
  /** The stories the material comes from, the chosen one first. Empty for a note. */
  sources: Candidate[];
  note?: Note;
  /** A «Θέμα για άρθρο» of the shop, marked as used with the article. */
  topic?: Topic;
  /** The shop's own words in the material, which may claim experience. */
  ownWords?: string;
  /** Sources the final article must use; MIN_SOURCES unless set. */
  minSources?: number;
};

/** A story already saved as a draft, kept even if the draft is deleted. */
type LoggedStory = {
  _key: string;
  url: string;
  title: string;
  date: string;
  /** Missing in entries from before the daily articles. */
  kind?: PostKind;
  /** The other stories the article was written from. */
  alsoUsed?: string[];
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

const SHORTLIST_SIZE = 25;
const CRITERIA = ["useful", "fit", "greece", "lasting"] as const;
const MAX_SCORE = CRITERIA.length * 5;
// Lowest "greece" score, whatever the total: the reader must be able to use it here.
const MIN_GREECE = 3;
// The dot in the id keeps the document out of the dataset's public reads.
const LOG_ID = "techNews.log";
// About a year of daily articles.
const LOG_SIZE = 400;
const MIN_SOURCE_TEXT = 500;
// An article from the feeds is never written from a single source.
const MIN_SOURCES = 2;
// Topics of the shop tried in one column per run, so that a run stays cheap.
const MAX_TOPIC_TRIES = 3;
const MAX_SOURCES = 4;
// How old the other sources may be: how-tos stay true for longer than news.
const RELATED_DAYS: Record<StoryType, number> = { tips: 120, advice: 120, news: 30, tech: 30 };
const MIN_ARTICLE_WORDS = 180;
// First-hand claims, which only a note can support.
const CLAIMED_EXPERIENCE =
  /(μας|μου) έφερ|(μας|μου) ρώτησ|δοκιμάσαμε|πελάτ(ης|ισσα|ες) μας|στον πάγκο μας|(ήρθε|ήρθαν) στο κατάστημ/i;
const RECENT_DAYS = 60;
const SOURCE_TEXT_LIMIT = 12_000;
const USER_AGENT = "Mozilla/5.0 (compatible; tech-news-bot/1.0)";

const dryRun = process.argv.includes("--dry-run");
const ignoreLimit = dryRun || process.argv.includes("--ignore-limit");
const onlyType = process.argv.find((item) => item.startsWith("--kind="))?.slice("--kind=".length);
const deepseekKey = process.env.DEEPSEEK_API_KEY;
const sanityToken = process.env.SANITY_WRITE_TOKEN;
const pixabayKey = process.env.PIXABAY_API_KEY;
const pexelsKey = process.env.PEXELS_API_KEY;
const model = process.env.DEEPSEEK_MODEL || "deepseek-flash";

if (onlyType && !isStoryType(onlyType)) fail(`Unknown --kind: use one of ${storyTypes.join(", ")}.`);
if (!deepseekKey) fail("Set DEEPSEEK_API_KEY.");
if (!dryRun && !sanityToken) fail("Set SANITY_WRITE_TOKEN, or run with --dry-run.");
if (!pixabayKey && !pexelsKey) {
  console.warn("Neither PIXABAY_API_KEY nor PEXELS_API_KEY is set: articles will have no image.");
}

const config: Config = JSON.parse(
  await readFile(new URL("./feeds.json", import.meta.url), "utf8"),
);
const voice = await readFile(new URL("./voice.md", import.meta.url), "utf8");

const sanityBase = `https://${projectId}.api.sanity.io/v${apiVersion}/data`;
const sanityHeaders: Record<string, string> = sanityToken
  ? { Authorization: `Bearer ${sanityToken}` }
  : {};

// The briefs, here because the steps below run before the end of the file is reached.
const articleShape = `Reply only with JSON in this shape. Use only the parts that the article needs: headings, bullets and numbered steps are optional.
{
  "title": "Greek title, max 90 characters",
  "excerpt": "Greek summary, max 200 characters",
  "imageQueries": ["specific search", "broader search", "general search"],
  "sections": [
    { "paragraphs": ["opening paragraph", "..."] },
    { "heading": "Greek subheading", "paragraphs": ["..."], "bullets": ["..."], "numbered": ["step 1", "step 2"] }
  ]
}
"imageQueries" are 3 stock photo searches in English for what a fitting photo SHOWS (concrete objects and scenes, 2–4 words, no brand names, logos or specific people), from most specific to most general, e.g. ["older man reading letter", "writing on laptop", "laptop desk"].`;

const tipsBrief = `Column «AI στην πράξη»: show ONE thing the reader can do with AI, based on the sources together.
If they list many tips, choose the one or two that help an ordinary person most and leave the rest out.
Give the steps as a numbered list where there are steps. Name menus and buttons as in the sources, with the Greek name only when you are sure of it.
Where it helps, include an example of what to type, in Greek. Say what can go wrong and what should not be typed in.
You have not tried it yourselves: never write that the shop tested it or that a customer asked.`;

const newsBrief = `Column «Τι αλλάζει»: explain ONE piece of AI news to someone who has not heard of it: what happened, what changes for them, and what they should do, even if that is nothing.
Mention Greece or other countries only when the sources limit it by country.
You have no first-hand experience of it: never write that the shop tested it or that a customer asked.`;

const adviceBrief = `Column «Συμβουλές»: help the reader with ONE everyday thing on their computer or phone, based on the sources together: a setting, a problem, a habit that keeps them safe. It is not about AI.
Choose what helps an ordinary person most and leave the rest out. Say how they recognise the situation, then what to do.
Give the steps as a numbered list where there are steps. Name menus and buttons as in the sources, with the Greek name only when you are sure of it. Say which version or device the steps are for, when the sources do.
Where files could be lost, say first to keep a copy of them. Never suggest editing the registry, typing commands, turning off protection, opening a device or installing tools from unknown sites: there, say that it needs someone who knows.
You have not tried it yourselves: never write that the shop tested it or that a customer asked.`;

const techBrief = `Column «Τεχνολογία»: explain ONE piece of technology news that is not about AI to someone who has not heard of it: what happened, whom it concerns, and what they should do, even if that is nothing.
Mention Greece or other countries only when the sources limit it by country. Give prices only as the sources have them, with their country.
You have no first-hand experience of it: never write that the shop tested it or that a customer asked.`;

/** For a «Θέμα για άρθρο»: the shop chose the subject, and may have said what it advises. */
function topicBrief(title: string, own: boolean, sources: number): string {
  return [
    `The shop chose this subject: «${title}». Write about exactly this, for our readers in Greece.`,
    own
      ? "The material starts with the shop's own view. It is our advice: keep it as it is, do not soften or extend it, and build the article around it. It tells of no events: do not write that a customer came or that we tested something, unless it says so."
      : "",
    own && sources === 0
      ? "There are no other sources: state as fact only what the shop's view says. You may explain in simple words what a term means, but add no steps, settings, numbers, menus or product names that it does not give. A short article is fine."
      : "",
    own && sources > 0 ? "Take facts and steps from the sources; where they disagree with the shop's view, follow the shop's view." : "",
    own && sources === 1 ? "Here one source is enough: the rule below to use at least two sources does not apply." : "",
  ].filter(Boolean).join("\n");
}

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const combineBrief = `The material is several numbered sources on the same subject. Write ONE new article of our own from all of them:
- Decide first what our reader needs to know, then take the facts for it from whichever source has them. Use at least two sources.
- Do not follow the structure, order, headings, examples or title of any one source, and do not retell the sources one after the other.
- Say every fact once, in our own words. Never translate or closely paraphrase a sentence. Some sources are in Greek: reuse none of their sentences or phrases, write everything anew.
- When sources disagree, trust the maker of the product for what it does and the newest one for what is current, or say that it is not clear.
- A writer's personal test or opinion is theirs: leave it out, or say that a reviewer found it.
- Write as people who know the subject, not as a summary of articles. Name a source in the text only for an opinion, a doubtful claim or a number.`;

const greeceRule = `The subject must be of use in Greece today. It is NOT when the sources say that the feature, app or product is not available in Greece or in Europe, or when they name the only countries or regions that have it and Greece is not covered. It is of use when it is available worldwide, when the sources do not mention limits by country, or when it concerns readers here anyway, like a scam that can reach them.`;

const noteBrief = `Column «Από τον πάγκο»: turn the shop's own note into an article. This is real experience, so write it in the first person plural: what happened or what we were asked, what we found or answered, and what we advise.
The facts and the advice come ONLY from the note. Do not add events, people, dialogue, symptoms, prices, results or technical findings that it does not mention. You may explain in simple words what a term in the note means.
The advice is the shop's opinion: keep it as it is, do not soften or extend it. Never include names or details that could identify a customer.
If the note is short, write a short article.`;

const briefs: Record<StoryType, string> = { tips: tipsBrief, advice: adviceBrief, news: newsBrief, tech: techBrief };

const blog = "a Greek blog that explains technology and AI to everyday people who are not technical, run by a small computer shop";

/** How the stories of each type are chosen: what is wanted, what "fit" scores, and an example of a reason. */
const selection: Record<StoryType, { wanted: string; fit: string; example: string }> = {
  tips: {
    wanted: `You choose practical AI subjects for ${blog}.
Wanted: articles that show one thing an ordinary person can do with AI (ChatGPT, Gemini, Copilot or another app, on a phone or computer): write a letter, understand a document, translate, find or fix a photo, plan something, set up or switch off an AI feature, protect their privacy.
Not wanted: anything that is not mainly about AI, news, opinion pieces, deals, gadget reviews, company announcements without something to try, and anything for developers, businesses or marketers.`,
    fit: "how much it is about AI that an ordinary person uses or meets",
    example: "Δείχνει πώς γράφεται μια επίσημη επιστολή με το ChatGPT.",
  },
  advice: {
    wanted: `You choose practical computer and phone advice for ${blog}.
Wanted: articles that help an ordinary person with one thing on a Windows computer, a phone or the internet: a useful setting, free space, a slow computer, backups, updates, passwords, privacy, recognising a scam.
Not wanted: anything mainly about AI, news, opinion pieces, personal stories, deals, product reviews and comparisons, games, Linux, self-hosting, smart homes, and anything that needs the registry, the command line, opening the device or an expert.`,
    fit: "how much it concerns an ordinary user of a computer or phone, with steps they can follow on their own",
    example: "Δείχνει πώς ελευθερώνεται χώρος στα Windows χωρίς άλλα προγράμματα.",
  },
  news: {
    wanted: `You choose AI news for ${blog}.
Wanted: something about AI that JUST HAPPENED and changes something for an ordinary person: a feature that arrived in an app they use, a change in price or privacy, a new kind of scam that uses AI.
Not wanted: anything that is not about AI, how-tos and general advice, funding, lawsuits, company rivalries, politics, research papers, benchmarks, enterprise or developer products, and rumours.`,
    fit: "how much it is about AI that an ordinary person uses or meets",
    example: "Το Gemini απαντά πλέον δωρεάν και σε ερωτήσεις με φωνή.",
  },
  tech: {
    wanted: `You choose technology news for ${blog}.
Wanted: something that JUST HAPPENED and changes something for an ordinary person with a computer or phone: an update of Windows or Android with a problem or a useful change, the end of support for something many people have, a security flaw or data breach that concerns them, a change in an app everyone uses.
Not wanted: anything mainly about AI, how-tos, deals, reviews, games, rumours and leaks, funding, lawsuits, politics, servers and enterprise products, and anything for developers.`,
    fit: "how many ordinary people with a computer or phone it concerns, and not specialists or fans",
    example: "Μια ενημέρωση των Windows δημιουργεί πρόβλημα σε πολλούς υπολογιστές.",
  },
};

// 1. What is already written or was proposed before: source URLs, slugs, photos,
// and recent titles. Also the oldest note that is complete and not used yet.
const recentSince = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000).toISOString();
const existing = await sanityQuery<{
  urls: string[];
  sourced: { url: string; kind: PostKind | null }[];
  slugs: string[];
  photos: string[];
  recent: string[];
  log: LoggedStory[] | null;
  note: Note | null;
  topics: Topic[] | null;
  topicsSeeded: boolean | null;
}>(
  `{"urls": *[_type == "post" && defined(sourceUrl)].sourceUrl,
    "sourced": *[_type == "post" && defined(sourceUrl)]{"url": sourceUrl, kind},
    "slugs": *[_type == "post" && defined(slug.current)].slug.current,
    "photos": *[_type == "sanity.imageAsset" && source.name in ["pixabay", "pexels"]]{
      "key": source.name + ":" + source.id
    }.key,
    "recent": *[_type == "post" && kind in ["ai-stin-praxi", "apo-ton-pagko", "ti-allazei", "technologia", "symvoules"] && publishedAt > "${recentSince}"]
      | order(publishedAt desc).title,
    "log": *[_id == "${LOG_ID}"][0].stories,
    "topicsSeeded": *[_id == "${LOG_ID}"][0].topicsSeeded,
    "topics": *[_type == "articleTopic" && !defined(usedAt) && defined(column) && length(title) > 5]{
      _id, _createdAt, title, column, points, months},
    "note": *[_type == "articleNote" && !defined(usedAt) && length(happened) > 10 && length(advice) > 10]
      | order(_createdAt asc)[0]{_id, happened, found, advice, photo}}`,
);
let log = existing.log ?? [];

// The starting topics go into Studio once. Deleted ones do not come back.
let topics = uniqueTopics(existing.topics ?? []);
if (!existing.topicsSeeded) {
  const seed = JSON.parse(await readFile(new URL("./topics.json", import.meta.url), "utf8")) as Omit<Topic, "_id" | "_createdAt">[];
  const seeded = seed.map((item, index) => ({ _id: `drafts.topic-${String(index + 1).padStart(2, "0")}`, _type: "articleTopic", ...item }));
  if (!dryRun) {
    await sanityMutate([
      ...seeded.map((doc) => ({ createIfNotExists: doc })),
      { createIfNotExists: { _id: LOG_ID, _type: "techNewsLog", stories: [] } },
      { patch: { id: LOG_ID, set: { topicsSeeded: true } } },
    ]);
    console.log(`Added ${seeded.length} starting topics to Studio → «Θέματα για άρθρα».`);
  }
  const createdAt = new Date().toISOString();
  topics = uniqueTopics([...topics, ...seeded.map((item) => ({ ...item, _createdAt: createdAt }))]);
}
const usedUrls = new Set(
  [...existing.urls, ...log.flatMap((item) => [item.url, ...(item.alsoUsed ?? [])])].map(normalizeUrl),
);
const usedSlugs = new Set(existing.slugs);
const usedPhotos = new Set(existing.photos);
const avoidTitles = new Set([
  ...existing.recent,
  ...log.filter((item) => item.date > recentSince).map((item) => item.title),
]);

// Greek titles, so that the next article gets another form of title and opening.
const recentTitles = existing.recent.slice(0, 6);

// 2. One article a day.
if (!ignoreLimit && writtenToday(log)) {
  console.log("Today's article is already written. Use --ignore-limit to write another.");
  process.exit(0);
}

// 3. Today's column, and the ones to try after it.
const kindByUrl = new Map(existing.sourced.flatMap((item) => (item.kind ? [[item.url, item.kind] as const] : [])));
const plan = onlyType && isStoryType(onlyType)
  ? { note: false, types: [onlyType] }
  : planDay(log, Boolean(existing.note), kindByUrl);
console.log(`Order for today: ${[...(plan.note ? ["note"] : []), ...plan.types].join(", ")}`);

let errors = 0;
const meter = createMeter(model);
// One moment for the whole run, so that the list of sources stays the same.
const startedAt = Date.now();
let collected: Candidate[] = [];
let written = plan.note && existing.note ? await writeFromNote(existing.note) : false;
if (!written) {
  collected = (await Promise.all(config.feeds.map(readFeed))).flat();
  if (collected.length === 0) {
    errors += 1;
    console.warn("No feed could be read.");
  }
  for (const type of plan.types) {
    written = (await writeFromTopics(type)) || (await writeFromFeeds(type));
    if (written) break;
  }
}

console.log(`\n${meter.summary()}`);
if (!written && errors > 0) fail("No article was written because of the errors above.");
if (!written) console.log("\nNothing worth writing today.");
else console.log(dryRun ? "\nDry run: nothing was saved." : "\nDone. Review the draft in Studio and publish.");

async function writeFromNote(note: Note): Promise<boolean> {
  console.log("\nFrom the shop's note.");
  const parts = [
    `Τι έγινε ή τι μας ρώτησαν: ${note.happened}`,
    note.found ? `Τι βρήκαμε ή τι απαντήσαμε: ${note.found}` : "",
    `Τι συμβουλεύουμε: ${note.advice}`,
  ];
  try {
    await createArticle({
      kind: NOTE_KIND,
      brief: noteBrief,
      material: parts.filter(Boolean).join("\n"),
      reason: "Από τη σημείωση του καταστήματος",
      logUrl: `note:${note._id}`,
      logTitle: clip(note.happened, 120),
      sources: [],
      note,
    });
  } catch (error) {
    errors += 1;
    console.warn(`The note could not be written and stays for the next run: ${(error as Error).message}`);
    return false;
  }
  return true;
}

/**
 * Writes the next «Θέμα για άρθρο» of the shop in the type's column. With the
 * shop's own lines it is written even without sources; without them it needs
 * MIN_SOURCES, like a story of the feeds. Returns whether it wrote one.
 */
async function writeFromTopics(type: StoryType): Promise<boolean> {
  const queue = topicsInOrder(topics, kinds[type], athensMonth()).slice(0, MAX_TOPIC_TRIES);
  if (queue.length === 0) return false;
  console.log(`\n${type}: topics of the shop first.`);
  for (const topic of queue) {
    const own = topic.points?.trim() ?? "";
    const story: Candidate = {
      types: [type],
      source: "SIScomputer",
      title: topic.title,
      url: `topic:${topic._id}`,
      summary: own || topic.title,
      content: "",
      date: new Date(startedAt),
    };
    try {
      const related = await relatedTexts(story, RELATED_DAYS[type], MAX_SOURCES);
      if (!own && related.length < MIN_SOURCES) {
        console.log(`  «${topic.title}»: ${related.length} sources and no lines of the shop, it waits.`);
        continue;
      }
      console.log(`  «${topic.title}»: ${own ? "the shop's lines" : "no lines of the shop"}${related.length ? ` + ${related.map((item) => item.story.source).join(" + ")}` : ", no sources"}`);
      await createArticle({
        kind: kinds[type],
        brief: [briefs[type], topicBrief(topic.title, Boolean(own), related.length), related.length > 0 ? combineBrief : ""].filter(Boolean).join("\n\n"),
        material: [
          own ? `=== The shop's own view\n${own}` : "",
          ...related.map(({ story: item, text: body }, index) =>
            `=== Source ${index + 1}: ${item.source}\nTitle: ${item.title}\nPublished: ${item.date.toISOString().slice(0, 10)}\n\n${body}`),
        ].filter(Boolean).join("\n\n"),
        reason: `Θέμα του καταστήματος · ${own ? "με τις γραμμές σας" : "χωρίς δικές σας γραμμές"} · ${related.length} πηγές`,
        logUrl: `topic:${topic._id}`,
        logTitle: topic.title,
        sources: related.map((item) => item.story),
        topic,
        ownWords: own,
        minSources: own ? 0 : MIN_SOURCES,
      });
    } catch (error) {
      if (!(error instanceof NotSuitable)) errors += 1;
      console.warn(`  Skipped «${topic.title}», it stays for later: ${(error as Error).message}`);
      continue;
    }
    topics = topics.filter((item) => item._id !== topic._id);
    return true;
  }
  return false;
}

/** Writes the best story of the type, if one reaches the minimum score. Returns whether it did. */
async function writeFromFeeds(type: StoryType): Promise<boolean> {
  const since = Date.now() - config.maxAgeDays[type] * 24 * 60 * 60 * 1000;
  const minScore = config.minScore[type];
  const seen = new Set<string>();
  const candidates = collected
    .filter((item) => item.types.includes(type) && item.date.getTime() >= since)
    .filter((item) => {
      const url = normalizeUrl(item.url);
      if (usedUrls.has(url) || seen.has(url)) return false;
      seen.add(url);
      return true;
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  console.log(`\n${type}: ${candidates.length} new candidates.`);
  if (candidates.length === 0) return false;

  let ranking: Ranked[];
  try {
    ranking = await rankStories(type, candidates, [...avoidTitles]);
  } catch (error) {
    errors += 1;
    console.warn(`Could not choose ${type} stories: ${(error as Error).message}`);
    return false;
  }
  for (const item of ranking.slice(0, 5)) {
    console.log(`  ${item.score}/${MAX_SCORE} ${item.story.title} (${item.story.source}): ${item.reason}`);
  }

  for (const { story, score, greece, reason } of ranking) {
    if (score < minScore) break;
    // Tried once per run, also when it is skipped below.
    usedUrls.add(normalizeUrl(story.url));
    if (greece < MIN_GREECE) {
      console.log(`  Not for Greece (${greece}/5): "${story.title}", trying the next story.`);
      continue;
    }
    try {
      const sources = await gatherSources(story, RELATED_DAYS[type]);
      if (sources.length < MIN_SOURCES) {
        console.log(`  Only one source for "${story.title}", trying the next story.`);
        continue;
      }
      console.log(`  Sources: ${sources.map((item) => `${item.story.source} «${item.story.title}»`).join(" + ")}`);
      await createArticle({
        kind: kinds[type],
        brief: `${briefs[type]}\n\n${combineBrief}`,
        material: sources
          .map(({ story: item, text: body }, index) =>
            `=== Source ${index + 1}: ${item.source}\nTitle: ${item.title}\nPublished: ${item.date.toISOString().slice(0, 10)}\n\n${body}`)
          .join("\n\n"),
        reason: `${score}/${MAX_SCORE} · ${reason}`,
        logUrl: story.url,
        logTitle: story.title,
        sources: sources.map((item) => item.story),
      });
    } catch (error) {
      if (!(error instanceof NotSuitable)) errors += 1;
      console.warn(`Skipped "${story.title}": ${(error as Error).message}`);
      continue;
    }
    return true;
  }
  console.log(`${type}: nothing suitable with at least ${minScore}/${MAX_SCORE} and ${MIN_SOURCES} sources.`);
  return false;
}

/** The story and others on the same subject, each from another site, with their full texts. */
async function gatherSources(story: Candidate, maxAgeDays: number): Promise<{ story: Candidate; text: string }[]> {
  const main = { story, text: await readSourceText(story) };
  return [main, ...(await relatedTexts(story, maxAgeDays, MAX_SOURCES - 1))];
}

/** Up to `limit` other stories on the story's subject, each from another site, with their texts. */
async function relatedTexts(story: Candidate, maxAgeDays: number, limit: number): Promise<{ story: Candidate; text: string }[]> {
  const gathered: { story: Candidate; text: string }[] = [];
  for (const related of await findRelated(story, maxAgeDays)) {
    if (gathered.length >= limit) break;
    if (related.source === story.source || gathered.some((item) => item.story.source === related.source)) continue;
    try {
      gathered.push({ story: related, text: await readSourceText(related) });
    } catch (error) {
      console.warn(`  Left out ${related.source}: ${(error as Error).message}`);
    }
  }
  return gathered;
}

/** Stories of any feed on the same subject as this one, the most useful first. */
async function findRelated(story: Candidate, maxAgeDays: number): Promise<Candidate[]> {
  const list = relatedList(collected, startedAt - maxAgeDays * 24 * 60 * 60 * 1000, normalizeUrl);
  if (!list.some((item) => item.source !== story.source)) return [];
  const result = await askDeepseek<{ picks: number[] }>(relatedSystem, relatedQuestion(list, story));
  return relatedPicks(list, asArray(result.picks), story);
}

/** Writes one article and saves it as a draft. Throws when it cannot be written. */
async function createArticle(job: Assignment): Promise<void> {
  const { draft, sources } = await writeArticle(job);
  const slug = uniqueSlug(greekSlug(draft.title) || "arthro");
  const ownPhoto = job.note?.photo?.asset ? { ...job.note.photo, _type: "image", alt: draft.title.trim() } : undefined;
  const chosen = ownPhoto ? undefined : await choosePhoto(draft).catch((error: Error) => {
    console.warn(`Photo choice failed, continuing without image: ${error.message}`);
    return undefined;
  });
  const stockPhoto = chosen && !dryRun ? await uploadPhoto(chosen.photo, chosen.alt) : undefined;
  const mainImage = ownPhoto ?? stockPhoto;
  const credited = dryRun || stockPhoto ? chosen?.photo : undefined;
  const now = new Date().toISOString();
  const doc = {
    _id: `drafts.${randomUUID()}`,
    _type: "post",
    title: draft.title.trim(),
    slug: { _type: "slug", current: slug },
    kind: job.kind,
    publishedAt: now,
    excerpt: clip(draft.excerpt.trim(), 220),
    ...(mainImage ? { mainImage } : {}),
    body: toPortableText(draft, sources, credited),
    ...(job.sources[0] ? { sourceUrl: job.sources[0].url } : {}),
    selectionReason: job.reason,
  };
  recentTitles.unshift(doc.title);
  for (const item of job.sources) usedUrls.add(normalizeUrl(item.url));

  if (dryRun) {
    console.log(`\n=== [${doc.kind}] ${doc.title}\n/${slug}/\n${doc.excerpt}\n`);
    console.log(`Γιατί επιλέχθηκε: ${doc.selectionReason}`);
    console.log(
      ownPhoto
        ? "Εικόνα: από τη σημείωση\n"
        : chosen
          ? `Εικόνα (${providers[chosen.photo.provider].name}): ${chosen.photo.pageUrl}\nAlt: ${chosen.alt}\n`
          : "Εικόνα: καμία\n",
    );
    console.log(plainText(draft, sources, credited));
    return;
  }

  // All in one transaction, so a draft is never saved without its log entry, and
  // a note is marked as used only together with its article.
  const alsoUsed = job.sources.slice(1).map((item) => item.url);
  log = [
    { _key: key(), url: job.logUrl, title: job.logTitle, date: now, kind: job.kind, ...(alsoUsed.length > 0 ? { alsoUsed } : {}) },
    ...log,
  ].slice(0, LOG_SIZE);
  await sanityMutate([
    { createIfNotExists: doc },
    { createOrReplace: { _id: LOG_ID, _type: "techNewsLog", stories: log, topicsSeeded: true } },
    ...(job.note ? [{ patch: { id: job.note._id, set: { usedAt: now } } }] : []),
    ...(job.topic ? [{ patch: { id: job.topic._id, set: { usedAt: now } } }] : []),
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
          types: [feed.type].flat(),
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
  const { wanted, fit, example } = selection[type];

  let shortlist = list;
  if (list.length > SHORTLIST_SIZE) {
    const titles = list
      .map((item, index) => `[${index}] ${item.date.toISOString().slice(0, 10)} ${item.source}: ${clip(item.title, 160)}`)
      .join("\n");
    const result = await askDeepseek<{ picks: number[] }>(
      `${wanted}
From the titles below choose the ${SHORTLIST_SIZE} most promising, on different subjects and from different sources. Leave out what is not wanted, even if fewer than ${SHORTLIST_SIZE} remain. Judge by the subject, not by the position in the list or by how recent it is.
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
- "useful": how much it helps an ordinary person in daily life;
- "fit": ${fit};
- "greece": whether it applies in Greece (app or feature available there, works in Greek or does not need to, not tied to US stores or laws); 0 or 1 when it is only for other countries or has not come to Europe, 3 when nothing suggests a limit by country;
- "lasting": whether it will still be true and useful in two weeks.
Our readers mostly use Windows computers, Android phones and iPhones or iPads. A story only for Mac, or only for one brand of phone, gets at most 2 in "fit".
A first-person piece («I tried», «I switched», «my favourite») is weak material: at most 2 in "useful", unless it teaches steps anyone can follow.
It is ${monthNames[athensMonth() - 1]} in Greece: a story that matters at this time of year gets 1 more in "useful", up to 5.
Be strict: 3 is average and 5 is rare. A story that is not wanted, or on the same topic as one already written, gets 0 in "useful" and "fit".
"reason" is one short sentence in Greek (max 120 characters) saying why it suits these readers or not.
Reply only with JSON, for example: {"scores": [{"index": 0, "useful": 4, "fit": 5, "greece": 3, "lasting": 4, "reason": "${example}"}]}`,
    `${details}${avoidText}`,
  );

  const scored = new Map<number, Ranked>();
  for (const item of asArray(result.scores)) {
    const index = item?.index;
    if (typeof index !== "number" || !shortlist[index] || scored.has(index)) continue;
    scored.set(index, {
      story: shortlist[index],
      score: CRITERIA.reduce((sum, name) => sum + Math.min(5, Math.max(0, Number(item[name]) || 0)), 0),
      greece: Number(item.greece) || 0,
      reason: clip(String(item.reason ?? "").trim(), 200),
    });
  }
  if (scored.size === 0) throw new Error("DeepSeek scored no stories");
  return [...scored.values()].sort((a, b) => b.score - a.score);
}

/** Writes the article, then has the editor check and rewrite it. Returns it with the sources it uses. */
async function writeArticle(job: Assignment): Promise<{ draft: Draft; sources: Candidate[] }> {
  const combined = job.sources.length > 0;
  const otherTitles = recentTitles.length > 0
    ? `\n\nOur latest titles; use a different form of title and a different opening:\n${recentTitles.slice(0, 6).map((title) => `- ${title}`).join("\n")}`
    : "";

  const reply = await askDeepseek<Draft & { notForGreece?: string }>(
    `You write for a Greek blog. This is its voice guide, in Greek. Follow it closely:

${voice}

${job.brief}

Length 300–450 words, or less when the material is short; never pad. Leave out details the reader does not need to act or understand: plans, shortcuts, amounts, dates and history only when they matter. Let the subject decide the structure, the opening and the ending.
State as fact only what the material says. Do not translate it sentence by sentence and do not copy its wording. Do not add source lines or source numbers; they are added automatically.${combined && !job.topic ? `

Before writing, check this. ${greeceRule}
If it is not of use in Greece, do not write the article and reply only with {"notForGreece": "one sentence in Greek: where it is available, according to the sources"}.
Otherwise:` : ""}
${articleShape}`,
    `Material:\n${job.material}${otherTitles}`,
  );
  if (combined && !job.topic && reply.notForGreece) throw new NotSuitable(`not for Greece (${reply.notForGreece})`);
  const first = checkDraft(reply);

  const edited = await askDeepseek<
    Draft & { publishable?: boolean; notes?: string; sourcesUsed?: number[] }
  >(
    `You are the editor of a Greek blog. You receive the material an article was written from and the article. This is the blog's voice guide, in Greek:

${voice}

The article was written with this brief:
${job.brief}

Rewrite the article so that it is ready to publish:
1. Remove or correct every fact, step, number, name or experience that the material does not support.
2. Fix everything that breaks the voice guide, the title and the summary included. The reader is always addressed in the plural.
3. Cut repetition, filler, company enthusiasm and sentences that say nothing, and everything that is not about the one idea of the title. Keep it within 300–450 words: shorten rather than add. It should sound like a calm person talking, not like a template or a translation.
4. Correct the Greek: grammar, accents, words that do not exist, phrases that are literal translations from English, and «μη»/«μην» («μην» before a vowel and before κ, π, τ, ξ, ψ, γκ, μπ, ντ, τσ, τζ).
5. The ending gives our position in our own words; it does not have to be «αξίζει για… / δεν αξίζει για…». Do not add «σύμφωνα με», «κατά την» or «οι πηγές δεν αναφέρουν» where the voice guide does not need them: being correct means leaving out what the material does not support, not naming a source in every sentence.${combined ? `
6. It must read as our own article and not as a translation or summary of one source. Where it follows one source's structure or wording, restructure and rewrite it, and add what the other sources know. A source in Greek must not show through: no sentence or phrase of it stays.` : ""}
Keep what is already good. Keep "imageQueries".
Also add "publishable": false if the material is too thin, or not suited to the brief, for a good article; otherwise true. Add "notes": one sentence in Greek on what you changed.${combined ? ` Add "sourcesUsed": the numbers of the sources that facts of your final article come from, for example [1, 3].` : ""}
${articleShape}`,
    `Material:\n${job.material}\n\nArticle:\n${JSON.stringify(first)}`,
  );
  if (edited.publishable === false) throw new Error(`the editor rejected it (${edited.notes ?? "no reason given"})`);
  const draft = checkDraft(edited);
  console.log(`  Editor: ${edited.notes ?? "-"}`);

  const body = plainText(draft);
  const words = body.split(/\s+/).filter(Boolean).length;
  if (!job.note && !(job.topic && !combined) && words < MIN_ARTICLE_WORDS) throw new Error(`too short (${words} words)`);
  const claim = job.note ? null : `${draft.title}\n${draft.excerpt}\n${body}`.match(CLAIMED_EXPERIENCE);
  if (claim && !CLAIMED_EXPERIENCE.test(job.ownWords ?? "")) throw new Error(`it claims experience the shop did not report («${claim[0]}»)`);
  const sources = job.sources.filter((_, index) => asArray(edited.sourcesUsed).map(Number).includes(index + 1));
  if (combined && sources.length < (job.minSources ?? MIN_SOURCES)) throw new Error("it uses too few of its sources");
  return { draft: { ...draft, imageQueries: draft.imageQueries ?? first.imageQueries }, sources };
}

function checkDraft(draft: Draft): Draft {
  if (!draft.title || !draft.excerpt || !Array.isArray(draft.sections) || draft.sections.length === 0) {
    throw new Error("DeepSeek returned an incomplete article");
  }
  return draft;
}

// The model thinks before it answers, and the thinking counts towards the limit:
// with a low one the answer comes back empty or cut off.
async function askDeepseek<T>(system: string, user: string): Promise<T> {
  const env = { DEEPSEEK_API_KEY: deepseekKey, DEEPSEEK_MODEL: model };
  return (await deepseekJson(env, system, user, 24_000, 300_000, "enabled", (usage) => meter.add(usage))) as T;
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

function toPortableText(draft: Draft, sources: Candidate[], photo?: Photo) {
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

  if (sources.length > 0) {
    const links = sources.map((item) => ({ _type: "link", _key: key(), href: item.url }));
    blocks.push({
      _type: "block",
      _key: key(),
      style: "normal",
      markDefs: links,
      children: [
        { _type: "span", _key: key(), text: "Πηγές: ", marks: ["em"] },
        ...sources.flatMap((item, index) => [
          ...(index > 0 ? [{ _type: "span", _key: key(), text: ", ", marks: ["em"] }] : []),
          { _type: "span", _key: key(), text: item.source, marks: ["em", links[index]._key] },
        ]),
      ],
    });
  }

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

function plainText(draft: Draft, sources: Candidate[] = [], photo?: Photo): string {
  const lines: string[] = [];
  for (const section of draft.sections) {
    if (section.heading) lines.push(`## ${section.heading}`);
    lines.push(...(section.paragraphs ?? []));
    lines.push(...(section.bullets ?? []).map((bullet) => `  • ${bullet}`));
    lines.push(...(section.numbered ?? []).map((step, index) => `  ${index + 1}. ${step}`));
  }
  if (sources.length > 0) lines.push(`Πηγές:\n${sources.map((item) => `  ${item.source} — ${item.url}`).join("\n")}`);
  if (photo) lines.push(`Εικόνα: ${photo.author} στο ${providers[photo.provider].name} — ${photo.pageUrl}`);
  return lines.join("\n\n");
}

// ---------------------------------------------------------------------------
// Helpers

function uniqueSlug(base: string): string {
  let slug = base;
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

function isStoryType(value: string): value is StoryType {
  return (storyTypes as readonly string[]).includes(value);
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
