// <ui-dictation> — the speech-to-text "listening card": a modal with a big pulsing mic orb that follows the
// input level, the words so far, silence auto-stop and a draggable card. It inserts the final text into a
// text field at the caret. One per page; <ui-mic> buttons open it (and create one if the page has none).
//
// Usage:
//   <script type="module" src="https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components/ui-dictation.js"></script>
//   <ui-dictation id="dict" no-timeout></ui-dictation>
//   <textarea id="note"></textarea>
//   <button onclick="dict.start(note)">Dictate</button>            (or use <ui-mic for="note">)
//   const text = await dict.start();                               // no target: just get the text
//
// The speech engine is injected; the component itself makes no network calls. Without one it uses the
// browser's Web Speech API (SpeechRecognition). To use Zev's live Deepgram client instead:
//   import { startLiveDictation } from './live-dictation.js';
//   dict.engine = (o) => startLiveDictation({ tokenUrl: '/api/dictate-token', ...o });
// (that client accepts {tokenUrl, onInterim, stream} and returns {stop, cancel, stream}). For every
// <ui-dictation> on the page at once, including one a <ui-mic> creates, call setDictationEngine(fn) from
// _shared/speech.js instead.
//
// Attributes:
//   no-timeout    boolean   the initial state of the "Don't time out" checkbox when nothing is stored yet
//                           (the checkbox is then remembered in localStorage). A <ui-mic> creates its
//                           <ui-dictation> with it, so auto-stop is off by default there.
//   hang-ms       number, default 1600     auto-stop this long after the speech stops
//   max-ms        number, default 120000   auto-stop (keeping the text) after this long in any case
//                 (with nothing heard at all, it gives up after 9 s and inserts nothing)
//   storage-key   string, default "ui-dictation"   localStorage prefix: "<key>.noTimeout" ("1"/"0") and
//                           "<key>.pos" ({left, top} of a dragged card)
//   lang          BCP-47 tag for the engine, default: document language, then the browser's
//   listening     boolean, reflected, read-only in spirit: present while the microphone is open
//
// Properties:
//   engine     function|null   async ({stream, onInterim, onError, lang}) => ({stop(): Promise<string>,
//                              cancel(): void, stream?}). `stream` is the microphone stream the card opened
//                              (null where getUserMedia is missing), `onInterim(text)` takes the raw words
//                              so far, `onError(err)` ends the session with an error. Null: the page-wide
//                              engine (setDictationEngine), else Web Speech
//   listening  boolean (read-only)   the microphone is open (starting or listening, not finishing)
//   target     Element|null (read-only)   the field of the current session
//
// Methods:
//   start(target?) -> Promise<string|null>   open the card and listen. Resolves with the final text ("" if
//                  nothing was said), or null if cancelled or failed. A <textarea> or text-like <input>
//                  target gets the text inserted at the caret it had when start() was called (or at the
//                  end when it was not focused), with a space either side where needed; it then gets a
//                  bubbling `input` event and the focus. Calling start() during a session finishes it
//                  (toggle) and returns that session's promise. Call it straight from the click handler:
//                  getUserMedia runs before the first await, or iOS forgets the tap and refuses the mic.
//   stop()         finish now and keep the text (same as tapping the orb or outside the card)
//   cancel()       stop and keep nothing (same as Esc or the Cancel button); also closes an error
//
// Slots: none.
//
// Events (all bubble and are composed; detail shapes):
//   ui-dictation-start  {target: Element|null}                      the card opened
//   ui-transcript       {text: string, final: false}                the words so far (each interim update)
//                       {text: string, final: true}                 the final text, when kept and not empty
//   ui-dictation-end    {text: string|null, cancelled: boolean, error?: string, message?: string}
//                       error is "not-allowed" (mic permission denied), "audio-capture" (no or busy mic),
//                       "unsupported" (no engine and no Web Speech) or "engine" (the engine failed)
//
// Keyboard: the orb is focused when the card opens; Enter/Space on it finishes. Esc cancels from anywhere
// (capture phase, so the page's own Esc handlers do not also run). The grip takes focus and moves the
// card with the arrow keys (Shift for bigger steps). Errors are shown in the card (role="alert"), not
// in an alert(); Esc, the Close button or tapping outside dismisses them.
//
// Behavior: the card is centered (bottom-anchored on narrow screens, clear of the safe area), animates in
// and out (not under prefers-reduced-motion), and keeps a dragged position, clamped to the viewport. Silence
// detection uses the input level with an adaptive noise floor (longer calibration on Bluetooth headsets)
// and the arrival of words; the "Don't time out" checkbox turns auto-stop off.
//
// CSS custom properties (all optional; fall back to the shared --ui-* tokens in tokens.css):
//   --ui-dictation-width      card width (default 440px)
//   --ui-dictation-bg         card background (default --ui-color-surface)
//   --ui-dictation-accent     orb, rings and state line (default --ui-color-accent)
//   --ui-dictation-radius     card corner radius (default 2.5 x --ui-radius)
//   --ui-dictation-scrim      backdrop color
//   --ui-dictation-orb-size   orb diameter (default 112px)
//   --ui-dictation-z          z-index (default 1000)
// Parts: scrim, card, grip, orb, state, text, error, option, cancel, hint

