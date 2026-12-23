import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { services } from "./src/data/site";
import { aiDescriptionAction } from "./src/sanity/actions/aiDescription";
import { describeAction } from "./src/sanity/actions/describe";
import { promoKitAction } from "./src/sanity/actions/promoKit";
import { renewOfferAction } from "./src/sanity/actions/renewOffer";
import { soldOutAction } from "./src/sanity/actions/soldOut";
import { dataset, projectId } from "./src/sanity/api";
import { articleNoteType } from "./src/sanity/schemaTypes/articleNote";
import { articleTopicType } from "./src/sanity/schemaTypes/articleTopic";
import { offerType } from "./src/sanity/schemaTypes/offer";
import { offerStatsType } from "./src/sanity/schemaTypes/offerStats";
import { postType } from "./src/sanity/schemaTypes/post";
import { serviceType } from "./src/sanity/schemaTypes/service";
import { shopSettingsType } from "./src/sanity/schemaTypes/shopSettings";
import { specialHoursType } from "./src/sanity/schemaTypes/specialHours";
import { structure } from "./src/sanity/structure";

export default defineConfig({
  name: "siscomputer",
  title: "SIScomputer",
  projectId,
  dataset,
  plugins: [structureTool({ structure })],
  schema: {
    types: [postType, articleNoteType, articleTopicType, offerType, offerStatsType, specialHoursType, serviceType, shopSettingsType],
    templates: (previous) => [
      ...previous,
      {
        id: "service-current",
        title: "Υπηρεσία",
        schemaType: "service",
        parameters: [{ name: "id", type: "string" }],
        // The text the site shows now, so the editor changes it instead of starting empty.
        value: ({ id }: { id: string }) => {
          const { title, summary, body, highlight } = services.find((service) => service.id === id) ?? {};
          return { title, summary, body, highlight };
        },
      },
    ],
  },
  document: {
    // One document, opened with the text of src/data/site.ts until it is published.
    singletons: ["shopSettings"],
    // The services are a fixed list: their icons and links live in the code.
    newDocumentOptions: (previous) =>
      previous.filter((item) => !["service", "service-current", "offerStats"].includes(item.templateId)),
    actions: (previous, context) => {
      if (context.schemaType === "offer") {
        return [...previous, aiDescriptionAction, describeAction, promoKitAction, soldOutAction, renewOfferAction];
      }
      if (context.schemaType === "post") return [...previous, describeAction];
      if (context.schemaType === "service") {
        return previous.filter((item) => item.action !== "delete" && item.action !== "duplicate");
      }
      // Published documents are public; notes and topics are for the shop only.
      if (context.schemaType === "articleNote" || context.schemaType === "articleTopic") return previous.filter((item) => item.action !== "publish");
      return previous;
    },
  },
});
