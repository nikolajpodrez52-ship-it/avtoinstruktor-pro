import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

describe("migrations", () => {
  it("apply twice on Postgres and create the auth and book tables", async () => {
    const pg = new PGlite();
    await pg.waitReady;
    const files = readdirSync(new URL("../../migrations/", import.meta.url))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    assert.deepEqual(files, ["0001_auth.sql", "0002_instructor_book.sql"]);
    for (const name of files) {
      const sql = readFileSync(new URL(`../../migrations/${name}`, import.meta.url), "utf8");
      assert.match(sql, /create table if not exists/i);
      await pg.exec(sql);
      await pg.exec(sql);
    }
    const tables = await pg.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public' order by tablename",
    );
    const names = tables.rows.map((row) => row.tablename);
    for (const expected of ["user", "session", "account", "verification", "instructor_books"]) {
      assert.ok(names.includes(expected), expected);
    }
    await pg.close();
  });
});
