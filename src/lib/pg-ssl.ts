/**
 * TLS options for `pg`. Supabase's pooler presents a certificate chain Node
 * does not trust by default; `rejectUnauthorized: false` still encrypts the
 * session. Other hosts (local Postgres, Neon) keep the driver's default.
 */
export function pgSsl(
  connectionString: string | undefined,
): { rejectUnauthorized: false } | undefined {
  if (!connectionString?.trim()) return undefined;
  if (!postgresHost(connectionString).includes("supabase")) return undefined;
  return { rejectUnauthorized: false };
}

export function postgresHost(connectionString: string): string {
  const trimmed = connectionString.trim();
  try {
    return new URL(trimmed).hostname.toLowerCase();
  } catch {
    const match = trimmed.match(/@([^/?#\s:]+)/);
    return (match?.[1] ?? "").toLowerCase();
  }
}
