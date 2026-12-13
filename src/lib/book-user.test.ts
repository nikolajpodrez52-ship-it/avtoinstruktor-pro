import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sessionBookUserId } from "./book-user.ts";

describe("sessionBookUserId", () => {
  it("keeps the session id when the client sends another user id, phone, or name", () => {
    const id = sessionBookUserId("session-user", {
      userId: "other-user",
      user_id: "other-user",
      phone: "+79990000000",
      name: "Иван",
    });
    assert.equal(id, "session-user");
  });

  it("rejects a missing session", () => {
    assert.throws(() => sessionBookUserId("   "), /Unauthorized/);
    assert.throws(() => sessionBookUserId(""), /Unauthorized/);
  });
});
