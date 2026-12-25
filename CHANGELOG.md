# Changelog

## 3.4.3 — 2026-12-25

- Replaced the browser `window.confirm` popup on Clear with a centered compact confirmation card (`7 × 2.5 cm`) inside the side panel without covering or dimming the UI, warning that all text will be deleted.
- Added a 3-second auto-clear countdown toast after successful Copy or Insert that gradually deletes text word by word from the beginning to the end, with cancel support via button, `Esc`, manual editing, or new dictation.
- Added localized clear-warning, Cancel, and auto-clear strings across all 10 UI languages.

## 3.4.2 — 2026-12-22

- Include the MIT license and third-party icon notices in every extension ZIP.
- Declare the MIT license and copyright holder in project metadata and documentation.

## 3.4.1 — 2026-12-20

### Latest fixes

- Fixed duplicate recognition starts and cancellation while microphone permission is pending.
- Improved recorder tab recovery, Stop/Pause/Resume handling and window-specific commands.
- Kept clear-on-close drafts in panel memory and checked draft expiration when reading saved text.
- Fixed repeated paste-helper injection, frame selection, and unsafe editable-field fallback.
- Selected punctuation rules by dictation language and corrected Cyrillic word boundaries.
- Localized the recorder and context menu using the interface language.
- Fixed Windows ZIP packaging and added an archive-content check.
- Expanded automated regression tests and verified extension loading, consent, draft privacy and paste behavior in Chrome 159.

See [AUDIT.md](AUDIT.md) for the full audit and verification limits.

### Fixed before release

- Store zip is built by `npm run pack` with `manifest.json` at the archive root. Zip files are gitignored.
- Recognition runs in `recorder.html`. Closing the side panel stops the microphone after a few seconds and closes the recorder tab. Recorder tab ids survive a service-worker restart in `chrome.storage.session`.
- An error from the recorder is no longer immediately replaced by “stopped”. Autostart does not start recognition again on every port reconnect.
- Insert asks for `https://*/*` and `http://*/*` when the tab URL is hidden. Paste tries `insertText` first, then a DOM fallback, and looks through frames and open shadow roots.
- Removed `notifications` (nothing showed a recording toast). Removed the Ctrl+Delete and Ctrl+C overrides. Clear asks for confirmation. Insert shortcut is Ctrl+Shift+Enter. The empty-state overlay no longer blocks the textarea.
- “AI punctuation” is named smart punctuation. A question mark is added only when the question word starts the phrase.
- Interface language is separate from recognition language. Default comes from `chrome.i18n.getUILanguage()`. Drafts can be kept, cleared when the panel closes, or cleared after 7 days.
- `minimum_chrome_version` is 116. `content.js` is injected without `i18n.js`.

### Security / privacy

- Removed permanent `content_scripts` and broad `host_permissions`. Paste injects `content.js` via `chrome.scripting` only after Insert or context-menu paste; `optional_host_permissions` may be requested per origin, or for all http/https pages when the tab URL is unavailable.
- In-panel privacy consent gate (`privacyConsentAccepted`) before recording; packaged `privacy.html` policy page.
- Paste targets no longer include `password` or non-text input types (`number`, `date`, …).

### Fixed

- Side panel open state tracked with a `runtime.connect({ name: "sidePanel" })` port instead of `sidePanelOpen` in storage.
- In-panel shortcuts accept `Ctrl` or `Command` (`metaKey`).
- Commands no longer fall back to tab-level speech recognition. Speech recognition runs in the recorder tab.
- `navigator.clipboard.writeText` for copy (with `execCommand` fallback).
- `prefers-reduced-motion: reduce` disables orb/particle/wave animations.

### Docs

- README / CHECKLIST / `i18n.js` header synced with native `ru-RU` / `uk-UA` UI packs, macOS shortcut split, and MIT `LICENSE` file.
- Removed “shared punctuation” claim; punctuation regex packs remain in `i18n.js` (panel formatting).

## 3.4 — 2026-05-12

### Added

