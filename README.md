# Voice-to-Text Pro 3.4.2

**Voice-to-Text Pro** is a Chrome extension that converts speech to text using the **Web Speech API**.

The draft and controls live in the **Chrome side panel**. Recognition runs in a **recorder tab** opened beside the current page, because the side panel cannot reliably use the microphone. The extension also provides smart punctuation (local rules, not a generative model), browser spell check, text insertion into web pages, clipboard actions, local draft saving, and separate interface and recognition languages.

---

## Features

### Speech Recognition

- High-quality speech-to-text recognition through the Web Speech API.
- Controls, editing, and the draft live in the Chrome side panel.
- Speech recognition runs in a recorder tab next to the page and keeps listening in the background after you allow the microphone.
- Supports interim and final recognition results.
- Continuous recognition with automatic restart after recognition interruptions.
- Inserts recognized text into editable fields on web pages.

### Supported Languages

| Language                | Code  |
| ----------------------- | ----- |
| Russian                 | ru-RU |
| English — United States | en-US |
| Ukrainian               | uk-UA |
| Spanish                 | es-ES |
| French                  | fr-FR |
| German                  | de-DE |
| Italian                 | it-IT |
| Japanese                | ja-JP |
| Korean                  | ko-KR |
| Chinese — Simplified    | zh-CN |

### Smart Punctuation

The extension includes four punctuation modes:

| Mode   | Description                                       |
| ------ | ------------------------------------------------- |
| Off    | Automatic punctuation is disabled                 |
| Low    | Minimal punctuation assistance                    |
| Medium | Balanced punctuation assistance                   |
| High   | Question mark only if the phrase starts with a question word; otherwise a period when the chunk is long enough |

Smart punctuation features:

- Automatic capitalization after sentence endings.
- Detection of `.`, `?`, `!`, `:`, `;`, `…`, and line breaks.
- Language-specific question words are checked only at the start of a recognition chunk. A period can still be added after each chunk (a pause), including in the middle of a sentence you have not finished.
- Language-specific regex packs live in `i18n.js`; the side panel applies them when formatting recognition results.

### UI Localization

Recognition language and interface language are separate:

- Web Speech API recognition language and the text field `lang` / spell-check language follow **Recognition language**.
- Side panel strings follow **Interface language**.
- The context menu follows the recognition language.
- The first-run default for both is `chrome.i18n.getUILanguage()`, mapped to the nearest supported locale.

### Text Tools

- Insert text into the currently focused field.
- Copy text to clipboard.
- Clear the current draft.
- Save the draft locally.
- Paste saved text through the context menu.

### Spell Check

The extension uses the built-in browser spell checker.

The spell check language follows the selected recognition language.

### Interface

- Modern Chrome Side Panel interface.
- Dark theme with animated background.
- Recording controls: Start, Pause, Resume, Stop.
- Text actions: Insert, Copy, Clear.
- Live word counter.
- ARIA support and accessibility features.
- Live status region.

---

## Keyboard Shortcuts

| Shortcut              | Action                         |
| --------------------- | ------------------------------ |
| `Ctrl+Shift+1`        | Start recording                |
| `Ctrl+Shift+2`        | Stop recording                 |
| `Ctrl+Shift+Enter`    | Insert text into focused field |
| `Ctrl+Shift+9`        | Open or close the side panel   |
| `Ctrl+C` in the field | Copy text                      |

On macOS:

- **Chrome commands** (`start` / `stop` / `toggle panel`) use `Command` instead of `Ctrl` (see `manifest.json` `mac` suggested keys).
- **In-panel Insert shortcut** accepts either `Ctrl` or `Command`. Use the Clear button to clear the whole draft.

---

## Installation

1. Download the release archive: `dist/Voice-to-Text-Pro-v3.4.2.zip` (build it with `npm run pack`).
2. Extract the archive.
3. Open Google Chrome.
4. Go to `chrome://extensions/`.
5. Enable **Developer mode**.
6. Click **Load unpacked**.
7. Select the folder that contains `manifest.json`.

---

## Usage

