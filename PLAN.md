# mattsoave-todos plan

A PWA for recurring chores (clean the bathrooms, water the plants) that Matt and his partner both use from their own phones. Each chore has its own cycle. Marking it done starts the next cycle from the day it was done, even if it was late.

Status: steps 1 to 5 built and tested in a desktop browser at phone width. Not yet tried on a phone.

## Goals

- Track recurring chores, each with its own cycle (every 3 days, every 2 weeks, every 8 weeks).
- Marking a chore done sets the next due date to the done date plus the cycle.
- Two phones see and change the same list.
- Costs nothing, or close to it, and can't run up a surprise bill.
- Light security is fine. The data is a list of chore names and dates.

## Non-goals for the first version

- Push notifications. Real push needs a server to send them, which works against the free and simple goals. See Later ideas.
- Accounts, sign-up, or more than one household.
- Strong security. The aim is to keep strangers out, not to protect sensitive data.

## How it works

### The list

The main screen lists every chore, sorted by how soon it's due, with overdue ones at the top.

- Each row shows the name, when it's due ("Overdue by 3 days", "Due today", "Due in 5 days"), and when it was last done and by whom.
- A Done button on each row marks it done today. A short message appears after tapping, with Undo (in case of a mistap) and Add note.
- A menu on each row has Done with options, which lets you pick an earlier date ("I did this yesterday and forgot to tap it") and add a note in one step, and Snooze (see Snoozing below).
- Overdue rows get a stronger color. Rows that are due soon get a softer one (see Due soon below).
- A small icon on the row shows when a chore has notes.
- Tag chips at the top filter the list. Tapping a tag shows only chores with that tag, and with no tag selected the list shows everything.

### The chore screen

Tapping a chore opens its own screen with:

- The chore's notes, for detail on how to do it (which cleaner to use, which plants need less water). They show at the top, so whoever opens the chore sees them first.
- The history: each time it was done, by whom, and that time's note if one was added ("Ran out of grout cleaner, need more").
- Done, Snooze, Edit, and Delete.

### Adding and editing chores

- Name, cycle (a number of days or weeks), tags, and notes. Everything but the name and cycle is optional.
- Tags are free text, so they can mean whatever is useful (a room, indoor or outdoor, whose chore it is). The tag field suggests tags already in use, so the same tag isn't typed two ways.
- Notes are multi-line plain text.
- When adding a chore, pick when it was last done (defaults to today), so an existing chore doesn't start as overdue or as just-done.

### Notes on each completion

When marking a chore done, the person can add a short note about that time. The note is saved with that entry in the chore's history, and shows in the history list on the chore screen.

- From the quick Done button: tap Add note in the message that appears afterward.
- From Done with options: the note field sits next to the date.
- A note can be edited or removed later from the history list, in case of a typo.

### Snoozing

Snooze sets a new next due date without marking the chore done, for when it can wait ("water the plants after the trip"). After that, the chore looks and sorts like any other chore with that due date.

- Snooze offers quick choices (tomorrow, 3 days, 1 week) and a date picker. A short Undo appears afterward, as with Done.
- Marking the chore done drops the snoozed date, and the next due date comes from the done date as usual.
- The commit log records each snooze ("Water plants snoozed to 2026-12-28 by Matt"), but the history on the chore screen lists only completions.

### The due date rule

Next due = last done date + cycle, where a week is 7 days. There are no months, which avoids month-length edge cases. A monthly chore can use 4 weeks. If the chore was snoozed since it was last done, the snoozed date is the due date instead.

The app only stores the dates something was done. Due dates are worked out on the fly, so changing a chore's cycle changes its due date right away, with no stored due date to fix.

### Due soon

A chore counts as due soon when the time left is 20% of its cycle or less, with a minimum of 1 day. That scales with the cycle:

- Every week: due soon on its last day.
- Every 2 weeks: the last 3 days.
- Every 8 weeks: the last 11 days.
- Every 52 weeks: the last 10 weeks.

20% is a starting point to adjust after using the app for a while.

