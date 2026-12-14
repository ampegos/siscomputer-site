import { defineField, defineType } from "sanity";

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
      validation: (rule) => rule.required(),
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
      description: "Π.χ. βασικά χαρακτηριστικά. Έως 220 χαρακτήρες.",
      validation: (rule) => rule.max(220),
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
      description: "Προαιρετικό. Αν τη συμπληρώσετε, φαίνεται διαγραμμένη μαζί με το ποσοστό έκπτωσης.",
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
      name: "order",
      title: "Σειρά",
      type: "number",
      description: "Μικρότερος αριθμός = πιο μπροστά. Αφήστε κενό για ταξινόμηση κατά ημερομηνία.",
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
      media: "image",
    },
    prepare({ title, price, until, media }) {
      const priceText = typeof price === "number" ? euro.format(price) : undefined;
      const untilText =
        typeof until === "string" ? `έως ${new Date(until).toLocaleDateString("el-GR")}` : undefined;
      return {
        title,
        media,
        subtitle: [priceText, untilText].filter(Boolean).join(" · "),
      };
    },
  },
});
