"""Suite B: <ui-dictation> and <ui-mic> (listening card, insert at the caret, cancel, auto-create, drag, auto-stop, errors, themes).

No real microphone or speech service: getUserMedia is stubbed with a silent MediaStream from an AudioContext
(MIC_STUB) and the page injects a fake engine (window.__fakeEngine) whose words the test speaks with __eng.say().
"""
import os
from registry import test, open_fixture, mount, SPEECH_MOCK, NO_SPEECH
from helpers import check, eq, focused

C = "ui-dictation"
VIEW = {"width": 640, "height": 480}
NO_GIF = {"gif": False}
CHEAP = {"gif_ladder": [(6, 560, 32), (5, 480, 24), (4, 400, 16)]}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "screenshots")

# getUserMedia -> a silent stream (counted, and deniable), plus a fake engine the test drives.
MIC_STUB = """
(() => {
  const mic = { calls: 0, stopped: 0, deny: null };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => {
    mic.calls++;
    if (mic.deny) { const n = mic.deny; mic.deny = null; return Promise.reject(new DOMException('denied', n)); }
    const ctx = new AudioContext(), stream = ctx.createMediaStreamDestination().stream;
    for (const t of stream.getTracks()) { const stop = t.stop.bind(t); t.stop = () => { mic.stopped++; stop(); }; }
    return Promise.resolve(stream);
  };
  window.__mic = mic;
  const eng = { starts: 0, stops: 0, cancels: 0, gotStream: null, said: '', say: () => false };
  window.__eng = eng;
  window.__fakeEngine = async ({ stream, onInterim }) => {
    eng.starts++; eng.gotStream = !!stream && typeof stream.getTracks === 'function'; eng.said = '';
    eng.say = (t) => { eng.said = t; onInterim(t); return true; };
    return { stream, stop: async () => { eng.stops++; return eng.said; }, cancel: () => { eng.cancels++; } };
  };
  // What the components emit, with the target as an id (an Element does not survive JSON).
  window.__log = [];
  for (const n of ['ui-dictation-start', 'ui-transcript', 'ui-dictation-end'])
    document.addEventListener(n, (e) => { const d = { ...e.detail }; if ('target' in d) d.target = d.target ? d.target.id || d.target.localName : null;
      window.__log.push({ type: n, detail: d, bubbles: e.bubbles, composed: e.composed }); });
})();
"""

def page(t, html, engine=True):
    open_fixture(t)
    t.page.wait_for_function("!!(customElements.get('ui-dictation') && customElements.get('ui-mic'))")
    t.page.evaluate("localStorage.clear()")
    mount(t, f'<div style="display:grid;gap:10px;max-width:520px">{html}</div>')
    t.page.add_style_tag(content=".row{display:flex;gap:8px;align-items:center} .row textarea,.row input{flex:1;font:inherit;padding:8px;border-radius:8px;border:1px solid var(--ui-color-border);background:var(--ui-color-surface);color:inherit}")
    if engine:
        t.page.evaluate("document.querySelectorAll('ui-dictation').forEach((d) => d.engine = window.__fakeEngine)")
    t.page.wait_for_timeout(30)

def card(p, sel="ui-dictation"):
    """What the card shows."""
    return p.evaluate("""(s) => { const d = document.querySelector(s), r = d.shadowRoot, q = (x) => r.querySelector(x), b = q('.card').getBoundingClientRect();
      return {open: q('.scrim').classList.contains('on'), phase: q('.card').dataset.phase, state: q('.state').textContent,
              text: q('.text').textContent, error: q('.error').hidden ? null : q('.error').textContent, checked: q('.opt input').checked,
              hint: q('.hint').textContent, listening: d.listening, attr: d.hasAttribute('listening'), placed: q('.card').classList.contains('placed'),
              left: Math.round(b.left), top: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom), width: Math.round(b.width)}; }""", sel)

def log(p, type=None):
    return [e for e in p.evaluate("window.__log") if type is None or e["type"] == type]

def pressed(p, sel):
    return p.evaluate("(s) => document.querySelector(s).shadowRoot.querySelector('button').getAttribute('aria-pressed')", sel)

def wait_phase(p, phase, sel="ui-dictation"):
    p.wait_for_function("([s, ph]) => document.querySelector(s)?.shadowRoot.querySelector('.card').dataset.phase === ph", arg=[sel, phase], timeout=3000)

