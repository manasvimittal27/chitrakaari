/** Minimal promise wrapper around one IndexedDB database with simple keyed object stores. */
export interface KeyedDb {
  get<T>(store: string, key: IDBValidKey): Promise<T | undefined>;
  put(store: string, value: unknown, key?: IDBValidKey): Promise<void>;
  delete(store: string, key: IDBValidKey): Promise<void>;
  getAll<T>(store: string): Promise<T[]>;
}

export function keyedDb(
  name: string,
  version: number,
  stores: { name: string; keyPath?: string }[],
): KeyedDb {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () => {
    if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB unavailable"));
    dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, version);
      req.onupgradeneeded = () => {
        for (const s of stores) {
          if (!req.result.objectStoreNames.contains(s.name)) {
            req.result.createObjectStore(s.name, s.keyPath ? { keyPath: s.keyPath } : undefined);
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
      req.onblocked = () => reject(new Error("IndexedDB blocked"));
    });
    dbp.catch(() => (dbp = null));
    return dbp;
  };
  const run = async <T>(
    store: string,
    mode: IDBTransactionMode,
    fn: (s: IDBObjectStore) => IDBRequest<T> | void,
  ) => {
    const db = await open();
    return new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      let result: T | undefined;
      if (req) req.onsuccess = () => (result = req.result);
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error ?? new Error("IndexedDB transaction failed"));
      t.onabort = () => reject(t.error ?? new Error("IndexedDB transaction aborted"));
    });
  };
  return {
    get: <T>(store: string, key: IDBValidKey) =>
      run<T>(store, "readonly", (s) => s.get(key) as IDBRequest<T>),
    put: async (store, value, key) => {
      await run(store, "readwrite", (s) => s.put(value, key));
    },
    getAll: async <T>(store: string) =>
      (await run<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>)) ?? [],
    delete: async (store, key) => {
      await run(store, "readwrite", (s) => s.delete(key));
    },
  };
}
