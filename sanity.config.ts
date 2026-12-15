import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { aiDescriptionAction } from "./src/sanity/actions/aiDescription";
import { promoKitAction } from "./src/sanity/actions/promoKit";
import { dataset, projectId } from "./src/sanity/api";
import { offerType } from "./src/sanity/schemaTypes/offer";
import { offerStatsType } from "./src/sanity/schemaTypes/offerStats";
import { postType } from "./src/sanity/schemaTypes/post";

export default defineConfig({
  name: "siscomputer",
  title: "SIScomputer",
  projectId,
  dataset,
  plugins: [
    structureTool({
      structure: (S) =>
        S.list()
          .title("Περιεχόμενο")
          .items([
            S.documentTypeListItem("post").title("Νέα και ανακοινώσεις"),
            S.documentTypeListItem("offer").title("Προσφορές"),
          ]),
    }),
  ],
  schema: {
    types: [postType, offerType, offerStatsType],
  },
  document: {
    actions: (previous, context) =>
      context.schemaType === "offer" ? [...previous, aiDescriptionAction, promoKitAction] : previous,
  },
});
