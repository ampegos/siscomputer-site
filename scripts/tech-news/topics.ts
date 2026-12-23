/** The shop's «Θέματα για άρθρα»: which one comes next. No network here, for the tests. */
import type { PostKind } from "../../src/sanity/kinds.ts";

export type Topic = {
  _id: string;
  _createdAt: string;
  title: string;
  column: PostKind;
  points?: string;
  months?: number[];
};

/** The month in Greece, 1 to 12. */
export function athensMonth(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Athens", month: "numeric" }).format(now));
}

/**
 * The topics of a column in the order to try them: those for this month first,
 * then those for any month, oldest first. Topics for other months wait.
 */
export function topicsInOrder(topics: Topic[], column: PostKind, month: number): Topic[] {
  const byAge = (a: Topic, b: Topic) =>
    a._createdAt.localeCompare(b._createdAt) || a._id.localeCompare(b._id);
  const mine = topics.filter((topic) => topic.column === column);
  const seasonal = mine.filter((topic) => topic.months?.length && topic.months.includes(month)).sort(byAge);
  const always = mine.filter((topic) => !topic.months?.length).sort(byAge);
  return [...seasonal, ...always];
}

/** One document per topic, when the same topic is both a draft and published. The draft wins. */
export function uniqueTopics(topics: Topic[]): Topic[] {
  const byId = new Map<string, Topic>();
  for (const topic of topics) {
    const id = topic._id.replace(/^drafts\./, "");
    if (!byId.has(id) || topic._id.startsWith("drafts.")) byId.set(id, topic);
  }
  return [...byId.values()];
}
