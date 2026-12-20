# ui-elements

A basket of small, composable, vanilla-JS custom elements that AI agents (and people) can discover and compose into generative UIs quickly.

- **No build step.** Plain ES modules, one component per file, no bundler, no npm install.
- **Themeable.** Shadow DOM plus CSS custom properties (`tokens.css`), light and dark.
- **Discoverable.** [`components.json`](components.json) is a machine-readable catalog of every tag, attribute, slot, event and CSS property.

## Use

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components/ui-todo-item.js"></script>
<ui-todo-item text="Buy milk"></ui-todo-item>
```

Optional theme tokens (components work without them):

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/tokens.css">
```

![Demo: add, check, drag and keyboard reorder, chat, theme toggle](docs/media/demo.gif)

([MP4 version](docs/media/demo.mp4) of the same recording.) Try it live: https://zevaverbach.github.io/ui-elements/demo/

## Examples

### A reorderable to-do list

Put several `ui-todo-item`s under one parent; drag the grip, or focus it and press Space, Arrow keys, Space.

![ui-todo-item in light and dark themes](docs/media/todo-item-light.png)
![ui-todo-item in dark theme](docs/media/todo-item-dark.png)

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components/ui-todo-item.js"></script>

<div id="list">
  <ui-todo-item text="Draft the release notes"></ui-todo-item>
  <ui-todo-item text="Medium task" label="Medium" progress="50"></ui-todo-item>
  <ui-todo-item text="Already done" checked></ui-todo-item>
</div>

<script>
  const list = document.getElementById('list');
  list.addEventListener('ui-toggle', (e) => console.log(e.target.text, e.detail.checked));
  list.addEventListener('ui-reorder', (e) => console.log('moved', e.detail.from, '->', e.detail.to));
  list.addEventListener('ui-transcript', (e) => e.detail.final && console.log('heard:', e.detail.text));
  list.addEventListener('ui-delete', (e) => { if (!confirmWithServer()) e.preventDefault(); }); // cancelable
</script>
```

Add an item from code: `list.prepend(Object.assign(document.createElement('ui-todo-item'), { text: 'New' }))`.

![Dragging an item](docs/media/reorder-drag.png)

### A chat panel toggled from a button

`ui-chat-panel` has no backend. You listen for `ui-send` and add the replies yourself.

![ui-chat-panel open over a page](docs/media/chat-panel.png)

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components/ui-chat-panel.js"></script>

<button onclick="chat.toggle()">Chat</button>
<ui-chat-panel id="chat" heading="Assistant" backdrop>
  <div data-role="agent">Hi! Ask me anything.</div>
</ui-chat-panel>

<script>
  chat.addEventListener('ui-send', async (e) => {
    chat.busy = true;                                    // shows "Thinking…", disables Send
    const reply = await myBackend(e.detail.text);        // your fetch, websocket, LLM call…
    chat.busy = false;
    chat.addMessage('agent', reply);
  });
</script>
```

Use `side="left"` or `side="bottom"` to slide from another edge, or `chat.messages = [{ role: 'user', text: 'Hi' }]` to load history.

### A glance dashboard that updates from a store

