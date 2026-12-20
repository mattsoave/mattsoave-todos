// IndexedDB storage shared by the page and the service worker (which can't read localStorage).
// Two stores: 'kv' for settings and the saved copy of the data, 'queue' for actions not yet sent.

let dbPromise;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('todos', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('kv');
      req.result.createObjectStore('queue', { keyPath: 'seq' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(storeName, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, mode);
    const req = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  });
}

let counter = 0;

export const storage = {
  get: (key) => run('kv', 'readonly', (s) => s.get(key)),
  set: (key, value) => run('kv', 'readwrite', (s) => s.put(value, key)),
  queueAll: () => run('queue', 'readonly', (s) => s.getAll()),
  queueAdd: (action) => run('queue', 'readwrite', (s) => s.add({ seq: Date.now() * 1000 + (counter++ % 1000), action })),
  queueRemove: (seq) => run('queue', 'readwrite', (s) => s.delete(seq)),
};