### Who did it

Each phone saves a name on first open ("Matt" or the partner's name). Every done entry records that name, so the history shows who did what.

## Shared storage

### Decision: a private GitHub repo as the database

The app reads and writes one `data.json` file in a private repo (`mattsoave-todos-data`) through GitHub's file contents API. The browser calls the API directly, so there is no server in between.

Why: it's free with no billing at all, adds no new account or service (Matt already hosts the app on GitHub), and gives a history log for free. Live updates matter little for chores, which change a few times a week.

- Setup: Matt makes a fine-grained token scoped to just the data repo, with Contents read and write. Each phone enters the token once on a setup screen, and the app keeps it in the phone's IndexedDB storage. Both phones use the same token.
- History: every save is a commit with a message like "Clean bathrooms done by Matt on 2026-12-20", so the repo's commit list is a log of who did what and when. A mistake can be undone by reverting a commit on GitHub's website. The app itself has no rollback button.
- Downsides: no live updates, so the other phone sees changes when it opens or refreshes the app (or every minute while open). Each save takes about a second. The token has an expiry date, so it needs renewing now and then. Anyone holding the token can change the chore list, which is acceptable here.

All storage code goes behind one small module with three functions (`load()`, `applyAction(action)`, `subscribe(onChange)`), so moving to another store later changes only that file.

#### How a save works

1. Read: `GET https://api.github.com/repos/mattsoave/mattsoave-todos-data/contents/data.json` with the token in the `Authorization` header and `cache: 'no-store'`. The response holds the file as base64 and a `sha` that identifies this exact version.
2. Apply the action to the file's contents (for example, add `{ "date": "2026-12-20", "by": "Matt" }` to a chore's `done` list).
3. Write: `PUT` to the same URL with the updated file as base64, a commit message, the `sha` from step 1, and a `committer` name. GitHub turns this into a normal commit on the data repo's main branch.

Details:

- GitHub records Matt's account behind every commit, since both phones use his token. The commit message and `committer` name show who tapped Done.
- The API takes base64. Encode with `TextEncoder` first, because `btoa` alone breaks on characters outside Latin-1.
- The contents API reads files up to 1 MB. Chore names and dates stay far below that.

#### When both phones save at once

The `sha` says which version the app started from. If the other phone saved in between, GitHub rejects the write with `409 Conflict`. The app then reads the latest file, applies its action again, and resends. Because the app saves actions ("chore X done on date Y") rather than overwriting the whole list, applying again is safe.

### Options considered

Every option below also has a free tier with no credit card, so none could bill.

#### Firebase Firestore (deferred)

Google's hosted database on the free Spark plan, with Google sign-in and database rules that allow only the two accounts.

- Its strengths: changes show up on the other phone within a second, offline edits sync on their own, and signing in with Google is easier for the partner than pasting a token.
- Why not now: a new Google Cloud project to manage, a large library to load, and Google controls the terms of the free plan.
- Revisit if waiting for a refresh to see the other phone's changes becomes annoying. The storage module is the only file that would change.

#### Cloudflare Worker with KV storage (rejected)

A small script on Cloudflare that stores the JSON and checks a shared passphrase. It needs a new account, a deploy step, and server code to maintain, and it has no live updates either. It offers nothing the GitHub repo doesn't.

#### Also rejected

- Supabase free tier: pauses a project after a week of no use, which a chore app could easily hit.
- Google Sheets with Apps Script: works, but slow and awkward to call from a web page.
- Passing files between phones by hand: defeats the point.

## Data model

One JSON file:

```json
{
  "version": 1,
  "chores": [
    {
      "id": "c_8f3k2",
      "name": "Clean bathrooms",
      "every": { "count": 2, "unit": "week" },
      "tags": ["Bathroom"],
      "notes": "Use the blue spray for the shower glass.",
      "created": "2026-12-20",
      "start": "2026-12-06",
      "dueOverride": "2027-01-10",
      "done": [
        { "id": "d_k2m9a", "date": "2026-12-06", "by": "Matt", "note": "" },
        { "id": "d_7xq4p", "date": "2026-12-20", "by": "Partner", "note": "Ran out of grout cleaner" }
      ]
    }
  ]
}
```

