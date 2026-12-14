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
  validUntil: string | null;
  note: string | null;
  imageUrl: string | null;
  imageAlt: string | null;
  /** Full description for the offer's page. */
  body: PortableTextBlock[];
};

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Offers that have started and have not ended. validUntil is a plain date and
 * counts as the last day of the offer, in Athens time.
 */
const activeOffersQuery = `*[_type == "offer" && defined(price) && validFrom <= now() && (!defined(validUntil) || validUntil >= $today)]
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

  return {
    id: String(record._id),
    title,
    slug,
    description: text(record.description),
    price,
    oldPrice,
    discountPercent: discountPercent && discountPercent > 0 ? discountPercent : null,
    validUntil: text(record.validUntil),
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
