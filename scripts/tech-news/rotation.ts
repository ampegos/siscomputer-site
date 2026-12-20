/** Which column the day's article goes in. No network here, so that tests can run it. */
import type { PostKind } from "../../src/sanity/kinds.ts";

export const storyTypes = ["tips", "advice", "news", "tech"] as const;
export type StoryType = (typeof storyTypes)[number];

/** The column of each type of story. The order above is the order of the first round. */
export const kinds: Record<StoryType, PostKind> = {
  tips: "ai-stin-praxi",
  advice: "symvoules",
  news: "ti-allazei",
  tech: "technologia",
};

export const NOTE_KIND: PostKind = "apo-ton-pagko";

export type LoggedArticle = { url: string; date: string; kind?: PostKind };

const athensDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Athens",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Whether an article was already written today, by the date in Greece. */
export function writtenToday(log: LoggedArticle[], now = new Date()): boolean {
  const today = athensDate.format(now);
  return log.some((item) => athensDate.format(new Date(item.date)) === today);
}

/**
 * What to try today, in order: the shop's note first, then the column that has
 * waited the longest. The column of the latest article is always left out.
 *
 * Entries from before the log kept the kind get it from the article with the same
 * source; without one (the article was deleted) they do not count.
 */
export function planDay(
  log: LoggedArticle[],
  hasNote: boolean,
  kindByUrl: Map<string, PostKind> = new Map(),
): { note: boolean; types: StoryType[] } {
  const last = new Map<PostKind, string>();
  let latest: { kind: PostKind; date: string } | undefined;
  for (const item of log) {
    const kind = item.kind ?? (item.url.startsWith("note:") ? NOTE_KIND : kindByUrl.get(item.url));
    if (!kind) continue;
    if (item.date > (last.get(kind) ?? "")) last.set(kind, item.date);
    if (!latest || item.date > latest.date) latest = { kind, date: item.date };
  }
  const waited = (type: StoryType) => last.get(kinds[type]) ?? "";
  return {
    note: hasNote && latest?.kind !== NOTE_KIND,
    types: storyTypes
      .filter((type) => kinds[type] !== latest?.kind)
      .sort((a, b) => (waited(a) < waited(b) ? -1 : waited(a) > waited(b) ? 1 : 0)),
  };
}
