import { defineConfig } from "vitest/config";

// Database integration tests (real PostgreSQL). Run via `npm run test:db`.
export default defineConfig({
  test: {
    include: ["tests/db/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
