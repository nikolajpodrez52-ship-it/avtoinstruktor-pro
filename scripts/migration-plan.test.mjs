import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pendingMigrations } from "./migration-plan.mjs";

describe("pendingMigrations", () => {
  it("runs auth before the instructor book and skips files already applied", () => {
    const pending = pendingMigrations(
      ["/migrations/0002_instructor_book.sql", "/migrations/0001_auth.sql"],
      ["0001_auth.sql"],
    );
    assert.deepEqual(pending, [
      { name: "0002_instructor_book.sql", path: "/migrations/0002_instructor_book.sql" },
    ]);
  });

  it("returns nothing when every file is applied", () => {
    assert.deepEqual(
      pendingMigrations(["/migrations/0001_auth.sql"], ["0001_auth.sql"]),
      [],
    );
  });
});
