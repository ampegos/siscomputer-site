import { greekSlug } from "../sanity/slug";

/** Lowercase, accent-free, punctuation-free text for comparing and searching. */
export function normalizeComparable(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ς/g, "σ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Roughly 200 Greek words a minute, about 1,100 characters. */
export function readingMinutes(textLength: number): number {
  return Math.max(1, Math.round(textLength / 1100));
}

export function formatReadingTime(minutes: number): string {
  return minutes === 1 ? "1 λεπτό ανάγνωση" : `${minutes} λεπτά ανάγνωση`;
}

type TextBlock = { _type?: string; style?: string; children?: { text?: unknown }[] };

export function blockText(block: TextBlock): string {
  return (block.children ?? [])
    .map((child) => (typeof child.text === "string" ? child.text : ""))
    .join("")
    .trim();
}

/** Anchor id for an article heading, shared by the heading and the contents list. */
export function headingId(block: TextBlock): string {
  const slug = greekSlug(blockText(block));
  return slug ? `enotita-${slug}` : "";
}

export function articleHeadings(body: TextBlock[]): { id: string; text: string }[] {
  return body
    .filter((block) => block._type === "block" && block.style === "h2")
    .map((block) => ({ id: headingId(block), text: blockText(block) }))
    .filter((heading) => heading.id && heading.text);
}
