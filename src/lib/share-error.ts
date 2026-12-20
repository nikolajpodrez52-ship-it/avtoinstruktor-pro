/** The share sheet was closed. That is not a failure and must not reach Sentry. */
export function isShareAbort(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return "name" in error && (error as { name?: unknown }).name === "AbortError";
}
