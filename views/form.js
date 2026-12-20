// Add or edit a chore: name, cycle, tags, notes, and (when adding) when it was last done.

import { LitElement, html, nothing } from '../vendor/lit-material.js';
import { allTags, newId, today } from '../logic.js';
import * as store from '../store.js';
import { toast } from '../ui.js';

class ChoreForm extends LitElement {
  static properties = {
    chore: { attribute: false }, // null when adding
    data: { attribute: false },
    nav: { attribute: false },
    unit: { state: true },
    tags: { state: true },
    tagText: { state: true },
    error: { state: true },
  };

  createRenderRoot() { return this; }

  willUpdate() {
    if (!this.initialized) {
      this.initialized = true;
      this.unit = this.chore?.every.unit || 'week';
      this.tags = [...(this.chore?.tags || [])];
      this.tagText = '';
      this.error = '';
    }
  }

  val(name) {
    return this.querySelector(`[name="${name}"]`).value;
  }

  addTag(text) {
    const tag = text.trim();
    if (!tag) return;
    // Reuse the spelling of a tag already in use, so "bathroom" and "Bathroom" don't become two tags
    const existing = allTags(this.data).find((t) => t.toLowerCase() === tag.toLowerCase());
    const final = existing || tag;
    if (!this.tags.some((t) => t.toLowerCase() === final.toLowerCase())) this.tags = [...this.tags, final];
    this.tagText = '';
    const input = this.querySelector('[name="tag"]');
    if (input) input.value = '';
  }

  async save() {
    const name = this.val('name').trim();
    const count = Number(this.val('count'));
    if (!name) { this.error = 'Give the chore a name.'; return; }
    if (!Number.isInteger(count) || count < 1) { this.error = 'The cycle needs a whole number of 1 or more.'; return; }
    if (this.tagText.trim()) this.addTag(this.tagText);
    const fields = { name, every: { count, unit: this.unit }, tags: this.tags, notes: this.val('notes').trim() };

    if (this.chore) {
      await store.applyAction({ type: 'editChore', choreId: this.chore.id, choreName: name, fields });
      toast(`Saved ${name}`);
    } else {
      const start = this.val('start') || today();
      const chore = { id: newId('c'), ...fields, created: today(), start, dueOverride: null, done: [] };
      await store.applyAction({ type: 'addChore', choreId: chore.id, choreName: name, chore });
      toast(`Added ${name}`);
    }
    history.back();
  }

  render() {
    const c = this.chore;
    const suggestions = allTags(this.data).filter((t) => !this.tags.some((x) => x.toLowerCase() === t.toLowerCase())
      && (!this.tagText || t.toLowerCase().includes(this.tagText.toLowerCase())));

    return html`
      <h2 class="md-typescale-headline-small">${c ? 'Edit chore' : 'Add chore'}</h2>
      <div class="form">
        <md-outlined-text-field name="name" label="Name" value=${c?.name || ''} required></md-outlined-text-field>

        <div class="cycle">
          <span class="md-typescale-body-large">Every</span>
          <md-outlined-text-field name="count" type="number" min="1" step="1" inputmode="numeric" class="count"
            value=${String(c?.every.count || 1)} aria-label="How many"></md-outlined-text-field>
          <md-outlined-segmented-button-set aria-label="Unit"
            @segmented-button-set-selection=${(e) => { this.unit = e.detail.button.dataset.unit; }}>
            ${['day', 'week'].map((u) => html`
              <md-outlined-segmented-button no-checkmark data-unit=${u} label=${u === 'day' ? 'Days' : 'Weeks'}
                ?selected=${this.unit === u}></md-outlined-segmented-button>`)}
          </md-outlined-segmented-button-set>
        </div>

        <div>
          ${this.tags.length ? html`
            <md-chip-set class="chosen-tags">
              ${this.tags.map((t) => html`<md-input-chip label=${t} @remove=${(e) => { e.preventDefault(); this.tags = this.tags.filter((x) => x !== t); }}></md-input-chip>`)}
            </md-chip-set>` : nothing}
          <md-outlined-text-field name="tag" label="Add a tag" .value=${this.tagText}
            @input=${(e) => { this.tagText = e.target.value; }}
            @keydown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); this.addTag(this.tagText); } }}></md-outlined-text-field>
          ${suggestions.length ? html`
            <md-chip-set class="suggest">
              ${suggestions.map((t) => html`<md-suggestion-chip label=${t} @click=${() => this.addTag(t)}></md-suggestion-chip>`)}
            </md-chip-set>` : nothing}
        </div>

        <md-outlined-text-field name="notes" type="textarea" rows="4" label="Notes (optional)" value=${c?.notes || ''}
          supporting-text="How to do it, what to use, anything to remember"></md-outlined-text-field>

        ${c ? nothing : html`
          <md-outlined-text-field name="start" type="date" label="Last done" value=${today()} max=${today()}
            supporting-text="The next due date counts from here"></md-outlined-text-field>`}

        ${this.error ? html`<p class="error md-typescale-body-medium">${this.error}</p>` : nothing}

        <div class="button-row end">
          <md-text-button @click=${() => history.back()}>Cancel</md-text-button>
          <md-filled-button @click=${() => this.save()}>Save</md-filled-button>
        </div>
      </div>
    `;
  }
}
customElements.define('chore-form', ChoreForm);