One `ui-status` per thing you watch, each bound to an object in one store. Whatever updates the store (your poller, a websocket, an agent's `ui-action`) updates the rows; the state is written out ("OK", "Warning", "Problem"), not only colored, and changes are announced to screen readers.

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components/ui-store.js"></script>
<script type="module" src="https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components/ui-status.js"></script>

<ui-store name="house"><script type="application/json">
  {"baby": {"state": "ok", "detail": "Sleeping since 13:10"}, "server": {"state": "ok", "detail": "Up, 12 days"}}
</script></ui-store>
<ui-status label="Baby" store="house" path="baby"></ui-status>
<ui-status label="Server" store="house" path="server"></ui-status>
```

Listen for `ui-status-change` (`{state, previous, label}`) to notify someone when a row goes bad. Without `store`, set `state`, `label` and `detail` as attributes.

### Composing both, and theming

Wire the two together in plain JS, as [`demo/index.html`](demo/index.html) does (the chat answers "how many left?" by reading the list). Retheme everything with tokens, no component edits:

```css
:root { --ui-color-accent: #7c3aed; --ui-radius: 14px; }
ui-chat-panel { --ui-chat-panel-width: 24rem; }
```

## Components

| Tag | What it is |
|---|---|
| `ui-todo-item` | To-do item: check, inline edit, confirm-delete, progress steps, speech-to-text mic (Web Speech API, or a host backend via `setTranscriber(async (blob, {mime, lang}) => text)` from `_shared/speech.js` when unsupported or `speech="backend"`; backend must accept webm/opus and mp4/AAC), drag/keyboard/touch reorder |
| `ui-chat-panel` | Slide-in chat panel with `ui-send` event; no backend assumed. Optional `store` binding; a `composer` slot for a mic or camera button before the input |
| `ui-store` | Non-visual named JSON state (optionally persisted) that survives UI swaps |
| `ui-countdown` | Countdown timer for a duration (with optional phases) or to a clock time (`until`), start/pause, warning state and a done slot |
| `ui-progress` | Progress ring or bar with a goal line, heading, image, deadline and a finish-line slot. Optional `store` binding: counts items matching `where` (e.g. checked to-dos), label placeholders `{value}`/`{max}`/`{percent}` |
| `ui-status` | Live status row for glance dashboards ("baby: sleeping / server: up"): label, detail and an ok/warn/bad/unknown state written out as well as colored, changes announced. Optional `store` + `path` binding to an object `{state, label, detail}` |
| `ui-dictation` | The speech-to-text listening card (one per page): pulsing mic orb that follows the input level, live words, silence auto-stop with a "Don't time out" option, Esc to cancel, tap-outside to finish and keep the words, draggable remembered position; `start(field)` inserts at the caret. Injected engine (`dict.engine = (o) => startLiveDictation({ tokenUrl, ...o })`), Web Speech by default |
| `ui-mic` | Small mic button for any text field (`for`, or the first field in its form); opens the page's `ui-dictation` (creating one if needed), keeps the caret, toggles, survives morphing |
| `ui-each` | Renders one child component per item of a store array and maps its events to store actions |

Full API for each is in the file header and in `components.json`. Design provenance: [`docs/inventory.md`](docs/inventory.md).

## Shared state and swappable UIs

Put data in `<ui-store>` elements and long-lived UI in a stable shell; an agent then changes the page by handing `swapOutlet()` new HTML, with no reload and no lost state (data, focus, caret, scroll, open edits).

![Stable shell demo](docs/media/shell.png)

```html
<ui-store name="todos" persist="local"></ui-store>
<ui-chat-panel id="chat" store="chat"></ui-chat-panel>
<main id="outlet">
  <ui-each id="todos" store="todos" tag="ui-todo-item"
           map='{"text":"text","checked":"done"}'
           events='{"ui-toggle":{"action":"toggle","field":"done"},"ui-delete":{"action":"remove"}}'></ui-each>
</main>
<script type="module">
  import { swapOutlet } from './components/_shared/outlet.js';
  swapOutlet('<ui-each id="todos" store="todos" tag="ui-todo-item" where=\'{"done":false}\' ...></ui-each>');
</script>
```

Swapped HTML is sanitized (no `<script>`, `on*` handlers or `javascript:` URLs). Read [docs/state-and-shell.md](docs/state-and-shell.md) for the rules and [docs/specs/ui-store.md](docs/specs/ui-store.md) for the full spec. Try it live: the [live editor](https://zevaverbach.github.io/ui-elements/demo/) on the demo page re-renders your markup as you type (no reload, state kept), and [`demo/shell.html`](https://zevaverbach.github.io/ui-elements/demo/shell.html) shows the full shell with layout buttons and its own live playground. These pieces are on `main` and ship with the next tag (suggested `v0.2.0`); until then pin a commit SHA.

## Tests

A real-browser suite covers the components, shared state and the stable shell, the sanitizer, CDN-style consumption and agent-composed pages. Every browser test is recorded as a captioned GIF; failures write a bundle (`failure.gif`, `filmstrip.png`, `report.json`, `console.log`) that agents can read.

```sh
python3 tests/run.py            # everything, headless (needs playwright, ffmpeg, node)
```

| Drag-reorder with the mouse | Swap the outlet, keep focus and caret |
|---|---|
| ![ui-todo-item drag reorder](tests/media/todo-item-drag-reorder.gif) | ![state swap keeps focus](tests/media/state-swap-keeps-focus-caret-and-text.gif) |

Everything, one GIF per test, and how to run a single suite: [tests/README.md](tests/README.md). To test **your own** app built from these components with the same pattern (and a copy-paste kit): [docs/testing-your-app.md](docs/testing-your-app.md).

## URLs

| What | URL |
|---|---|
| Component (pinned, preferred) | `https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components/ui-todo-item.js` (or `@<commit SHA>`) |
| Catalog | `https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/components.json` |
| Tokens | `https://cdn.jsdelivr.net/gh/zevaverbach/ui-elements@v0.1.0/tokens.css` |
| GitHub Pages (only if enabled) | `https://zevaverbach.github.io/ui-elements/components/ui-todo-item.js`, live demo at `https://zevaverbach.github.io/ui-elements/demo/` |

`@main` URLs are cached by jsDelivr for hours; use a tag or a commit SHA for stability. Relative imports inside components (`./_shared/*.js`) resolve correctly when served from jsDelivr.

Cloudflare Pages (replacing GitHub + jsDelivr as the publish target once the project is deployed; see [Publish](#publish)):

| What | URL |
|---|---|
| Component (pinned, preferred) | `https://ui-elements.pages.dev/v<x.y.z>/components/ui-todo-item.js` |
| Component (follows `main`, 5 min cache) | `https://ui-elements.pages.dev/components/ui-todo-item.js` |
| Catalog, tokens | `.../components.json`, `.../tokens.css` under the same root |
| Live demo | `https://ui-elements.pages.dev/demo/` |

## Publish

`scripts/publish.py` builds the static site for [Cloudflare Pages](https://pages.cloudflare.com/) into `dist/` (gitignored): the checkout (main) at the root and every `v*` tag under `/<tag>/`, plus a `_headers` file that sends `Access-Control-Allow-Origin: *` everywhere (cross-origin module imports) and marks only tag paths `immutable`. Tests, scripts and `docs/media` are left out.

```sh
python3 scripts/publish.py            # build dist/ only
python3 scripts/publish.py --deploy   # build, then `npx wrangler@<pinned> pages deploy dist --project-name ui-elements`
```

`--deploy` needs `CLOUDFLARE_API_TOKEN` (Pages: Edit) and `CLOUDFLARE_ACCOUNT_ID` in the environment and an existing Pages project (`npx wrangler pages project create ui-elements --production-branch main`, once). If the name `ui-elements` is taken on `pages.dev`, Cloudflare assigns a suffixed subdomain; update the URLs above. The suite `python3 tests/run.py --suite publish` builds the site, serves it with its `_headers`, and imports components from it on another origin.

## Try the demo locally

ES modules do not load from `file://`; serve the repo root:

```sh
python3 -m http.server   # then open http://localhost:8000/demo/
```

## Regenerate the screenshots and video

```sh
python3 scripts/capture-media.py   # needs playwright + ffmpeg; see the file header
```

## Check the catalog

```sh
node scripts/check-catalog.mjs   # dev-only; the library itself needs no Node (also part of `python3 tests/run.py`)
# test pages (open over http, the tab title shows PASS (n)): demo/sanitizer-test.html, demo/store-test.html
```
