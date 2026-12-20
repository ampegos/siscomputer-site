import { defineArrayMember, defineField, defineType, type StringRule } from "sanity";
import { shopDefaults } from "../../data/site";
import { dayLabel, internationalPhone, timePattern } from "../../lib/shop";

type Row = { _key?: string; days?: number[]; opens?: string; closes?: string };

const checkPhone = (rule: StringRule) =>
  rule
    .required()
    .custom((phone) => !phone || Boolean(internationalPhone(phone)) || "Γράψτε 10 ψηφία, π.χ. 23230 22560.");

/** Both times or neither: a row without times is a closed day. */
function checkTime(value: string | undefined, other: string | undefined): true | string {
  if (!value) return !other || "Συμπληρώστε και τις δύο ώρες, ή καμία για «Κλειστά».";
  return timePattern.test(value) || "Γράψτε την ώρα με δύο ψηφία, π.χ. 09:00.";
}

/** Only one such document exists (sanity.config.ts). Read by src/sanity/shop.ts. */
export const shopSettingsType = defineType({
  name: "shopSettings",
  title: "Στοιχεία καταστήματος",
  type: "document",
  description:
    "Μετά το Publish αλλάζουν σε όλο το site. Για αργίες και έκτακτες ώρες χρησιμοποιήστε το «Αργίες και έκτακτο ωράριο». Οι Χάρτες Google αλλάζουν χωριστά.",
  fields: [
    defineField({ name: "phone", title: "Τηλέφωνο καταστήματος", type: "string", validation: checkPhone }),
    defineField({ name: "email", title: "Email", type: "string", validation: (rule) => rule.required().email() }),
    defineField({
      name: "schedule",
      title: "Κανονικό ωράριο",
      type: "array",
      description: "Μία γραμμή για τις ημέρες με τις ίδιες ώρες. Όποια ημέρα λείπει, είναι «Κλειστά».",
      validation: (rule) =>
        rule
          .required()
          .min(1)
          .custom((rows) => {
            const days = ((rows ?? []) as Row[]).flatMap((row) => row.days ?? []);
            const twice = days.filter((day, index) => days.indexOf(day) !== index);
            return twice.length === 0 || `Σε δύο γραμμές: ${dayLabel(twice)}.`;
          }),
      of: [
        defineArrayMember({
          name: "shopHours",
          title: "Ημέρες και ώρες",
          type: "object",
          fields: [
            defineField({
              name: "days",
              title: "Ημέρες",
              type: "array",
              of: [defineArrayMember({ type: "number" })],
              options: { list: [1, 2, 3, 4, 5, 6, 0].map((day) => ({ title: dayLabel([day]), value: day })) },
              validation: (rule) => rule.required().min(1),
            }),
            defineField({
              name: "opens",
              title: "Ανοίγει",
              type: "string",
              placeholder: "09:00",
              description: "Αφήστε κενές και τις δύο ώρες για «Κλειστά».",
              validation: (rule) => rule.custom((opens, context) => checkTime(opens, (context.parent as Row)?.closes)),
            }),
            defineField({
              name: "closes",
              title: "Κλείνει",
              type: "string",
              placeholder: "21:00",
              validation: (rule) =>
                rule.custom((closes, context) => {
                  const { opens } = (context.parent ?? {}) as Row;
                  const valid = checkTime(closes, opens);
                  if (valid !== true || !opens || !closes) return valid;
                  return closes > opens || "Η ώρα που κλείνει πρέπει να είναι μετά την ώρα που ανοίγει.";
                }),
            }),
          ],
          preview: {
            select: { days: "days", opens: "opens", closes: "closes" },
            prepare: ({ days, opens, closes }) => ({
              title: dayLabel(Array.isArray(days) ? days : []) || "Χωρίς ημέρες",
              subtitle: opens && closes ? `${opens}–${closes}` : "Κλειστά",
            }),
          },
        }),
      ],
    }),
    defineField({
      name: "team",
      title: "Η ομάδα",
      type: "array",
      description: "Με αυτή τη σειρά στο site. Όλα φαίνονται δημόσια, και τα τηλέφωνα.",
      validation: (rule) => rule.required().min(1),
      of: [
        defineArrayMember({
          name: "shopMember",
          title: "Μέλος της ομάδας",
          type: "object",
          fields: [
            defineField({ name: "name", title: "Όνομα", type: "string", validation: (rule) => rule.required().max(60) }),
            defineField({ name: "role", title: "Ρόλος", type: "string", validation: (rule) => rule.required().max(80) }),
            defineField({ name: "phone", title: "Τηλέφωνο", type: "string", validation: checkPhone }),
            defineField({ name: "photo", title: "Φωτογραφία (προαιρετική)", type: "image", options: { hotspot: true } }),
          ],
          preview: { select: { title: "name", subtitle: "role", media: "photo" } },
        }),
      ],
    }),
  ],
  // What the site shows now, so the editor changes it instead of starting empty.
  initialValue: {
    phone: shopDefaults.phone,
    email: shopDefaults.email,
    schedule: shopDefaults.schedule.map((row, index) => ({ _key: `hours${index}`, _type: "shopHours", ...row })),
    team: shopDefaults.team.map((member, index) => ({ _key: `member${index}`, _type: "shopMember", ...member })),
  },
  preview: { prepare: () => ({ title: "Στοιχεία καταστήματος" }) },
});
