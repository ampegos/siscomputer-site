import { defineField, defineType } from "sanity";

/**
 * Counts for one offer, written only by functions/api/track.ts. Its id is
 * offerStats.<offer id>; the offer's «Απόδοση» field shows it. Hidden from the
 * Studio's lists, and not a post or an offer, so it starts no site rebuild.
 */
export const offerStatsType = defineType({
  name: "offerStats",
  title: "Απόδοση προσφοράς",
  type: "document",
  readOnly: true,
  fields: [
    defineField({ name: "offer", title: "Προσφορά", type: "reference", to: [{ type: "offer" }], weak: true }),
    defineField({ name: "views", title: "Προβολές", type: "number" }),
    defineField({ name: "calls", title: "Πατήματα «Κράτηση»", type: "number" }),
    defineField({ name: "shares", title: "Κοινοποιήσεις", type: "number" }),
    defineField({
      name: "sources",
      title: "Προβολές ανά πηγή",
      type: "object",
      // The keys are whatever sources visitors arrive from, so they are not listed here.
      fields: [defineField({ name: "direct", title: "Άμεσα", type: "number" })],
      options: { collapsible: true },
    }),
  ],
});
