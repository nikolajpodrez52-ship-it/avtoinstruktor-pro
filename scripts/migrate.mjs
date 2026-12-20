/**
 * Apply migrations/*.sql when DATABASE_URL is set.
 * CI and local builds leave it unset, so this exits without touching a database.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { pendingMigrations } from "./migration-plan.mjs";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.log("DATABASE_URL is unset; skipping migrations.");
  process.exit(0);
}

function sslFor(connectionString) {
  try {
    const host = new URL(connectionString).hostname.toLowerCase();
    if (host.includes("supabase")) return { rejectUnauthorized: false };
  } catch {
    /* leave the driver default */
  }
  return undefined;
}

const client = new pg.Client({ connectionString: databaseUrl, ssl: sslFor(databaseUrl) });
await client.connect();
try {
  await client.query(
    "create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = await client.query("select name from _migrations");
  const files = readdirSync("migrations")
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => join("migrations", name));
  const pending = pendingMigrations(
    files,
    done.rows.map((row) => row.name),
  );
  for (const { name, path } of pending) {
    const sql = readFileSync(path, "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into _migrations (name) values ($1)", [name]);
      await client.query("commit");
      console.log(`applied ${name}`);
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  }
} finally {
  await client.end();
}
