// Shared bits for the screens: icons, the toast, and dialogs that return a promise.

import { html, svg, render, nothing } from './vendor/lit-material.js';
import { today, shortDate, addDays } from './logic.js';

// Inline SVG icons (Material Symbols paths), so nothing depends on an icon font
const path = (d) => html`<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor">${svg`<path d=${d}></path>`}</svg>`;
export const icons = {
  back: path('M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z'),
  settings: path('M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.73 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.31-.08.64-.08.94s.02.63.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.47.47 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z'),
  more: path('M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'),
  add: path('M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z'),
  check: path('M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'),
  notes: path('M3 18h12v-2H3v2zM3 6v2h18V6H3zm0 7h18v-2H3v2z'),
  sync: path('M12 4V1L8 5l4 4V6a6 6 0 0 1 6 6c0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0 0 20 12a8 8 0 0 0-8-8zm0 14a6 6 0 0 1-6-6c0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 0 0 4 12a8 8 0 0 0 8 8v3l4-4-4-4v3z'),
};

export function timeAgo(ms, now = Date.now()) {
  const min = Math.round((now - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} h ago`;
  const days = Math.round(hr / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

// ---- Toast: a short message at the bottom with optional action buttons ----

let toastTimer;
export function toast(message, actions = []) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  clearTimeout(toastTimer);
  const close = () => { el.classList.remove('show'); };
  render(html`
    <span class="md-typescale-body-medium">${message}</span>
    ${actions.map((a) => html`<md-text-button @click=${() => { close(); a.run(); }}>${a.label}</md-text-button>`)}
  `, el);
  el.classList.add('show');
  toastTimer = setTimeout(close, actions.length ? 7000 : 4000);
}

// ---- Dialogs. Each opens an md-dialog and resolves with the result, or null when cancelled. ----

function openDialog(template) {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.append(host);
    let result = null;
    const done = (value) => { result = value; host.querySelector('md-dialog').close(); };
    render(template(done), host);
    const dialog = host.querySelector('md-dialog');
    dialog.addEventListener('closed', () => { host.remove(); resolve(result); });
    dialog.show();
  });
}

const field = (host, name) => host.closest('md-dialog').querySelector(`[name="${name}"]`);

// "Done with options": pick the date and add a note in one step
export function askDone(chore) {
  return openDialog((done) => html`
    <md-dialog>
      <div slot="headline">${chore.name} done</div>
      <form slot="content" method="dialog" class="dialog-form" @submit=${(e) => e.preventDefault()}>
        <md-outlined-text-field name="date" type="date" label="Done on" value=${today()} max=${today()}></md-outlined-text-field>
        <md-outlined-text-field name="note" type="textarea" rows="3" label="Note (optional)"></md-outlined-text-field>
      </form>
      <div slot="actions">
        <md-text-button @click=${() => done(null)}>Cancel</md-text-button>
        <md-filled-button @click=${(e) => {
          const date = field(e.target, 'date').value;
          if (!date) return;
          done({ date, note: field(e.target, 'note').value.trim() });
        }}>Mark done</md-filled-button>
      </div>
    </md-dialog>`);
}

export function askSnooze(chore, currentDue) {
  const quick = [['Tomorrow', 1], ['3 days', 3], ['1 week', 7]];
  return openDialog((done) => html`
    <md-dialog>
      <div slot="headline">Snooze ${chore.name}</div>
      <div slot="content" class="dialog-form">
        <p class="md-typescale-body-medium muted">Due ${shortDate(currentDue)} now. Pick a new due date.</p>
        <div class="button-row">
          ${quick.map(([label, days]) => html`<md-outlined-button @click=${() => done(addDays(today(), days))}>${label}</md-outlined-button>`)}
        </div>
        <md-outlined-text-field name="date" type="date" label="Or pick a date" min=${addDays(today(), 1)}></md-outlined-text-field>
      </div>
      <div slot="actions">
        <md-text-button @click=${() => done(null)}>Cancel</md-text-button>
        <md-filled-button @click=${(e) => {
          const date = field(e.target, 'date').value;
          if (date) done(date);
        }}>Snooze</md-filled-button>
      </div>
    </md-dialog>`);
}

// Edit the note on one history entry, or remove the entry. Resolves { note } or { remove: true }.
export function askEntry(chore, entry) {
  return openDialog((done) => html`
    <md-dialog>
      <div slot="headline">${chore.name}, ${shortDate(entry.date)}</div>
      <form slot="content" method="dialog" class="dialog-form" @submit=${(e) => e.preventDefault()}>
        <p class="md-typescale-body-medium muted">Done by ${entry.by}</p>
        <md-outlined-text-field name="note" type="textarea" rows="3" label="Note" value=${entry.note || ''}></md-outlined-text-field>
      </form>
      <div slot="actions">
        <md-text-button class="danger" @click=${() => done({ remove: true })}>Remove entry</md-text-button>
        <span class="spacer"></span>
        <md-text-button @click=${() => done(null)}>Cancel</md-text-button>
        <md-filled-button @click=${(e) => done({ note: field(e.target, 'note').value.trim() })}>Save</md-filled-button>
      </div>
    </md-dialog>`);
}

export function askNote(title) {
  return openDialog((done) => html`
    <md-dialog>
      <div slot="headline">${title}</div>
      <form slot="content" method="dialog" class="dialog-form" @submit=${(e) => e.preventDefault()}>
        <md-outlined-text-field name="note" type="textarea" rows="3" label="Note"></md-outlined-text-field>
      </form>
      <div slot="actions">
        <md-text-button @click=${() => done(null)}>Cancel</md-text-button>
        <md-filled-button @click=${(e) => {
          const note = field(e.target, 'note').value.trim();
          done(note || null);
        }}>Save</md-filled-button>
      </div>
    </md-dialog>`);
}

export function confirmDialog(title, text, confirmLabel) {
  return openDialog((done) => html`
    <md-dialog>
      <div slot="headline">${title}</div>
      <div slot="content">${text ? html`<p class="md-typescale-body-medium">${text}</p>` : nothing}</div>
      <div slot="actions">
        <md-text-button @click=${() => done(false)}>Cancel</md-text-button>
        <md-filled-button @click=${() => done(true)}>${confirmLabel}</md-filled-button>
      </div>
    </md-dialog>`).then((r) => r === true);
}
