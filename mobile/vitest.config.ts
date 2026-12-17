import path from "node:path";
import { defineConfig } from "vitest/config";

// Pure logic only (src/lib, src/store): no React Native in these tests.
export default defineConfig({
  resolve: {
    alias: {
      "@aura": path.resolve(__dirname, ".."),
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: { include: ["src/**/*.test.ts"] },
});
