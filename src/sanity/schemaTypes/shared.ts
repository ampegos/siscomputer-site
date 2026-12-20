import { defineField, type ImageRule } from "sanity";

/** One-time code of an AI button, written and removed by actions/requestAi.ts. */
export const aiRequestField = defineField({
  name: "aiRequest",
  title: "Αίτημα AI",
  type: "object",
  hidden: true,
  readOnly: true,
  fields: [defineField({ name: "nonce", type: "string" }), defineField({ name: "at", type: "datetime" })],
});

type ImageValue = { alt?: string; asset?: unknown } | undefined;

/** Warns about a missing photo or a photo without description. Publishing still works. */
export const photoWarning = (rule: ImageRule) =>
  rule
    .custom((value) => {
      const image = value as ImageValue;
      if (!image?.asset) return "Δεν υπάρχει φωτογραφία. Στο site φαίνεται το λογότυπο.";
      return Boolean(image.alt?.trim()) || "Λείπει η περιγραφή της φωτογραφίας, για όσους δεν τη βλέπουν.";
    })
    .warning();
