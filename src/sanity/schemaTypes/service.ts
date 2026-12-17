import { defineArrayMember, defineField, defineType } from "sanity";

const euro = new Intl.NumberFormat("el-GR", { style: "currency", currency: "EUR" });

/** One of the fixed services of src/data/site.ts. An empty field keeps the text written there. */
export const serviceType = defineType({
  name: "service",
  title: "Υπηρεσία",
  type: "document",
  fields: [
    defineField({
      name: "title",
      title: "Τίτλος",
      type: "string",
      validation: (rule) => rule.required().max(60),
    }),
    defineField({
      name: "summary",
      title: "Σύντομο κείμενο",
      type: "string",
      description: "Φαίνεται στην αρχική σελίδα.",
      validation: (rule) => rule.required().max(120),
    }),
    defineField({
      name: "body",
      title: "Πλήρες κείμενο",
      type: "text",
      rows: 4,
      description: "Φαίνεται στη σελίδα Υπηρεσίες.",
      validation: (rule) => rule.required().max(600),
    }),
    defineField({
      name: "highlight",
      title: "Ετικέτα (προαιρετική)",
      type: "string",
      description: "Π.χ. «Service στο κατάστημα».",
      validation: (rule) => rule.max(40),
    }),
    defineField({
      name: "prices",
      title: "Ενδεικτικές τιμές",
      type: "array",
      description: "Τελικές τιμές με ΦΠΑ. Χωρίς τιμές, δεν εμφανίζεται τιμοκατάλογος.",
      of: [
        defineArrayMember({
          name: "servicePrice",
          type: "object",
          fields: [
            defineField({
              name: "label",
              title: "Εργασία",
              type: "string",
              description: "Π.χ. «Καθαρισμός laptop».",
              validation: (rule) => rule.required().max(80),
            }),
            defineField({
              name: "price",
              title: "Τιμή (€)",
              type: "number",
              validation: (rule) => rule.required().positive(),
            }),
            defineField({
              name: "startsAt",
              title: "Από αυτή την τιμή και πάνω",
              type: "boolean",
              description: "Η τιμή γράφεται «από …».",
              initialValue: false,
            }),
            defineField({
              name: "note",
              title: "Σημείωση (προαιρετική)",
              type: "string",
              description: "Π.χ. «χωρίς τα ανταλλακτικά».",
              validation: (rule) => rule.max(100),
            }),
          ],
          preview: {
            select: { title: "label", price: "price", startsAt: "startsAt" },
            prepare: ({ title, price, startsAt }) => ({
              title,
              subtitle: typeof price === "number" ? `${startsAt ? "από " : ""}${euro.format(price)}` : undefined,
            }),
          },
        }),
      ],
    }),
    defineField({
      name: "faq",
      title: "Συχνές ερωτήσεις",
      type: "array",
      description: "Ό,τι σας ρωτούν συχνά στο τηλέφωνο.",
      of: [
        defineArrayMember({
          name: "serviceQuestion",
          type: "object",
          fields: [
            defineField({
              name: "question",
              title: "Ερώτηση",
              type: "string",
              validation: (rule) => rule.required().max(140),
            }),
            defineField({
              name: "answer",
              title: "Απάντηση",
              type: "text",
              rows: 4,
              validation: (rule) => rule.required().max(800),
            }),
          ],
          preview: { select: { title: "question", subtitle: "answer" } },
        }),
      ],
    }),
  ],
  preview: { select: { title: "title", subtitle: "summary" } },
});
