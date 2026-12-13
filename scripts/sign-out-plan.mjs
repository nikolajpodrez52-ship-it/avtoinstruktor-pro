const PREVIEW_SIGNOUT_MS = 1500;

/**
 * Bound a promise. The timer is cleared when the promise settles so tests
 * and a fast server response do not keep the process waiting.
 *
 * @param {Promise<unknown>} promise
 * @param {number} ms
 */
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("sign-out timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Drop the previous local session before starting a new sign-in.
 *
 * Live preview is bounded at 1.5s: the popup is already open, and the bearer
 * token is local, so a slow server must not freeze the gesture. A deployed
 * session is an HttpOnly cookie only the server can clear, so this waits for
 * the server and rejects if that call fails — cutting it off at the preview
 * bound would start OAuth with the old session still live.
 *
 * @param {{
 *   livePreview: boolean,
 *   hasBearer: boolean,
 *   requestSignOut: () => Promise<unknown>,
 *   clearToken: () => void,
 * }} opts
 */
export async function runPreSignInSignOut(opts) {
  if (opts.livePreview) {
    try {
      await withTimeout(opts.requestSignOut(), PREVIEW_SIGNOUT_MS);
    } catch {
      /* local clear below is enough to start a new preview sign-in */
    }
    opts.clearToken();
    return;
  }
  // Deployed: hasBearer does not shorten the wait. The cookie outlives it.
  void opts.hasBearer;
  await opts.requestSignOut();
  opts.clearToken();
}

/**
 * Sign out, then leave the page.
 *
 * Deployed sign-out rejects when the server does not confirm — redirecting
 * anyway would report a sign-out that did not happen. Live preview always
 * resolves: clearing the local bearer is the session.
 *
 * @param {{
 *   livePreview: boolean,
 *   hasBearer: boolean,
 *   requestSignOut: () => Promise<unknown>,
 *   clearToken: () => void,
 *   redirect: () => void,
 * }} opts
 */
export async function runSignOut(opts) {
  try {
    await opts.requestSignOut();
  } catch (error) {
    if (!opts.livePreview) throw error;
  }
  void opts.hasBearer;
  opts.clearToken();
  opts.redirect();
}
