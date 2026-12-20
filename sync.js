// Sends queued actions to the data repo and refreshes the saved copy. Runs in the page and in the
// service worker (Background Sync). Storage is passed in, so Node tests can use an in-memory version.
//
// storage: { get(key), set(key, value), queueAll() -> [{ seq, action }], queueRemove(seq) }

import { applyAction, emptyData, commitMessage } from './logic.js';
import { readFile, writeFile } from './github.js';

export const COMMITTER_EMAIL = '3171446+mattsoave@users.noreply.github.com';
const MAX_TRIES = 5;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Returns { ok: true, notes } or { ok: false, error, kind }.
export async function syncNow(storage, { fetchFn = fetch, now = () => Date.now() } = {}) {
  const settings = await storage.get('settings');
  if (!settings?.token) return { ok: false, kind: 'setup', error: 'Not set up yet' };
  const { token } = settings;
  const notes = [];

  try {
    let { data, sha } = await readFile({ token, fetchFn });
    data = data || emptyData();

    for (const { seq, action } of await storage.queueAll()) {
      for (let tries = 1; ; tries++) {
        const { data: next, note } = applyAction(data, action);
        if (note) { notes.push(note); break; }
        if (same(next, data)) break; // already applied, nothing to write
        try {
          sha = await writeFile({
            token, data: next, sha, fetchFn,
            message: commitMessage(action),
            committer: { name: action.by, email: COMMITTER_EMAIL },
          });
          data = next;
          break;
        } catch (err) {
          if (err.kind !== 'conflict' || tries >= MAX_TRIES) throw err;
          // The other phone saved first: start again from the latest copy
          ({ data, sha } = await readFile({ token, fetchFn }));
          data = data || emptyData();
        }
      }
      await storage.queueRemove(seq);
    }

    await storage.set('remote', { data, sha, syncedAt: now() });
    await storage.set('syncError', null);
    if (notes.length) await storage.set('notes', [...((await storage.get('notes')) || []), ...notes]);
    return { ok: true, notes };
  } catch (err) {
    await storage.set('syncError', { kind: err.kind || 'other', message: err.message, at: now() });
    if (notes.length) await storage.set('notes', [...((await storage.get('notes')) || []), ...notes]);
    return { ok: false, kind: err.kind || 'other', error: err.message };
  }
}

// Only one sync at a time across the page and the service worker
export function syncLocked(storage, options) {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request('todos-sync', () => syncNow(storage, options)) : syncNow(storage, options);
}
