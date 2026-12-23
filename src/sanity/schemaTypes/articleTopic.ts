import { defineArrayMember, defineField, defineType } from "sanity";

const months = ["Ιανουάριος", "Φεβρουάριος", "Μάρτιος", "Απρίλιος", "Μάιος", "Ιούνιος", "Ιούλιος", "Αύγουστος", "Σεπτέμβριος", "Οκτώβριος", "Νοέμβριος", "Δεκέμβριος"];

/**
 * A subject the shop wants an article on. scripts/tech-news/generate.ts writes it
 * in its column before any story of the feeds. Topics stay drafts for ever, like
 * notes (sanity.config.ts removes the Publish button): only drafts are private.
 */
export const articleTopicType = defineType({
  name: "articleTopic",
  title: "Θέμα για άρθρο",
  type: "document",
  description:
    "Ένα θέμα που ρωτούν οι πελάτες. Με τη σειρά του γίνεται πρόχειρο άρθρο. Αν γράψετε τι τους λέτε, το άρθρο βγαίνει πιο δικό σας και γράφεται ακόμη κι αν δεν βρεθούν πηγές.",
  fields: [
    defineField({
      name: "title",
      title: "Θέμα",
      type: "string",
      description: "Π.χ. Ο υπολογιστής άργησε: τι ελέγχουμε πρώτα.",
      validation: (rule) => rule.required().min(6).max(120),
    }),
    defineField({
      name: "column",
      title: "Στήλη",
      type: "string",
      initialValue: "symvoules",
      options: {
        list: [
          { title: "Συμβουλές", value: "symvoules" },
          { title: "AI στην πράξη", value: "ai-stin-praxi" },
        ],
        layout: "radio",
        direction: "horizontal",
      },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "points",
      title: "Τι λέμε στους πελάτες (προαιρετικό)",
      type: "text",
      rows: 4,
      description:
        "Η γνώμη και οι συμβουλές σας, όπως θα τις λέγατε στον πάγκο. Το άρθρο τις κρατά όπως είναι. Χωρίς αυτές, γράφεται μόνο όταν βρεθούν δύο πηγές.",
    }),
    defineField({
      name: "months",
      title: "Μήνες (προαιρετικό)",
      type: "array",
      of: [defineArrayMember({ type: "number" })],
      options: { list: months.map((title, index) => ({ title, value: index + 1 })), layout: "grid" },
      description: "Μόνο αυτούς τους μήνες, και πριν από τα άλλα θέματα. Κενό: όλο τον χρόνο.",
    }),
    defineField({
      name: "usedAt",
      title: "Έγινε άρθρο (αυτόματο)",
      type: "datetime",
      readOnly: true,
      hidden: ({ value }) => !value,
    }),
  ],
  orderings: [{ title: "Παλαιότερα", name: "oldest", by: [{ field: "_createdAt", direction: "asc" }] }],
  preview: {
    select: { title: "title", column: "column", points: "points", usedAt: "usedAt" },
    prepare({ title, column, points, usedAt }) {
      const label = column === "ai-stin-praxi" ? "AI στην πράξη" : "Συμβουλές";
      const state = usedAt ? "Έγινε άρθρο" : points ? "Περιμένει τη σειρά του" : "Χωρίς δικές σας γραμμές";
      return { title: title || "Κενό θέμα", subtitle: `${label} · ${state}` };
    },
  },
});
