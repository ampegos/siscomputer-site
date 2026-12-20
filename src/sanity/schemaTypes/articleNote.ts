import { defineField, defineType } from "sanity";

/**
 * A few lines from the shop, which scripts/tech-news/generate.ts turns into an
 * article, one note at a time. Notes stay drafts for ever (sanity.config.ts removes the
 * Publish button): the dataset is public, and only drafts are kept out of it.
 */
export const articleNoteType = defineType({
  name: "articleNote",
  title: "Σημείωση για άρθρο",
  type: "document",
  description:
    "Λίγες γραμμές αρκούν. Με τη σειρά τους, οι σημειώσεις γίνονται πρόχειρα άρθρα, το πολύ μία κάθε δεύτερη μέρα. Μη γράφετε ονόματα ή στοιχεία πελατών.",
  fields: [
    defineField({
      name: "happened",
      title: "Τι έγινε ή τι μας ρώτησαν;",
      type: "text",
      rows: 3,
      description: "Π.χ. Μας ρώτησαν αν το ChatGPT μπορεί να γράψει μια αίτηση. Χωρίς ονόματα πελατών.",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "found",
      title: "Τι βρήκαμε ή τι απαντήσαμε;",
      type: "text",
      rows: 3,
    }),
    defineField({
      name: "advice",
      title: "Τι συμβουλεύουμε;",
      type: "text",
      rows: 3,
      description: "Η γνώμη σας, όπως θα τη λέγατε στον πελάτη. Χωρίς αυτήν η σημείωση περιμένει.",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "photo",
      title: "Φωτογραφία (προαιρετική)",
      type: "image",
      options: { hotspot: true },
      description: "Μπαίνει στο άρθρο. Προσέξτε να μη φαίνονται πρόσωπα, ονόματα ή οθόνες με στοιχεία.",
    }),
    defineField({
      name: "usedAt",
      title: "Έγινε άρθρο (αυτόματο)",
      type: "datetime",
      readOnly: true,
      hidden: ({ value }) => !value,
    }),
  ],
  orderings: [
    { title: "Νεότερες", name: "newest", by: [{ field: "_createdAt", direction: "desc" }] },
  ],
  preview: {
    select: { title: "happened", advice: "advice", usedAt: "usedAt", media: "photo" },
    prepare({ title, advice, usedAt, media }) {
      return {
        title: title || "Κενή σημείωση",
        media,
        subtitle: usedAt ? "Έγινε άρθρο" : advice ? "Περιμένει τη σειρά της" : "Λείπει η συμβουλή",
      };
    },
  },
});