def say(p, text):
    p.evaluate("(t) => window.__eng.say(t)", text); p.wait_for_timeout(40)

def watch_input(p, sel):
    p.evaluate("(s) => { window.__inputs = 0; document.querySelector(s).addEventListener('input', () => window.__inputs++); }", sel)

NOTE = '<div class="row"><textarea id="note" rows="3" aria-label="Note">Buy milk tomorrow</textarea><ui-mic id="m" for="note"></ui-mic></div>'

@test("dictation", "mic-inserts-at-the-caret", desc='Tapping a `<ui-mic>` next to a textarea opens the listening card (the mic is opened once, the button shows aria-pressed), interim words appear in the card as ui-transcript {final:false}, and tapping the orb inserts the final text at the caret captured at start, with a space either side where needed, fires one bubbling input event, puts the caret after the words, closes the card, releases the microphone and fires ui-transcript {final:true} and ui-dictation-end.', component=C, viewport=VIEW, init_scripts=[MIC_STUB], **CHEAP)
def _(t):
    page(t, NOTE + '<ui-dictation id="dict" storage-key="t1" no-timeout></ui-dictation>')
    p = t.page
    watch_input(p, "#note")
    p.click("#note"); p.evaluate("document.getElementById('note').setSelectionRange(8, 8)")
    t.step('The caret is after "Buy milk"; tap the mic', "#m")
    p.click("#m")
    wait_phase(p, "listening")
    c = card(p)
    check(c["open"] and c["attr"] and c["listening"], f"the card is open and listening: {c}")
    eq((c["state"], c["text"]), ("Listening…", ""), "state line and empty text (placeholder)")
    eq(p.evaluate("[window.__mic.calls, window.__eng.starts, window.__eng.gotStream]"), [1, 1, True], "one getUserMedia, its stream handed to the engine")
    eq(pressed(p, "#m"), "true", "the mic shows it is listening")
    eq(log(p, "ui-dictation-start")[0]["detail"], {"target": "note"})
    eq(focused(p)[-1], "button.orb", "the orb has the focus")
    t.step("Interim words show in the card", "#dict")
    say(p, "and")
    say(p, "and eggs")
    eq(card(p)["text"], "and eggs")
    eq([e["detail"] for e in log(p, "ui-transcript")], [{"text": "and", "final": False}, {"text": "and eggs", "final": False}])
    eq(p.evaluate("document.getElementById('note').value"), "Buy milk tomorrow", "nothing is inserted while listening")
    t.page.wait_for_timeout(400)
    t.step("Tap the orb: inserted at the caret, with spaces", "#note")
    p.click("#dict .orb")
    p.wait_for_function("!document.getElementById('dict').shadowRoot.querySelector('.scrim').classList.contains('on')")
    eq(p.evaluate("document.getElementById('note').value"), "Buy milk and eggs tomorrow")
    eq(p.evaluate("document.getElementById('note').selectionEnd"), len("Buy milk and eggs"), "caret after the inserted words")
    eq(p.evaluate("window.__inputs"), 1, "one input event")
    eq(focused(p), ["textarea"], "the field has the focus back")
    ends = log(p, "ui-dictation-end")
    eq([e["detail"] for e in ends], [{"text": "and eggs", "cancelled": False}])
    check(ends[0]["bubbles"] and ends[0]["composed"], "bubbles and composed")
    eq(log(p, "ui-transcript")[-1]["detail"], {"text": "and eggs", "final": True})
    eq((pressed(p, "#m"), card(p)["attr"]), ("false", False), "mic and card back to idle")
    check(p.evaluate("window.__mic.stopped") >= 1, "the microphone track was stopped")
    t.step("Done: the words landed where the caret was", "#note")

