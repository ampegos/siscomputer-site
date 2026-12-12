import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { dataset, projectId } from "./src/sanity/api";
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
          .items([S.documentTypeListItem("post").title("Νέα και ανακοινώσεις")]),
    }),
  ],
  schema: {
    types: [postType],
  },
});
