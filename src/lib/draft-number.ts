/**
 * Mileage and money fields keep this string while the instructor is typing.
 * `""` is not zero — parsing happens on blur or save.
 */
export function parseDraftNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/[\s\u00a0]/g, "").replace(",", ".");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Invalid or empty drafts keep the last saved number instead of becoming 0. */
export function commitDraftNumber(raw: string, previous: number): number {
  const n = parseDraftNumber(raw);
  return n === null ? previous : n;
}
