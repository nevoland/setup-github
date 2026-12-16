import { defineConfig } from "oxfmt";

export default defineConfig({
  ignorePatterns: [
    ".cache/",
    ".nova/",
    ".vscode/",
    ".zed/",
    "coverage/",
    "dist/",
    "node_modules/",
    "schemas/",
  ],
  printWidth: 80,
  sortImports: {},
  sortPackageJson: false,
});
