/**
 * Small IndexedDB store. Works in the browser and inside the desktop app.
 *  - kv:    product catalog, cashier list, offline PINs
 *  - sales: unsent sales (web only, the desktop app keeps them in SQLite)
 */
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("proserve_pos", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("kv");
      const sales = req.result.createObjectStore("sales", {
        keyPath: "id",
        autoIncrement: true,
      });
      sales.createIndex("client_ref", "client_ref", { unique: true });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      db.onclose = () => (opening = null);
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  opening.catch(() => (opening = null));
  return opening;
}

/** Resolves only once the change is really written to disk. */
export async function dbRun<T>(
  store: "kv" | "sales",
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode, { durability: "strict" });
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const kvGet = <T>(key: string) =>
  dbRun<T | undefined>("kv", "readonly", (s) => s.get(key));

/** Read and change a value in one step, also with two windows open. */
export async function kvUpdate<T>(
  key: string,
  change: (old: T | undefined) => T,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite", { durability: "strict" });
    const kv = tx.objectStore("kv");
    let next: T;
    const read = kv.get(key);
    read.onsuccess = () => {
      next = change(read.result);
      kv.put(next, key);
    };
    tx.oncomplete = () => resolve(next);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const kvSet = (key: string, value: unknown) =>
  dbRun("kv", "readwrite", (s) => s.put(value, key));
