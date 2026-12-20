// The storage module the screens use. The rest of the app only calls load(), applyAction(),
// subscribe(), and the settings functions, so moving to another store later changes only this file
// (plus sync.js and github.js behind it).
//
// What the screens see = the last copy synced from GitHub + any actions still waiting to send.

import { applyAction as apply, emptyData } from './logic.js';
import { storage } from './kv.js';
import { syncLocked } from './sync.js';

const POLL_MS = 60_000;

let remote = { data: emptyData(), sha: null, syncedAt: null };
let queue = [];
let settings = null;
let syncing = false;
let syncError = null;
let view = emptyData();
const listeners = new Set();
const noteListeners = new Set();

function recompute() {
  let data = remote.data || emptyData();
  for (const { action } of queue) data = apply(data, action).data;
  view = data;
}

function emit() {
  for (const fn of listeners) fn(getState());
}

export function getState() {
  return {
    data: view,
    settings,
    sync: {
      syncing,
      pending: queue.length,
      syncedAt: remote.syncedAt,
      error: syncError,
      online: navigator.onLine,
    },
  };
}

export function subscribe(onChange) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

// Messages about changes that couldn't be applied ("it was deleted on the other phone")
export function onNote(fn) {
  noteListeners.add(fn);
  return () => noteListeners.delete(fn);
}

async function readLocal() {
  settings = (await storage.get('settings')) || null;
  remote = (await storage.get('remote')) || { data: emptyData(), sha: null, syncedAt: null };
  queue = await storage.queueAll();
  syncError = (await storage.get('syncError')) || null;
  recompute();
  const notes = (await storage.get('notes')) || [];
  if (notes.length) {
    await storage.set('notes', []);
    for (const n of notes) for (const fn of noteListeners) fn(n);
  }
  emit();
}

export async function load() {
  await readLocal();
  addEventListener('online', () => { emit(); sync(); });
  addEventListener('offline', emit);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, POLL_MS);
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'synced') readLocal(); });
  sync();
  return getState();
}

let syncAgain = false;

export async function sync() {
  if (!settings?.token) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  emit();
  let result;
  do {
    syncAgain = false;
    result = await syncLocked(storage);
  } while (syncAgain && result.ok);
  syncing = false;
  await readLocal();
  if (!result.ok && queue.length) askBackgroundSync();
  return result;
}

async function askBackgroundSync() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    await reg?.sync?.register('send-queue');
  } catch { /* not supported, the next open or online event sends it */ }
}

// Apply a change now on this phone, then send it to GitHub
export async function applyAction(action) {
  const full = { ...action, by: settings?.name || 'Someone' };
  await storage.queueAdd(full);
  queue = await storage.queueAll();
  recompute();
  emit();
  sync();
  return full;
}

export async function saveSettings(next) {
  settings = { ...settings, ...next };
  await storage.set('settings', settings);
  emit();
}
