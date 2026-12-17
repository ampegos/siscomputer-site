import { defineField, defineType, type ValidationContext } from "sanity";
import { formatDays } from "../../lib/hours";

type Draft = { from?: string; until?: string; mode?: string; opens?: string; closes?: string };

const draft = (context: ValidationContext) => (context.document ?? {}) as Draft;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function checkTime(value: string | undefined, context: ValidationContext): true | string {
  if (draft(context).mode !== "hours") return true;
  if (!value) return "Συμπληρώστε την ώρα.";
  return timePattern.test(value) || "Γράψτε την ώρα με δύο ψηφία, π.χ. 09:00.";
}

/** Holidays, short days and announcements. Read by src/sanity/hours.ts. */
export const specialHoursType = defineType({
  name: "specialHours",
  title: "Αργία ή έκτακτο ωράριο",
  type: "document",
  description: "Μετά το Publish, το site ενημερώνεται σε λίγα λεπτά και επιστρέφει μόνο του στο κανονικό ωράριο.",
  fields: [
    defineField({
      name: "title",
      title: "Τίτλος",
      type: "string",
      description: "Π.χ. «Χριστούγεννα» ή «Καλοκαιρινή άδεια». Φαίνεται στο site.",
      validation: (rule) => rule.required().max(60),
    }),
    defineField({
      name: "mode",
      title: "Τι ισχύει",
      type: "string",
      options: {
        list: [
          { title: "Κλειστά", value: "closed" },
          { title: "Άλλο ωράριο", value: "hours" },
          { title: "Μόνο ανακοίνωση (κανονικό ωράριο)", value: "notice" },
        ],
        layout: "radio",
      },
      initialValue: "closed",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "from",
      title: "Από",
      type: "date",
      options: { dateFormat: "DD/MM/YYYY" },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "until",
      title: "Έως και",
      type: "date",
      description: "Η τελευταία ημέρα. Αφήστε κενό για μία μόνο ημέρα.",
      options: { dateFormat: "DD/MM/YYYY" },
      validation: (rule) =>
        rule.custom((until, context) => {
          const { from } = draft(context);
          return !until || !from || until >= from || "Το «Έως και» είναι πριν από το «Από».";
        }),
    }),
    defineField({
      name: "opens",
      title: "Ανοίγει",
      type: "string",
      placeholder: "09:00",
      hidden: ({ document }) => (document as Draft | undefined)?.mode !== "hours",
      validation: (rule) => rule.custom(checkTime),
    }),
    defineField({
      name: "closes",
      title: "Κλείνει",
      type: "string",
      placeholder: "14:00",
      hidden: ({ document }) => (document as Draft | undefined)?.mode !== "hours",
      validation: (rule) =>
        rule.custom((closes, context) => {
          const valid = checkTime(closes, context);
          const { mode, opens } = draft(context);
          if (valid !== true || mode !== "hours" || !opens || !closes) return valid;
          return closes > opens || "Η ώρα που κλείνει πρέπει να είναι μετά την ώρα που ανοίγει.";
        }),
    }),
    defineField({
      name: "message",
      title: "Μήνυμα στην κορυφή του site",
      type: "string",
      description: "Π.χ. «Στις 25 και 26 Δεκεμβρίου θα είμαστε κλειστά. Καλά Χριστούγεννα!» Αφήστε κενό για να μη φαίνεται μήνυμα.",
      validation: (rule) => [
        rule.max(160),
        rule.custom((message, context) =>
          draft(context).mode !== "notice" || Boolean(message?.trim()) || "Η ανακοίνωση χρειάζεται μήνυμα.",
        ),
      ],
    }),
    defineField({
      name: "showFrom",
      title: "Εμφάνιση μηνύματος από",
      type: "date",
      description: "Αφήστε κενό για 7 ημέρες πριν. Το μήνυμα φεύγει μόνο του μετά την τελευταία ημέρα.",
      options: { dateFormat: "DD/MM/YYYY" },
      hidden: ({ document }) => !(document as { message?: string } | undefined)?.message,
    }),
  ],
  orderings: [{ title: "Ημερομηνία", name: "fromDesc", by: [{ field: "from", direction: "desc" }] }],
  preview: {
    select: { title: "title", from: "from", until: "until", mode: "mode", opens: "opens", closes: "closes" },
    prepare({ title, from, until, mode, opens, closes }) {
      const state = mode === "closed" ? "Κλειστά" : mode === "hours" ? `${opens ?? ";"}–${closes ?? ";"}` : "Ανακοίνωση";
      return { title, subtitle: [from && formatDays(from, until || from), state].filter(Boolean).join(" · ") };
    },
  },
});