- **Pause** button — pauses recognition while keeping text; **Start** becomes **Resume**.
- `showTransientStatus()` — transient status line messages without resetting recording / pause mode.
- Standard **`SpeechRecognition`** fallback (from `webkitSpeechRecognition`) in the side panel.
- **`.visually-hidden`** for the hidden `<label>` on the text field.
- **ARIA**: `role="status"`, `aria-live="polite"`, `aria-hidden` on decorative nodes, `aria-label` on close, `role="dialog"` on microphone instructions.
- **`i18n.js`** — UI strings and smart-punctuation regex (`punctQuestionRe` / `punctExclaimRe`) for ten locales; exported as `globalThis.AppI18n` (side panel, content script, and optional service worker via `importScripts`).
- **Panel localization**: the selected recognition language drives the whole side panel UI (`applyAppLocale()` in `sidepanel.js`).
- **`background.js` localization**: recording-started notification title/body and context-menu “paste draft” depend on `chrome.storage.local.language`; menu title updates on language change (`chrome.contextMenus.update` with fallback to `createOrRefreshContextMenu` on error).
- **`scripting` permission** in `manifest.json`: when pasting from the context menu, if the tab has no content script, `background.js` injects `i18n.js` and `content.js` via `chrome.scripting.executeScript` (`sendPasteToTab`).

### Fixed

- **Close panel** — previously broken because `sender.tab` is always `undefined` for the side panel and `chrome.sidePanel.setOptions()` was not called. Now `window.close()` plus active-tab lookup in `background.js`.
- **Auto-capitalization** — uppercase after a period failed because `this.output.value.slice(-1)` returned a space, not `.`. Now uses `this.finalTranscript.trimEnd().slice(-1)`.
- **Loading punctuation `off`** — `if (result.autoPunctuation)` skipped the string `'off'`. Replaced with `!== undefined && !== null`.
- Transient messages (copy, clear, insert) no longer reset recording / pause UI.
- Pause / resume error paths restore state correctly.
- `recognitionError` from the background clears `isRecording` and `isPaused` before updating UI.
- Ignore repeated key events (`e.repeat`).
- Initial status text matches between HTML and JS (“ready to record” in the default locale).
- Status card starts with class `status-idle`.
- **`background.js` / `updateSettings`**: only provided fields are written — both `autoPunctuation` and `language` (partial update, no accidental language wipe).
- **`content.js`**: **high** punctuation uses the same language patterns as the panel (`globalThis.AppI18n.getPack(this.currentLanguage)`), not only raw `?` / `!` in STT output.

### Changed

- Buttons split into **recording** (Start, Pause, Stop) and **text** (Insert, Copy, Clear).
- Buttons show icon + label vertically; labels no longer hide in a narrow panel.
- Version in `manifest.json`, `sidepanel.html`, and docs set to **3.4**.
- `closeSidePanel()` stops recording and saves the draft before closing.
- `<title>` in `sidepanel.html`: **Voice to Text Pro** style (unified branding without “side panel” in the product name).
- **`manifest.json`** content script order **`["i18n.js", "content.js"]`**; side panel loads **`i18n.js`** then **`sidepanel.js`**.

---

## 3.3 — 2026-05-06

### Fixed (v3.3)

- `manifest.json`: version bump; side panel via **`side_panel`** and **`chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`** (open on extension icon click).

- `background.js`: `sendResponse` handling, messages, commands for side panel / content script, context menu, notifications, panel close via active tab.

- `content.js`: paste logic, conditions, last-editable tracking, paste into `input`, `textarea`, `contenteditable`.

- `content.js`: message handlers `startRecording`, `stopRecording`, `pasteSelection`, `updateSettings`.

- `sidepanel.js`: `insertBtn` handler.

- `sidepanel.js`: `none` normalized to `off` for punctuation mode.

- `sidepanel.js`: `chrome.runtime.connect()` replaced with `chrome.runtime.sendMessage()`.

- `sidepanel.js`: clear `saveTimeout` when closing the panel.

- `sidepanel.js`: text formatting / AI punctuation logic.

- `sidepanel.html`: UI and recording animation; removed dependency on missing `editorPlaceholder`.

- `styles.css`: `.hidden`, button styles, `prefers-reduced-motion`.

- `README.md`: requirements, limits, quick test, fix list.

### Improved (v3.3)

- Icons resized to 16×16, 48×48, 128×128.

- Softer handling of microphone, network, and missing content script errors.

- More reliable text draft persistence.

---

## 3.2 and earlier

- **3.2** — side panel, shortcuts, context menu (summary only; see repo history if available).
- **3.1** — first public branch with basic recognition.