import { emit, define } from './_shared/util.js';
import { sheet } from './_shared/base.js';
import { getDictationEngine, webSpeechAvailable, webSpeechEngine, isTextField, micSvg } from './_shared/speech.js';

const styles = sheet(`
:host { display: contents; }
.scrim {
  position: fixed; inset: 0; z-index: var(--ui-dictation-z, 1000);
  display: flex; align-items: center; justify-content: center; padding: 16px;
  background: transparent; visibility: hidden; pointer-events: none;
  transition: background .22s ease, visibility 0s linear .22s;
}
.scrim.on {
  background: var(--ui-dictation-scrim, light-dark(rgb(15 17 23 / .32), rgb(0 0 0 / .62)));
  visibility: visible; pointer-events: auto; transition: background .18s ease, visibility 0s;
}
.card {
  --_acc: var(--ui-dictation-accent, var(--_accent));
  position: relative; width: min(var(--ui-dictation-width, 440px), 100%); padding: 30px 22px 18px; text-align: center;
  background: var(--ui-dictation-bg, var(--_surface)); color: var(--_text);
  border: 1px solid var(--_border); border-radius: var(--ui-dictation-radius, calc(var(--_radius) * 2.5));
  box-shadow: 0 20px 60px rgb(0 0 0 / .32);
  max-height: calc(100vh - 16px); max-height: calc(100dvh - 16px); overflow-y: auto; overscroll-behavior: contain;
  opacity: 0; transform: translateY(14px) scale(.94); transition: opacity .2s ease, transform .22s ease;
}
.on .card { opacity: 1; transform: none; transition: opacity .18s ease, transform .26s cubic-bezier(.2, .9, .3, 1.2); }
.card.placed { position: fixed; margin: 0; width: min(var(--ui-dictation-width, 440px), calc(100vw - 16px)); }
.card.dragging { transition: none; user-select: none; }
.grip {
  position: absolute; inset: 0 0 auto; height: 26px; display: grid; place-items: center;
  cursor: grab; touch-action: none; border-radius: var(--ui-dictation-radius, calc(var(--_radius) * 2.5)) var(--ui-dictation-radius, calc(var(--_radius) * 2.5)) 0 0;
}
.grip span { width: 42px; height: 5px; border-radius: 4px; background: var(--_border); }
.grip:hover span, .grip:focus-visible span { background: var(--_muted); }
.grip:focus-visible { outline: 2px solid var(--_accent); outline-offset: -2px; }
.dragging .grip { cursor: grabbing; }
.orb {
  position: relative; display: block; width: var(--ui-dictation-orb-size, 112px); height: var(--ui-dictation-orb-size, 112px);
  margin: 4px auto 14px; padding: 0; border: 0; border-radius: 50%; background: none;
}
.orb .core {
  position: absolute; inset: 12.5%; display: grid; place-items: center; border-radius: 50%;
  background: var(--_acc); color: var(--_on-accent); transform: scale(var(--lvl, 1)); transition: transform .08s;
  box-shadow: 0 6px 20px color-mix(in srgb, var(--_acc) 45%, transparent);
}
.orb svg { width: 40%; height: 40%; }
.orb .ring { position: absolute; inset: 0; border: 3px solid var(--_acc); border-radius: 50%; opacity: 0; animation: ui-dictation-pulse 1.6s ease-out infinite; }
.orb .r2 { animation-delay: .8s; }
@keyframes ui-dictation-pulse { 0% { transform: scale(.7); opacity: .8; } 100% { transform: scale(1.35); opacity: 0; } }
.card[data-phase="starting"] .ring, .card[data-phase="finishing"] .ring { animation: none; opacity: .25; }
.card[data-phase="finishing"] .core { opacity: .7; }
.state { min-height: 1.2em; margin-bottom: 8px; color: var(--_acc); font-size: .78rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
.text {
  min-height: 3.2em; max-height: 36vh; overflow: auto; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere;
  font-size: 1.15rem; line-height: 1.45;
}
.text:empty::before { content: "Say something\\2026"; color: var(--_muted); }
.error {
  margin: 4px 0 0; padding: 10px 12px; text-align: left; line-height: 1.4;
  border: 1px solid var(--_danger); border-radius: var(--_radius); background: color-mix(in srgb, var(--_danger) 12%, transparent);
}
.card[data-phase="error"] .orb, .card[data-phase="error"] .text, .card[data-phase="error"] .opt, .card[data-phase="error"] .hint { display: none; }
.card[data-phase="error"] { padding-top: 34px; }
.card[data-phase="error"] .state { color: var(--_danger); }
.opt {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; padding: 9px 11px;
  border: 1px solid var(--_border); border-radius: var(--_radius); background: var(--_surface-2);
  text-align: left; font-size: .85rem; cursor: pointer;
}
.opt small { display: block; color: var(--_muted); font-size: .75rem; }
.opt input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--_acc); }
.keys { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px; color: var(--_muted); font-size: .78rem; text-align: right; }
.cancel {
  padding: 6px 10px; white-space: nowrap; font-size: .82rem;
  border: 1px solid var(--_border); border-radius: calc(var(--_radius) - 2px); background: var(--_surface-2);
}
.cancel:hover { border-color: var(--_muted); }
kbd { font: inherit; font-size: .9em; padding: 0 4px; border: 1px solid currentColor; border-radius: 4px; opacity: .75; }
@media (max-width: 600px) {
  .scrim { align-items: flex-end; padding: 10px; padding-bottom: calc(10px + env(safe-area-inset-bottom)); }
}
@media (pointer: coarse) { .cancel kbd { display: none; } }
@media (prefers-reduced-motion: reduce) {
  .scrim, .card, .on .card, .orb .core { transition: none !important; }
  .card, .on .card { transform: none; }
  .orb .ring { animation: none; opacity: .4; }
}
`);

