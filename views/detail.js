// One chore: its notes, when it's due, its history, and the buttons to act on it.

import { LitElement, html, nothing } from '../vendor/lit-material.js';
import { status, dueDate, cycleLabel, historyNewestFirst, shortDate, today } from '../logic.js';
import { askEntry, toast } from '../ui.js';
import * as act from '../chore-actions.js';
import * as store from '../store.js';

class ChoreDetail extends LitElement {
  static properties = {
    chore: { attribute: false },
    nav: { attribute: false },
  };

  createRenderRoot() { return this; }

  async editEntry(entry) {
    const c = this.chore;
    const result = await askEntry(c, entry);
    if (!result) return;
    if (result.remove) {
      await store.applyAction({ type: 'undoDone', choreId: c.id, choreName: c.name, entryId: entry.id });
      toast(`Removed the ${shortDate(entry.date)} entry`);
    } else if (result.note !== (entry.note || '')) {
      await store.applyAction({ type: 'editDoneNote', choreId: c.id, choreName: c.name, entryId: entry.id, note: result.note });
    }
  }

  render() {
    const c = this.chore;
    const day = today();
    const s = status(c, day);
    const history = historyNewestFirst(c);

    return html`
      <h2 class="md-typescale-headline-small detail-title">${c.name}</h2>
      <div class="detail-meta">
        <span class="due-pill ${s.state} md-typescale-label-large">${s.label}</span>
        <span class="muted md-typescale-body-medium">${cycleLabel(c)} &middot; due ${shortDate(dueDate(c), day)}</span>
      </div>
      ${(c.tags || []).length ? html`<div class="muted md-typescale-body-small tags-line">${c.tags.join(', ')}</div>` : nothing}

      ${c.notes ? html`<div class="card notes md-typescale-body-medium">${c.notes}</div>` : nothing}

      <div class="button-row">
        <md-filled-button @click=${() => act.quickDone(c)}>Done</md-filled-button>
        <md-outlined-button @click=${() => act.doneWithOptions(c)}>Done with options</md-outlined-button>
        <md-outlined-button @click=${() => act.snooze(c)}>Snooze</md-outlined-button>
      </div>

      <h3 class="md-typescale-title-medium section-title">History</h3>
      ${history.length ? html`
        <md-list class="history">
          ${history.map((e) => html`
            <md-list-item type="button" @click=${() => this.editEntry(e)}>
              <div slot="headline">${shortDate(e.date, day)} &middot; ${e.by}</div>
              ${e.note ? html`<div slot="supporting-text">${e.note}</div>` : nothing}
            </md-list-item>`)}
        </md-list>` : html`<p class="muted md-typescale-body-medium">Not done in the app yet. Counting from ${shortDate(c.start, day)}.</p>`}

      <div class="button-row bottom">
        <md-text-button @click=${() => this.nav({ name: 'form', id: c.id })}>Edit</md-text-button>
        <md-text-button class="danger" @click=${async () => { if (await act.remove(c)) window.history.back(); }}>Delete</md-text-button>
      </div>
    `;
  }
}
customElements.define('chore-detail', ChoreDetail);
