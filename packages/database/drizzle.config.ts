import { defineConfig } from "drizzle-kit";

/**
 * Migration configuration is intentionally package-local. DATABASE_URL is
 * supplied by the deployment/runtime environment and is never committed.
 */
export default defineConfig({
  schema: "./src/schema.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/karmester"
  },
  strict: true,
  verbose: true
});
