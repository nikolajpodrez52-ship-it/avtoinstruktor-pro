/** Server sync runs only after a real sign-in. A signed-out phone stays local. */
export function shouldSyncBook(input: {
  authEnabled: boolean;
  isPending: boolean;
  userId: string | null;
  isDevFallback: boolean;
}): boolean {
  if (!input.authEnabled || input.isPending) return false;
  if (!input.userId || input.isDevFallback) return false;
  return true;
}