1. Click the extension icon to open the side panel.
2. Select the recognition language.
3. Select the punctuation mode if needed.
4. Click **Start** or press `Ctrl+Shift+1`.
5. Speak into the microphone.
6. Use **Pause**, **Resume**, or **Stop** when needed.
7. Click **Insert** to paste the recognized text into the active page.

Settings are saved automatically. The draft is saved according to the selected retention option. In the clear-on-close mode, the draft stays in the open panel only.

On first use, accept the in-panel privacy notice before recording. Speech recognition uses Google’s Web Speech service over the internet.

---

## Privacy

- **Speech:** audio is processed by Google’s Web Speech API (network required).
- **Drafts:** stored in `chrome.storage.local` on the device when persistence is enabled. Expired 7-day drafts are discarded when read.
- **Page access:** scripts are injected only after Insert or the context-menu paste action; optional host access may be requested for that site.
- **In-extension policy:** open `privacy.html` from the side-panel notice (or via `chrome.runtime.getURL("privacy.html")`).
- **Chrome Web Store Privacy Policy URL:** `https://averixor.github.io/Voice-to-Text-Pro/privacy.html`

---

## Local Storage

The extension uses `chrome.storage.local` for settings and draft persistence.

| Key                      | Description                                          |
| ------------------------ | ---------------------------------------------------- |
| `language`               | Recognition language (BCP 47)                    |
| `uiLanguage`             | Side panel interface language                    |
| `autoPunctuation`        | Punctuation level: `off`, `low`, `medium`, or `high` |
| `draftRetention`         | `keep`, `on-close`, or `7d`                      |
| `textDraft`              | Current text draft                               |
| `textDraftSavedAt`       | Unix time of the last draft save                 |
| `privacyConsentAccepted` | User accepted the in-panel privacy notice        |

---

## Project Structure

Main files:

| File                             | Description                                                 |
| -------------------------------- | ----------------------------------------------------------- |
| `manifest.json`                  | Manifest V3 configuration                                   |
| `background.js`                  | Service worker: commands, menu, recorder tab, paste injection |
| `recorder.html` / `recorder.js`  | Microphone and Web Speech API host                    |
| `sidepanel.html`                 | Side panel markup                                     |
| `sidepanel.js`                   | Main side panel logic                                       |
| `i18n.js`                        | Localization and punctuation rules                          |
| `content.js`                     | On-demand paste helper (injected after a user gesture)      |
| `privacy.html`                   | Privacy Policy (package copy; host publicly for CWS)        |
| `styles.css`                     | Styles and animations                                       |
| `icons/`                         | Extension icons                                             |
| `LICENSE`                        | MIT License                                                 |
| `README.md`                      | Project overview and usage guide                            |
| `CHANGELOG.md`                   | Version history                                             |
| `CHECKLIST_VOICE_TO_TEXT_PRO.md` | Release and manual testing checklist                        |

---

## Side Panel and Page Integration

The extension separates responsibilities clearly:

- **Side panel** — editing, settings, smart punctuation, and the draft.
- **Recorder tab** — microphone access and Web Speech API. It opens beside the page and stays in the background while you dictate.
- **Content script (on demand)** — inserting text into web pages after Insert or context-menu paste. Injected into frames the extension can reach; open shadow roots are walked when the focused field is inside one.
- **Storage** — settings and the draft in `chrome.storage.local`. Recorder tab ids live in `chrome.storage.session` until the browser session ends.

There is no permanent `content_scripts` registration. After a user gesture, the service worker injects `content.js` with `chrome.scripting`. If the tab URL is hidden, Insert asks for optional access to `http` and `https` pages instead of guessing an origin.

---

## Troubleshooting

### Microphone is not available

Chrome side panels cannot reliably use the microphone. This extension runs speech recognition in a background **extension tab**.

1. Press **Start** (or **Allow microphone**) in the side panel — Chrome’s mic prompt appears on **this tab** (where the panel is open).
2. Press **Allow** once. Permission is for the extension, not the website.
3. A recorder tab opens **next to your page**; after Allow you return here and it keeps listening in the background.
4. Press **Stop** — the recorder tab closes automatically.

