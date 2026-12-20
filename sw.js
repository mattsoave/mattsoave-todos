// Module service worker: offline cache for the app's files, and Background Sync, which sends
// changes made offline once the phone is back online, even if the app is closed.

import { syncLocked } from './sync.js';
import { storage } from './kv.js';

const CACHE = 'todos-v1';
const SHELL = [
  './', 'index.html', 'app.js', 'store.js', 'sync.js', 'kv.js', 'github.js', 'logic.js', 'ui.js', 'chore-actions.js',
  'views/list.js', 'views/detail.js', 'views/form.js', 'views/setup.js',
  'vendor/lit-material.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache, so a new version never fills its cache with old files
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' }))))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Only the app's own files are cached. Calls to the GitHub API always go to the network.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Cache first, then network; fall back to the cached page when offline
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).catch(() => caches.match('index.html'))),
  );
});

self.addEventListener('sync', (e) => {
  if (e.tag !== 'send-queue') return;
  e.waitUntil((async () => {
    const result = await syncLocked(storage);
    for (const client of await self.clients.matchAll()) client.postMessage({ type: 'synced' });
    // Throwing asks the browser to try again later
    if (!result.ok && result.kind === 'network') throw new Error(result.error);
  })());
});
