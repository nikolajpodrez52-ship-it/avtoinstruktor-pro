import { sanitizeBook, type Book } from "@/lib/book";

export type PhoneRow = { revision: number; book: Book };

const DB_NAME = "aipro-sqlite";
const STORE = "bytes";

let database: import("sql.js").SqlDatabase | null = null;
let ready: Promise<void> | null = null;
let writing: Promise<void> = Promise.resolve();

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadBytes(): Promise<Uint8Array | null> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get("main");
    request.onsuccess = () => resolve((request.result as Uint8Array | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
}

async function saveBytes(bytes: Uint8Array) {
  const db = await idb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(bytes, "main");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function openPhoneDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  ready ??= (async () => {
    const initSqlJs = (await import("sql.js")).default;
    const SQL = await initSqlJs({ locateFile: () => "/sql-wasm.wasm" });
    const bytes = await loadBytes();
    database = bytes ? new SQL.Database(bytes) : new SQL.Database();
    database.run(
      "create table if not exists book (id integer primary key check (id = 1), revision integer not null, payload text not null)",
    );
  })().catch((error) => {
    ready = null;
    database = null;
    throw error;
  });
  return ready;
}

export function readPhoneRow(): PhoneRow | null {
  if (!database) return null;
  const rows = database.exec("select revision, payload from book where id = 1");
  const value = rows[0]?.values[0];
  if (!value) return null;
  return { revision: Number(value[0]) || 0, book: sanitizeBook(JSON.parse(String(value[1]))) };
}

export function writePhoneRow(row: PhoneRow) {
  if (!database) return;
  database.run("insert into book (id, revision, payload) values (1, ?, ?) on conflict(id) do update set revision = excluded.revision, payload = excluded.payload", [
    row.revision,
    JSON.stringify(row.book),
  ]);
  const bytes = database.export();
  writing = writing.then(() => saveBytes(bytes)).catch(() => undefined);
}
