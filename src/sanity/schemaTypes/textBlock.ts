import { defineArrayMember, defineField } from "sanity";

/** Rich text paragraphs, headings, lists and links, shared by posts and offers. */
export const textBlock = defineArrayMember({
  type: "block",
  styles: [
    { title: "Κανονικό", value: "normal" },
    { title: "Επικεφαλίδα", value: "h2" },
    { title: "Μικρότερη επικεφαλίδα", value: "h3" },
  ],
  lists: [
    { title: "Λίστα", value: "bullet" },
    { title: "Αριθμημένη", value: "number" },
  ],
  marks: {
    decorators: [
      { title: "Έντονα", value: "strong" },
      { title: "Πλάγια", value: "em" },
    ],
    annotations: [
      {
        name: "link",
        type: "object",
        title: "Σύνδεσμος",
        fields: [
          defineField({
            name: "href",
            title: "Διεύθυνση",
            type: "url",
            validation: (rule) =>
              rule.uri({ allowRelative: true, scheme: ["http", "https", "tel", "mailto"] }),
          }),
        ],
      },
    ],
  },
});
