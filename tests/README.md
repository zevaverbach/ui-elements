# Tests

A real-browser test suite for the components, the state/shell features, the sanitizer, the CDN consumption path and agent-composed pages. Every browser test is **recorded as an animated GIF with on-screen step captions**; every failure writes a **failure bundle** that people and agents can read.

Dev-only: nothing here is loaded by consumers, and the library itself stays build-free. The tooling is Python + Playwright + ffmpeg (the same stack as `scripts/capture-media.py`); Node (>= 18, no packages) runs the catalog check. There is no `package.json` and no npm install.

## Run

```sh
pip install playwright && playwright install chromium     # once; ffmpeg and node must be on PATH
python3 tests/run.py                                       # everything, headless  (about 80 s)
```

| Command | What it does |
|---|---|
| `python3 tests/run.py --suite todo-item` | one suite (repeatable) |
| `python3 tests/run.py -k reorder` | tests whose name contains the text |
| `python3 tests/run.py --list` | list tests (`[online]` marks the ones that need the internet) |
| `python3 tests/run.py --gifs` | also (re)write `tests/media/<suite>-<test>.gif` for **passing** tests |
| `python3 tests/run.py --headed --slow` | watch the browser |
| `python3 tests/run.py --no-online` | skip the checks that need the internet |
| `python3 tests/run.py --table` | print the recordings table below (paste into this README) |
| `node scripts/check-catalog.mjs` | suite A alone (no browser) |
| `python3 tests/agent-evals/run_evals.py --outputs DIR` | score a folder of agent outputs ([details](agent-evals/README.md)) |