@test("dictation", "escape-scrim-and-toggle", desc='Esc cancels in the capture phase (the page\'s own Esc listener never sees it), inserts nothing and returns focus to the field; tapping the scrim finishes and keeps the words (start() resolves them; with nothing said it resolves "" and inserts nothing); calling start() while listening finishes the session and both calls get the same text.', component=C, viewport=VIEW, init_scripts=[MIC_STUB], **NO_GIF)
def _(t):
    page(t, NOTE + '<ui-dictation id="dict" storage-key="t2"></ui-dictation>')
    p = t.page
    watch_input(p, "#note")
    p.evaluate("window.__escSeen = 0; document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__escSeen++; })")
    t.step("Tap the mic and say something", "#m")
    p.click("#note"); p.click("#m"); wait_phase(p, "listening")
    say(p, "never mind")
    t.step("Esc cancels and inserts nothing", "#dict")
    p.keyboard.press("Escape")
    p.wait_for_timeout(60)
    eq((card(p)["open"], p.evaluate("document.getElementById('note').value")), (False, "Buy milk tomorrow"))
    eq(log(p, "ui-dictation-end")[-1]["detail"], {"text": None, "cancelled": True})
    eq((p.evaluate("window.__eng.cancels"), p.evaluate("window.__escSeen"), p.evaluate("window.__inputs")), (1, 0, 0), "engine cancelled, page Esc listener not reached, no input event")
    eq(focused(p), ["textarea"], "focus back in the field")
    check(not any(e["detail"].get("final") for e in log(p, "ui-transcript")), "no final transcript")
    t.step("Tapping the scrim with nothing said closes it; start() resolves an empty string", "#dict")
    p.evaluate("window.__res = 'pending'; document.getElementById('dict').start(document.getElementById('note')).then((r) => window.__res = r); null")
    wait_phase(p, "listening")
    p.mouse.click(10, 10)
    p.wait_for_function("window.__res !== 'pending'")
    eq((p.evaluate("window.__res"), p.evaluate("document.getElementById('note').value"), card(p)["open"]), ("", "Buy milk tomorrow", False))
    t.step("Tapping the scrim after speaking keeps the words", "#dict")
    p.evaluate("window.__res = 'pending'; document.getElementById('dict').start(document.getElementById('note')).then((r) => window.__res = r); null")
    wait_phase(p, "listening"); say(p, "whatever")
    p.mouse.click(10, 10)
    p.wait_for_function("window.__res !== 'pending'")
    eq((p.evaluate("window.__res"), p.evaluate("document.getElementById('note').value"), card(p)["open"]), ("whatever", "Buy milk tomorrow whatever", False))
    eq(log(p, "ui-dictation-end")[-1]["detail"], {"text": "whatever", "cancelled": False})
    p.evaluate("document.getElementById('note').value = 'Buy milk tomorrow'")
    t.step("start() while listening finishes the session (toggle)", "#dict")
    p.evaluate("""window.__a = window.__b = 'pending'; const d = document.getElementById('dict');
      d.start().then((r) => window.__a = r); null""")
    wait_phase(p, "listening"); say(p, "hello there")
    p.evaluate("document.getElementById('dict').start().then((r) => window.__b = r); null")
    p.wait_for_function("window.__a !== 'pending' && window.__b !== 'pending'")
    eq(p.evaluate("[window.__a, window.__b]"), ["hello there", "hello there"])
    eq(card(p)["open"], False)

@test("dictation", "mic-creates-a-dictation-and-survives-morph", desc='A `<ui-mic>` with no `for` inside a form targets the form\'s first text field; with no `<ui-dictation>` on the page the first click creates one (with no-timeout) in <body> and uses the page-wide engine from setDictationEngine(); a mic re-rendered mid-session picks up the pressed state, and clicking it finishes the session (toggle) into the field.', component="ui-mic", viewport=VIEW, init_scripts=[MIC_STUB], **NO_GIF)
def _(t):
    page(t, '<form id="f" class="row"><input type="checkbox" aria-label="flag"><input id="title" value="Hello" aria-label="Title"><ui-mic id="m"></ui-mic></form>', engine=False)
    p = t.page
    p.evaluate("window.__lib.speech.setDictationEngine(window.__fakeEngine)")
    eq(p.evaluate("[document.querySelectorAll('ui-dictation').length, document.getElementById('m').field.id]"), [0, "title"], "no card yet; the field is the form's first text field")
    t.step("Click the mic: a ui-dictation is created and opens", "#m")
    p.click("#m"); wait_phase(p, "listening")
    eq(p.evaluate("[...document.querySelectorAll('ui-dictation')].map((d) => [d.parentElement.localName, d.hasAttribute('no-timeout'), d.target && d.target.id])"), [["body", True, "title"]])
    check(card(p)["checked"], "Don't time out is on by default in a created card")
    say(p, "world")
    t.step("The mic is re-rendered (morph): the new one is still pressed", "#m")
    p.evaluate("const m = document.getElementById('m'); m.outerHTML = m.outerHTML")
    p.wait_for_timeout(30)
    eq(pressed(p, "#m"), "true")
    t.step("Click the new mic: finishes and inserts", "#title")
    p.evaluate("document.getElementById('m').shadowRoot.querySelector('button').click()")   # the scrim covers the page; a key press would do this
    p.wait_for_function("document.getElementById('title').value !== 'Hello'")
    eq(p.evaluate("document.getElementById('title').value"), "Hello world")
    eq((pressed(p, "#m"), p.evaluate("document.querySelectorAll('ui-dictation').length")), ("false", 1), "unpressed; still one card")
    p.evaluate("window.__lib.speech.setDictationEngine(null)")

