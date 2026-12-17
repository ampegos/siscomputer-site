import { sanityClient } from "sanity:client";
import { addDays, athensNow, type SpecialHours } from "../lib/hours";

/** Days before the first day that a message shows, when the editor sets no date. */
const NOTICE_DAYS = 7;

const specialHoursQuery = `*[_type == "specialHours" && defined(from) && coalesce(until, from) >= $today] | order(from asc) {
  title, from, until, mode, opens, closes, message, showFrom
}`;

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function text(value: unknown, pattern?: RegExp): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  return !pattern || pattern.test(trimmed) ? trimmed : null;
}

function parse(value: unknown): SpecialHours | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const title = text(record.title);
  const from = text(record.from, datePattern);
  if (!title || !from) return null;
  const opens = text(record.opens, timePattern);
  const closes = text(record.closes, timePattern);
  const mode = record.mode;
  if (mode !== "closed" && mode !== "hours" && mode !== "notice") return null;
  if (mode === "hours" && (!opens || !closes)) return null;
  return {
    title,
    from,
    until: text(record.until, datePattern) ?? from,
    mode,
    opens: mode === "hours" ? opens : null,
    closes: mode === "hours" ? closes : null,
    message: text(record.message),
    showFrom: text(record.showFrom, datePattern) ?? addDays(from, -NOTICE_DAYS),
  };
}

async function load(): Promise<SpecialHours[]> {
  const raw = await sanityClient.fetch<unknown>(specialHoursQuery, { today: athensNow(new Date()).date });
  if (!Array.isArray(raw)) throw new Error("Sanity special hours query did not return a list.");
  return raw.map(parse).filter((item): item is SpecialHours => item !== null);
}

let cached: Promise<SpecialHours[]> | undefined;

/** Special hours that have not ended. Every page needs them, so a build asks once. */
export function getSpecialHours(): Promise<SpecialHours[]> {
  if (import.meta.env.DEV) return load();
  cached ??= load();
  return cached;
}

/** Messages for the top of the site today. */
export function activeNotices(specials: SpecialHours[]): SpecialHours[] {
  const today = athensNow(new Date()).date;
  return specials.filter((item) => item.message && item.showFrom <= today && today <= item.until);
}
