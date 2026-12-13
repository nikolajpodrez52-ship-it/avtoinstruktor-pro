/**
 * Migrations still to apply. `paths` are Vite glob keys (`/migrations/0001_auth.sql`).
 * `applied` is the `name` column of `_migrations` (the file name only).
 *
 * @param {string[]} paths
 * @param {string[]} applied
 * @returns {{ name: string, path: string }[]}
 */
export function pendingMigrations(paths, applied) {
  const done = new Set(applied);
  return paths
    .map((path) => {
      const name = path.split("/").filter(Boolean).pop() ?? path;
      return { name, path };
    })
    .filter((item) => item.name.endsWith(".sql") && !done.has(item.name))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
