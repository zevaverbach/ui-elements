// <ui-mic> — a small mic button that dictates into a text field through the page's <ui-dictation> card.
// Drop one next to a field and it works: it finds the field, finds (or creates) the card, and inserts the
// words at the caret.
//
// Usage:
//   <script type="module" src="https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components/ui-mic.js"></script>
//   <textarea id="note"></textarea> <ui-mic for="note"></ui-mic>
//   <form><input name="title"> <ui-mic></ui-mic></form>                 (no `for`: the form's first text field)
//   <ui-dictation id="dict"></ui-dictation> <ui-mic for="note" dictation="dict"></ui-mic>
// ui-mic.js also loads ui-dictation.js. The speech engine is the card's (see ui-dictation.js); to set it
// for a card that ui-mic creates, call setDictationEngine(fn) from _shared/speech.js.
//
// Attributes:
//   for         id of the field to dictate into (looked up in the mic's own root, then the document).
//               Without it: the first text field (<textarea>, or <input> of type text/search/url/tel/email)
//               in the closest <form>; failing that, the first one in the mic's parent element. With no
//               field at all the card still opens and the text only goes out in the events.
//   dictation   id of the <ui-dictation> to use. Without it: the first <ui-dictation> in the document; if
//               there is none, the first click creates one (with `no-timeout`) and appends it to <body>.
//
// Properties:
//   field   Element|null (read-only)   the field the mic dictates into, resolved now
//
// Slots: none.
//
// Events: none of its own. Its <ui-dictation> fires ui-dictation-start, ui-transcript and ui-dictation-end
// (they bubble and are composed; see ui-dictation.js).
//
// Behavior: a click calls dictation.start(field); a click while that card is listening finishes it (toggle).
// The button keeps the field's focus and caret (mousedown does not take focus), so the words land where the
// caret was. While its card is listening for its field the button shows aria-pressed="true" and pulses.
// The mic is hidden when nothing could work: no engine, no Web Speech and no getUserMedia. All state lives
// in the shadow root and the page's events, so it survives being re-rendered or morphed (Datastar,
// Idiomorph): a new instance picks up a session that is already running.
//
// Accessibility: a native <button> with aria-label "Dictate", a visible :focus-visible outline, aria-pressed
// while listening, and a 44px hit area on touch screens.
//
// CSS custom properties (all optional; fall back to the shared --ui-* tokens in tokens.css):
//   --ui-mic-size        button size (default 2.25rem; at least 44px under pointer: coarse)
//   --ui-mic-bg          background (default --ui-color-surface)
//   --ui-mic-color       icon color (default --ui-color-muted)
//   --ui-mic-active-bg   background while listening (default --ui-color-accent)
// Parts: button

import { define } from './_shared/util.js';
import { sheet } from './_shared/base.js';
import { getDictationEngine, webSpeechAvailable, isTextField, micSvg } from './_shared/speech.js';
import './ui-dictation.js';

const styles = sheet(`
:host { display: inline-flex; vertical-align: middle; }
:host(:state(unsupported)) { display: none; }
button {
  --_size: var(--ui-mic-size, 2.25rem);
  display: inline-grid; place-items: center; flex: none; width: var(--_size); height: var(--_size); padding: 0;
  border: 1px solid var(--_border); border-radius: 50%;
  background: var(--ui-mic-bg, var(--_surface)); color: var(--ui-mic-color, var(--_muted));
  transition: background .15s, color .15s, border-color .15s;
}
button:hover { color: var(--_text); border-color: var(--_muted); }
button[aria-pressed="true"] {
  background: var(--ui-mic-active-bg, var(--_accent)); color: var(--_on-accent); border-color: transparent;
  animation: ui-mic-pulse 1.6s ease-out infinite;
}
@keyframes ui-mic-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--ui-mic-active-bg, var(--_accent)) 55%, transparent); }
  100% { box-shadow: 0 0 0 10px transparent; }
}
svg { width: 55%; height: 55%; }
@media (pointer: coarse) { button { min-width: 44px; min-height: 44px; } }
@media (prefers-reduced-motion: reduce) { button[aria-pressed="true"] { animation: none; } }
`);

const FIELDS = 'textarea, input';
const firstField = (scope) => (scope ? [...scope.querySelectorAll(FIELDS)].find(isTextField) || null : null);

class UiMic extends HTMLElement {
  static observedAttributes = ['for', 'dictation'];

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [styles];
    root.innerHTML = `<button type="button" part="button" aria-label="Dictate" title="Dictate" aria-pressed="false">${micSvg}</button>`;
    this._btn = root.querySelector('button');
    try { this._internals = this.attachInternals(); } catch { this._internals = null; }
    this._btn.addEventListener('mousedown', (e) => e.preventDefault());   // keep the field's focus and caret
    this._btn.addEventListener('click', () => this._click());
    this._sync = this._sync.bind(this);
  }

  connectedCallback() {
    document.addEventListener('ui-dictation-start', this._sync);
    document.addEventListener('ui-dictation-end', this._sync);
    this._sync();
  }

  disconnectedCallback() {
    document.removeEventListener('ui-dictation-start', this._sync);
    document.removeEventListener('ui-dictation-end', this._sync);
  }

  attributeChangedCallback() { if (this.isConnected) this._sync(); }

  get field() {
    const id = this.getAttribute('for');
    if (id) {
      const root = this.getRootNode();
      return root.getElementById?.(id) || document.getElementById(id);
    }
    return firstField(this.closest('form')) || firstField(this.parentElement);
  }

  _dictation(create = false) {
    const id = this.getAttribute('dictation');
    let d = id ? this.getRootNode().getElementById?.(id) || document.getElementById(id) : document.querySelector('ui-dictation');
    if (!d && create && !id) {
      d = document.createElement('ui-dictation');
      d.setAttribute('no-timeout', '');
      document.body.append(d);
    }
    return d?.localName === 'ui-dictation' ? d : null;
  }

  _click() {
    const d = this._dictation(true);
    if (!d) { console.warn(`[ui-mic] no <ui-dictation id="${this.getAttribute('dictation')}">`); return; }
    d.start(this.field);   // synchronous from the click: ui-dictation opens the mic before its first await
  }

  _state(name, on) {
    try { if (on) this._internals?.states?.add(name); else this._internals?.states?.delete(name); } catch { /* no custom states */ }
  }

  _sync() {
    const d = this._dictation();
    const supported = !!(d?.engine || getDictationEngine() || webSpeechAvailable() || navigator.mediaDevices?.getUserMedia);
    this._btn.hidden = !supported;
    this._state('unsupported', !supported);
    const pressed = !!d?.listening && d.target === this.field;
    this._btn.setAttribute('aria-pressed', String(pressed));
    this._btn.title = pressed ? 'Stop dictation' : 'Dictate';
    this._state('listening', pressed);
  }
}

define('ui-mic', UiMic);
