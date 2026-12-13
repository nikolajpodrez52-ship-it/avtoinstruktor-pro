import { emptyBook, localWins, sanitizeBook, type Book, type SyncedBook } from "@/lib/book";
import { pullBook, pushBook } from "@/lib/sync.functions";

const KEY = "aipro-book-v1";

type LocalState = SyncedBook;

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
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function loadLocalBook() {
  return readLocal();
}

export function saveLocalBook(book: Book, revision: number) {
  const next = { revision, book: { ...book, updatedAt: new Date().toISOString() } };
  writeLocal(next);
  return next;
}

export async function reconcile(): Promise<SyncedBook & { applied: boolean; source: "local" | "remote" }> {
  const local = readLocal();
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
