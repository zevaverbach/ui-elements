// Speech-to-text wrapper. Not a component.
//
// Two paths, same callbacks:
//   native   the browser's SpeechRecognition (webkitSpeechRecognition in Chrome/Safari). No backend, no key.
//   backend  MediaRecorder + a host-supplied transcriber. Used when SpeechRecognition is missing
//            (e.g. Firefox) or when forced with speech="backend". No interim results.
//
// Components never pick a URL or make network calls: the host registers one function with
// setTranscriber() and owns all fetch/auth/URL logic. Feature-detect before showing UI.
//
// Exports:
//   setTranscriber(fn|null)       global backend; fn = async (blob, {mime, lang}) => text
//                                 (the backend must accept both audio/webm;codecs=opus (Chrome)
//                                 and audio/mp4 (iPad Safari))
//   getTranscriber()              the registered function or null
//   speechSource(mode, transcriber)  "native" | "backend" | null: what would run.
//                                 mode "auto" (default): native if available, else backend if a
//                                 transcriber is set; "native": native only; "backend": backend only
//   speechSupported(mode, transcriber)  boolean, speechSource(...) !== null
//   createDictation(options)      -> { start(), stop(), toggle(), listening, busy }
//     options.lang                BCP-47 tag or function returning one, default: document language or the browser's
//     options.speech              "auto" | "native" | "backend", or a function returning one
//     options.transcriber         per-instance override of the global transcriber (or a function returning it)
//     options.onResult(text, isFinal, source)   interim (native only) and final transcript chunks
//     options.onState(listening)        fired when listening/recording starts/stops
//     options.onStatus(status)          "recording" | "transcribing" | "idle" (for live-region announcements)
//     options.onError(code, source)     SpeechRecognition error code, e.g. "not-allowed"; backend adds
//                                       "not-allowed" (getUserMedia denied), "audio-capture",
//                                       "transcribe-failed" (transcriber rejected), "no-speech" (empty text)
//
// Live dictation engines (used by <ui-dictation>): an engine is
//   async ({stream, onInterim, onError?, lang?}) => ({stop(): Promise<string>, cancel(): void, stream?})
// `stream` is the microphone MediaStream the caller already opened (or null), `onInterim(text)` gets
// the words so far, `onError(err)` reports a failure after start. Zev's Deepgram client
// (live-dictation.js: startLiveDictation({tokenUrl, onInterim, stream})) has this shape.
//   setDictationEngine(fn|null)   page-wide engine for every <ui-dictation> that has none of its own
//   getDictationEngine()          the registered engine or null
//   webSpeechAvailable()          true if SpeechRecognition / webkitSpeechRecognition exists
//   webSpeechEngine({lang}?)      an engine built on SpeechRecognition (continuous, interim results);
//                                 restarts itself when the browser ends a session early, and maps a
//                                 denied permission to an error named NotAllowedError
//   isTextField(el)               true for a <textarea> or a text-like <input> (text, search, url, tel, email)
//   micSvg                        the microphone icon (inline SVG string, stroke = currentColor)

const Ctor = () => window.SpeechRecognition || window.webkitSpeechRecognition;

let globalTranscriber = null;

export const setTranscriber = (fn) => { globalTranscriber = typeof fn === 'function' ? fn : null; };
export const getTranscriber = () => globalTranscriber;

const backendAvailable = (t) =>
  !!(t || globalTranscriber) && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder === 'function';

export function speechSource(mode = 'auto', transcriber) {
  const native = !!Ctor();
  if (mode === 'native') return native ? 'native' : null;
  if (mode === 'backend') return backendAvailable(transcriber) ? 'backend' : null;
  if (native) return 'native';
  return backendAvailable(transcriber) ? 'backend' : null;
}

export const speechSupported = (mode, transcriber) => speechSource(mode, transcriber) !== null;

