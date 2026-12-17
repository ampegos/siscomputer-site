import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import sanity from "@sanity/astro";

/** When each post and offer last changed, by path, for the sitemap. */
async function lastChanges() {
  const query = `*[_type in ["post", "offer"] && defined(slug.current)]{_type, "slug": slug.current, _updatedAt}`;
  const url = `https://zrrlaow7.api.sanity.io/v2026-03-01/data/query/production?perspective=published&query=${encodeURIComponent(query)}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { result } = await response.json();
    return new Map(
      result.map((doc) => [`/${doc._type === "post" ? "nea" : "prosfores"}/${doc.slug}/`, doc._updatedAt]),
    );
  } catch (error) {
    console.warn(`Sitemap without dates: ${error.message}`);
    return new Map();
  }
}

const changes = await lastChanges();

export default defineConfig({
  site: "https://siscomputer.gr",
  output: "static",
  trailingSlash: "always",
  build: {
    format: "directory",
  },
  integrations: [
    sanity({
      projectId: "zrrlaow7",
      dataset: "production",
      apiVersion: "2026-03-01",
      useCdn: false,
      studioBasePath: "/studio",
    }),
    react(),
    sitemap({
      filter: (page) => !page.includes("404") && !page.includes("/studio") && !page.includes("/afisa/"),
      serialize(item) {
        const lastmod = changes.get(decodeURI(new URL(item.url).pathname));
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
  ],
});
