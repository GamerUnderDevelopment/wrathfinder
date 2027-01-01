import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";
import { config } from "dotenv";

config({ path: ".env" });

// Tests delete rows, so they must never reach the app's database.
// Database tests run only against TEST_DATABASE_URL, and are skipped without it.
const sameDatabase = (a: string, b: string) => {
  // Neon serves one database at two addresses, with and without "-pooler".
  const address = (url: string) => {
    const { hostname, pathname } = new URL(url);
    return hostname.replace("-pooler", "") + pathname;
  };
  return address(a) === address(b);
};
const { DATABASE_URL, TEST_DATABASE_URL } = process.env;
if (
  TEST_DATABASE_URL &&
  DATABASE_URL &&
  sameDatabase(TEST_DATABASE_URL, DATABASE_URL)
) {
  throw new Error("TEST_DATABASE_URL points at the same database as DATABASE_URL");
}
process.env.DATABASE_URL =
  // Without a test database: an address that nothing answers on.
  // Not `??`, because the variable can be set but empty.
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  TEST_DATABASE_URL || "postgresql://none:none@127.0.0.1:1/none";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    // next-auth imports "next/server" in a way only a bundler can resolve.
    server: { deps: { inline: ["next-auth"] } },
    coverage: {
      reporter: ["text", "json", "html"],
      exclude: [
        "node_modules/",
        "src/test/",
        "*.config.*",
        "src/env.js",
      ],
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 70,
        statements: 70,
      },
    },
  },
  resolve: {
    alias: {
      "~": path.resolve(__dirname, "./src"),
    },
  },
});