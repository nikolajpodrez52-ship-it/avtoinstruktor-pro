import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pgSsl, postgresHost } from "./pg-ssl.ts";

describe("pgSsl", () => {
  it("relaxes certificate checks for Supabase hosts", () => {
    const pooler =
      "postgresql://postgres.abc:secret@aws-0-eu-central-1.pooler.supabase.com:5432/postgres";
    const direct = "postgresql://postgres:secret@db.abcdefgh.supabase.co:5432/postgres";
    assert.deepEqual(pgSsl(pooler), { rejectUnauthorized: false });
    assert.deepEqual(pgSsl(direct), { rejectUnauthorized: false });
    assert.equal(postgresHost(pooler), "aws-0-eu-central-1.pooler.supabase.com");
  });

  it("leaves other databases on the driver default", () => {
    assert.equal(pgSsl(undefined), undefined);
    assert.equal(pgSsl("  "), undefined);
    assert.equal(
      pgSsl("postgresql://user:pass@localhost:5432/app"),
      undefined,
    );
    assert.equal(
      pgSsl("postgresql://user:pass@ep-abc.eu-central-1.aws.neon.tech/neondb?sslmode=require"),
      undefined,
    );
  });

  it("matches a Supabase host regardless of letter case", () => {
    assert.deepEqual(
      pgSsl("postgresql://user:pass@DB.Project.Supabase.co:5432/postgres"),
      { rejectUnauthorized: false },
    );
  });
});
