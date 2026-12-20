import type { PortableTextBlock } from "@portabletext/types";
import { sanityClient } from "sanity:client";
import { findServicePage } from "../data/service-pages";
import { athensEndOfDay, athensNow } from "../lib/hours";
import { readingMinutes } from "../lib/text";
import { isPostKind, postKinds, type PostKind } from "./kinds";
import { urlForImage } from "./lib/url-for-image";

export type { PostKind } from "./kinds";
export { kindLabel } from "./kinds";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type SanityImage = {
  alt?: string;
  asset?: { _ref?: string };
} | null;

export type PostSummary = {
  title: string;
  slug: string;
  publishedAt: string;
  excerpt: string;
  kind: PostKind | null;
  imageUrl: string | null;
  imageAlt: string | null;
  readingMinutes: number;
  /** Slug of the page in src/data/service-pages.ts that the article leads to. */
  relatedService: string | null;
  /** Id of an offer, which may have ended: look it up in getActiveOffers(). */
  relatedOffer: string | null;
};

export type Post = PostSummary & {
  updatedAt?: string;
  body: PortableTextBlock[];
};

/** A post dated ahead waits for its day: the nightly build brings it out. */
const summaryQuery = `*[_type == "post" && defined(slug.current) && defined(publishedAt) && dateTime(publishedAt) < dateTime($endOfToday)] | order(publishedAt desc) {
  title,
  "slug": slug.current,
  publishedAt,
  excerpt,
  kind,
  mainImage,
  relatedService,
  "relatedOffer": relatedOffer._ref,
  "textLength": length(pt::text(body))
}`;

const postQuery = `*[_type == "post" && slug.current == $slug][0] {
  title,
  "slug": slug.current,
  publishedAt,
  excerpt,
  kind,
  mainImage,
  relatedService,
  "relatedOffer": relatedOffer._ref,
  "textLength": length(pt::text(body)),
  _updatedAt,
  body
}`;

export function formatPostDate(iso: string): string {
  return new Intl.DateTimeFormat("el-GR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Athens",
  }).format(new Date(iso));
}

function imageFields(image: unknown, width: number): { imageUrl: string | null; imageAlt: string | null } {
  if (!image || typeof image !== "object") return { imageUrl: null, imageAlt: null };
  const source = image as SanityImage;
  if (!source?.asset?._ref) return { imageUrl: null, imageAlt: null };
  const alt = typeof source.alt === "string" && source.alt.trim() ? source.alt.trim() : null;
  return {
    imageUrl: urlForImage(image as SanityImageSource).width(width).auto("format").url(),
    imageAlt: alt,
  };
}

type SanityImageSource = Parameters<typeof urlForImage>[0];

function parseSummary(value: unknown, imageWidth: number): PostSummary | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.trim() : "";
  const slug = typeof record.slug === "string" ? record.slug : "";
  const publishedAt = typeof record.publishedAt === "string" ? record.publishedAt : "";
  const excerpt = typeof record.excerpt === "string" ? record.excerpt.trim() : "";
  if (!title || !slugPattern.test(slug) || Number.isNaN(Date.parse(publishedAt))) return null;
  const kind = isPostKind(record.kind) ? record.kind : null;
  const textLength = typeof record.textLength === "number" ? record.textLength : 0;
  return {
    title,
    slug,
    publishedAt,
    excerpt,
    kind,
    ...imageFields(record.mainImage, imageWidth),
    readingMinutes: readingMinutes(textLength),
    relatedService: findServicePage(record.relatedService)?.slug ?? null,
    relatedOffer: typeof record.relatedOffer === "string" ? record.relatedOffer : null,
  };
}

export async function getPostSummaries(): Promise<PostSummary[]> {
  const raw = await sanityClient.fetch<unknown>(summaryQuery, {
    endOfToday: athensEndOfDay(athensNow(new Date()).date),
  });
  if (!Array.isArray(raw)) throw new Error("Sanity posts query did not return a list.");

  const posts: PostSummary[] = [];
  const slugs = new Set<string>();
  for (const item of raw) {
    const post = parseSummary(item, 960);
    if (!post) {
      const slug =
        item && typeof item === "object" && "slug" in item ? String(item.slug) : "(χωρίς διεύθυνση)";
      throw new Error(`Sanity post is missing a title, date, or valid slug: ${slug}`);
    }
    if (slugs.has(post.slug)) throw new Error(`Duplicate post slug: ${post.slug}`);
    slugs.add(post.slug);
    posts.push(post);
  }
  return posts;
}

export async function getPost(slug: string): Promise<Post | null> {
  const raw = await sanityClient.fetch<unknown>(postQuery, { slug });
  const summary = parseSummary(raw, 1600);
  if (!summary || !raw || typeof raw !== "object") return null;
  const { body, _updatedAt } = raw as { body?: unknown; _updatedAt?: unknown };
  return {
    ...summary,
    updatedAt: typeof _updatedAt === "string" ? _updatedAt : undefined,
    body: Array.isArray(body) ? (body as PortableTextBlock[]) : [],
  };
}

export type KindCount = { kind: PostKind; count: number };

/** Kinds that have at least one post, in the editor's order, with post counts. */
export function kindCounts(posts: PostSummary[]): KindCount[] {
  return postKinds
    .map((item) => ({ kind: item.value, count: posts.filter((post) => post.kind === item.value).length }))
    .filter((item) => item.count > 0);
}