### Recognition does not start

Check the following:

- A working microphone is connected.
- Microphone access is allowed.
- Internet connection is available.
- The selected language is supported by Chrome speech recognition.
- The browser supports the Web Speech API.

### Text does not insert

Try the following:

- Click inside the target field before inserting text.
- Use a standard `input`, `textarea`, or `contenteditable` field.
- Reload the tab and try again.
- Use the context menu paste option.

Some complex rich-text editors may block programmatic insertion.

### Interface language did not change

Try the following:

- Close and reopen the side panel.
- Change the language again.
- Reload the extension on `chrome://extensions/`.

---

## Tech Stack

- Web Speech API: `SpeechRecognition` / `webkitSpeechRecognition`
- Chrome Extensions Manifest V3
- Chrome Side Panel API
- `chrome.storage.local`
- `chrome.scripting`
- JavaScript ES6+
- Standalone `i18n.js`

---

## Requirements

- Google Chrome 116+
- Chrome Side Panel support
- Microphone
- Internet connection for speech recognition

---

## Updating

1. Replace the extension files.
2. Open `chrome://extensions/`.
3. Click **Reload** on **Voice-to-Text Pro**.
4. Reopen the side panel.

---

## Release

Build the store zip from the repo root so `manifest.json` is at the archive root:

```bash
npm run pack
```

On Windows the pack script uses the built-in `tar.exe`; on Unix it uses `zip` and `unzip`.

Output: `dist/Voice-to-Text-Pro-v3.4.2.zip` (gitignored). Publish that file on GitHub Releases; do not commit zip archives.

---

## License

Copyright © 2026 Averixor. Licensed under the [MIT License](LICENSE).

You may use, modify, and redistribute the software, including for commercial purposes, provided that the copyright and license notices are retained. Third-party icon license notices are available in [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt). Both license files are included in the release archive.

---

## Author

Averixor

---

## Українська версія

**Voice-to-Text Pro** — це розширення для Google Chrome, яке перетворює мовлення на текст за допомогою **Web Speech API**.

Розширення тримає чернетку і кнопки в **боковій панелі Chrome**. Розпізнавання йде у **вкладці рекордера** поруч зі сторінкою, бо панель не може надійно користуватися мікрофоном. Є розумна пунктуація (локальні правила, не генеративна модель), перевірка орфографії браузера, вставка на сторінку, буфер обміну і окремі мови інтерфейсу та розпізнавання.

---

## Основні можливості

### Розпізнавання мовлення

- Якісне розпізнавання мовлення через Web Speech API.
- Основний робочий процес відбувається в боковій панелі Chrome.
- Підтримка проміжних і фінальних результатів розпізнавання.
- Безперервне розпізнавання з автоматичним перезапуском після переривань.
- Вставка розпізнаного тексту в редаговані поля на веб-сторінках.

### Підтримувані мови

| Мова                 | Код   |
| -------------------- | ----- |
| Російська            | ru-RU |
| Англійська — США     | en-US |
| Українська           | uk-UA |
| Іспанська            | es-ES |
| Французька           | fr-FR |
| Німецька             | de-DE |
| Італійська           | it-IT |
| Японська             | ja-JP |
| Корейська            | ko-KR |
| Китайська — спрощена | zh-CN |

### Розумна пунктуація

Розширення має чотири режими пунктуації:

| Режим  | Опис                                            |
| ------ | ----------------------------------------------- |
| Off    | Автоматична пунктуація вимкнена                 |
| Low    | Мінімальна допомога з пунктуацією               |
| Medium | Збалансована допомога з пунктуацією             |
| High   | Розширена пунктуація з мовнозалежними правилами |

Можливості розумної пунктуації:

- Автоматична капіталізація після завершення речення.
- Розпізнавання `.`, `?`, `!`, `:`, `;`, `…` та переходів на новий рядок.
- Мовнозалежні шаблони питань і окликів, особливо в режимі High.
- Мовнозалежні regex-паки в `i18n.js`; бокова панель застосовує їх під час форматування результатів розпізнавання.