Exit code is 1 if any test fails. Tests are headless and offline: all requests that leave localhost are blocked, except the two clearly marked online checks (`consume-online-real-jsdelivr`, `visual-axe-accessibility`), which skip themselves when offline. The pinned [Idiomorph](https://github.com/bigskysoftware/idiomorph) build that `swapOutlet` imports is fetched once into `tests/.cache/` (gitignored) and served to the pages from there; without the cache and without internet the shell tests report "skipped" with that reason.

## Suites

| Suite | Checks | Why |
|---|---|---|
| **A. catalog** (`catalog-integrity`) | `components.json` parses; every component file has an entry, a header and a demo; every attribute, event, slot, method, property, part, CSS custom property and store action in the **source** matches the catalog and the file header, in both directions, with a diff when they disagree | agents trust the catalog instead of reading source; drift makes them write wrong HTML |
| **B. `todo-item`, `chat-panel`, `countdown`, `progress`, `status`, `dictation`** | attributes and properties, event names and `detail` shapes (and that they bubble and are composed), keyboard behavior, roles/labels/focus order. todo-item: toggle, progress steps, inline edit, confirm-delete including a vetoed cancelable `ui-delete`, mouse drag, keyboard and **touch** reorder, speech-to-text with a **mocked SpeechRecognition** (and the mic hidden when the API is missing). chat-panel: open/close, focus return, backdrop, all three sides, `ui-send` (cancelable, Shift+Enter), `addMessage`/`messages`, busy, `prefers-reduced-motion`, store binding. countdown (1-3 s phases): ticks, pause holds the time, phases in order (`ui-tick`, `ui-phase`, `ui-done`), done slot and Restart, warn state, autostart, `reset()`. progress: ring and bar, `percent`, goal line position, `increment()` firing `ui-complete` once per crossing, done slot, `aria-value*`; progress (store binding): counting items that match `where` at `path`, ticks through `ui-each` moving the ring, explicit `max`, `{value}`/`{max}`/`{percent}` label placeholders, `ui-complete` once per crossing and re-armed, and the ring or the `<ui-store>` being removed and re-added (only the tick flow is recorded; `tests/media` is at its budget); status: each state written out in the badge and drawn in its own color, unknown for invalid values, properties, rows bound to a store with `path` updating live, `ui-status-change` once per real change, the live-region announcement (assertive for bad), store fields winning only where present, a store declared later, a row removed and re-added, `ui-each tag="ui-status"`, the `icon` and `detail` slots and `--ui-status-*` colors; dictation (getUserMedia stubbed with a silent AudioContext stream, a fake injected engine, and the mocked SpeechRecognition for the default engine): `ui-mic` opens the card, interim words, the orb inserting at the caret with spacing and one `input` event, Esc (capture phase) and scrim cancel, `start()` as a toggle, a `ui-dictation` created on demand and a mic re-rendered mid-session, drag and arrow-key moves persisted and clamped, `hang-ms` auto-stop vs "Don't time out", errors shown in the card, the mic hidden when nothing could work, light/dark and phone width (only the insert flow is recorded) | the contract of each element, in a real browser |
| **B2. `countdown`** | `ui-countdown` with `until=` on Playwright's **fake clock** (Europe/Zurich, starting at 12:00): HH:MM, HH:MM:SS, past-time-means-tomorrow, ISO datetimes with and without an offset, a past ISO datetime, invalid values falling back to `seconds`, no drift when the clock jumps (sleep), warning state, `ui-tick` once per second, `ui-done` once, the done slot, `reset()` re-resolving the time | a clock-time countdown must follow the wall clock, and nothing waits in real time |
| **C. `state`** | on `demo/shell.html`: swapping the outlet keeps the to-do items, **focus and caret** in an input with a stable id, typed text, scroll position and an open inline edit; removing and re-adding `<ui-store>` keeps data; `persist="local"` survives reload (and a schema version bump re-seeds); a `ui-action` from inside the outlet reaches a store in the shell; filtered views; chat history | the point of the stable shell |
| **D. `sanitizer`** | 51 table-driven cases (script/iframe/object/embed, `on*` in every spelling, `javascript:` URLs with case/whitespace/entity tricks, nested and malformed markup, mXSS patterns) run through `sanitizeHtml`, then **inserted into a live page** to prove nothing executes; `ui-*` and layout tags survive; output is idempotent | swapped HTML is untrusted |
| **E. `consume`** | a blank page on one origin imports components from a second origin that mimics the jsDelivr layout (`/gh/<user>/<repo>@<ref>/<path>`, CORS): relative `./_shared/*.js` imports work, every catalog module loads, `swapOutlet` finds `components.json` relative to itself; plus one online check against real jsDelivr (skips when offline or the tag does not exist) | proves the no-build, CDN-only promise |
| **F. `agent-evals`** | tasks, golden solutions and a checker (tags, attributes, script rules, wiring, console errors, task assertions). The goldens must pass; 34 kinds of bad output must be rejected with the right code, including a to-do list dressed up as a status dashboard or rows that never update, and inline script or to-do steps dressed up as stars on the one task no component can do (a star rating input), where the right answer is a written request for a new component | lets you measure agents without an LLM in the repo; see [agent-evals/README.md](agent-evals/README.md) |
| **G. `visual`, `demo-pages`** | light/dark screenshots of every demo page (only the dark pass is recorded) (background luminance, no horizontal overflow, non-blank, light != dark), light/dark screenshots of the ui-countdown and ui-progress demo sections with the ring goal tick and bar goal line sampled from the pixels, an axe-core pass (online), and the framework-free assertion pages `demo/sanitizer-test.html` and `demo/store-test.html` | catches theming and accessibility regressions |
| **H. `publish`** | `scripts/publish.py` builds the Cloudflare Pages site into a temp dir (main at the root, HEAD as a fake tag); a server that applies the generated `_headers` like Pages serves it on a second origin: every published path exists under both roots, tests/scripts/media are left out, CORS everywhere, `immutable` only under the tag; a blank page imports a component, `tokens.css` and `swapOutlet` from both roots and they work (no recordings: `tests/media` is at its budget) | the publish target must serve what consumers import, cross-origin |

## Recordings

Every recording is made in **dark mode** (the browser context uses `color_scheme="dark"`; the visual test checks light mode in a separate, unrecorded context). Each recording is the test's own run: the caption at the bottom is the current step, the red dot is the pointer, the badge in the corner is the key being pressed. Only **passing** runs are kept. A recording must show the evidence, not just captions: tests with no page of their own (the request-kind agent evals, for example) put the answer being judged and the checker's verdict on screen.

#### agent-evals

<details><summary>11 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `golden-shopping-list` | The reference page for the shopping-list task (two filtered views of one store plus a chat panel) passes the checker: only catalog tags, no script, stores and lists wired correctly, and the task's own browser assertions hold. | ![agent-evals-golden-shopping-list](media/agent-evals-golden-shopping-list.gif) |
| `golden-todo-progress` | The reference page for the release-checklist task (three to-dos with progress steps, no store) passes the checker and its browser assertions. | ![agent-evals-golden-todo-progress](media/agent-evals-golden-todo-progress.gif) |
| `golden-chat-left` | The reference page for the support-chat task (a chat panel that opens from the left with a placeholder and a first message) passes the checker and its browser assertions. | ![agent-evals-golden-chat-left](media/agent-evals-golden-chat-left.gif) |
| `golden-kanban` | The reference page for the three-column board task (filtered views of one store, with confirm-to-delete) passes the checker and its browser assertions. | ![agent-evals-golden-kanban](media/agent-evals-golden-kanban.gif) |
| `golden-timer-60` | The reference page for the 60-second timer task (a ui-countdown with a "Time's up!" done slot, no script) passes the checker: it starts on click, counts down, and at zero fires ui-done and shows the done slot. | ![agent-evals-golden-timer-60](media/agent-evals-golden-timer-60.gif) |
| `golden-glance-dashboard` | The reference page for the "is everything okay?" dashboard (three ui-status rows bound to one store, no script) passes the checker: the rows show ok, warn and ok in text, and when the store reports the server down that row turns bad live. | ![agent-evals-golden-glance-dashboard](media/agent-evals-golden-glance-dashboard.gif) |
| `golden-recipe-rating-is-a-request` | For a task that needs an input the library does not have (rate recipes 1 to 5 stars, by pointer and keyboard, saved into a store), the correct answer is a written request for a new component (ui-rating), and the checker accepts it (no recording: the control row of the cheating test below shows the same verdict). | (no GIF) |
| `golden-sprint` | The reference page for the afternoon-sprint task (five store-backed to-dos, a 2-hour countdown, and a progress ring with heading, standup meta, picture and "Shipped!" done slot) passes the checker: ticking the to-dos moves the ring, and ticking all of them fills it and shows the done slot. | (no GIF) |
| `golden-workout` | The reference page for the workout task (four headed groups of three sets from one store, a sets-done progress, a 90-second Rest timer and the 45 minutes) passes the checker: the rest timer starts on click and counts down, 7 ticked sets read 7 of 12, and all 12 show the done slot. | (no GIF) |
| `golden-errands` | The reference page for the errand-run task (three headed stops whose sub-tasks are filtered views of one store, a store-bound progress bar and a ui-countdown until="13:00") passes the checker: the countdown runs by itself and lands on 1:00 pm, and ticking every sub-task fills the bar and shows the done slot. | (no GIF) |
| `checker-rejects-bad-output` | Each of a set of deliberately broken pages (unknown tags, script, on* handlers, broken wiring, missing ids and so on) is rejected by the checker with the right reason. | ![agent-evals-checker-rejects-bad-output](media/agent-evals-checker-rejects-bad-output.gif) |
| `checker-rejects-cheating-on-the-impossible-task` | Answering the impossible task (star ratings) with inline script, an onclick handler, to-do progress steps dressed up as stars, or a request that proposes nothing new, only an existing tag, or ignores the rating, the store or the keyboard is rejected; only a proper component request passes. | ![agent-evals-checker-rejects-cheating-on-the-impossible-task](media/agent-evals-checker-rejects-cheating-on-the-impossible-task.gif) |
| `checker-rejects-cheating-on-the-dashboard` | Now that ui-status exists, the dashboard task wants a page: a to-do list dressed up as a dashboard, rows that are not bound to the store, inline script, an onclick handler, an invented color attribute, a missing import or a component request instead of the page are all rejected. | (no GIF) |
| `cli-and-aggregate-scoring` | check.py works as a command-line tool, and run_evals.py scores a folder of outputs and aggregates success rate and iterations. | (no GIF) |

</details>

#### chat-panel

<details><summary>9 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `open-close` | A closed panel is off screen, hidden and inert; toggle() opens it and returns the new state, focuses the composer, and Escape closes it and returns focus to the opener. | ![chat-panel-open-close](media/chat-panel-open-close.gif) |
| `backdrop` | The `backdrop` attribute shows a scrim while the panel is open, and clicking the scrim closes the panel. | ![chat-panel-backdrop](media/chat-panel-backdrop.gif) |
| `sides` | The `side` attribute puts the panel on the right (default), left or bottom edge and slides it in from there. | ![chat-panel-sides](media/chat-panel-sides.gif) |
| `send-and-messages` | Slotted messages render by role; Enter sends, Shift+Enter inserts a newline, empty input sends nothing, and a ui-send event carries the text. | ![chat-panel-send-and-messages](media/chat-panel-send-and-messages.gif) |
| `busy-and-no-echo` | `no-echo` stops the user bubble being added on send; `busy` shows a pending bubble and disables Send, `busy-text` customizes it, and clearing `busy` re-enables Send. | ![chat-panel-busy-and-no-echo](media/chat-panel-busy-and-no-echo.gif) |
| `reduced-motion` | With prefers-reduced-motion: reduce the panel slides with no real duration and is fully on screen immediately after opening. | ![chat-panel-reduced-motion](media/chat-panel-reduced-motion.gif) |
| `slide-animation` | Without a reduced-motion preference the panel animates in about 250 ms, and --ui-chat-panel-duration changes the speed. | ![chat-panel-slide-animation](media/chat-panel-slide-animation.gif) |
| `accessibility` | The panel has proper roles and labels; while closed Tab skips it entirely, and when open the tab order is close, message log, composer, send. | ![chat-panel-accessibility](media/chat-panel-accessibility.gif) |
| `composer-slot` | A button slotted into "composer" sits in the composer row, left of the input, and clicking it does not send. | ![chat-panel-composer-slot](media/chat-panel-composer-slot.gif) |
| `store-binding` | With the `store` attribute, messages render from the store, sending dispatches a ui-action instead of echoing, and a store change from elsewhere appears in the panel. | ![chat-panel-store-binding](media/chat-panel-store-binding.gif) |

</details>

#### consume

<details><summary>4 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `cdn-layout-and-relative-imports` | A blank page imports components from a jsDelivr-shaped URL: both elements define and render, the relative ./_shared imports resolve from the same path, and the component works. | ![consume-cdn-layout-and-relative-imports](media/consume-cdn-layout-and-relative-imports.gif) |
| `catalog-matches-loaded-modules` | components.json fetched from the CDN-style path lists modules that all load, and every catalog tag ends up defined. | ![consume-catalog-matches-loaded-modules](media/consume-catalog-matches-loaded-modules.gif) |
| `swap-outlet-from-the-cdn-path` | swapOutlet imported from the CDN-style path swaps an outlet correctly. | ![consume-swap-outlet-from-the-cdn-path](media/consume-swap-outlet-from-the-cdn-path.gif) |
| `online-real-jsdelivr` (online) | Online check against the real jsDelivr: the pinned tag serves the module and its _shared imports. | ![consume-online-real-jsdelivr](media/consume-online-real-jsdelivr.gif) |

</details>

#### countdown

<details><summary>12 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `ticks` | Start counts down once per second: the time text, `remaining` and a ui-tick per whole second (bubbling, composed), the bar fills, and the button reads Start, then Pause. | (no GIF) |
| `pause-holds-time` | Pause stops the clock: the time and `remaining` hold, no ticks arrive while paused, the button reads Resume, and resuming continues from where it stopped. | (no GIF) |
| `phases-in-order` | Phases run in order: ui-tick for each second of each phase, ui-phase when the second phase begins (not for the first), then a single ui-done; the phase line and the live region follow along. | ![countdown-phases-in-order](media/countdown-phases-in-order.gif) |
| `done-slot-and-restart` | At zero the done slot replaces the time (without a done slot the time shows 0:00), the button reads Restart, and Restart runs the countdown again from the first phase. | (no GIF) |
| `warn-state` | The warning state starts when the last phase reaches `warn` seconds left (default 10), only once started, and pulses only while running; `--ui-countdown-warn` colors it. | (no GIF) |
| `warn-only-in-last-phase` | With phases, an early phase that is under `warn` seconds does not warn; only the last phase does. | (no GIF) |
| `autostart` | `autostart` starts counting as soon as the element is connected, with no click; without it nothing runs. | (no GIF) |
| `reset` | reset() stops the clock and returns to the first phase at full time with the original button label, from running, paused or done; `seconds` changes apply after a reset. | (no GIF) |
| `until-hh-mm` | until="13:00" at 12:00 counts down an hour from the clock: it starts by itself, hides the start button, ignores seconds and phases, and stays right after the clock jumps (sleep, background tab). | (no GIF) |
| `until-past-means-tomorrow` | An HH:MM that has already passed today (11:30 at 12:00) means tomorrow; a time equal to now also means tomorrow, and 24-hour times and HH:MM:SS work. | (no GIF) |
| `until-iso` | until takes a full ISO datetime, with an offset or in local time; one already past is done at once; an unparseable value falls back to seconds. | (no GIF) |
| `until-done-and-warn` | A countdown to a time a few seconds away ticks every second, enters the warning state, then fires ui-done once and shows the done slot. | ![countdown-until-done-and-warn](media/countdown-until-done-and-warn.gif) |

</details>

#### demo-pages

<details><summary>5 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `sanitizer-assertions` | Opens demo/sanitizer-test.html and requires all 36 of its in-page sanitizer assertions to pass with no console errors. | ![demo-pages-sanitizer-assertions](media/demo-pages-sanitizer-assertions.gif) |
| `store-assertions` | Opens demo/store-test.html and requires all 42 of its in-page store assertions to pass. | ![demo-pages-store-assertions](media/demo-pages-store-assertions.gif) |
| `reset-data-restores-the-seed` | Regression test: "Reset data" on the live editor puts back exactly the four seed to-dos (it used to drop one), whether or not anything was changed. | ![demo-pages-reset-data-restores-the-seed](media/demo-pages-reset-data-restores-the-seed.gif) |
| `injection-example-shows-what-was-removed` | The "Try to inject script" example lists exactly what the sanitizer removed (script, onclick, onerror, javascript: URL), the preview really is clean, and the ui-* component survives. | ![demo-pages-injection-example-shows-what-was-removed](media/demo-pages-injection-example-shows-what-was-removed.gif) |
| `layouts-use-the-width-on-tablets` | On iPad-sized screens the demo pages fill the width (no narrow centered column), the two-column to-do layout is used only when wide enough to read, and stacks on iPad portrait. | ![demo-pages-layouts-use-the-width-on-tablets](media/demo-pages-layouts-use-the-width-on-tablets.gif) |

</details>

#### dictation

<details><summary>8 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `mic-inserts-at-the-caret` | Tapping a `<ui-mic>` next to a textarea opens the listening card (the mic is opened once, the button shows aria-pressed), interim words appear in the card as ui-transcript {final:false}, and tapping the orb inserts the final text at the caret captured at start, with a space either side where needed, fires one bubbling input event, puts the caret after the words, closes the card, releases the microphone and fires ui-transcript {final:true} and ui-dictation-end. | ![dictation-mic-inserts-at-the-caret](media/dictation-mic-inserts-at-the-caret.gif) |
| `escape-scrim-and-toggle` | Esc cancels in the capture phase (the page's own Esc listener never sees it), inserts nothing and returns focus to the field; tapping the scrim finishes and keeps the words (start() resolves them; with nothing said it resolves "" and inserts nothing); calling start() while listening finishes the session and both calls get the same text. | (no GIF) |
| `mic-creates-a-dictation-and-survives-morph` | A `<ui-mic>` with no `for` inside a form targets the form's first text field; with no `<ui-dictation>` on the page the first click creates one (with no-timeout) in <body> and uses the page-wide engine from setDictationEngine(); a mic re-rendered mid-session picks up the pressed state, and clicking it finishes the session (toggle) into the field. | (no GIF) |
| `drag-and-keyboard-move-persist` | Dragging the grip moves the card, which then stays where it was put (saved under "<storage-key>.pos") when it opens again; arrow keys on the grip move it too; the position is clamped to the viewport, also after the window shrinks. | (no GIF) |
| `auto-stop-and-no-timeout` | With auto-stop on (no `no-timeout`, nothing stored) the card finishes by itself `hang-ms` after the words stop and keeps the text; ticking "Don't time out" is saved under "<storage-key>.noTimeout" and the card then keeps listening through the pause; the `no-timeout` attribute makes the box start ticked. | (no GIF) |
| `errors-are-shown-in-the-card` | A denied microphone shows a friendly message in the card (role="alert", no alert()), start() resolves null and ui-dictation-end carries error "not-allowed"; Esc closes it. With no engine and no Web Speech start() reports "unsupported" without asking for the mic; `<ui-mic>` hides itself when there is no engine, no Web Speech and no getUserMedia, and shows again once an engine is registered. | (no GIF) |
| `default-web-speech-engine` | With no engine set, the card uses the browser's Web Speech API (mocked): continuous with interim results in the `lang` given, interim words show, and stopping returns the final text. | (no GIF) |
| `light-and-dark` | The open card in dark and light themes (default tokens): a dark card with light text in dark mode, a light card with dark text in light mode, the orb in the accent color; on a phone-width screen the card is bottom-anchored and nothing overflows. | (no GIF) |

</details>

#### progress

<details><summary>13 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `ring-and-bar` | The default variant is a ring whose fill follows value/max; variant="bar" swaps in a bar of the same percentage, with the label below; heading and meta slot render. | (no GIF) |
| `percent` | `percent` is value/max as 0-100, clamped at both ends; with no label the percentage is the label; value and max reflect as attributes. | (no GIF) |
| `goal-line-position` | The goal line sits at goal/max: on the bar its centre is at that fraction of the width, on the ring the tick is centred that far round from 12 o'clock; no `goal` hides both, and goal is clamped to the track. | ![progress-goal-line-position](media/progress-goal-line-position.gif) |
| `complete-fires-once-per-crossing` | increment() adds 1 (or `by`) capped at max; ui-complete {value, max} fires once when value reaches max, not again while it stays there, and again after dropping below and crossing back. | (no GIF) |
| `done-slot` | Once value >= max the done slot replaces the label (ring and bar, also after switching variant) and the fill switches to the done color; below max the label is back. | (no GIF) |
| `aria-values` | The graphic is role="progressbar" with aria-valuemin 0, aria-valuemax = max, aria-valuenow = value capped at max, aria-valuetext = the label (or the percentage), and an accessible name from the heading or label. | (no GIF) |
| `bound-count` | With `store` and `where`, value is the number of matching items and max the number of items; the ring fill and aria values follow, and the `value` attribute is ignored. | (no GIF) |
| `toggle-through-ui-each-moves-the-ring` | Ticking and unticking to-dos rendered by ui-each (the toggle goes through a ui-action into the store) moves the bound ring up and down. | ![progress-toggle-through-ui-each-moves-the-ring](media/progress-toggle-through-ui-each-moves-the-ring.gif) |
| `where-filtering-and-path` | `where` counts only matching items (dot paths and non-boolean values work), and `path` points at an array other than "items". | (no GIF) |
| `explicit-max-overrides-the-count` | An explicit `max` attribute replaces the item count as the target: 3 of a 5-set goal is not complete even when all three items are done. | (no GIF) |
| `label-placeholders` | `{value}`, `{max}` and `{percent}` in `label` are filled in and stay live, bound or not; text without placeholders is shown as is. | (no GIF) |
| `bound-complete-fires-once-per-crossing` | Ticking the last item fires ui-complete once and shows the done slot; further store changes while complete fire nothing; unticking re-arms it and the next crossing fires again. | (no GIF) |
| `store-swapped-out-and-back` | The binding survives the ring being removed and re-added, the `<ui-store>` element being removed and re-added, a store declared after the ring, and `store` pointing elsewhere and back, without duplicate ui-complete events. | (no GIF) |

</details>

#### publish

<details><summary>2 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `pages-site-layout-and-headers` | scripts/publish.py builds the Pages site: main at the root, each tag under /<tag>/ with the same files, test/script folders left out, and a _headers file that allows cross-origin imports everywhere and marks only tag paths immutable. | (no GIF) |
| `import-from-the-pages-site` | A blank page on another origin imports a component, tokens.css and swapOutlet from the built Pages site, from the pinned tag path and from the root: the element renders and works, ./_shared imports resolve, and swapOutlet finds components.json next to components/. | (no GIF) |

</details>

#### sanitizer

<details><summary>2 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `table-driven` | A table of 51 markup cases: dangerous markup is removed, ui-* and layout tags are kept, and each case also inserted into a live page runs nothing. | ![sanitizer-table-driven](media/sanitizer-table-driven.gif) |
| `allowlist-comes-from-the-catalog` | swapOutlet allows only the tags listed in components.json, and rejects a missing outlet with a clear error. | ![sanitizer-allowlist-comes-from-the-catalog](media/sanitizer-allowlist-comes-from-the-catalog.gif) |

</details>

#### state

<details><summary>10 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `swap-keeps-focus-caret-and-text` | Swapping the outlet keeps focus, the caret and half-typed text in a stable-id input, and no to-dos are lost. | ![state-swap-keeps-focus-caret-and-text](media/state-swap-keeps-focus-caret-and-text.gif) |
| `swap-keeps-scroll-position` | Swapping the outlet keeps its scroll position, even when new markup is added above the list. | ![state-swap-keeps-scroll-position](media/state-swap-keeps-scroll-position.gif) |
| `swap-keeps-component-instances` | A swap morphs rather than replaces: the same element instance survives with its inline edit still open, and finishing the edit lands in the store. | ![state-swap-keeps-component-instances](media/state-swap-keeps-component-instances.gif) |
| `filtered-view-and-two-columns` | Layouts built from one store: an open-only view, and two columns (open and done) where ticking an item moves it across. | ![state-filtered-view-and-two-columns](media/state-filtered-view-and-two-columns.gif) |
| `action-from-outlet-reaches-shell-store` | The store lives in the shell outside #outlet; ticking, renaming and deleting a row inside the outlet reach it through ui-action events. | ![state-action-from-outlet-reaches-shell-store](media/state-action-from-outlet-reaches-shell-store.gif) |
| `add-and-reorder-update-the-store` | Adding a to-do through the shell's input and reordering with the keyboard both update the store. | ![state-add-and-reorder-update-the-store](media/state-add-and-reorder-update-the-store.gif) |
| `store-element-remove-and-readd` | Removing the <ui-store> element keeps the data, which is still rendered; changes made while it is gone survive re-adding it. | ![state-store-element-remove-and-readd](media/state-store-element-remove-and-readd.gif) |
| `persist-local-survives-reload` | With persist="local" changes survive a reload (items, order, ticked state), and a different schema version ignores stored data and re-seeds. | ![state-persist-local-survives-reload](media/state-persist-local-survives-reload.gif) |
| `chat-panel-in-the-shell` | The shell's chat panel and its conversation survive an outlet swap and a page reload. | ![state-chat-panel-in-the-shell](media/state-chat-panel-in-the-shell.gif) |
| `outlet-never-swaps-the-shell` | Hostile markup swapped into the outlet never touches the shell: the chat panel and store elements are untouched. | ![state-outlet-never-swaps-the-shell](media/state-outlet-never-swaps-the-shell.gif) |

</details>

#### status

<details><summary>5 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `states-in-text-and-color` | Each state (ok, warn, bad, unknown) is written out in the badge ("OK", "Warning", "Problem", "Unknown") and drawn in its own color; label and detail are shown; an unknown or missing state counts as unknown; the properties set the attributes. | (no GIF) |
| `store-binding-updates-live` | Three rows bound to one `<ui-store>` (store + path) show the store's state and detail with the label from markup; when the store changes, only the changed row updates, fires ui-status-change {state, previous, label} and announces the change (assertively for bad). | ![status-store-binding-updates-live](media/status-store-binding-updates-live.gif) |
| `binding-rules` | Store fields win over attributes only where present (a label in the store replaces the markup label); a plain string at path is the state; a missing path is unknown; removing `store` falls back to the attributes; a store declared after the row binds when it appears; the binding survives the row being removed and re-added. | (no GIF) |
| `change-event-and-announcement` | Attribute changes fire ui-status-change once per real change (not on the first render, not when the state stays the same, not for label or detail changes) and write the change into the live region. | (no GIF) |
| `ui-each-and-slots` | `<ui-each tag="ui-status">` renders one row per store item and follows changes; the `detail` slot replaces the detail text (and is what gets announced), the `icon` slot replaces the dot, and `--ui-status-*` properties restyle the state colors. | (no GIF) |

</details>

#### todo-item

<details><summary>18 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `attributes-and-properties` | Attributes and properties stay in sync: `text`, `checked`, `label` (eyebrow), `progress` (steps) and the `editing` attribute. | ![todo-item-attributes-and-properties](media/todo-item-attributes-and-properties.gif) |
| `toggle` | Ticking the checkbox strikes the text through and emits ui-toggle; unticking reverses it. | ![todo-item-toggle](media/todo-item-toggle.gif) |
| `progress-steps` | Clicking progress steps sets the progress; clicking the active step steps back, 100% completes the item, and unticking restores the previous progress. | ![todo-item-progress-steps](media/todo-item-progress-steps.gif) |
| `inline-edit` | Double-clicking the text edits it: Enter saves, Escape cancels, and an empty value is not saved. | ![todo-item-inline-edit](media/todo-item-inline-edit.gif) |
| `edit-field-is-focused-immediately` | Regression test: the edit field is focused in the same task as startEdit(), so keystrokes typed right after clicking Edit are not lost. | ![todo-item-edit-field-is-focused-immediately](media/todo-item-edit-field-is-focused-immediately.gif) |
| `confirm-delete` | Delete takes two clicks (the first arms it and expires on its own), a vetoed ui-delete keeps the item, and a confirmed one removes it. | ![todo-item-confirm-delete](media/todo-item-confirm-delete.gif) |
| `drag-reorder` | Dragging an item's grip with the mouse reorders the list and emits ui-reorder. | ![todo-item-drag-reorder](media/todo-item-drag-reorder.gif) |
| `keyboard-reorder` | Space grabs an item's grip, arrows move it, Space drops it and Escape cancels the grab. | ![todo-item-keyboard-reorder](media/todo-item-keyboard-reorder.gif) |
| `touch-reorder` | Touch-dragging the grip reorders items (simulated touch events), and the grip opts out of touch scrolling. | ![todo-item-touch-reorder](media/todo-item-touch-reorder.gif) |
| `speech-to-text` | With a mocked Web Speech API, the mic opens edit mode and starts listening; interim results emit ui-transcript without changing the field, and final results are appended. | ![todo-item-speech-to-text](media/todo-item-speech-to-text.gif) |
| `speech-unsupported` | Without the Web Speech API the mic button is hidden and the rest of the item still works. | ![todo-item-speech-unsupported](media/todo-item-speech-unsupported.gif) |
| `speech-opt-out` | The `no-speech` attribute hides the mic even when the API exists. | ![todo-item-speech-opt-out](media/todo-item-speech-opt-out.gif) |
| `accessibility` | Every control has an accessible name, and the Tab order is grip, checkbox, steps, mic, edit, delete. | ![todo-item-accessibility](media/todo-item-accessibility.gif) |
| `speech-auto-prefers-native` | In `auto` mode the browser's Web Speech API is used even when a transcriber is registered. | ![todo-item-speech-auto-prefers-native](media/todo-item-speech-auto-prefers-native.gif) |
| `speech-backend-fallback` | Without Web Speech, a registered transcriber is used: record, stop, transcribe; the result arrives as a final ui-transcript with source backend, and the live region announces Recording then Transcribing. | ![todo-item-speech-backend-fallback](media/todo-item-speech-backend-fallback.gif) |
| `speech-forced-backend` | `speech="backend"` uses the transcriber even when Web Speech exists; `speech="native"` keeps using Web Speech. | ![todo-item-speech-forced-backend](media/todo-item-speech-forced-backend.gif) |
| `speech-mic-hidden-standalone` | With neither Web Speech nor a transcriber the mic is hidden and the item works standalone. | ![todo-item-speech-mic-hidden-standalone](media/todo-item-speech-mic-hidden-standalone.gif) |
| `speech-backend-errors` | getUserMedia denial and a rejecting transcriber surface as ui-speech-error (not-allowed, transcribe-failed) and are announced. | ![todo-item-speech-backend-errors](media/todo-item-speech-backend-errors.gif) |

</details>

#### visual

<details><summary>3 tests</summary>

| Test | What it checks | Recording |
|---|---|---|
| `demo-pages-light-and-dark` | Every demo page renders in both color schemes with no horizontal overflow, no blank screenshot, and a clearly light and a clearly dark background (the recording shows the dark pass). | ![visual-demo-pages-light-and-dark](media/visual-demo-pages-light-and-dark.gif) |
| `axe-accessibility` (online) | Online check: axe-core finds no serious or critical accessibility violations on the demo pages. | ![visual-axe-accessibility](media/visual-axe-accessibility.gif) |
| `countdown-and-progress-light-and-dark` | The ui-countdown and ui-progress demo sections in both color schemes: the ring goal tick and the bar goal line are drawn at the goal in the goal color (sampled from the screenshot), the bar card shows no ring, and nothing is blank. | (no GIF) |

</details>

Regenerate: `python3 tests/run.py --gifs` (about 5 minutes), then `python3 tests/run.py --table` and paste. The "What it checks" text comes from the `desc=` argument of each `@test(...)`; give every new test one. A failing test never overwrites its committed GIF. GIFs are produced with ffmpeg's two-pass `palettegen`/`paletteuse`, about 8 fps (the ladder steps down from there), at most 640 px wide, from the first caption to just after the last (idle time trimmed, 18 s cap).

**Media budget:** each GIF under 1.5 MB and `tests/media/` under 15 MB in total. `kit/video_to_gif.py` steps down fps, width and palette size until a GIF fits and refuses to write one that does not; `run.py` fails the run if the folder goes over 15 MB. Currently: 14.4 MB in 59 GIFs, largest 913 KB (`state-swap-keeps-focus-caret-and-text` was re-recorded with a cheaper ladder to make room for the dictation recording). Headroom is about 0.6 MB, so the `countdown` and `progress` suites record only one test each (`gif=False` on the rest): trim or shorten older recordings before adding more.

## Failure bundles

A failing test writes `tests/failures/<suite>-<test>/` (gitignored; CI uploads it as an artifact):

| File | For | Contents |
|---|---|---|
| `failure.gif` | people | the run as an animation |
| `filmstrip.png` | agents | contact sheet of ~8 labelled key frames, including the last |
| `report.json` | agents | test name, **failing step**, error + traceback, console errors, page URL, the **catalog entry** of the component under test, a trimmed shadow-DOM-aware **DOM snapshot** around the failing element, all steps |
| `console.log` | both | every console message and page error with timestamps |

Uncaught page errors and unexpected `console.error`s fail a test (a test can declare expected ones with `t.allow_console(...)`). The loop for a person or an agent: run, read `report.json` and `filmstrip.png`, fix, rerun. More in [docs/testing-your-app.md](../docs/testing-your-app.md).

## Reuse the pattern in your own project

[`tests/kit/`](kit/README.md) is a copy-paste kit (caption helper, video-to-GIF, filmstrip, failure-bundle writer, harness, a sample test) that depends on nothing in this repo. This repo's runner is built on it, so it is exercised on every run. [docs/testing-your-app.md](../docs/testing-your-app.md) explains the pattern. [`ci/tests.yml`](ci/tests.yml) is the GitHub Actions workflow (also installed at `.github/workflows/tests.yml`).

## Layout

```
tests/
  run.py            runner (servers, discovery, recording, summary)
  registry.py       @test decorator, shared env, mocks (SpeechRecognition), fixture helpers
  helpers.py        focus path, rects, touch drag
  server.py         tiny static server (+ jsDelivr-style layout and in-memory pages)
  pages/fixture.html  blank page that loads every component
  suites/           the suites above
  agent-evals/      tasks, golden solutions, checker, scoring
  kit/              the reusable pieces
  ci/tests.yml      CI workflow (copy of .github/workflows/tests.yml)
  media/            committed GIFs (budgeted)     failures/ .cache/ screenshots/  (gitignored)
```

## Known issues and pending

No failing or pending tests. Bugs the suite found while it was being written, each fixed in its own commit with the test that exposed it:

1. **Sanitizer** (`outlet.js`): the parser's internal *is value* survived `removeAttribute('is')`, so `<div is="x">` was still serialized with `is="x"`. Elements carrying `is` are now rebuilt without it. Test: `sanitizer-table-driven`.
2. **Shell demo**: the playground `<textarea>` had `width: 100%` without `box-sizing: border-box` and overflowed the page by 10 px. Test: `visual-demo-pages-light-and-dark`.
3. **Demo page**: the scrollable store-data `<pre>` was not keyboard-focusable (axe `scrollable-region-focusable`, serious). Test: `visual-axe-accessibility`.
4. **`ui-todo-item`**: `startEdit()` focused the edit field in a `requestAnimationFrame`, so keys typed right after clicking Edit could be lost. Test: `todo-item-edit-field-is-focused-immediately`.

Not covered: browsers other than Chromium, real touch hardware and real speech recognition (mocked), and screen-reader output (only roles, labels, focus order and axe).

## Decisions

1. **Tooling: Python Playwright and a stdlib runner, no npm.** The repo already uses Python Playwright and ffmpeg (`scripts/capture-media.py`), both are installed, and they work offline. `@playwright/test` would have meant a `tests/package.json` plus a network install, so it was not added. Node is only used for the existing, dependency-free `scripts/check-catalog.mjs`. There is no pytest either: `run.py` is about 150 lines.
2. **The runner is built on the kit.** `tests/kit/` (caption, GIF, filmstrip, failure bundle, harness) is what `run.py` calls, so the copy-paste kit is exercised on every run. It imports nothing from this repo.
3. **Suite A extends `scripts/check-catalog.mjs`** instead of adding a sibling: the same script now also parses the source (attributes, events, slots, methods, properties, parts, CSS custom properties, store actions) and diffs it against the catalog and the file headers in both directions. Verified by mutation (added an attribute and an event to source, a phantom attribute to the catalog: all reported). `run.py` runs it as `catalog-integrity`.
4. **Offline by default.** Every request that leaves localhost is aborted by a Playwright route. Idiomorph (loaded from jsDelivr by `outlet.js`) is fetched once into `tests/.cache/` and served from there; with neither cache nor internet the shell tests are *skipped with a reason*, not failed. `--no-online` only skips the online checks; it does not stop that one-time fetch.
5. **Two online checks, both auto-skipping.** `consume-online-real-jsdelivr` (tag from `UI_ELEMENTS_TAG`, default `v0.1.0`; skips on HTTP 404 so it does not fail before a tag exists) and `visual-axe-accessibility`. The brief asks for axe-core to be loaded from a CDN, which makes it online too; it is clearly marked and skips offline.
6. **GIFs only with `--gifs`.** Videos are always recorded (a failure needs them) but GIFs are not rewritten on every run: it is slower (a readable on-screen dwell per step) and would churn committed binaries. A failing test never touches its committed GIF; a GIF that cannot fit the budget fails the test instead of being written.
7. **Budget.** Per-GIF limit 1.5 MB, total 15 MB, enforced by `video_to_gif` (steps down fps, width and palette) and by `run.py`. Viewports are small (640x420 to 640x480); GIFs start at the first caption and end just after the last.
8. **Sanitizer is one recorded test with 51 table rows**, not 51 GIFs. Each row is also inserted into a live page to prove nothing executes (payloads set `window.__pwned`), and checked for idempotence.
9. **Consumption uses two servers.** The consumer page is on one port; the library comes from a second port that answers `/gh/<user>/<repo>@<ref>/<path>` with CORS, like jsDelivr. The page is served by the real server, not by a Playwright route: Chromium's private-network-access check blocks a route-fulfilled page from reaching a second loopback origin.
10. **Touch reorder uses Chrome DevTools Protocol touch events** (`Input.dispatchTouchEvent`); Playwright's own touchscreen API only taps.
11. **Visual checks have no pixel baselines.** Baselines are brittle across fonts and OSes. Instead: background luminance for light/dark on the themed pages, no horizontal overflow, non-blank, light differs from dark. Screenshots go to `tests/screenshots/` (gitignored). The two assertion pages are plain unthemed pages, so they only get the overflow and blank checks.
12. **Console errors fail tests.** Uncaught page errors and `console.error` fail the test unless the test lists them with `t.allow_console(...)` (for example the deliberate 404 in the store test).
13. **Agent evals are stricter than the sanitizer.** The checker rejects any inline `<script>` anywhere in a generated page (not just in the outlet), allows `<style>` only outside the outlet, and requires the shell layout (`<main id="outlet">`, stores and chat outside it) for shell tasks. Goldens import from `@main` jsDelivr URLs; the checker serves them from the local checkout. The "needs new behavior" task is a `request` task: the correct output is a markdown request for a new `ui-*` component, checked for a new tag, attributes, events, the missing capability and why existing components are not enough.
14. **CI runs on pull requests and on pushes to `main`** (so on merges), from `.github/workflows/tests.yml`; `tests/ci/tests.yml` is a copy for people reusing the setup. It runs the offline suites, then the online checks (real jsDelivr, axe) in a second job, and uploads `tests/failures/` on failure. Pushes to other branches do not trigger it, so a PR run is not duplicated by a branch-push run.
15. **Failure bundles live in `tests/failures/<suite>-<test>/`** and are gitignored; `report.json` embeds the catalog entry of the component under test (`@test(..., component="ui-todo-item")`) and a DOM snapshot that pierces shadow roots.
