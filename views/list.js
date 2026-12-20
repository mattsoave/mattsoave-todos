// The main screen: every chore sorted by due date, with tag filters.

import { LitElement, html, nothing, repeat } from '../vendor/lit-material.js';
import { sortChores, status, allTags, lastDoneEntry, shortDate, today } from '../logic.js';
import { icons } from '../ui.js';
import * as act from '../chore-actions.js';

class ChoreList extends LitElement {
  static properties = {
    data: { attribute: false },
    nav: { attribute: false },
    selected: { state: true },
  };

  constructor() {
    super();
    this.selected = new Set();
  }

  createRenderRoot() { return this; }

  toggleTag(tag) {
    const next = new Set(this.selected);
    if (next.has(tag)) next.delete(tag); else next.add(tag);
    this.selected = next;
  }

  openMenu(e, chore) {
    e.stopPropagation();
    const menu = this.querySelector('#row-menu');
    menu.anchorElement = e.currentTarget;
    this.menuChore = chore;
    menu.open = true;
  }

  render() {
    const data = this.data;
    const tags = allTags(data);
    // Drop selections for tags that no longer exist
    const selected = [...this.selected].filter((t) => tags.includes(t));
    const chores = sortChores(data.chores).filter((c) => !selected.length || (c.tags || []).some((t) => selected.includes(t)));
    const day = today();

    return html`
      ${tags.length ? html`
        <md-chip-set class="tag-filter">
          ${tags.map((t) => html`<md-filter-chip label=${t} ?selected=${selected.includes(t)} @click=${() => this.toggleTag(t)}></md-filter-chip>`)}
        </md-chip-set>` : nothing}

      ${data.chores.length === 0 ? html`
        <div class="card empty">
          <p class="md-typescale-title-medium">No chores yet</p>
          <p class="md-typescale-body-medium">Add one with the + button.</p>
        </div>` : nothing}

      <div class="rows">
        ${repeat(chores, (c) => c.id, (c) => {
          const s = status(c, day);
          const last = lastDoneEntry(c);
          return html`
            <div class="row ${s.state}" role="button" tabindex="0" @click=${() => this.nav({ name: 'detail', id: c.id })}
              @keydown=${(e) => { if (e.key === 'Enter') this.nav({ name: 'detail', id: c.id }); }}>
              <div class="row-text">
                <div class="row-title md-typescale-title-medium">
                  <span>${c.name}</span>
                  ${c.notes ? html`<span class="has-notes" title="Has notes">${icons.notes}</span>` : nothing}
                </div>
                <div class="due md-typescale-label-large">${s.label}</div>
                <div class="muted md-typescale-body-small">
                  ${last ? `Last done ${shortDate(last.date, day)} by ${last.by}` : `Counting from ${shortDate(c.start, day)}`}
                  ${(c.tags || []).length ? html` &middot; ${c.tags.join(', ')}` : nothing}
                </div>
              </div>
              <md-filled-tonal-button class="done-btn" @click=${(e) => { e.stopPropagation(); act.quickDone(c); }}>Done</md-filled-tonal-button>
              <md-icon-button aria-label="More for ${c.name}" @click=${(e) => this.openMenu(e, c)}>${icons.more}</md-icon-button>
            </div>`;
        })}
      </div>

      <md-menu id="row-menu" positioning="popover">
        <md-menu-item @click=${() => act.doneWithOptions(this.menuChore)}><div slot="headline">Done with options</div></md-menu-item>
        <md-menu-item @click=${() => act.snooze(this.menuChore)}><div slot="headline">Snooze</div></md-menu-item>
      </md-menu>

      <md-fab class="fab" aria-label="Add chore" @click=${() => this.nav({ name: 'form' })}><span slot="icon">${icons.add}</span></md-fab>
    `;
  }
}
customElements.define('chore-list', ChoreList);