### Локалізація інтерфейсу

Обрана мова розпізнавання автоматично керує:

- мовою Web Speech API;
- мовою інтерфейсу бокової панелі;
- атрибутом `lang` текстового поля;
- мовою браузерної перевірки орфографії;
- локалізованими сповіщеннями;
- локалізованими пунктами контекстного меню.

### Інструменти роботи з текстом

- Вставка тексту в активне поле.
- Копіювання тексту в буфер обміну.
- Очищення поточної чернетки.
- Локальне збереження чернетки.
- Вставка збереженого тексту через контекстне меню.

### Перевірка орфографії

Розширення використовує вбудовану перевірку орфографії браузера.

Мова перевірки відповідає обраній мові розпізнавання.

### Інтерфейс

- Сучасна бокова панель Chrome.
- Темна тема з анімованим фоном.
- Кнопки керування записом: Start, Pause, Resume, Stop.
- Дії з текстом: Insert, Copy, Clear.
- Лічильник слів.
- Підтримка ARIA та доступності.
- Область живого статусу.

---

## Клавіатурні скорочення

| Комбінація      | Дія                                |
| --------------- | ---------------------------------- |
| `Ctrl+Shift+1`  | Почати запис                       |
| `Ctrl+Shift+2`  | Зупинити запис                     |
| `Ctrl+Shift+Enter`  | Вставити текст в активне поле      |
| `Ctrl+Shift+9`  | Відкрити або закрити бокову панель |
| `Ctrl+C` у полі | Копіювати текст                    |

На macOS:

- **Chrome commands** (`start` / `stop` / `toggle panel`) використовують `Command` замість `Ctrl` (див. `mac` у `manifest.json`).
- **Скорочення всередині панелі** (Start, Stop, Insert, Copy, Clear) приймають і `Ctrl`, і `Command`.

---

## Встановлення

1. Завантажте релізний архів: `Voice-to-Text-Pro-v3.4.2.zip`.
2. Розпакуйте архів.
3. Відкрийте Google Chrome.
4. Перейдіть за адресою `chrome://extensions/`.
5. Увімкніть **Developer mode**.
6. Натисніть **Load unpacked**.
7. Оберіть папку, у якій знаходиться `manifest.json`.

---

## Як користуватися

1. Натисніть на іконку розширення, щоб відкрити бокову панель.
2. Оберіть мову розпізнавання.
3. За потреби оберіть режим пунктуації.
4. Натисніть **Start** або `Ctrl+Shift+1`.
5. Говоріть у мікрофон.
6. Використовуйте **Pause**, **Resume** або **Stop** за потреби.
7. Натисніть **Insert**, щоб вставити розпізнаний текст на активну сторінку.

Усі налаштування та поточна чернетка зберігаються автоматично.

Під час першого запуску прийміть сповіщення про конфіденційність у панелі перед записом. Розпізнавання мовлення використовує сервіс Google Web Speech через інтернет.

---

## Конфіденційність

- **Мовлення:** аудіо обробляє Google Web Speech API (потрібна мережа).
- **Чернетки:** лише в `chrome.storage.local` на пристрої.
- **Доступ до сторінок:** скрипти інʼєктуються лише після Insert або пункту контекстного меню; за потреби запитується optional host access.
- **Політика в пакеті:** `privacy.html` (або `chrome.runtime.getURL("privacy.html")`).
- **Chrome Web Store:** у лістингу потрібен публічний HTTPS URL політики — розмістіть цей текст (або еквівалент) і вставте URL у форму магазину.

---

## Локальне сховище

Розширення використовує `chrome.storage.local` для налаштувань і збереження чернетки.

| Ключ                     | Опис                                                 |
| ------------------------ | ---------------------------------------------------- |
| `language`               | Обраний мовний код BCP 47                            |
| `autoPunctuation`        | Рівень пунктуації: `off`, `low`, `medium` або `high` |
| `textDraft`              | Поточна текстова чернетка                            |
| `privacyConsentAccepted` | Користувач прийняв сповіщення про конфіденційність   |

