// App shell: top bar, sync status, and switching between screens. The phone's back button
// works because each screen change is a browser history entry.

import { LitElement, html, nothing, typescaleStyles } from './vendor/lit-material.js';
import * as store from './store.js';
import { icons, timeAgo, toast } from './ui.js';
import './views/list.js';
import './views/detail.js';
import './views/form.js';
import './views/setup.js';

export const VERSION = 1;

// Material's md-typescale-* classes, for text in the page itself
document.adoptedStyleSheets = [...document.adoptedStyleSheets, typescaleStyles.styleSheet];

class TodosApp extends LitElement {
  static properties = {
    state: { state: true },
    route: { state: true },
  };

  constructor() {
    super();
    this.state = null;
    this.route = history.state?.name ? history.state : { name: 'list' };
    history.replaceState(this.route, '');
    this.nav = (route, { replace = false } = {}) => {
      if (replace) history.replaceState(route, ''); else history.pushState(route, '');
      this.route = route;
      scrollTo(0, 0);
    };
  }

  createRenderRoot() { return this; }

  connectedCallback() {
    super.connectedCallback();
    addEventListener('popstate', (e) => { this.route = e.state?.name ? e.state : { name: 'list' }; });
    store.subscribe((s) => { this.state = s; });
    store.onNote((n) => toast(n));
    store.load();
    // Keep "synced 3 min ago" current
    setInterval(() => this.requestUpdate(), 30_000);
  }

  syncLabel(sync) {
    const waiting = sync.pending ? `${sync.pending} change${sync.pending === 1 ? '' : 's'} waiting to send` : '';
    const last = sync.syncedAt ? `last synced ${timeAgo(sync.syncedAt)}` : 'not synced yet';
    if (!sync.online) return ['Offline', last, waiting].filter(Boolean).join(', ');
    if (sync.syncing) return 'Syncing...';
    if (sync.error && sync.error.kind !== 'network') return `Couldn't sync: ${sync.error.message}`;
    if (sync.error) return ['No connection to GitHub', last, waiting].filter(Boolean).join(', ');
    if (waiting) return waiting;
    return `Synced ${timeAgo(sync.syncedAt)}`;
  }

  screen() {
    const { data, settings } = this.state;
    const r = this.route;
    if (!settings?.token || r.name === 'settings') return html`<setup-screen .settings=${settings} .nav=${this.nav}></setup-screen>`;
    if (r.name === 'detail' || (r.name === 'form' && r.id)) {
      const chore = data.chores.find((c) => c.id === r.id);
      if (!chore) {
        // Deleted, maybe on the other phone
        queueMicrotask(() => this.nav({ name: 'list' }, { replace: true }));
        return nothing;
      }
      return r.name === 'detail'
        ? html`<chore-detail .chore=${chore} .nav=${this.nav}></chore-detail>`
        : html`<chore-form .chore=${chore} .data=${data} .nav=${this.nav}></chore-form>`;
    }
    if (r.name === 'form') return html`<chore-form .chore=${null} .data=${data} .nav=${this.nav}></chore-form>`;
    return html`<chore-list .data=${data} .nav=${this.nav}></chore-list>`;
  }

  render() {
    if (!this.state) return nothing;
    const { sync, settings } = this.state;
    const onList = this.route.name === 'list' || !settings?.token;
    return html`
      <div class="top">
        ${onList ? nothing : html`<md-icon-button aria-label="Back" @click=${() => history.back()}>${icons.back}</md-icon-button>`}
        <h1 class="md-typescale-headline-medium">Chores</h1>
        <span class="meta md-typescale-body-small">v${VERSION}</span>
        ${settings?.token && this.route.name === 'list' ? html`
          <md-icon-button aria-label="Settings" @click=${() => this.nav({ name: 'settings' })}>${icons.settings}</md-icon-button>` : nothing}
      </div>
      ${settings?.token ? html`
        <md-text-button class="sync-line ${sync.error && sync.error.kind !== 'network' ? 'bad' : ''}"
          @click=${() => store.sync()} title="Sync now">${this.syncLabel(sync)}</md-text-button>` : nothing}
      ${this.screen()}
    `;
  }
}
customElements.define('todos-app', TodosApp);

// Reveal the page once the Material components are ready (see the font guard in index.html)
customElements.whenDefined('md-filled-button').then(() => {
  requestAnimationFrame(() => document.body.classList.add('ready'));
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { type: 'module' });
}
