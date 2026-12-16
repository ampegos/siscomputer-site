import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { aiDescriptionAction } from "./src/sanity/actions/aiDescription";
import { promoKitAction } from "./src/sanity/actions/promoKit";
import { dataset, projectId } from "./src/sanity/api";
import { articleNoteType } from "./src/sanity/schemaTypes/articleNote";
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
            S.documentTypeListItem("articleNote").title("Σημειώσεις για άρθρα"),
            S.documentTypeListItem("offer").title("Προσφορές"),
          ]),
    }),
  ],
  schema: {
    types: [postType, articleNoteType, offerType, offerStatsType],
  },
  document: {
    actions: (previous, context) => {
      if (context.schemaType === "offer") return [...previous, aiDescriptionAction, promoKitAction];
      // Published documents are public; notes are for the shop only.
      if (context.schemaType === "articleNote") return previous.filter((item) => item.action !== "publish");
      return previous;
    },
  },
});
