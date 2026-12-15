import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import sanity from "@sanity/astro";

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
    }),
  ],
});
