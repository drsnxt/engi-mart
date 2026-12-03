import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { neon } from "@neondatabase/serverless";
import { Pool } from "pg";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL || process.env.NETLIFY_DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Point DATABASE_URL at local Postgres (docker compose up -d db) or Neon in .env."
  );
}

const globalForDb = globalThis as unknown as {
  __engiPgPool?: Pool;
};

function isNeonUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname.endsWith(".neon.tech") || parsed.hostname.includes("neon.build");
  } catch {
    return false;
  }
}

function createDb(): NodePgDatabase<typeof schema> {
  if (isNeonUrl(connectionString!)) {
    const sql = neon(connectionString!);
    return drizzleNeon(sql, { schema }) as unknown as NodePgDatabase<typeof schema>;
  }

  const pool =
    globalForDb.__engiPgPool ??
    new Pool({
      connectionString,
      max: 10,
    });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.__engiPgPool = pool;
  }

  return drizzlePg(pool, { schema });
}

export const db = createDb();
export type Database = typeof db;
export * from "./schema";
