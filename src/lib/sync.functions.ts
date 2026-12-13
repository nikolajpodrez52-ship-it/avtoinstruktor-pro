import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { sessionBookUserId } from "@/lib/book-user";
import { getSql } from "@/lib/db";
import { emptyBook, localWins, sanitizeBook, type Book, type SyncedBook } from "@/lib/book";

type Row = { revision: number; updated_at: string; payload: Book };

async function readRow(userId: string): Promise<Row | null> {
  const sql = await getSql();
  const rows = await sql<Row>`
    select revision, updated_at, payload
    from instructor_books
    where user_id = ${userId}
  `;
  return rows[0] ?? null;
}

function toSynced(row: Row | null): SyncedBook {
  if (!row) return { revision: 0, book: emptyBook(new Date(0).toISOString()) };
  return { revision: Number(row.revision) || 0, book: sanitizeBook(row.payload) };
}

export const pullBook = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<SyncedBook> => {
    const userId = sessionBookUserId(context.userId);
    return toSynced(await readRow(userId));
  });

export const pushBook = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { baseRevision: number; book: Book }) => {
    const book = sanitizeBook(input?.book);
    const baseRevision = Number(input?.baseRevision);
    if (!Number.isFinite(baseRevision) || baseRevision < 0) {
      throw new Error("Некорректная ревизия");
    }
    return { baseRevision: Math.floor(baseRevision), book };
  })
  .handler(async ({ context, data }): Promise<SyncedBook & { applied: boolean }> => {
    const sql = await getSql();
    const userId = sessionBookUserId(context.userId, data);
    const current = await readRow(userId);
    const remote = toSynced(current);
    if (current && !localWins(data.book, remote.book)) {
      return { ...remote, applied: data.book.updatedAt === remote.book.updatedAt };
    }
    const nextRevision = remote.revision + 1;
    const payload = JSON.stringify(data.book);
    await sql`
      insert into instructor_books (user_id, revision, updated_at, payload)
      values (${userId}, ${nextRevision}, ${data.book.updatedAt}, ${payload}::jsonb)
      on conflict (user_id) do update
      set revision = ${nextRevision},
          updated_at = ${data.book.updatedAt},
          payload = ${payload}::jsonb
    `;
    return { revision: nextRevision, book: data.book, applied: true };
  });