---

## Структура проєкту

Основні файли:

| Файл                             | Опис                                                       |
| -------------------------------- | ---------------------------------------------------------- |
| `manifest.json`                  | Конфігурація Manifest V3                                   |
| `background.js`                  | Service Worker для команд, меню, сповіщень та скриптів     |
| `sidepanel.html`                 | Розмітка бокової панелі                                    |
| `sidepanel.js`                   | Основна логіка бокової панелі                              |
| `i18n.js`                        | Локалізація та правила пунктуації                          |
| `content.js`                     | Paste-helper за жестом користувача                         |
| `privacy.html`                   | Політика конфіденційності (для CWS потрібен публічний URL) |
| `styles.css`                     | Стилі та анімації                                          |
| `icons/`                         | Іконки розширення                                          |
| `LICENSE`                        | Ліцензія MIT                                               |
| `README.md`                      | Огляд проєкту та інструкція користувача                    |
| `CHANGELOG.md`                   | Історія змін                                               |
| `CHECKLIST_VOICE_TO_TEXT_PRO.md` | Чеклист релізу та ручного тестування                       |

---

## Інтеграція бокової панелі та сторінки

Розширення чітко розділяє відповідальність:

- **Side Panel** — розпізнавання мовлення, редагування, налаштування та інтерфейс.
- **Content script (за потреби)** — вставка тексту після Insert або контекстного меню.
- **Shared storage** — обмін даними через `chrome.storage.local`.

Постійної реєстрації `content_scripts` немає. Після жесту користувача service worker за потреби інʼєктує `i18n.js` і `content.js` через `chrome.scripting` (і може запитати optional host access для цього origin).

---

## Усунення несправностей

### Мікрофон недоступний

Перевірте дозволи Chrome:

1. Натисніть іконку замка в адресному рядку.
2. Відкрийте налаштування сайту.
3. Знайдіть дозвіл для мікрофона.
4. Оберіть **Allow**.
5. Перезавантажте сторінку або розширення.

### Розпізнавання не запускається

Перевірте:

- чи підключений робочий мікрофон;
- чи дозволений доступ до мікрофона;
- чи є підключення до інтернету;
- чи підтримується обрана мова в Chrome speech recognition;
- чи підтримує браузер Web Speech API.

### Текст не вставляється

Спробуйте:

- клікнути в потрібне поле перед вставкою;
- використовувати стандартне поле `input`, `textarea` або `contenteditable`;
- перезавантажити вкладку;
- скористатися вставкою через контекстне меню.

Деякі складні rich-text редактори можуть блокувати програмну вставку.

### Мова інтерфейсу не змінилася

Спробуйте:

- закрити та знову відкрити бокову панель;
- повторно змінити мову;
- перезавантажити розширення на `chrome://extensions/`.

---

## Технологічний стек

- Web Speech API: `SpeechRecognition` / `webkitSpeechRecognition`
- Chrome Extensions Manifest V3
- Chrome Side Panel API
- `chrome.storage.local`
- `chrome.scripting`
- JavaScript ES6+
- Standalone `i18n.js`

---

## Вимоги

- Google Chrome 116+
- Підтримка Chrome Side Panel
- Мікрофон
- Підключення до інтернету для розпізнавання мовлення

---

## Оновлення

1. Замініть файли розширення.
2. Відкрийте `chrome://extensions/`.
3. Натисніть **Reload** біля **Voice-to-Text Pro**.
4. Повторно відкрийте бокову панель.

---

## Реліз

Рекомендована назва релізного архіву:

`Voice-to-Text-Pro-v3.4.2.zip`

---

## Ліцензія

Copyright © 2026 Averixor. Проєкт поширюється за умовами [ліцензії MIT](LICENSE).

Програмне забезпечення можна використовувати, змінювати та поширювати, зокрема з комерційною метою, за умови збереження повідомлень про авторські права та ліцензію. Ліцензії сторонніх іконок наведено у файлі [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt). Обидва ліцензійні файли входять до архіву релізу.

---

## Автор

Averixor
