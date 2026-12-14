import type { APIRoute } from "astro";
import { canonicalUrl, pages, site } from "../../data/site";
import { getPostSummaries, kindLabel } from "../../sanity/posts";

function xml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const GET: APIRoute = async () => {
  const posts = (await getPostSummaries()).slice(0, 30);
  const feedUrl = `${site.url}/nea/rss.xml`;
  const items = posts
    .map((post) => {
      const url = canonicalUrl(`/nea/${post.slug}/`);
      const category = kindLabel(post.kind);
      return [
        "    <item>",
        `      <title>${xml(post.title)}</title>`,
        `      <link>${xml(url)}</link>`,
        `      <guid isPermaLink="true">${xml(url)}</guid>`,
        `      <pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>`,
        post.excerpt ? `      <description>${xml(post.excerpt)}</description>` : "",
        category ? `      <category>${xml(category)}</category>` : "",
        "    </item>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(`Νέα | ${site.name}`)}</title>
    <link>${xml(canonicalUrl("/nea/"))}</link>
    <description>${xml(pages.news.description)}</description>
    <language>el</language>
    <atom:link href="${xml(feedUrl)}" rel="self" type="application/rss+xml" />
${posts[0] ? `    <lastBuildDate>${new Date(posts[0].publishedAt).toUTCString()}</lastBuildDate>\n` : ""}${items}
  </channel>
</rss>
`;
  return new Response(body, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
};
