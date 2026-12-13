import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const sync = readFileSync(new URL("./sync.functions.ts", import.meta.url), "utf8");
const cabinet = readFileSync(new URL("../components/cabinet.tsx", import.meta.url), "utf8");

describe("pullBook and pushBook stay on the session user", () => {
  it("loads and writes instructor_books with the session id only", () => {
    assert.match(sync, /sessionBookUserId\(context\.userId\)/);
    assert.match(sync, /sessionBookUserId\(context\.userId, data\)/);
    assert.match(sync, /where user_id = \$\{userId\}/);
    assert.match(sync, /values \(\$\{userId\}/);
    assert.doesNotMatch(sync, /data\.userId|input\.userId|input\?\.userId|clientUserId/);
    assert.doesNotMatch(sync, /user_id = \$\{[^}]*(phone|name)/);
    const update = sync.slice(sync.indexOf("do update"));
    assert.doesNotMatch(update, /user_id/);
  });

  it("does not accept a client user id in the push validator", () => {
    const validator = sync.slice(sync.indexOf(".validator("), sync.indexOf(".handler(async ({ context, data })"));
    assert.match(validator, /baseRevision/);
    assert.match(validator, /book/);
    assert.doesNotMatch(validator, /userId|phone/);
  });
});

describe("cabinet sync", () => {
  it("reconciles after sign-in, signs out, and clears the phone book", () => {
    assert.match(cabinet, /shouldSyncBook/);
    assert.match(cabinet, /reconcileUser|reconcile\(/);
    assert.match(cabinet, /clearLocalBook\(/);
    assert.match(cabinet, /signOut\(/);
    assert.match(cabinet, /Выйти/);
    assert.match(cabinet, /to="\/login"/);
    assert.match(cabinet, /if \(!syncRef\.current\) return/);
  });
});