@test("dictation", "drag-and-keyboard-move-persist", desc='Dragging the grip moves the card, which then stays where it was put (saved under "<storage-key>.pos") when it opens again; arrow keys on the grip move it too; the position is clamped to the viewport, also after the window shrinks.', component=C, viewport=VIEW, reduced_motion="reduce", init_scripts=[MIC_STUB], **NO_GIF)
def _(t):
    page(t, NOTE + '<ui-dictation id="dict" storage-key="t4"></ui-dictation>')
    p = t.page
    p.evaluate("document.getElementById('dict').start(document.getElementById('note')); null"); wait_phase(p, "listening")
    before = card(p)
    check(not before["placed"], "centered until dragged")
    g = p.locator("#dict .grip").bounding_box()
    gx, gy = g["x"] + g["width"] / 2, g["y"] + g["height"] / 2
    t.step("Drag the grip up and to the left", "#dict")
    p.mouse.move(gx, gy); p.mouse.down(); p.mouse.move(gx - 60, gy - 30, steps=8); p.mouse.up()
    after = card(p)
    check(after["placed"], "placed after the drag")
    check(abs(after["left"] - (before["left"] - 60)) <= 2 and abs(after["top"] - (before["top"] - 30)) <= 2, f"moved by the drag: {before} -> {after}")
    eq(p.evaluate("JSON.parse(localStorage.getItem('t4.pos'))"), {"left": after["left"], "top": after["top"]}, "saved")
    eq(card(p)["open"], True, "a drag is not a tap on the scrim")
    t.step("Close and reopen: same place", "#dict")
    p.keyboard.press("Escape")
    p.evaluate("document.getElementById('dict').start(); null"); wait_phase(p, "listening")
    again = card(p)
    eq((again["left"], again["top"]), (after["left"], after["top"]))
    t.step("Arrow keys on the grip move it (16 px)", "#dict")
    p.focus("#dict .grip"); p.keyboard.press("ArrowRight"); p.keyboard.press("ArrowDown")
    moved = card(p)
    eq((moved["left"], moved["top"]), (after["left"] + 16, after["top"] + 16))
    eq(p.evaluate("JSON.parse(localStorage.getItem('t4.pos'))"), {"left": moved["left"], "top": moved["top"]})
    t.step("Drag far off screen: clamped inside the viewport", "#dict")
    g = p.locator("#dict .grip").bounding_box()
    gx, gy = g["x"] + g["width"] / 2, g["y"] + g["height"] / 2
    p.mouse.move(gx, gy); p.mouse.down(); p.mouse.move(gx + 900, gy + 900, steps=6); p.mouse.up()
    c = card(p)
    eq((c["right"] <= 640 - 8 + 1, c["bottom"] <= 480 - 8 + 1), (True, True), f"inside the viewport: {c}")
    t.step("Shrink the window: re-clamped", "#dict")
    p.set_viewport_size({"width": 420, "height": 360}); p.wait_for_timeout(80)
    c = card(p)
    check(c["left"] >= 8 and c["right"] <= 420 - 8 + 1 and c["top"] >= 8 and c["bottom"] <= 360 - 8 + 1, f"inside 420x360: {c}")
    p.keyboard.press("Escape")

