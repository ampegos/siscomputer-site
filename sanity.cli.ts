import { defineCliConfig } from "sanity/cli";
import { dataset, projectId } from "./src/sanity/api";

export default defineCliConfig({
  api: {
    projectId,
    dataset,
  },
});
