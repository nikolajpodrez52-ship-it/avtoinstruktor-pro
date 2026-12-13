import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runPreSignInSignOut, runSignOut } from "./sign-out-plan.mjs";

describe("runPreSignInSignOut", () => {
  it("continues in the live preview when the server call hangs, and clears the token", async () => {
    let cleared = false;
    await runPreSignInSignOut({
      livePreview: true,
      hasBearer: true,
      requestSignOut: () => new Promise(() => {}),
      clearToken: () => {
        cleared = true;
      },
    });
    assert.equal(cleared, true);
  });

  it("rejects on a deployed server failure and leaves the local token in place", async () => {
    let cleared = false;
    await assert.rejects(
      () =>
        runPreSignInSignOut({
          livePreview: false,
          hasBearer: true,
          requestSignOut: async () => {
            throw new Error("still signed in");
          },
          clearToken: () => {
            cleared = true;
          },
        }),
      /still signed in/,
    );
    assert.equal(cleared, false);
  });
});

describe("runSignOut", () => {
  it("redirects in the live preview even when the server call fails", async () => {
    let cleared = false;
    let redirected = false;
    await runSignOut({
      livePreview: true,
      hasBearer: true,
      requestSignOut: async () => {
        throw new Error("offline");
      },
      clearToken: () => {
        cleared = true;
      },
      redirect: () => {
        redirected = true;
      },
    });
    assert.equal(cleared, true);
    assert.equal(redirected, true);
  });

  it("does not redirect when a deployed sign-out is not confirmed", async () => {
    let cleared = false;
    let redirected = false;
    await assert.rejects(
      () =>
        runSignOut({
          livePreview: false,
          hasBearer: false,
          requestSignOut: async () => {
            throw new Error("cookie remains");
          },
          clearToken: () => {
            cleared = true;
          },
          redirect: () => {
            redirected = true;
          },
        }),
      /cookie remains/,
    );
    assert.equal(cleared, false);
    assert.equal(redirected, false);
  });
});