@test("dictation", "auto-stop-and-no-timeout", desc='With auto-stop on (no `no-timeout`, nothing stored) the card finishes by itself `hang-ms` after the words stop and keeps the text; ticking "Don\'t time out" is saved under "<storage-key>.noTimeout" and the card then keeps listening through the pause; the `no-timeout` attribute makes the box start ticked.', component=C, viewport=VIEW, init_scripts=[MIC_STUB], **NO_GIF)
def _(t):
    page(t, NOTE + '<ui-dictation id="dict" storage-key="t5" hang-ms="300"></ui-dictation><ui-dictation id="other" storage-key="t5b" no-timeout></ui-dictation>')
    p = t.page
    t.step("Auto-stop is on: the card closes 300 ms after the words", "#dict")
    p.evaluate("window.__r = 'pending'; document.getElementById('dict').start(document.getElementById('note')).then((r) => window.__r = r); null")
    wait_phase(p, "listening")
    c = card(p, "#dict")
    eq((c["checked"], c["hint"]), (False, "stops on its own when you pause"))
    say(p, "quick note")
    p.wait_for_function("window.__r !== 'pending'", timeout=3000)
    eq((p.evaluate("window.__r"), p.evaluate("document.getElementById('note').value")), ("quick note", "Buy milk tomorrow quick note"))
    t.step("Tick Don't time out: saved, and the card waits through a pause", "#dict")
    p.evaluate("document.getElementById('dict').start(document.getElementById('note')); null"); wait_phase(p, "listening")
    p.click("#dict .opt input")
    eq((p.evaluate("localStorage.getItem('t5.noTimeout')"), card(p, "#dict")["hint"]), ("1", "keeps listening until you stop or cancel"))
    say(p, "a longer thought")
    p.wait_for_timeout(900)
    eq((card(p, "#dict")["open"], card(p, "#dict")["listening"]), (True, True), "still listening after the pause")
    p.evaluate("document.getElementById('dict').stop()")
    p.wait_for_function("!document.getElementById('dict').listening && !document.getElementById('dict').shadowRoot.querySelector('.scrim.on')")
    t.step("The no-timeout attribute starts the box ticked", "#other")
    p.evaluate("document.getElementById('other').engine = window.__fakeEngine; document.getElementById('other').start(); null")
    wait_phase(p, "listening", "#other")
    eq(card(p, "#other")["checked"], True)
    p.evaluate("document.getElementById('other').cancel()")

@test("dictation", "errors-are-shown-in-the-card", desc='A denied microphone shows a friendly message in the card (role="alert", no alert()), start() resolves null and ui-dictation-end carries error "not-allowed"; Esc closes it. With no engine and no Web Speech start() reports "unsupported" without asking for the mic; `<ui-mic>` hides itself when there is no engine, no Web Speech and no getUserMedia, and shows again once an engine is registered.', component=C, viewport=VIEW, init_scripts=[NO_SPEECH, MIC_STUB], **NO_GIF)
def _(t):
    page(t, NOTE + '<ui-dictation id="dict" storage-key="t6"></ui-dictation>')
    p = t.page
    t.step("The microphone permission is denied", "#dict")
    p.evaluate("window.__mic.deny = 'NotAllowedError'; window.__r = 'pending'; document.getElementById('dict').start(document.getElementById('note')).then((r) => window.__r = r); null")
    wait_phase(p, "error")
    c = card(p)
    check(c["open"] and "permission was denied" in (c["error"] or ""), f"message shown in the card: {c}")
    eq((c["state"], c["attr"], p.evaluate("window.__r")), ("Microphone unavailable", False, None))
    eq(p.evaluate("document.getElementById('dict').shadowRoot.querySelector('.error').getAttribute('role')"), "alert")
    end = log(p, "ui-dictation-end")[-1]["detail"]
    eq((end["text"], end["cancelled"], end["error"]), (None, False, "not-allowed"))
    p.keyboard.press("Escape"); p.wait_for_timeout(40)
    eq(card(p)["open"], False, "Esc dismisses the error")
    t.step("No engine and no Web Speech: unsupported, the mic is not asked", "#dict")
    calls = p.evaluate("window.__mic.calls")
    p.evaluate("const d = document.getElementById('dict'); d.engine = null; d.start(); null")
    wait_phase(p, "error")
    eq((log(p, "ui-dictation-end")[-1]["detail"]["error"], p.evaluate("window.__mic.calls")), ("unsupported", calls))
    check("isn't available" in card(p)["error"], card(p)["error"])
    p.evaluate("document.getElementById('dict').cancel()")
    t.step("No engine, no Web Speech, no getUserMedia: ui-mic is hidden", "#m")
    p.evaluate("navigator.mediaDevices.getUserMedia = undefined")
    mount(t, '<div class="row"><input id="x" aria-label="x"><ui-mic id="m2" for="x"></ui-mic></div>'); p.wait_for_timeout(30)
    eq(p.evaluate("getComputedStyle(document.getElementById('m2')).display"), "none")
    p.evaluate("window.__lib.speech.setDictationEngine(window.__fakeEngine); document.getElementById('m2').setAttribute('for', 'x')"); p.wait_for_timeout(30)
    check(p.evaluate("getComputedStyle(document.getElementById('m2')).display") != "none", "visible once an engine exists")
    p.evaluate("window.__lib.speech.setDictationEngine(null)")