const pickMime = () => {
  for (const m of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']) {
    if (window.MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
};

export function createDictation({ lang, speech, transcriber, onResult, onState, onStatus, onError } = {}) {
  let rec = null;
  let recorder = null;
  let stream = null;
  let listening = false;
  let busy = false;
  let starting = false;
  const val = (v) => (typeof v === 'function' ? v() : v);

  const setListening = (v) => {
    if (listening === v) return;
    listening = v;
    onState?.(v);
  };
  const resolveLang = () => val(lang) || document.documentElement.lang || navigator.language || 'en-US';

  const startNative = () => {
    const SR = Ctor();
    rec = new SR();
    rec.lang = resolveLang();
    rec.interimResults = true;
    rec.continuous = false;
    rec.onstart = () => { setListening(true); onStatus?.('recording'); };
    rec.onend = () => { setListening(false); onStatus?.('idle'); rec = null; };
    rec.onerror = (e) => onError?.(e.error, 'native');
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        onResult?.(r[0].transcript.trim(), r.isFinal, 'native');
      }
    };
    try { rec.start(); } catch (err) { onError?.(String(err), 'native'); }
  };

  const release = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };

  const startBackend = async (fn) => {
    starting = true;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
        onError?.(denied ? 'not-allowed' : 'audio-capture', 'backend');
        return;
      }
      const mime = pickMime();
      const chunks = [];
      try {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch (err) {
        release();
        onError?.('audio-capture', 'backend');
        return;
      }
      const thisLang = resolveLang();
      recorder.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
      recorder.onerror = () => onError?.('audio-capture', 'backend');
      recorder.onstop = async () => {
        const type = recorder?.mimeType || mime || chunks[0]?.type || 'audio/webm';
        recorder = null;
        release();
        setListening(false);
        if (!chunks.length) { onStatus?.('idle'); return; }
        const blob = new Blob(chunks, { type });
        busy = true;
        onStatus?.('transcribing');
        try {
          const text = String((await fn(blob, { mime: type, lang: thisLang })) ?? '').trim();
          if (text) onResult?.(text, true, 'backend');
          else onError?.('no-speech', 'backend');
        } catch {
          onError?.('transcribe-failed', 'backend');
        } finally {
          busy = false;
          onStatus?.('idle');
        }
      };
      recorder.start();
      setListening(true);
      onStatus?.('recording');
    } finally {
      starting = false;
    }
  };

  const start = () => {
    if (listening || busy || starting) return;
    const fn = val(transcriber) || globalTranscriber;
    const source = speechSource(val(speech) || 'auto', fn);
    if (source === 'native') startNative();
    else if (source === 'backend') startBackend(fn);
  };

  const stop = () => {
    try { rec?.stop(); } catch { /* already stopped */ }
    try { if (recorder?.state === 'recording') recorder.stop(); } catch { /* already stopped */ }
  };

  return {
    start,
    stop,
    toggle: () => (listening ? stop() : start()),
    get listening() { return listening; },
    get busy() { return busy; },
  };
}

// ---- live dictation engines ------------------------------------------------------------------

let globalEngine = null;
export const setDictationEngine = (fn) => { globalEngine = typeof fn === 'function' ? fn : null; };
export const getDictationEngine = () => globalEngine;
export const webSpeechAvailable = () => !!Ctor();

export const micSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>';

const TEXT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email']);
export const isTextField = (el) =>
  !!el && (el.localName === 'textarea' || (el.localName === 'input' && TEXT_TYPES.has(el.type)));

const speechError = (code) => {
  const denied = code === 'not-allowed' || code === 'service-not-allowed';
  const err = new Error(denied ? 'Microphone permission denied' : `Speech recognition failed (${code})`);
  err.name = denied ? 'NotAllowedError' : 'SpeechRecognitionError';
  err.code = code;
  return err;
};

export function webSpeechEngine({ lang } = {}) {
  return async ({ stream = null, onInterim, onError, lang: callLang } = {}) => {
    const SR = Ctor();
    if (!SR) { const e = new Error('Speech recognition is not available'); e.name = 'NotSupportedError'; throw e; }
    const rec = new SR();
    rec.lang = callLang || (typeof lang === 'function' ? lang() : lang) || document.documentElement.lang || navigator.language || 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    let finals = '', interim = '', stopped = false, started = false, onDone = null;
    const text = () => [finals, interim].map((s) => s.trim()).filter(Boolean).join(' ');
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals = `${finals} ${r[0].transcript}`.trim();
        else interim += r[0].transcript;
      }
      if (!stopped || onDone) onInterim?.(text());
    };
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 3000);   // some browsers never fire onstart; go on anyway
      rec.onstart = () => { started = true; clearTimeout(timer); resolve(); };
      rec.onerror = (e) => {
        if (e.error === 'no-speech' || e.error === 'aborted') return;   // silence: onend restarts it
        if (!started) { clearTimeout(timer); stopped = true; reject(speechError(e.error)); return; }
        if (!stopped) { stopped = true; onError?.(speechError(e.error)); }
      };
      rec.onend = () => {
        if (stopped) { onDone?.(); return; }
        try { rec.start(); } catch (err) { stopped = true; onError?.(err); }   // the browser ended early: keep going
      };
      try { rec.start(); } catch (err) { clearTimeout(timer); reject(err); }
    });
    return {
      stream,
      stop: () => new Promise((resolve) => {
        stopped = true;
        const finish = () => resolve(text());
        onDone = finish;
        setTimeout(finish, 1500);   // the last results arrive before onend; do not wait forever for it
        try { rec.stop(); } catch { finish(); }
      }),
      cancel: () => {
        stopped = true;
        rec.onresult = null;
        try { (rec.abort || rec.stop).call(rec); } catch { /* already ended */ }
      },
    };
  };
}
