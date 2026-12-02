import { defineConfig } from "vitest/config";

// Live tests hit the real scholarly APIs (network required). Run: npm run test:live
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["tests/live/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    alias: { "server-only": new URL("./tests/unit/server-only-stub.ts", import.meta.url).pathname },
  },
});
