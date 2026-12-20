# AGENTS.md

Guidance for AI agents working in this repo. Read this before editing. `PLAN.md` has the product plan and the reasons behind the design.

## What this is

An installable web app (PWA) for recurring chores, shared by two Android phones. Each chore has a cycle in days or weeks, and marking it done starts the next cycle from the done date. The app is static, hosted on GitHub Pages from this public repo. Chore data lives in one `data.json` file in the private repo `mattsoave/mattsoave-todos-data`, which each phone reads and writes through the GitHub contents API with a fine-grained token entered on the setup screen.

## Files

- `index.html`: page shell, the Material 3 color theme (all colors live in the `:root` blocks), all CSS, and the font guard.
- `app.js`: the root `<todos-app>` component: top bar, sync line, and switching screens. Each screen change is a history entry, so the phone's back button works. Bump `VERSION` here on release.
- `views/*.js`: one Lit component per screen (`list`, `detail`, `form`, `setup`). They render into the page (`createRenderRoot() { return this; }`), not a shadow root, so the CSS in `index.html` applies.
- `chore-actions.js`: Done, Done with options, Snooze, and Delete, with their toasts and Undo, shared by the list and the chore screen.
- `ui.js`: inline SVG icons, the toast, and dialogs that return a promise.
- `logic.js`: pure logic with no DOM: dates, due dates, due soon, sorting, tags, and `applyAction()`.
- `github.js`: reads and writes the data file through the contents API. No DOM.
- `sync.js`: sends queued actions to GitHub, one commit each, and retries on a conflict. Runs in the page and in the service worker. Storage is passed in.
- `store.js`: the only module the screens use for data. It shows the last synced copy plus queued actions, and triggers syncs (on open, on change, when back online, when the app becomes visible, and every minute while visible).
- `kv.js`: IndexedDB storage for settings, the synced copy, and the queue. IndexedDB, not localStorage, because the service worker needs it too.
- `sw.js`: a module service worker. Offline cache for the app's files, and Background Sync (`send-queue`) to send changes made offline.
- `vendor/lit-material.js`: prebuilt bundle of Lit 3.3.3 and `@material/web` 2.5.0, including the labs segmented buttons. Not hand-edited. Licenses beside it.

## How data changes

- Every change is an action (`addChore`, `editChore`, `deleteChore`, `markDone`, `undoDone`, `editDoneNote`, `snooze`). Screens call `store.applyAction()`, which queues the action in IndexedDB and applies it on top of the synced copy right away.
- `applyAction()` in `logic.js` must stay idempotent: applying the same action twice gives the same result as once. Sync relies on this when it reapplies actions after a conflict, or when the page and the service worker both see the same queue. Done entries have their own ids for this reason.
- A change to a chore deleted on the other phone is dropped, and `applyAction()` returns a note that the page shows as a toast.
- Sync reads the file, then writes each queued action as its own commit with the file's `sha`. A `409` or `422` means the other phone saved first: read again and reapply.
- The token lives only in IndexedDB on the phone. Never put a token, or any chore data, in this repo. It is public.

## Conventions

- No build step. Plain ES modules. `package.json` only sets `"type": "module"` and the test script.
- Keep `logic.js`, `github.js`, and `sync.js` free of DOM access so they stay testable. Run `node test/run.js` after changing any of them, and before every commit.
- Use Material 3 components and the `--md-sys-color-*` variables. Don't hardcode colors outside the theme block. Use inline SVG icons from `ui.js`, not `md-icon`, which needs an icon font and fails offline.
- Segmented buttons announce the new selection before clearing the old one. Read the new choice from the event's `detail.button`, not from `.selected`.
- Dates are local calendar dates as `YYYY-MM-DD` strings. Use the helpers in `logic.js`.

## Things that are easy to get wrong

- **Bump the version once per release, when you commit a change to any shipped file.** Change `CACHE` in `sw.js` (`todos-v1` to `todos-v2`) and `VERSION` in `app.js` together; the tests check they match. If you add a file the page needs, add it to `SHELL` in `sw.js`; the tests check that every module is listed.
- `sw.js` installs with `cache: 'reload'` on purpose, so a new version never fills its cache from stale copies.
- `sw.js` only caches same-origin GET requests. Calls to `api.github.com` must always go to the network.
- `sw.js` is registered with `{ type: 'module' }` because it imports `sync.js`. Anything it imports can't touch `window`, `document`, or `localStorage`.
- Pages sits behind a CDN that can serve old files for about 10 minutes after a push. After deploying, hard reload once, then reload normally. On the phone, close and reopen the app a couple of times.

## Vendored bundle

To rebuild `vendor/lit-material.js` (for example to upgrade Lit or Material Web), in a scratch folder outside any repo:

```
npm init -y
npm i --registry=https://registry.npmjs.org/ lit @material/web esbuild
cp <this repo>/vendor/entry.js .
npx esbuild entry.js --bundle --minify --format=esm --outfile=lit-material.js
```

Copy `lit-material.js` back into `vendor/`, update the versions in this file, and copy the two `LICENSE` files if they changed. `vendor/entry.js` lists what the bundle exports. Check the export names at the end of the output before using a new one.

## Testing

- `node test/run.js`: logic, base64 encoding, syncing against a fake GitHub (including conflicts, offline, and deleted chores), and the release checks.
- For a click-through at phone width, use `playwright-core` from a scratch folder with the Chromium Playwright caches under `~/Library/Caches/ms-playwright/`, a 390px mobile viewport, and `context.route('https://api.github.com/**', ...)` as a fake GitHub. Block service workers in that context (`serviceWorkers: 'block'`), or the routes won't see the requests. A route still answers when the context is offline, so make the fake abort while testing offline.

## Git and publishing

- Default branch is `main`. Check `git branch --show-current` and `git status --short` before editing.
- This repo uses the personal GitHub identity set locally in `.git/config`, and `credential.useHttpPath true` so the keychain keeps this repo's token separate. Don't change the global git config.
- Don't commit, push, or deploy unless the owner asks. Each is a separate request. The owner pushes himself.
