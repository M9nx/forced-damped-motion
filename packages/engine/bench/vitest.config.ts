import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["bench/**/*.run.ts"],
    testTimeout: 600_000,
  },
});
