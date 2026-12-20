// First-run setup and Settings: this phone's name and the GitHub token for the data repo.

import { LitElement, html, nothing } from '../vendor/lit-material.js';
import { readFile, REPO } from '../github.js';
import * as store from '../store.js';
import { toast } from '../ui.js';

class SetupScreen extends LitElement {
  static properties = {
    settings: { attribute: false },
    nav: { attribute: false },
    busy: { state: true },
    error: { state: true },
  };

  createRenderRoot() { return this; }

  async save() {
    const name = this.querySelector('[name="name"]').value.trim();
    const typed = this.querySelector('[name="token"]').value.trim();
    const token = typed || this.settings?.token;
    if (!name) { this.error = 'Enter a name, so the history shows who did what.'; return; }
    if (!token) { this.error = 'Paste the token for the data repo.'; return; }

    this.busy = true;
    this.error = '';
    try {
      await readFile({ token }); // checks the token can reach the data repo
    } catch (err) {
      this.busy = false;
      this.error = err.message;
      return;
    }
    const first = !this.settings?.token;
    await store.saveSettings({ name, token });
    this.busy = false;
    store.sync();
    toast(first ? 'Connected' : 'Settings saved');
    if (first) this.nav({ name: 'list' }, { replace: true }); else history.back();
  }

  render() {
    const s = this.settings;
    return html`
      <h2 class="md-typescale-headline-small">${s?.token ? 'Settings' : 'Set up this phone'}</h2>
      <div class="form">
        <p class="md-typescale-body-medium muted">
          Chores are saved in the private repo ${REPO.owner}/${REPO.repo} on GitHub, so both phones see the same list.
        </p>
        <md-outlined-text-field name="name" label="Your name" value=${s?.name || ''}
          supporting-text="Shown in the history next to what you did"></md-outlined-text-field>
        <md-outlined-text-field name="token" type="password" label=${s?.token ? 'New token (leave empty to keep the current one)' : 'GitHub token'}
          supporting-text="A fine-grained token with Contents read and write on the data repo" autocomplete="off"></md-outlined-text-field>
        ${this.error ? html`<p class="error md-typescale-body-medium">${this.error}</p>` : nothing}
        <div class="button-row end">
          ${s?.token ? html`<md-text-button @click=${() => history.back()}>Cancel</md-text-button>` : nothing}
          <md-filled-button ?disabled=${this.busy} @click=${() => this.save()}>${this.busy ? 'Checking...' : 'Save'}</md-filled-button>
        </div>
      </div>
    `;
  }
}
customElements.define('setup-screen', SetupScreen);
