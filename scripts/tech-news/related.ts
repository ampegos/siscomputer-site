/**
 * The question to DeepSeek for more sources on a story. The list of stories goes
 * first and is the same for every story of a run: DeepSeek charges a repeated
 * beginning of a message at a fraction of the price. No network here, for the tests.
 */
export type Listed = { source: string; title: string; url: string; summary: string; date: Date };

/** The stories newer than `since`, each URL once. Does not depend on the main story. */
export function relatedList<T extends Listed>(stories: T[], since: number, normalize: (url: string) => string): T[] {
  const seen = new Set<string>();
  return stories.filter((item) => {
    const url = normalize(item.url);
    if (item.date.getTime() < since || seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}

export const relatedSystem = `You collect sources for one article. You get a list of stories and then, at the end, the main story of the article.
Choose up to 10 from the list that are about the SAME specific subject as the main story: the same feature, product, event or task, so that their facts can go in the same article. The most useful first: the maker's own announcement, then those that add steps, limits, prices, risks or availability.
Choose only stories from other sites than the main story's, which may be in the list too.
A story that only shares the company, the app or the word AI is NOT on the same subject. If none fits, reply with an empty list.
Reply only with JSON, for example: {"picks": [12, 3]}`;

export function relatedQuestion(list: Listed[], story: Listed): string {
  const lines = list.map(
    (item, index) =>
      `[${index}] ${item.date.toISOString().slice(0, 10)} ${item.source}: ${item.title.slice(0, 160)} — ${item.summary.slice(0, 100)}`,
  );
  return `Stories:\n${lines.join("\n")}\n\nMain story: ${story.source}: ${story.title}\n${story.summary.slice(0, 400)}`;
}

/** The chosen stories, without repeats, unknown numbers or the main story's own site. */
export function relatedPicks<T extends Listed>(list: T[], picks: unknown[], story: Listed): T[] {
  return [...new Set(picks)]
    .map((index) => (Number.isInteger(index) ? list[index as number] : undefined))
    .filter((item): item is T => item !== undefined && item.source !== story.source);
}
