import type { PortableTextBlock } from "@portabletext/types";
import { sanityClient } from "sanity:client";
import { urlForImage } from "./lib/url-for-image";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type PostKind = "neo" | "anakoinosi";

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
};

export type Post = PostSummary & {
  body: PortableTextBlock[];
};

const summaryQuery = `*[_type == "post" && defined(slug.current) && defined(publishedAt)] | order(publishedAt desc) {
  title,
  "slug": slug.current,
  publishedAt,
  excerpt,
  kind,
  mainImage
}`;

const postQuery = `*[_type == "post" && slug.current == $slug][0] {
  title,
  "slug": slug.current,
  publishedAt,
  excerpt,
  kind,
  mainImage,
  body
}`;

export function kindLabel(kind: PostKind | null): string | null {
  if (kind === "neo") return "Νέο";
  if (kind === "anakoinosi") return "Ανακοίνωση";
  return null;
}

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
  const kind = record.kind === "neo" || record.kind === "anakoinosi" ? record.kind : null;
  return {
    title,
    slug,
    publishedAt,
    excerpt,
    kind,
    ...imageFields(record.mainImage, imageWidth),
  };
}

export async function getPostSummaries(): Promise<PostSummary[]> {
  const raw = await sanityClient.fetch<unknown>(summaryQuery);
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
  const body = (raw as { body?: unknown }).body;
  return {
    ...summary,
    body: Array.isArray(body) ? (body as PortableTextBlock[]) : [],
  };
}