const CALIBRATE_MS = 250, CALIBRATE_BT_MS = 650, MARGIN_DB = 10, MIN_SPEECH_DB = -54, NO_SPEECH_MS = 9000, EDGE = 8;
const BLUETOOTH = /bluetooth|airpods|hands-free|headset|buds|beats|bose|sony|jabra|sennheiser|bluez/i;
const MESSAGES = {
  'not-allowed': "Couldn't use the microphone: permission was denied. Allow it for this site in the browser settings, then try again.",
  'audio-capture': "Couldn't use the microphone. Check that one is connected and not in use by another app.",
  unsupported: "Speech-to-text isn't available in this browser.",
  engine: 'Dictation failed.',
};
const STATES = { starting: 'Starting…', listening: 'Listening…', finishing: 'Finishing…', error: 'Microphone unavailable' };
const num = (v, d) => (v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
const micError = (err) => (err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'not-allowed' : 'audio-capture');
const deepActive = () => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };
const isFocused = (el) => { try { return el.matches(':focus'); } catch { return false; } };

class UiDictation extends HTMLElement {
  constructor() {
    super();
    this._engine = null;
    this._run = null;     // the current session: {target, pos, phase, heard, rec, stream, ...}
    this._drag = null;
    const root = this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [styles];
    root.innerHTML = `
      <div class="scrim" part="scrim">
        <div class="card" part="card" role="dialog" aria-modal="true" aria-label="Dictation" data-phase="idle">
          <div class="grip" part="grip" tabindex="0" role="button" title="Drag to move" aria-label="Move the dictation card (arrow keys)"><span></span></div>
          <button type="button" class="orb" part="orb" title="Stop and insert" aria-label="Stop and insert"><span class="ring"></span><span class="ring r2"></span><span class="core">${micSvg}</span></button>
          <div class="state" part="state" role="status"></div>
          <div class="text" part="text"></div>
          <div class="error" part="error" role="alert" hidden></div>
          <label class="opt" part="option"><span>Don’t time out<small>Keep listening until you stop or cancel</small></span><input type="checkbox"></label>
          <div class="keys"><button type="button" class="cancel" part="cancel"><span class="cancel-label">Cancel</span> <kbd>Esc</kbd></button><span class="hint" part="hint"></span></div>
        </div>
      </div>`;
    const q = (s) => root.querySelector(s);
    this._scrim = q('.scrim');
    this._card = q('.card');
    this._grip = q('.grip');
    this._orb = q('.orb');
    this._state = q('.state');
    this._text = q('.text');
    this._error = q('.error');
    this._check = q('.opt input');
    this._cancelLabel = q('.cancel-label');
    this._hint = q('.hint');

    this._orb.addEventListener('click', () => this.stop());
    q('.cancel').addEventListener('click', () => this.cancel());
    this._check.addEventListener('change', () => {
      this._store('noTimeout', this._check.checked ? '1' : '0');
      this._syncHint();
      const run = this._run;
      if (run) run.quietSince = run.anchor = performance.now();   // switching auto-stop back on must not stop at once
    });
    // The scrim is the click-outside target; a drag released out here never starts a pointerdown on it.
    // Tapping out is how people put the card away when they are done talking, so it keeps what was said
    // (an error card just closes); Esc and Cancel are the ways to throw the words away.
    this._scrim.addEventListener('pointerdown', (e) => { if (e.composedPath()[0] === this._scrim && !this._drag) this.stop(); });
    this._grip.addEventListener('pointerdown', (e) => this._dragStart(e));
    this._grip.addEventListener('pointermove', (e) => { if (this._drag?.id === e.pointerId) this._place({ left: e.clientX - this._drag.dx, top: e.clientY - this._drag.dy }); });
    this._grip.addEventListener('pointerup', (e) => this._dragEnd(e));
    this._grip.addEventListener('pointercancel', (e) => this._dragEnd(e));
    this._grip.addEventListener('keydown', (e) => this._gripKey(e));

    this._onKey = (e) => {
      if (!this._run || (e.key !== 'Escape' && e.code !== 'Escape')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.cancel();   // keyup too: the fallback for when something swallowed the keydown
    };
    this._onResize = () => { if (this._run && !this._drag) this._place(this._savedPos()); };
    this._ro = typeof ResizeObserver === 'function' ? new ResizeObserver(this._onResize) : null;   // the transcript grows the card
  }

  disconnectedCallback() {
    // Moved within the same task (re-parented, morphed): keep going. Really removed: release the mic.
    queueMicrotask(() => { if (!this.isConnected && this._run) this.cancel(); });
  }

  get engine() { return this._engine; }
  set engine(fn) { this._engine = typeof fn === 'function' ? fn : null; }
  get listening() { const p = this._run?.phase; return p === 'starting' || p === 'listening'; }
  get target() { return this._run?.target ?? null; }

  start(target = null) {
    const active = this._run;
    if (active && active.phase !== 'error') { this.stop(); return active.promise; }
    if (active) this._close();
    const field = isTextField(target) ? target : null;
    let pos = 0;
    if (field) { try { pos = isFocused(field) ? field.selectionEnd ?? field.value.length : field.value.length; } catch { pos = field.value.length; } }
    const run = { target: target || null, field, pos, phase: 'starting', heard: '', spoke: false, rec: null, stream: null, ctx: null, raf: 0 };
    run.promise = new Promise((resolve) => { run.resolve = resolve; });
    run.returnFocus = deepActive();
    this._run = run;
    const engine = this._engine || getDictationEngine() || (webSpeechAvailable() ? webSpeechEngine() : null);
    // Before anything async: getUserMedia must run inside the tap, or iOS Safari rejects it without a prompt.
    let mic = null;
    if (engine && navigator.mediaDevices?.getUserMedia) {
      try { mic = navigator.mediaDevices.getUserMedia({ audio: true }); } catch (err) { mic = Promise.reject(err); }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) { run.ctx = new AC(); if (run.ctx.state === 'suspended') run.ctx.resume().catch(() => {}); }
      } catch { run.ctx = null; }
    }
    this._open(run);
    emit(this, 'ui-dictation-start', { target: run.target });
    if (!engine) this._fail(run, 'unsupported');
    else this._begin(run, engine, mic);
    return run.promise;
  }

  stop() { this._finish(this._run, true); }
  cancel() { this._finish(this._run, false); }

  // ---- session ------------------------------------------------------------------------------

  async _begin(run, engine, mic) {
    let stream = null;
    try { if (mic) stream = await mic; } catch (err) { return this._fail(run, micError(err), err); }
    run.stream = stream;
    if (this._run !== run) return this._release(run);
    let rec;
    try {
      rec = await engine({
        stream,
        lang: this.getAttribute('lang') || document.documentElement.lang || navigator.language || 'en-US',
        onInterim: (t) => this._interim(run, t),
        onError: (err) => this._engineError(run, err),
      });
      if (!rec || typeof rec.stop !== 'function') throw new Error('The dictation engine returned no session');
    } catch (err) {
      return this._fail(run, err?.name === 'NotAllowedError' ? 'not-allowed' : 'engine', err);
    }
    run.rec = rec;
    if (this._run !== run) { try { rec.cancel?.(); } catch { /* gone */ } return this._release(run); }
    run.phase = 'listening';
    this._render(run);
    this._watch(run, rec.stream || stream);
  }

  _interim(run, t) {
    if (this._run !== run || run.phase === 'error') return;
    const text = String(t ?? '');
    this._text.textContent = text;
    this._text.scrollTop = this._text.scrollHeight;
    if (text.trim() && text !== run.heard) {
      run.heard = text;
      run.spoke = true;
      run.quietSince = performance.now();
    }
    emit(this, 'ui-transcript', { text, final: false });
  }

  _engineError(run, err) {
    if (this._run !== run || run.phase !== 'listening') return;
    if (run.heard.trim()) return this._finish(run, true);   // keep what was heard
    try { run.rec?.cancel?.(); } catch { /* gone */ }
    this._fail(run, err?.name === 'NotAllowedError' ? 'not-allowed' : 'engine', err);
  }

  async _finish(run, keep) {
    if (!run || this._run !== run) return;
    if (run.phase === 'error') { this._run = null; this._close(); this._refocus(run, null); return; }
    if (run.phase === 'finishing') {   // Esc while the last words arrive: drop them
      if (!keep) { this._release(run); this._done(run, null, true); }
      return;
    }
    if (run.phase === 'starting') keep = false;   // nothing can have been said yet; _begin cleans up when it lands
    run.phase = 'finishing';
    this._unwatch(run);
    if (!keep) {
      try { run.rec?.cancel?.(); } catch { /* gone */ }
      this._release(run);
      return this._done(run, null, true);
    }
    this._render(run);
    let text = '';
    try {
      // stop() waits for the words still in flight; `heard` keeps growing meanwhile, so read it afterwards.
      text = String((await run.rec.stop()) ?? '').trim() || run.heard.trim();
    } catch (err) {
      text = run.heard.trim();
      if (!text) { this._release(run); return this._fail(run, 'engine', err); }
    }
    this._release(run);
    if (this._run === run) this._done(run, text, false);
  }

  _done(run, text, cancelled) {
    this._run = null;
    this._close();
    if (text) this._insert(run, text);
    else this._refocus(run, run.field);
    if (text) emit(this, 'ui-transcript', { text, final: true });
    emit(this, 'ui-dictation-end', { text: cancelled ? null : text, cancelled });
    run.resolve(cancelled ? null : text);
  }

  _fail(run, code, err) {
    this._release(run);
    if (this._run !== run) return;
    if (err) console.warn('[ui-dictation]', code, err);
    run.phase = 'error';
    this._unwatch(run);
    this._release(run);
    const message = code === 'engine' && err?.message ? `${MESSAGES.engine} ${err.message}` : MESSAGES[code];
    this._error.textContent = message;
    this._render(run);
    emit(this, 'ui-dictation-end', { text: null, cancelled: false, error: code, message });
    run.resolve(null);
    setTimeout(() => { if (this._run === run) this.shadowRoot.querySelector('.cancel').focus({ preventScroll: true }); }, 0);
  }

  _release(run) {
    run.stream?.getTracks?.().forEach((t) => { try { t.stop(); } catch { /* already stopped */ } });
    run.stream = null;
  }

  // Day Stack's insert: at the caret captured at start, a space either side where needed, then `input` and focus.
  _insert(run, text) {
    let el = run.field;
    if (!el) return this._refocus(run, null);
    if (!el.isConnected && el.id) el = document.getElementById(el.id) || el;   // the field was re-rendered meanwhile
    const v = el.value, at = Math.min(run.pos, v.length), before = v.slice(0, at), after = v.slice(at);
    const out = (before && !/\s$/.test(before) ? ' ' : '') + text + (after && !/^\s/.test(after) ? ' ' : '');
    el.value = before + out + after;
    try { el.selectionStart = el.selectionEnd = before.length + out.length; } catch { /* type without selection */ }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus({ preventScroll: true });
  }

  _refocus(run, el) {
    const to = el?.isConnected ? el : run.returnFocus;
    if (to?.isConnected && to !== document.body) to.focus?.({ preventScroll: true });
  }

  // ---- level meter and silence detection (Family Chat's adaptive noise floor) ------------------

  _watch(run, stream) {
    let an = null, buf = null;
    try {
      if (run.ctx && stream) {
        if (run.ctx.state === 'suspended') run.ctx.resume().catch(() => {});
        an = run.ctx.createAnalyser();
        an.fftSize = 1024;
        run.ctx.createMediaStreamSource(stream).connect(an);
        buf = new Float32Array(an.fftSize);
      }
    } catch { an = null; }
    const label = stream?.getAudioTracks?.()[0]?.label || '';
    const calMs = BLUETOOTH.test(label) ? CALIBRATE_BT_MS : CALIBRATE_MS;
    const t0 = performance.now();
    run.quietSince = run.anchor = t0;
    let floor = null, smooth = 0;
    const tick = () => {
      if (this._run !== run || run.phase !== 'listening') return;
      const now = performance.now();
      if (an) {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const x of buf) sum += x * x;
        const rms = Math.sqrt(sum / buf.length);
        smooth = smooth * 0.7 + rms * 0.3;
        if (rms > 1e-7) {
          const db = 20 * Math.log10(rms);
          if (floor === null) floor = Math.min(db, -38);
          else if (now - t0 < calMs) floor = Math.min(floor, db);
          else if (db < floor) floor += (db - floor) * 0.15;
          else if (db < floor + 6) floor += (db - floor) * 0.02;
          if (20 * Math.log10(smooth || 1e-9) > Math.max(floor + MARGIN_DB, MIN_SPEECH_DB)) { run.spoke = true; run.quietSince = now; }
        }
        this._orb.style.setProperty('--lvl', String(1 + Math.min(smooth * 12, 0.45)));
      }
      if (!this._check.checked) {
        const since = now - run.anchor, heard = !!run.heard.trim();
        if (run.spoke && now - run.quietSince > num(this.getAttribute('hang-ms'), 1600)) return void this._finish(run, true);
        if (!run.spoke && since > NO_SPEECH_MS) return void this._finish(run, heard);
        if (since > num(this.getAttribute('max-ms'), 120000)) return void this._finish(run, true);
      }
      run.raf = requestAnimationFrame(tick);
    };
    run.raf = requestAnimationFrame(tick);
  }

  _unwatch(run) {
    cancelAnimationFrame(run.raf);
    try { run.ctx?.close(); } catch { /* closed */ }
    run.ctx = null;
    this._orb.style.removeProperty('--lvl');
  }

  // ---- card ---------------------------------------------------------------------------------

  _open(run) {
    const stored = this._load('noTimeout');
    this._check.checked = stored === null ? this.hasAttribute('no-timeout') : stored === '1';
    this._syncHint();
    this._text.textContent = '';
    this._error.textContent = '';
    const insert = !!run.field;
    this._orb.title = insert ? 'Stop and insert' : 'Stop';
    this._orb.setAttribute('aria-label', this._orb.title);
    this._render(run);
    this._scrim.classList.add('on');
    this._place(this._savedPos());
    addEventListener('keydown', this._onKey, true);
    addEventListener('keyup', this._onKey, true);
    addEventListener('resize', this._onResize);
    this._ro?.observe(this._card);
    setTimeout(() => { if (this._run === run && run.phase !== 'error') this._orb.focus({ preventScroll: true }); }, 0);
  }

  _close() {
    this._scrim.classList.remove('on');
    this._card.dataset.phase = 'idle';
    this.toggleAttribute('listening', false);
    removeEventListener('keydown', this._onKey, true);
    removeEventListener('keyup', this._onKey, true);
    removeEventListener('resize', this._onResize);
    this._ro?.disconnect();
    this._drag = null;
    this._card.classList.remove('dragging');
  }

  _render(run) {
    this._card.dataset.phase = run.phase;
    this._state.textContent = STATES[run.phase] || '';
    this._error.hidden = run.phase !== 'error';
    this._cancelLabel.textContent = run.phase === 'error' ? 'Close' : 'Cancel';
    this.toggleAttribute('listening', this.listening);
  }

  _syncHint() {
    this._hint.textContent = this._check.checked ? 'keeps listening until you stop or cancel' : 'stops on its own when you pause';
  }

  // ---- position: dragged by the grip, kept per device, clamped so the card is always fully on screen ----

  _key(name) { return `${this.getAttribute('storage-key') || 'ui-dictation'}.${name}`; }
  _load(name) { try { return localStorage.getItem(this._key(name)); } catch { return null; } }
  _store(name, v) { try { localStorage.setItem(this._key(name), v); } catch { /* private mode */ } }

  _savedPos() {
    try {
      const p = JSON.parse(this._load('pos') || 'null');
      if (p && Number.isFinite(p.left) && Number.isFinite(p.top)) return p;
    } catch { /* bad value */ }
    return null;
  }

  _place(p) {
    const card = this._card;
    if (!p) { card.classList.remove('placed'); card.style.left = card.style.top = ''; return null; }
    card.classList.add('placed');
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const left = Math.round(Math.max(EDGE, Math.min(p.left, vw - card.offsetWidth - EDGE)));
    const top = Math.round(Math.max(EDGE, Math.min(p.top, vh - card.offsetHeight - EDGE)));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    return { left, top };
  }

  _dragStart(e) {
    if (e.button !== 0 || !this._run) return;
    e.preventDefault();
    const r = this._card.getBoundingClientRect();
    this._drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    try { this._grip.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    this._card.classList.add('dragging');
    this._place({ left: r.left, top: r.top });
  }

  _dragEnd(e) {
    if (this._drag?.id !== e.pointerId) return;
    this._drag = null;
    this._card.classList.remove('dragging');
    const p = this._place({ left: parseFloat(this._card.style.left), top: parseFloat(this._card.style.top) });
    if (p) this._store('pos', JSON.stringify(p));
  }

  _gripKey(e) {
    const step = e.shiftKey ? 64 : 16;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d || !this._run) return;
    e.preventDefault();
    const r = this._card.getBoundingClientRect();
    const p = this._place({ left: r.left + d[0], top: r.top + d[1] });
    if (p) this._store('pos', JSON.stringify(p));
  }
}

define('ui-dictation', UiDictation);
