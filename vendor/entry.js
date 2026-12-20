// Lit plus every Material Web component, as one file. Material Web is built on Lit,
// so bundling them together means the page loads a single copy of Lit.
// Rebuild: see "Vendored bundle" in AGENTS.md.
export { LitElement, html, css, nothing, svg, render } from 'lit';
export { repeat } from 'lit/directives/repeat.js';
export { classMap } from 'lit/directives/class-map.js';
export { live } from 'lit/directives/live.js';
import '@material/web/all.js';
import '@material/web/labs/segmentedbutton/outlined-segmented-button.js';
import '@material/web/labs/segmentedbuttonset/outlined-segmented-button-set.js';
import { styles as typescaleStyles } from '@material/web/typography/md-typescale-styles.js';
export { typescaleStyles };
