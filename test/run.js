// Run with: node test/run.js
// Tests the logic, the GitHub file encoding, and syncing against a fake GitHub, plus release checks.

import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as L from '../logic.js';
import { encodeBase64, decodeBase64, readFile } from '../github.js';
import { syncNow } from '../sync.js';

const root = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

let failed = 0;
const pending = [];
function test(name, fn) {
  pending.push((async () => {
    try { await fn(); console.log(`ok   ${name}`); } catch (err) { failed++; console.log(`FAIL ${name}\n     ${err.stack.split('\n').slice(0, 3).join('\n     ')}`); }
  })());
}

// ---- Fixtures ----

const chore = (over = {}) => ({
  id: 'c1', name: 'Clean bathrooms', every: { count: 2, unit: 'week' }, tags: ['Bathroom'], notes: '',
  created: '2026-12-01', start: '2026-12-01', dueOverride: null, done: [], ...over,
});
const entry = (id, date, by = 'Matt', note = '') => ({ id, date, by, note });

// ---- Dates and due dates ----

test('addDays and daysBetween cross months and leap days', () => {
  assert.equal(L.addDays('2026-12-25', 14), '2027-01-08');
  assert.equal(L.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(L.daysBetween('2026-12-20', '2027-01-03'), 14);
  assert.equal(L.daysBetween('2027-03-10', '2027-03-08'), -2);
});

test('due date counts from the start date when never done', () => {
  assert.equal(L.dueDate(chore()), '2026-12-15');
});

test('due date counts from the latest done date, even when done late', () => {
  const c = chore({ done: [entry('d1', '2026-12-06'), entry('d2', '2026-12-20')] });
  assert.equal(L.dueDate(c), '2027-01-03');
  // Done late: due was Dec 15, done Dec 20, so the next one is 2 weeks after Dec 20
  const late = chore({ done: [entry('d1', '2026-12-20')] });
  assert.equal(L.dueDate(late), '2027-01-03');
});

test('a done entry added with an earlier date does not move the due date back', () => {
  const c = chore({ done: [entry('d2', '2026-12-20'), entry('d1', '2026-12-06')] });
  assert.equal(L.dueDate(c), '2027-01-03');
});

test('snoozed date replaces the due date', () => {
  assert.equal(L.dueDate(chore({ dueOverride: '2026-12-30' })), '2026-12-30');
});

test('due soon is 20% of the cycle, at least 1 day', () => {
  assert.equal(L.dueSoonDays(chore({ every: { count: 1, unit: 'week' } })), 1);
  assert.equal(L.dueSoonDays(chore({ every: { count: 2, unit: 'week' } })), 3);
  assert.equal(L.dueSoonDays(chore({ every: { count: 8, unit: 'week' } })), 11);
  assert.equal(L.dueSoonDays(chore({ every: { count: 52, unit: 'week' } })), 73);
  assert.equal(L.dueSoonDays(chore({ every: { count: 2, unit: 'day' } })), 1);
});

test('status labels and states', () => {
  const c = chore(); // due 2026-12-15, due soon from Dec 12
  assert.deepEqual(L.status(c, '2026-12-17'), { state: 'overdue', days: -2, label: 'Overdue by 2 days' });
  assert.equal(L.status(c, '2026-12-15').label, 'Due today');
  assert.equal(L.status(c, '2026-12-15').state, 'soon');
  assert.equal(L.status(c, '2026-12-14').label, 'Due tomorrow');
  assert.equal(L.status(c, '2026-12-12').state, 'soon');
  assert.equal(L.status(c, '2026-12-11').state, 'later');
  assert.equal(L.status(c, '2026-12-11').label, 'Due in 4 days');
});

test('cycle labels', () => {
  assert.equal(L.cycleLabel(chore({ every: { count: 1, unit: 'week' } })), 'Every week');
  assert.equal(L.cycleLabel(chore({ every: { count: 3, unit: 'day' } })), 'Every 3 days');
});

test('sorting by due date, then name', () => {
  const a = chore({ id: 'a', name: 'Water plants', every: { count: 3, unit: 'day' } });
  const b = chore({ id: 'b', name: 'Dust', every: { count: 3, unit: 'day' } });
  const c = chore({ id: 'c', name: 'Mop' });
  assert.deepEqual(L.sortChores([c, a, b]).map((x) => x.id), ['b', 'a', 'c']);
});

test('allTags merges case and sorts', () => {
  const data = { chores: [chore({ tags: ['Bathroom', 'Indoor'] }), chore({ id: 'c2', tags: ['bathroom', 'Garden'] })] };
  assert.deepEqual(L.allTags(data), ['Bathroom', 'Garden', 'Indoor']);
});

// ---- Actions ----

const base = () => ({ version: 1, chores: [chore()] });
const A = (type, extra) => ({ type, choreId: 'c1', choreName: 'Clean bathrooms', by: 'Matt', ...extra });

test('markDone adds the entry, clears a snooze, and applying twice is the same as once', () => {
  const snoozed = { version: 1, chores: [chore({ dueOverride: '2027-01-01' })] };
  const act = A('markDone', { entry: entry('d1', '2026-12-20') });
  const once = L.applyAction(snoozed, act).data;
  const twice = L.applyAction(once, act).data;
  assert.equal(once.chores[0].done.length, 1);
  assert.equal(once.chores[0].dueOverride, null);
  assert.deepEqual(twice, once);
  assert.equal(snoozed.chores[0].done.length, 0, 'input not changed');
});

test('undoDone removes the entry and restores the snooze it cleared', () => {
  const done = L.applyAction({ version: 1, chores: [chore({ dueOverride: '2027-01-01' })] }, A('markDone', { entry: entry('d1', '2026-12-20') })).data;
  const undone = L.applyAction(done, A('undoDone', { entryId: 'd1', restoreDueOverride: '2027-01-01' })).data;
  assert.equal(undone.chores[0].done.length, 0);
  assert.equal(undone.chores[0].dueOverride, '2027-01-01');
  // Undoing again changes nothing, including the snooze
  const again = L.applyAction({ version: 1, chores: [{ ...undone.chores[0], dueOverride: '2027-02-02' }] }, A('undoDone', { entryId: 'd1', restoreDueOverride: '2027-01-01' })).data;
  assert.equal(again.chores[0].dueOverride, '2027-02-02');
});

test('editDoneNote changes only that entry', () => {
  const d = { version: 1, chores: [chore({ done: [entry('d1', '2026-12-06'), entry('d2', '2026-12-20')] })] };
  const r = L.applyAction(d, A('editDoneNote', { entryId: 'd2', note: 'Out of grout cleaner' })).data;
  assert.equal(r.chores[0].done[1].note, 'Out of grout cleaner');
  assert.equal(r.chores[0].done[0].note, '');
});

test('snooze sets and clears the due date override', () => {
  const s = L.applyAction(base(), A('snooze', { until: '2026-12-28' })).data;
  assert.equal(s.chores[0].dueOverride, '2026-12-28');
  assert.equal(L.applyAction(s, A('snooze', { until: null })).data.chores[0].dueOverride, null);
});

test('add, edit, and delete chores', () => {
  const added = L.applyAction({ version: 1, chores: [] }, { type: 'addChore', choreId: 'c1', choreName: 'X', chore: chore() }).data;
  assert.equal(added.chores.length, 1);
  assert.deepEqual(L.applyAction(added, { type: 'addChore', choreId: 'c1', choreName: 'X', chore: chore() }).data, added);
  const edited = L.applyAction(added, A('editChore', { fields: { name: 'Bathrooms', tags: [] } })).data;
  assert.equal(edited.chores[0].name, 'Bathrooms');
  assert.deepEqual(edited.chores[0].tags, []);
  assert.equal(L.applyAction(edited, A('deleteChore')).data.chores.length, 0);
});

test('changes to a chore deleted on the other phone return a note', () => {
  const empty = { version: 1, chores: [] };
  const r = L.applyAction(empty, A('editChore', { fields: { name: 'Y' } }));
  assert.equal(r.note, "Couldn't save your edit to Clean bathrooms, it was deleted on the other phone");
  assert.equal(r.data, empty);
  assert.ok(L.applyAction(empty, A('markDone', { entry: entry('d1', '2026-12-20') })).note);
  assert.equal(L.applyAction(empty, A('undoDone', { entryId: 'd1' })).note, undefined);
});

test('commit messages', () => {
  assert.equal(L.commitMessage(A('markDone', { entry: entry('d1', '2026-12-20') })), 'Clean bathrooms done by Matt on 2026-12-20');
  assert.equal(L.commitMessage(A('snooze', { until: '2026-12-28' })), 'Clean bathrooms snoozed to 2026-12-28 by Matt');
});

// ---- GitHub encoding ----

test('base64 round-trips text outside Latin-1', () => {
  const text = JSON.stringify({ name: 'Plantas: regar 🌱 — ñandú' });
  assert.equal(decodeBase64(encodeBase64(text)), text);
  assert.equal(decodeBase64(`${encodeBase64(text).slice(0, 10)}\n${encodeBase64(text).slice(10)}`), text);
});

// ---- Syncing against a fake GitHub ----

function fakeGitHub({ file = null, repoExists = true, token = 'good' } = {}) {
  const gh = { content: file ? encodeBase64(JSON.stringify(file)) : null, sha: file ? 'sha0' : null, n: 0, commits: [], beforeWrite: null, offline: false };
  gh.data = () => (gh.content ? JSON.parse(decodeBase64(gh.content)) : null);
  gh.fetch = async (url, init = {}) => {
    if (gh.offline) throw new TypeError('Failed to fetch');
    const res = (status, body) => ({ status, ok: status < 300, json: async () => body });
    if (init.headers?.Authorization !== `Bearer ${token}`) return res(401, { message: 'Bad credentials' });
    if (!url.includes('/contents/')) return repoExists ? res(200, {}) : res(404, { message: 'Not Found' });
    if (!repoExists) return res(404, { message: 'Not Found' });
    if (!init.method) return gh.content ? res(200, { content: gh.content, sha: gh.sha }) : res(404, { message: 'Not Found' });
    if (gh.beforeWrite) { const f = gh.beforeWrite; gh.beforeWrite = null; f(); }
    const body = JSON.parse(init.body);
    if (gh.content && !body.sha) return res(422, { message: '"sha" wasn\'t supplied' });
    if (gh.content && body.sha !== gh.sha) return res(409, { message: 'is at x but expected y' });
    gh.content = body.content;
    gh.sha = `sha${++gh.n}`;
    gh.commits.push({ message: body.message, committer: body.committer });
    return res(200, { content: { sha: gh.sha } });
  };
  return gh;
}

function memoryStorage(settings = { token: 'good', name: 'Matt' }) {
  const kv = new Map([['settings', settings]]);
  let q = [];
  let seq = 0;
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => { kv.set(k, v); },
    queueAll: async () => [...q],
    queueAdd: async (action) => { q.push({ seq: ++seq, action }); },
    queueRemove: async (s) => { q = q.filter((x) => x.seq !== s); },
  };
}

