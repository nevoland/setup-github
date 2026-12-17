/// <reference types="vitest/config" />
import { resolve } from "node:path";

import { defineConfig } from "vite";
import moduleList from "vite-plugin-module-list";

export default defineConfig({
  plugins: [
    moduleList({
      mode: { extension: true, language: "ts" },
      outputPath: resolve("lib/tools.ts"),
      rootPath: resolve("lib/tools"),
    }),
  ],
  test: {
    coverage: {
      exclude: ["lib/cli.ts", "lib/main.ts", "lib/tools.ts", "lib/types.ts"],
      include: ["lib/**/*.ts"],
      reporter: ["text"],
      thresholds: {
        // Raised by `npm test` whenever coverage improves, toward a goal of 80%
        autoUpdate: true,
        branches: 95.32,
        functions: 97.18,
        lines: 96.97,
        statements: 97.05,
      },
    },
  },
});
