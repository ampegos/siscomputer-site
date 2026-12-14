import type { APIRoute } from "astro";
import { sanityClient } from "sanity:client";
import { formatReadingTime } from "../../lib/text";
import { formatPostDate, getPostSummaries, kindLabel } from "../../sanity/posts";

export const GET: APIRoute = async () => {
  const posts = await getPostSummaries();
  const headingRows = await sanityClient.fetch<{ slug: string; headings: string[] | null }[]>(
    `*[_type == "post" && defined(slug.current)]{ "slug": slug.current, "headings": body[style in ["h2", "h3"]].children[].text }`,
  );
  const headings = new Map(headingRows.map((row) => [row.slug, (row.headings ?? []).filter(Boolean)]));
  const entries = posts.map((post) => ({
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt,
    kindLabel: kindLabel(post.kind),
    date: post.publishedAt,
    dateLabel: formatPostDate(post.publishedAt),
    reading: formatReadingTime(post.readingMinutes),
    headings: headings.get(post.slug) ?? [],
  }));
  return new Response(JSON.stringify(entries), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
