import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shouldSyncBook } from "./sync-policy.ts";

describe("shouldSyncBook", () => {
  it("syncs only a real signed-in user", () => {
    assert.equal(
      shouldSyncBook({
        authEnabled: true,
        isPending: false,
        userId: "user-1",
        isDevFallback: false,
      }),
      true,
    );
  });

  it("stays local while signed out, pending, auth is off, or the dev fallback is active", () => {
    assert.equal(
      shouldSyncBook({
        authEnabled: true,
        isPending: false,
        userId: null,
        isDevFallback: false,
      }),
      false,
    );
    assert.equal(
      shouldSyncBook({
        authEnabled: true,
        isPending: true,
        userId: "user-1",
        isDevFallback: false,
      }),
      false,
    );
    assert.equal(
      shouldSyncBook({
        authEnabled: false,
        isPending: false,
        userId: "dev-user",
        isDevFallback: true,
      }),
      false,
    );
    assert.equal(
      shouldSyncBook({
        authEnabled: true,
        isPending: false,
        userId: "dev-user",
        isDevFallback: true,
      }),
      false,
    );
  });
});
