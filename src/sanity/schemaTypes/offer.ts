import { defineField, defineType } from "sanity";
import { greekSlug } from "../slug";
import { textBlock } from "./textBlock";
import { OfferStats } from "../components/OfferStats";

const euro = new Intl.NumberFormat("el-GR", { style: "currency", currency: "EUR" });

export const offerType = defineType({
  name: "offer",
  title: "Προσφορά",
  type: "document",
  fields: [
    defineField({
      name: "title",
      title: "Προϊόν ή υπηρεσία",
      type: "string",
      description: "Π.χ. «BROTHER HL-L6450DW». Μετά πατήστε «Γράψε περιγραφή με AI» στο μενού κάτω δεξιά.",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "slug",
      title: "Διεύθυνση",
      type: "slug",
      description: "Το κομμάτι της διεύθυνσης της σελίδας του προϊόντος. Πατήστε Generate από τον τίτλο.",
      options: {
        source: "title",
        maxLength: 96,
        slugify: greekSlug,
      },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "sourceUrl",
      title: "Σελίδα κατασκευαστή (προαιρετικό)",
      type: "url",
      description:
        "Η σελίδα του προϊόντος στο site του κατασκευαστή. Το AI παίρνει από εκεί τα χαρακτηριστικά, ώστε να είναι ακριβή.",
      validation: (rule) => rule.uri({ scheme: ["http", "https"] }),
    }),
    defineField({
      name: "image",
      title: "Φωτογραφία",
      type: "image",
      options: { hotspot: true },
      fields: [
        defineField({
          name: "alt",
          title: "Περιγραφή φωτογραφίας",
          type: "string",
          description: "Τι δείχνει η φωτογραφία, για όσους δεν τη βλέπουν.",
        }),
      ],
    }),
    defineField({
      name: "description",
      title: "Σύντομη περιγραφή",
      type: "text",
      rows: 3,
      description: "Φαίνεται στην κάρτα της προσφοράς. Έως 220 χαρακτήρες.",
      validation: (rule) => rule.max(220),
    }),
    defineField({
      name: "body",
      title: "Πλήρης περιγραφή",
      type: "array",
      description: "Φαίνεται στη σελίδα του προϊόντος. Ελέγξτε τα χαρακτηριστικά πριν το Publish.",
      of: [textBlock],
    }),
    defineField({
      name: "price",
      title: "Τιμή προσφοράς (€)",
      type: "number",
      validation: (rule) => rule.required().positive(),
    }),
    defineField({
      name: "oldPrice",
      title: "Αρχική τιμή (€)",
      type: "number",
      description:
        "Προαιρετικό. Η χαμηλότερη τιμή του προϊόντος τις τελευταίες 30 ημέρες, όπως ορίζει ο νόμος για τις εκπτώσεις. Φαίνεται διαγραμμένη, με το ποσοστό έκπτωσης και το «Κερδίζετε».",
      validation: (rule) =>
        rule.positive().custom((oldPrice, context) => {
          const price = (context.document as { price?: number } | undefined)?.price;
          if (typeof oldPrice !== "number" || typeof price !== "number") return true;
          return oldPrice > price || "Η αρχική τιμή πρέπει να είναι μεγαλύτερη από την τιμή προσφοράς.";
        }),
    }),
    defineField({
      name: "validFrom",
      title: "Εμφάνιση από",
      type: "datetime",
      initialValue: () => new Date().toISOString(),
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "validUntil",
      title: "Ισχύει έως",
      type: "date",
      description: "Την επόμενη μέρα η προσφορά κρύβεται μόνη της. Αφήστε κενό για «έως εξαντλήσεως».",
      options: { dateFormat: "DD/MM/YYYY" },
    }),
    defineField({
      name: "note",
      title: "Σημείωση",
      type: "string",
      description: "Π.χ. «Έως εξαντλήσεως αποθέματος» ή «Μόνο στο κατάστημα».",
    }),
    defineField({
      name: "stock",
      title: "Τεμάχια (εσωτερικό)",
      type: "number",
      description: "Για εσάς. Δεν εμφανίζεται στο site.",
      validation: (rule) => rule.min(0).integer(),
    }),
    defineField({
      name: "soldOut",
      title: "Εξαντλήθηκε",
      type: "boolean",
      description: "Η προσφορά δεν φαίνεται στο site. Αλλάζει από το μενού δίπλα στο Publish.",
      readOnly: true,
      hidden: ({ value }) => !value,
    }),
    defineField({
      name: "aiRequest",
      title: "Αίτημα AI",
      type: "object",
      hidden: true,
      readOnly: true,
      fields: [
        defineField({ name: "nonce", type: "string" }),
        defineField({ name: "at", type: "datetime" }),
      ],
    }),
    defineField({
      name: "order",
      title: "Σειρά",
      type: "number",
      description: "Μικρότερος αριθμός = πιο μπροστά. Αφήστε κενό για ταξινόμηση κατά ημερομηνία.",
    }),
    defineField({
      // Shows the counts from offerStats.<id>; this field itself never holds a value.
      name: "performance",
      title: "Απόδοση",
      type: "string",
      readOnly: true,
      description: "Προβολές, πατήματα «Κράτηση» και κοινοποιήσεις από το site.",
      components: { input: OfferStats },
    }),
  ],
  orderings: [
    {
      title: "Σειρά",
      name: "orderAsc",
      by: [
        { field: "order", direction: "asc" },
        { field: "validFrom", direction: "desc" },
      ],
    },
  ],
  preview: {
    select: {
      title: "title",
      price: "price",
      until: "validUntil",
      stock: "stock",
      soldOut: "soldOut",
      media: "image",
    },
    prepare({ title, price, until, stock, soldOut, media }) {
      const priceText = typeof price === "number" ? euro.format(price) : undefined;
      const untilText =
        typeof until === "string" ? `έως ${new Date(until).toLocaleDateString("el-GR")}` : undefined;
      const stockText = typeof stock === "number" ? `${stock} τεμ.` : undefined;
      return {
        title,
        media,
        subtitle: [soldOut ? "Εξαντλήθηκε" : undefined, priceText, untilText, stockText].filter(Boolean).join(" · "),
      };
    },
  },
});