@test("dictation", "default-web-speech-engine", desc='With no engine set, the card uses the browser\'s Web Speech API (mocked): continuous with interim results in the `lang` given, interim words show, and stopping returns the final text.', component=C, viewport=VIEW, init_scripts=[SPEECH_MOCK, MIC_STUB], **NO_GIF)
def _(t):
    page(t, '<ui-dictation id="dict" storage-key="t7" lang="de-CH"></ui-dictation>', engine=False)
    p = t.page
    t.step("start() with no engine: Web Speech listens", "#dict")
    p.evaluate("window.__r = 'pending'; document.getElementById('dict').start().then((r) => window.__r = r); null")
    wait_phase(p, "listening")
    eq(p.evaluate("[window.__speech.state.started, window.__speech.state.lang, window.__speech.state.active.continuous, window.__speech.state.active.interimResults]"), [1, "de-CH", True, True])
    p.evaluate("window.__speech.say('guten', false)"); p.wait_for_timeout(30)
    eq(card(p)["text"], "guten")
    p.evaluate("window.__speech.say('guten Morgen', true)"); p.wait_for_timeout(30)
    eq(card(p)["text"], "guten Morgen")
    t.step("Stop: the final text comes back", "#dict")
    p.evaluate("document.getElementById('dict').stop()")
    p.wait_for_function("window.__r !== 'pending'")
    eq(p.evaluate("[window.__r, window.__speech.state.stopped]"), ["guten Morgen", 1])

@test("dictation", "light-and-dark", desc='The open card in dark and light themes (default tokens): a dark card with light text in dark mode, a light card with dark text in light mode, the orb in the accent color; on a phone-width screen the card is bottom-anchored and nothing overflows.', component=C, viewport=VIEW, init_scripts=[MIC_STUB], **NO_GIF)
def _(t):
    page(t, NOTE + '<ui-dictation id="dict" storage-key="t8" no-timeout></ui-dictation>')
    p = t.page
    os.makedirs(OUT, exist_ok=True)
    luma = """(s) => { const d = document.getElementById('dict').shadowRoot, f = (el, prop) => { const m = getComputedStyle(d.querySelector(el))[prop].match(/[\\d.]+/g).map(Number);
      return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
      return {card: f('.card', 'backgroundColor'), text: f('.card', 'color'), orb: getComputedStyle(d.querySelector('.core')).backgroundColor,
              accent: getComputedStyle(document.documentElement).getPropertyValue('--ui-color-accent')}; }"""
    p.evaluate("document.getElementById('dict').start(document.getElementById('note')); null"); wait_phase(p, "listening")
    say(p, "Reminder to call the plumber about the kitchen sink")
    p.wait_for_timeout(350)
    t.step("Dark mode", "#dict")
    check(card(p)["open"], "the card is open")
    dark = p.evaluate(luma, "")
    p.screenshot(path=os.path.join(OUT, "dictation-dark.png"))
    check(dark["card"] < 0.2 and dark["text"] > 0.75, f"dark card, light text: {dark}")
    t.step("Light mode", "#dict")
    p.evaluate("document.documentElement.dataset.theme = 'light'"); p.wait_for_timeout(50)
    light = p.evaluate(luma, "")
    p.screenshot(path=os.path.join(OUT, "dictation-light.png"))
    check(light["card"] > 0.9 and light["text"] < 0.25, f"light card, dark text: {light}")
    check(dark["orb"] != light["orb"], f"the orb follows the accent token in each theme: {dark['orb']} / {light['orb']}")
    t.step("Phone width: bottom-anchored, no overflow", "#dict")
    p.set_viewport_size({"width": 360, "height": 640}); p.wait_for_timeout(80)
    c = card(p)
    check(c["open"] and c["listening"], "still open")
    check(640 - c["bottom"] <= 14 and c["left"] >= 8 and c["right"] <= 352, f"bottom sheet: {c}")
    eq(p.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), True, "no horizontal overflow")
    p.screenshot(path=os.path.join(OUT, "dictation-phone.png"))
    p.evaluate("document.getElementById('dict').cancel()")