test('first sync with no file and no changes writes nothing', async () => {
  const gh = fakeGitHub();
  const st = memoryStorage();
  const r = await syncNow(st, { fetchFn: gh.fetch, now: () => 1 });
  assert.equal(r.ok, true);
  assert.equal(gh.commits.length, 0);
  assert.deepEqual((await st.get('remote')).data, L.emptyData());
});

test('queued actions become one commit each and the queue empties', async () => {
  const gh = fakeGitHub();
  const st = memoryStorage();
  await st.queueAdd({ type: 'addChore', choreId: 'c1', choreName: 'Clean bathrooms', by: 'Matt', chore: chore() });
  await st.queueAdd(A('markDone', { entry: entry('d1', '2026-12-20') }));
  const r = await syncNow(st, { fetchFn: gh.fetch });
  assert.equal(r.ok, true);
  assert.deepEqual(gh.commits.map((c) => c.message), ['Add Clean bathrooms by Matt', 'Clean bathrooms done by Matt on 2026-12-20']);
  assert.deepEqual(gh.commits[1].committer.name, 'Matt');
  assert.equal(gh.data().chores[0].done.length, 1);
  assert.equal((await st.queueAll()).length, 0);
  assert.equal((await st.get('remote')).sha, gh.sha);
});

test('when the other phone saves first, the change is reapplied on the latest copy', async () => {
  const gh = fakeGitHub({ file: base() });
  const st = memoryStorage();
  await st.queueAdd(A('markDone', { entry: entry('d1', '2026-12-20') }));
  // The other phone marks a different entry done between our read and our write
  gh.beforeWrite = () => {
    const d = gh.data();
    d.chores[0].done.push(entry('p1', '2026-12-19', 'Partner'));
    gh.content = encodeBase64(JSON.stringify(d));
    gh.sha = 'other';
  };
  const r = await syncNow(st, { fetchFn: gh.fetch });
  assert.equal(r.ok, true);
  assert.deepEqual(gh.data().chores[0].done.map((e) => e.id), ['p1', 'd1']);
});

