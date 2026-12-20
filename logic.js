// Chore logic with no DOM: dates, due dates, sorting, and the actions that change the data.
// Dates are local calendar dates as 'YYYY-MM-DD' strings.

export const DUE_SOON_SHARE = 0.2;

export function emptyData() {
  return { version: 1, chores: [] };
}

export function newId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 7)}${Date.now().toString(36).slice(-3)}`;
}

// ---- Dates ----

export function today(now = new Date()) {
  return formatDate(now);
}

export function formatDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayNumber(date) {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

export function addDays(date, days) {
  const n = dayNumber(date) + days;
  const d = new Date(n * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function daysBetween(from, to) {
  return dayNumber(to) - dayNumber(from);
}

// "Dec 28", or "Dec 28, 2027" when it isn't this year
export function shortDate(date, todayDate = today()) {
  const [y, m, d] = date.split('-').map(Number);
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  return y === Number(todayDate.slice(0, 4)) ? `${month} ${d}` : `${month} ${d}, ${y}`;
}

// ---- Chores ----

export function cycleDays(chore) {
  return chore.every.count * (chore.every.unit === 'week' ? 7 : 1);
}

export function cycleLabel(chore) {
  const { count, unit } = chore.every;
  return `Every ${count === 1 ? '' : `${count} `}${unit}${count === 1 ? '' : 's'}`;
}

export function lastDoneEntry(chore) {
  let latest = null;
  for (const e of chore.done) if (!latest || e.date >= latest.date) latest = e;
  return latest;
}

// The date the current cycle counts from: the latest done date, or the start date for a chore never done in the app
export function lastDoneDate(chore) {
  return lastDoneEntry(chore)?.date ?? chore.start;
}

export function dueDate(chore) {
  return chore.dueOverride || addDays(lastDoneDate(chore), cycleDays(chore));
}

export function dueSoonDays(chore) {
  return Math.max(1, Math.round(cycleDays(chore) * DUE_SOON_SHARE));
}

// { state: 'overdue' | 'soon' | 'later', days, label }
export function status(chore, todayDate = today()) {
  const days = daysBetween(todayDate, dueDate(chore));
  const plural = (n) => `${n} day${n === 1 ? '' : 's'}`;
  if (days < 0) return { state: 'overdue', days, label: `Overdue by ${plural(-days)}` };
  const label = days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${plural(days)}`;
  return { state: days <= dueSoonDays(chore) ? 'soon' : 'later', days, label };
}

export function sortChores(chores) {
  return [...chores].sort((a, b) => dueDate(a).localeCompare(dueDate(b)) || a.name.localeCompare(b.name));
}

export function allTags(data) {
  const seen = new Map();
  for (const c of data.chores) for (const t of c.tags || []) if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function historyNewestFirst(chore) {
  return [...chore.done].sort((a, b) => b.date.localeCompare(a.date));
}

// ---- Actions ----
// Every change is an action. applyAction never mutates its input, and applying the same action twice
// gives the same result as applying it once, so a retry after a conflict is always safe.
// Returns { data, note }, where note explains a change that couldn't be applied.

const clone = (x) => JSON.parse(JSON.stringify(x));

export function applyAction(input, action) {
  const data = clone(input);
  const chore = data.chores.find((c) => c.id === action.choreId);
  const gone = (what) => ({ data: input, note: `Couldn't ${what} ${action.choreName}, it was deleted on the other phone` });

  switch (action.type) {
    case 'addChore': {
      if (!chore) data.chores.push(clone(action.chore));
      return { data };
    }
    case 'editChore': {
      if (!chore) return gone('save your edit to');
      Object.assign(chore, clone(action.fields));
      return { data };
    }
    case 'deleteChore': {
      data.chores = data.chores.filter((c) => c.id !== action.choreId);
      return { data };
    }
    case 'markDone': {
      if (!chore) return gone('mark done');
      if (!chore.done.some((e) => e.id === action.entry.id)) chore.done.push(clone(action.entry));
      chore.dueOverride = null;
      return { data };
    }
    case 'undoDone': {
      if (!chore) return { data: input };
      const had = chore.done.some((e) => e.id === action.entryId);
      chore.done = chore.done.filter((e) => e.id !== action.entryId);
      if (had && 'restoreDueOverride' in action) chore.dueOverride = action.restoreDueOverride;
      return { data };
    }
    case 'editDoneNote': {
      if (!chore) return gone('save your note on');
      const entry = chore.done.find((e) => e.id === action.entryId);
      if (entry) entry.note = action.note;
      return { data };
    }
    case 'snooze': {
      if (!chore) return gone('snooze');
      chore.dueOverride = action.until;
      return { data };
    }
    default:
      return { data: input, note: `Unknown change "${action.type}" was skipped` };
  }
}

export function commitMessage(action) {
  const n = action.choreName;
  switch (action.type) {
    case 'addChore': return `Add ${n} by ${action.by}`;
    case 'editChore': return `Edit ${n} by ${action.by}`;
    case 'deleteChore': return `Delete ${n} by ${action.by}`;
    case 'markDone': return `${n} done by ${action.by} on ${action.entry.date}`;
    case 'undoDone': return `Undo ${n} done, by ${action.by}`;
    case 'editDoneNote': return `Edit note on ${n} by ${action.by}`;
    case 'snooze': return action.until ? `${n} snoozed to ${action.until} by ${action.by}` : `${n} snooze undone by ${action.by}`;
    default: return `${action.type} by ${action.by}`;
  }
}
