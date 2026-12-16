import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/unit/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/data/**", "src/auth/**", "src/ai/**"],
      exclude: ["src/ai/aiWorker.ts"],
      thresholds: {
        lines: 65,
        functions: 65,
        statements: 65,
      },
    },
  },
});