test('an edit to a chore deleted on the other phone is dropped with a note', async () => {
  const gh = fakeGitHub({ file: { version: 1, chores: [] } });
  const st = memoryStorage();
  await st.queueAdd(A('editChore', { fields: { name: 'Bathrooms' } }));
  const r = await syncNow(st, { fetchFn: gh.fetch });
  assert.equal(r.ok, true);
  assert.equal(gh.commits.length, 0);
  assert.equal(r.notes.length, 1);
  assert.equal((await st.queueAll()).length, 0);
  assert.equal((await st.get('notes')).length, 1);
});

test('offline keeps the queue and records the error', async () => {
  const gh = fakeGitHub({ file: base() });
  gh.offline = true;
  const st = memoryStorage();
  await st.queueAdd(A('markDone', { entry: entry('d1', '2026-12-20') }));
  const r = await syncNow(st, { fetchFn: gh.fetch });
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'network');
  assert.equal((await st.queueAll()).length, 1);
  gh.offline = false;
  assert.equal((await syncNow(st, { fetchFn: gh.fetch })).ok, true);
  assert.equal((await st.queueAll()).length, 0);
  assert.equal(await st.get('syncError'), null);
});

test('a bad token and a missing repo give clear errors', async () => {
  await assert.rejects(readFile({ token: 'bad', fetchFn: fakeGitHub().fetch }), (e) => e.kind === 'auth');
  await assert.rejects(readFile({ token: 'good', fetchFn: fakeGitHub({ repoExists: false }).fetch }), (e) => e.kind === 'access');
  assert.equal((await readFile({ token: 'good', fetchFn: fakeGitHub().fetch })).data, null);
});

// ---- Release checks ----

const sw = read('sw.js');
const app = read('app.js');

test('VERSION in app.js matches CACHE in sw.js', () => {
  const version = app.match(/export const VERSION = (\d+);/)?.[1];
  const cache = sw.match(/const CACHE = 'todos-v(\d+)';/)?.[1];
  assert.ok(version, 'VERSION not found in app.js');
  assert.ok(cache, 'CACHE not found in sw.js');
  assert.equal(version, cache);
});

test('every file in the service worker SHELL exists, and every app module is in it', () => {
  const list = sw.match(/const SHELL = \[([\s\S]*?)\];/)[1];
  const files = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  for (const f of files) assert.ok(existsSync(new URL(f, root)), `missing ${f}`);
  const modules = ['app.js', 'store.js', 'sync.js', 'kv.js', 'github.js', 'logic.js', 'ui.js', 'chore-actions.js',
    'views/list.js', 'views/detail.js', 'views/form.js', 'views/setup.js'];
  for (const m of modules) assert.ok(files.includes(m), `${m} is not cached by sw.js`);
});

await Promise.all(pending);
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
