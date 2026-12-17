import type { PortableTextBlock } from "@portabletext/types";
import { sanityClient } from "sanity:client";
import { urlForImage } from "./lib/url-for-image";

export type Offer = {
  id: string;
  title: string;
  /** Null for an offer saved before slugs existed: it has no page of its own. */
  slug: string | null;
  description: string | null;
  price: number;
  oldPrice: number | null;
  /** Whole-number discount, only when oldPrice is higher than price. */
  discountPercent: number | null;
  /** Euros saved against oldPrice, only when oldPrice is higher than price. */
  savings: number | null;
  validUntil: string | null;
  /** The instant the offer ends (midnight in Athens after validUntil), as ISO. */
  endsAt: string | null;
  note: string | null;
  imageUrl: string | null;
  imageAlt: string | null;
  /** Full description for the offer's page. */
  body: PortableTextBlock[];
};

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Offers that have started, have not ended and are not marked sold out. validUntil is a plain date and
 * counts as the last day of the offer, in Athens time.
 */
const activeOffersQuery = `*[_type == "offer" && defined(price) && soldOut != true && validFrom <= now() && (!defined(validUntil) || validUntil >= $today)]
  | order(coalesce(order, 9999) asc, validFrom desc) {
  _id,
  title,
  "slug": slug.current,
  description,
  body,
  price,
  oldPrice,
  validUntil,
  note,
  image
}`;

const euro = new Intl.NumberFormat("el-GR", { style: "currency", currency: "EUR" });

export function formatPrice(value: number): string {
  return euro.format(value);
}

/** A price split the way a shop label prints it: whole euros large, cents small. */
export function priceParts(value: number): { whole: string; decimal: string; cents: string } {
  const parts = euro.formatToParts(value);
  return {
    whole: parts
      .filter((part) => part.type === "integer" || part.type === "group")
      .map((part) => part.value)
      .join(""),
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ",",
    cents: parts.find((part) => part.type === "fraction")?.value ?? "00",
  };
}

export function formatOfferDate(date: string): string {
  return new Intl.DateTimeFormat("el-GR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** Minutes Athens is ahead of UTC at the given instant (120 in winter, 180 in summer). */
function athensOffsetMinutes(instant: Date): number {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Athens",
    timeZoneName: "shortOffset",
  })
    .formatToParts(instant)
    .find((part) => part.type === "timeZoneName")?.value;
  const match = name?.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 120;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === "-" ? -minutes : minutes;
}

/** Midnight in Athens at the end of the given YYYY-MM-DD day, as an ISO instant. */
function athensEndOfDay(date: string): string | null {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return null;
  const midnightUtc = Date.UTC(year, month - 1, day + 1);
  // Athens changes clocks at 03:00/04:00, so midnight always has one clear offset.
  const offset = athensOffsetMinutes(new Date(midnightUtc - 3 * 3600_000));
  return new Date(midnightUtc - offset * 60_000).toISOString();
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * How long the offer still runs, as printed at build time. The site rebuilds
 * nightly after midnight in Athens, so the day count is right for the day;
 * a script turns the last 48 hours into a live clock.
 */
export function deadlineText(offer: Offer, today = athensToday()): string {
  if (!offer.validUntil) return "Έως εξαντλήσεως αποθέματος";
  const days = daysBetween(today, offer.validUntil);
  if (days <= 0) return "Τελευταία μέρα σήμερα";
  if (days === 1) return `Ισχύει έως αύριο, ${formatOfferDate(offer.validUntil)}`;
  return `Απομένουν ${days + 1} ημέρες, έως ${formatOfferDate(offer.validUntil)}`;
}

/** Today's date in Athens as YYYY-MM-DD. */
function athensToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Europe/Athens",
  }).format(new Date());
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseOffer(value: unknown): Offer | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const title = text(record.title);
  const price = typeof record.price === "number" && record.price > 0 ? record.price : null;
  if (!title || price === null) return null;

  const oldPrice =
    typeof record.oldPrice === "number" && record.oldPrice > price ? record.oldPrice : null;
  const discountPercent = oldPrice ? Math.round((1 - price / oldPrice) * 100) : null;

  const image = record.image as { alt?: unknown; asset?: { _ref?: string } } | null | undefined;
  const hasImage = Boolean(image?.asset?._ref);

  const slug = typeof record.slug === "string" && slugPattern.test(record.slug) ? record.slug : null;
  const until = text(record.validUntil);
  const validUntil = until && /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null;

  return {
    id: String(record._id),
    title,
    slug,
    description: text(record.description),
    price,
    oldPrice,
    discountPercent: discountPercent && discountPercent > 0 ? discountPercent : null,
    savings: oldPrice ? Math.round((oldPrice - price) * 100) / 100 : null,
    validUntil,
    endsAt: validUntil ? athensEndOfDay(validUntil) : null,
    note: text(record.note),
    imageUrl: hasImage
      ? urlForImage(image as Parameters<typeof urlForImage>[0]).width(1200).auto("format").url()
      : null,
    imageAlt: hasImage ? text(image?.alt) : null,
    body: Array.isArray(record.body) ? (record.body as PortableTextBlock[]) : [],
  };
}

export async function getActiveOffers(): Promise<Offer[]> {
  const raw = await sanityClient.fetch<unknown>(activeOffersQuery, { today: athensToday() });
  if (!Array.isArray(raw)) throw new Error("Sanity offers query did not return a list.");
  const offers = raw.map(parseOffer).filter((offer): offer is Offer => offer !== null);
  const slugs = new Set<string>();
  for (const offer of offers) {
    if (!offer.slug) continue;
    if (slugs.has(offer.slug)) throw new Error(`Duplicate offer slug: ${offer.slug}`);
    slugs.add(offer.slug);
  }
  return offers;
}
