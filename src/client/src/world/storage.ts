import { parseWorld } from "./parseWorld";
import type { World } from "./types";

/** Worlds saved in this browser, in IndexedDB. */

const DB_NAME = "terrafactorem";
const DB_VERSION = 1;
const STORE = "worlds";

export interface WorldSummary {
  id: string;
  name: string;
  updatedAt: string;
}

/** Newest first. Doesn't validate, so one damaged world can't hide the others. */
export async function listWorlds(): Promise<WorldSummary[]> {
  const worlds = await run<World[]>("readonly", (store) => store.getAll());
  return worlds
    .map(({ id, name, updatedAt }) => ({
      id,
      name: String(name),
      updatedAt: String(updatedAt),
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function loadWorld(id: string): Promise<World | null> {
  const data = await run<unknown>("readonly", (store) => store.get(id));
  return data === undefined ? null : parseWorld(data);
}

export async function saveWorld(world: World): Promise<void> {
  await run("readwrite", (store) => store.put(world));
}

export async function deleteWorld(id: string): Promise<void> {
  await run("readwrite", (store) => store.delete(id));
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Run one request, resolving only once its transaction is committed. */
async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result as T);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}
