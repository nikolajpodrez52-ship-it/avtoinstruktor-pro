import { emptyBook, localWins, sanitizeBook, type Book, type SyncedBook } from "@/lib/book";
import { pullBook, pushBook } from "@/lib/sync.functions";

const KEY = "aipro-book-v1";

type LocalState = SyncedBook;

/** Cleared on sign-out so an in-flight reconcile cannot write the book back. */
let localWrites = true;

export function allowLocalWrites() {
  localWrites = true;
}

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
  if (!localWrites || typeof localStorage === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function clearLocalBook() {
  localWrites = false;
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

/** Persist a server result without bumping `updatedAt` again. */
export function storeSyncedBook(state: SyncedBook): LocalState {
  const next = { revision: Number(state.revision) || 0, book: sanitizeBook(state.book) };
  writeLocal(next);
  return next;
}

export function loadLocalBook() {
  return readLocal();
}

export function saveLocalBook(book: Book, revision: number) {
  const next = { revision, book: { ...book, updatedAt: new Date().toISOString() } };
  writeLocal(next);
  return next;
}

/** Push the phone copy. If the phone changed mid-request, `stale` is true and nothing is overwritten. */
export async function pushLocalBook(): Promise<{ state: LocalState; stale: boolean; applied: boolean }> {
  const sent = readLocal();
  const pushed = await pushBook({ data: { baseRevision: sent.revision, book: sent.book } });
  const latest = readLocal();
  if (!localWrites) return { state: latest, stale: false, applied: pushed.applied };
  if (localWins(latest.book, sent.book)) return { state: latest, stale: true, applied: false };
  return { state: storeSyncedBook(pushed), stale: false, applied: pushed.applied };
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
