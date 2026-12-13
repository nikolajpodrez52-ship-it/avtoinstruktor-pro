import { emptyBook, localWins, sanitizeBook, type Book, type SyncedBook } from "@/lib/book";
import { openPhoneDb, readPhoneRow, writePhoneRow } from "@/lib/phone-db";
import { pullBook, pushBook } from "@/lib/sync.functions";

const KEY = "aipro-book-v1";

type LocalState = SyncedBook;

let cache: LocalState | null = null;

function readLocal(): LocalState {
  if (typeof localStorage === "undefined") return { revision: 0, book: emptyBook() };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { revision: 0, book: emptyBook(new Date(0).toISOString()) };
    const parsed = JSON.parse(raw) as LocalState;
    return { revision: Number(parsed.revision) || 0, book: sanitizeBook(parsed.book) };
  } catch {
    return { revision: 0, book: emptyBook(new Date(0).toISOString()) };
  }
}

function writeLocal(state: LocalState) {
  cache = state;
  localStorage.setItem(KEY, JSON.stringify(state));
  try {
    writePhoneRow(state);
  } catch {
    // SQLite is the durable copy. localStorage still holds the book if it fails.
  }
}

function current() {
  return cache ?? readLocal();
}

export async function hydrateLocalBook(): Promise<LocalState> {
  const fallback = readLocal();
  const seen = cache;
  try {
    await openPhoneDb();
    if (cache && cache !== seen) return cache;
    const row = readPhoneRow();
    if (row) {
      if (cache && Date.parse(cache.book.updatedAt) > Date.parse(row.book.updatedAt)) {
        writePhoneRow(cache);
        return cache;
      }
      writeLocal(row);
      return row;
    }
    const source = cache ?? fallback;
    const used = source.book.students.length + source.book.lessons.length > 0 || !source.book.updatedAt.startsWith("1970");
    if (used) writePhoneRow(source);
    cache = source;
    return source;
  } catch {
    return cache ?? fallback;
  }
}

export function loadLocalBook() {
  return current();
}

export function saveLocalBook(book: Book, revision: number) {
  const next = { revision, book: { ...book, updatedAt: new Date().toISOString() } };
  writeLocal(next);
  return next;
}

export async function reconcile(): Promise<SyncedBook & { applied: boolean; source: "local" | "remote" }> {
  const local = current();
  const remote = await pullBook();
  if (!remote.revision) {
    if (local.book.students.length + local.book.lessons.length === 0 && local.book.updatedAt.startsWith("1970")) {
      return { ...local, applied: true, source: "local" };
    }
    const pushed = await pushBook({ data: { baseRevision: local.revision, book: local.book } });
    writeLocal(pushed);
    return { ...pushed, source: "local" };
  }
  if (localWins(local.book, remote.book)) {
    const pushed = await pushBook({ data: { baseRevision: remote.revision, book: local.book } });
    writeLocal({ revision: pushed.revision, book: pushed.book });
    return { ...pushed, source: "local" };
  }
  writeLocal(remote);
  return { ...remote, applied: true, source: "remote" };
}