- The latest entry in `done` is the last done date. Undo removes the latest entry.
- Each `done` entry has its own id, so a note can be added or edited on the right entry even if the other phone added an entry in between.
- `dueOverride` holds a snoozed due date, or `null`. Marking the chore done sets it back to `null`.
- Deleting a chore removes it from the file. The commit history still has it.
- `start` is the last done date picked when adding the chore. The due date counts from it until the chore is first marked done in the app, so that date never shows up in the history as a completion.
- `version` lets a later app version change the format and migrate old files.

### Actions

The app changes data only through actions, which the storage module applies to the latest copy before saving:

- `addChore`, `editChore`, `deleteChore`
- `markDone` (chore id, entry id, date, name, note)
- `undoDone` (chore id, entry id)
- `editDoneNote` (chore id, entry id, note)
- `snooze` (chore id, new due date, name). Undo sends `snooze` again with the previous value.

## Offline use

- The service worker serves the app's files from the phone's cache, and the app shows the last copy of the list it loaded, kept in IndexedDB. It opens instantly and works without signal.
- A Done tapped offline updates the row right away and goes into a queue in IndexedDB, so it survives closing the app. The action keeps the date it was tapped, not the date it gets sent, so being offline doesn't shift due dates. Undo adds an undo action to the queue, so a mistap made offline sends two small commits.
- Back online, the app sends the queue in order, using the same read, apply, and write loop as any save.
	- Both phones are Android, so Chrome's Background Sync can send soon after the connection returns, even with the app closed.
	- While the app is open, it also sends when the phone reports it's back online.
- A small line at the top says when the list was last synced ("Offline, last synced 2 hours ago"), and shows when changes are waiting to send.
- Until an offline phone syncs, its changes aren't visible on the other phone, so a chore can show as overdue there after it was done.

### When both phones changed the same thing

- Both marked the same chore done: both entries are kept. The later date counts as the last done date.
- One edited a chore and the other deleted it: the delete wins and the edit is dropped, with a message on the phone whose edit was lost ("Couldn't save your edit to Water plants, it was deleted on the other phone").
- Both edited the same chore: the edit that syncs last wins. No merge rules beyond that.

## Tech

Following the personal PWA defaults:

- Static site on GitHub Pages from a public repo `mattsoave-todos` (code only). Chore data lives in the separate private data repo, never in the app repo.
- Lit for the screens, with no build step. Each screen is a Lit component that redraws when the chore data changes. Logic that doesn't touch the page (due dates, actions, sorting, sync) stays in plain JavaScript files with Node tests.
- Lit and the Material 3 web components bundled once into `vendor/` with esbuild, so the app works offline and needs no CDN. Light and dark themes.
- Service worker for offline use, a version shown on the page, a font guard, and an `AGENTS.md` from the first commit.
- Git repo created with `git init -b main` and a local personal git identity.

## Build steps

1. Set up the repo, `.gitignore`, `AGENTS.md`, and the empty PWA shell (manifest, service worker, icons, version, font guard).
2. Write the due-date and action logic with tests, including the late-done rule and the due-soon threshold.
3. Build the list screen, the chore screen (notes, history, snooze), and the add and edit screens, with data saved only on the phone.
4. Add the storage module for the GitHub data repo, the setup screen (token and name), and the retry when the other phone saved first.
5. Add the offline queue and the last-synced line.
6. Publish to GitHub Pages, install on both phones, and use it for a week.

Steps 1 to 3 give a usable one-phone app before any sharing exists.

## Open questions

None right now.

## Later ideas

- Reminders. Options without a push server: the app icon shows a count of overdue chores (where the phone supports it), or a scheduled GitHub Action sends a daily email of overdue chores, for free.
- A history screen across all chores, built from the `done` entries.
- Chores assigned to one person.
