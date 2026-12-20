// What happens when someone taps Done, Snooze, or Delete, shared by the list and the chore screen.

import * as store from './store.js';
import { newId, today, dueDate, shortDate } from './logic.js';
import { toast, askDone, askSnooze, askNote, confirmDialog } from './ui.js';

async function markDone(chore, date, note) {
  const entry = { id: newId('d'), date, by: store.getState().settings?.name || 'Someone', note };
  const restoreDueOverride = chore.dueOverride ?? null;
  await store.applyAction({ type: 'markDone', choreId: chore.id, choreName: chore.name, entry });
  const actions = [{
    label: 'Undo',
    run: () => store.applyAction({ type: 'undoDone', choreId: chore.id, choreName: chore.name, entryId: entry.id, restoreDueOverride }),
  }];
  if (!note) {
    actions.unshift({
      label: 'Add note',
      run: async () => {
        const text = await askNote(`Note on ${chore.name}`);
        if (text) store.applyAction({ type: 'editDoneNote', choreId: chore.id, choreName: chore.name, entryId: entry.id, note: text });
      },
    });
  }
  toast(`${chore.name} done`, actions);
}

export function quickDone(chore) {
  return markDone(chore, today(), '');
}

export async function doneWithOptions(chore) {
  const result = await askDone(chore);
  if (result) await markDone(chore, result.date, result.note);
}

export async function snooze(chore) {
  const until = await askSnooze(chore, dueDate(chore));
  if (!until) return;
  const previous = chore.dueOverride ?? null;
  await store.applyAction({ type: 'snooze', choreId: chore.id, choreName: chore.name, until });
  toast(`${chore.name} due ${shortDate(until)}`, [{
    label: 'Undo',
    run: () => store.applyAction({ type: 'snooze', choreId: chore.id, choreName: chore.name, until: previous }),
  }]);
}

export async function remove(chore) {
  const ok = await confirmDialog(`Delete ${chore.name}?`, 'This removes it from both phones. Its history stays in the data repo on GitHub.', 'Delete');
  if (!ok) return false;
  await store.applyAction({ type: 'deleteChore', choreId: chore.id, choreName: chore.name });
  toast(`Deleted ${chore.name}`);
  return true;
}
