import { defineArrayMember, defineField, defineType } from "sanity";
import { servicePages } from "../../data/service-pages";
import { postKinds } from "../kinds";
import { aiRequestField, photoWarning } from "./shared";
import { textBlock } from "./textBlock";
import { greekSlug } from "../slug";

export const postType = defineType({
  name: "post",
  title: "Άρθρο",
  type: "document",
  fields: [
    defineField({
      name: "title",
      title: "Τίτλος",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "slug",
      title: "Διεύθυνση",
      type: "slug",
      description: "Το κομμάτι της διεύθυνσης, π.χ. neo-katastima. Πατήστε Generate από τον τίτλο.",
      options: {
        source: "title",
        maxLength: 96,
        slugify: greekSlug,
      },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "kind",
      title: "Είδος",
      type: "string",
      options: {
        list: [...postKinds],
        layout: "dropdown",
      },
      initialValue: "neo",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "publishedAt",
      title: "Ημερομηνία",
      type: "datetime",
      description: "Με μελλοντική ημερομηνία, το άρθρο εμφανίζεται μετά τα μεσάνυχτα εκείνης της ημέρας. Η ώρα δεν μετρά.",
      initialValue: () => new Date().toISOString(),
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "excerpt",
      title: "Σύντομη περιγραφή",
      type: "text",
      rows: 3,
      description: "Φαίνεται στη λίστα και όταν κάποιος μοιράζεται τη σελίδα.",
      validation: (rule) => rule.required().max(220),
    }),
    defineField({
      name: "mainImage",
      title: "Εικόνα",
      type: "image",
      options: { hotspot: true },
      validation: photoWarning,
      fields: [
        defineField({
          name: "alt",
          title: "Περιγραφή εικόνας",
          type: "string",
          description: "Τι δείχνει η εικόνα, για όσους δεν τη βλέπουν.",
        }),
      ],
    }),
    defineField({
      name: "body",
      title: "Κείμενο",
      type: "array",
      of: [
        textBlock,
        defineArrayMember({
          type: "image",
          options: { hotspot: true },
          fields: [
            defineField({
              name: "alt",
              title: "Περιγραφή εικόνας",
              type: "string",
              validation: (rule) => rule.required().warning("Λείπει η περιγραφή της εικόνας."),
            }),
          ],
        }),
      ],
    }),
    defineField({
      name: "relatedService",
      title: "Σχετική υπηρεσία (προαιρετικό)",
      type: "string",
      description: "Στο τέλος του άρθρου φαίνεται κάρτα για αυτή την υπηρεσία, και το άρθρο φαίνεται στη σελίδα της.",
      options: { list: servicePages.map((page) => ({ title: page.name, value: page.slug })), layout: "dropdown" },
    }),
    defineField({
      name: "relatedOffer",
      title: "Σχετική προσφορά (προαιρετικό)",
      type: "reference",
      to: [{ type: "offer" }],
      // Weak, so that the offer can still be deleted.
      weak: true,
      description: "Φαίνεται στο τέλος του άρθρου όσο ισχύει η προσφορά. Όταν λήξει ή εξαντληθεί, φεύγει μόνη της.",
    }),
    defineField({
      name: "sourceUrl",
      title: "Πηγή (αυτόματο)",
      type: "url",
      description: "Συμπληρώνεται από την αυτόματη συλλογή νέων, ώστε να μη γραφτεί το ίδιο νέο δύο φορές.",
      readOnly: true,
      hidden: ({ value }) => !value,
    }),
    defineField({
      name: "selectionReason",
      title: "Γιατί επιλέχθηκε (αυτόματο)",
      type: "string",
      description: "Η βαθμολογία και ο λόγος από την αυτόματη συλλογή νέων. Δεν εμφανίζεται στο site.",
      readOnly: true,
      hidden: ({ value }) => !value,
    }),
    aiRequestField,
  ],
  preview: {
    select: {
      title: "title",
      kind: "kind",
      date: "publishedAt",
      media: "mainImage",
    },
    prepare({ title, kind, date, media }) {
      const label = postKinds.find((item) => item.value === kind)?.title;
      const when =
        typeof date === "string" ? new Date(date).toLocaleDateString("el-GR") : undefined;
      return {
        title,
        media,
        subtitle: [label, when].filter(Boolean).join(" · "),
      };
    },
  },
});
