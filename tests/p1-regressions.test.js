const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");

function loadScript(fileName, globals) {
  const context = vm.createContext({
    clearInterval,
    clearTimeout,
    console: {
      error() {},
      log() {},
      warn() {},
    },
    setInterval,
    setTimeout,
    ...globals,
  });
  context.globalThis = context;
  vm.runInContext(
    fs.readFileSync(path.join(projectRoot, fileName), "utf8"),
    context,
    { filename: fileName },
  );
  return context;
}

function recognitionEvent(transcript, isFinal) {
  return {
    resultIndex: 0,
    results: [
      {
        0: { transcript },
        isFinal,
      },
    ],
  };
}

test("side panel keeps manual edits when an interim result becomes final", () => {
  const context = loadScript("sidepanel.js", {
    chrome: {
      runtime: {
        connect() {
          return { name: "sidePanel" };
        },
        onMessage: { addListener() {} },
      },
    },
    document: {
      addEventListener() {},
    },
    window: {},
  });
  const SpeechToTextPro = vm.runInContext("SpeechToTextPro", context);
  const app = Object.create(SpeechToTextPro.prototype);
  let saveCount = 0;

  app.finalTranscript = "Original ";
  app.interimTranscript = "live words";
  app.output = {
    scrollHeight: 42,
    scrollTop: 0,
    value: "Edited live words",
  };
  app.formatText = (text) => `${text} `;
  app.saveTextDraft = () => {
    saveCount += 1;
  };
  app.updateEditorOverlay = () => {};
  app.updateStats = () => {};

  app.syncTranscriptFromOutput();
  app.applyRecorderChunks([{ transcript: "live words", isFinal: true }]);

  assert.equal(app.finalTranscript, "Edited live words ");
  assert.equal(app.output.value, "Edited live words ");
  assert.equal(app.output.scrollTop, 42);
  assert.equal(saveCount, 1);
});

test("side panel separates new speech from a manually edited draft", () => {
  const context = loadScript("sidepanel.js", {
    chrome: {
      runtime: {
        connect() {
          return { name: "sidePanel" };
        },
        onMessage: { addListener() {} },
      },
    },
    document: {
      addEventListener() {},
    },
    window: {},
  });
  const SpeechToTextPro = vm.runInContext("SpeechToTextPro", context);
  const app = Object.create(SpeechToTextPro.prototype);

  app.finalTranscript = "Old";
  app.interimTranscript = "";
  app.output = { scrollHeight: 0, scrollTop: 0, value: "Manual correction" };
  app.formatText = (text) => `${text} `;
  app.saveTextDraft = () => {};
  app.updateEditorOverlay = () => {};
  app.updateStats = () => {};

  app.syncTranscriptFromOutput();
  app.applyRecorderChunks([{ transcript: "new speech", isFinal: false }]);

  assert.equal(app.finalTranscript, "Manual correction ");
  assert.equal(app.output.value, "Manual correction new speech");
});

test("high punctuation marks a question only when it starts the phrase", () => {
  const context = loadScript("sidepanel.js", {
    chrome: {
      runtime: {
        connect() {
          return { name: "sidePanel" };
        },
        onMessage: { addListener() {} },
      },
    },
    document: {
      addEventListener() {},
    },
    window: {},
  });
  const SpeechToTextPro = vm.runInContext("SpeechToTextPro", context);
  const app = Object.create(SpeechToTextPro.prototype);
  app.autoPunctuationLevel = "high";
  app.finalTranscript = "";
  app.pack = {
    punctQuestionRe: /\b(what|how)\b/i,
    punctExclaimRe: /$^/,
  };

  assert.equal(app.formatText("what time is it"), "What time is it? ");
  app.finalTranscript = "";
  assert.equal(
    app.formatText("tell me what time it is"),
    "Tell me what time it is. ",
  );

  const src = fs.readFileSync(path.join(projectRoot, "sidepanel.js"), "utf8");
  assert.doesNotMatch(src, /action === "updateTranscript"/);
  assert.doesNotMatch(src, /action === "recognitionError"/);
  assert.doesNotMatch(src, /e\.code === "Delete"/);
  assert.doesNotMatch(src, /e\.code === "KeyI"/);
});

test("content paste helper rejects password fields", () => {
  const context = loadScript("content.js", {
    Node: { ELEMENT_NODE: 1 },
    chrome: {
      runtime: {
        onMessage: { addListener() {} },
        sendMessage() {
          return Promise.resolve();
        },
      },
    },
    document: {
      addEventListener() {},
    },
    window: {},
  });
  const VoiceToTextPasteHelper = vm.runInContext(
    "VoiceToTextPasteHelper",
    context,
  );
  const helper = Object.create(VoiceToTextPasteHelper.prototype);

  assert.equal(
    helper.isEditableElement({
      nodeType: 1,
      tagName: "INPUT",
      type: "password",
      disabled: false,
      readOnly: false,
    }),
    false,
  );
  assert.equal(
    helper.isEditableElement({
      nodeType: 1,
      tagName: "INPUT",
      type: "text",
      disabled: false,
      readOnly: false,
    }),
    true,
  );
});

test("background has no tab STT fallback helper", () => {
  const context = loadScript("background.js", {
    chrome: {
      commands: { onCommand: { addListener() {} } },
      contextMenus: {
        create() {},
        onClicked: { addListener() {} },
        removeAll() {},
        update() {},
      },
      runtime: {
        getURL(file) {
          return `chrome-extension://test/${file}`;
        },
        onConnect: { addListener() {} },
        onInstalled: { addListener() {} },
        onMessage: { addListener() {} },
        sendMessage() {
          return Promise.reject(new Error("no panel"));
        },
      },
      scripting: {
        executeScript() {
          return Promise.resolve();
        },
      },
      sidePanel: {
        open() {
          return Promise.resolve();
        },
        setOptions() {
          return Promise.resolve();
        },
        setPanelBehavior() {
          return Promise.resolve();
        },
      },
      storage: {
        local: {
          get() {
            return Promise.resolve({});
          },
          remove() {},
          set() {},
        },
        session: {
          get() {
            return Promise.resolve({});
          },
          set() {
            return Promise.resolve();
          },
        },
        onChanged: { addListener() {} },
      },
      i18n: {
        getUILanguage() {
          return "en-US";
        },
      },
      tabs: {
        query() {
          return Promise.resolve([]);
        },
        get() {
          return Promise.resolve({ id: 1 });
        },
        sendMessage() {
          return Promise.resolve({ success: true });
        },
        onRemoved: { addListener() {} },
      },
      windows: {
        create() {
          return Promise.resolve({ id: 1 });
        },
        get() {
          return Promise.resolve({ id: 1 });
        },
        update() {
          return Promise.resolve();
        },
        onRemoved: { addListener() {} },
      },
    },
  });

  assert.equal(
    vm.runInContext("typeof startRecordingInTab", context),
    "undefined",
  );
  assert.equal(vm.runInContext("typeof sendPasteToTab", context), "function");
});

test("paste helper can be injected repeatedly without duplicate listeners", () => {
  let listeners = 0;
  const context = loadScript("content.js", {
    chrome: { runtime: { onMessage: { addListener() { listeners++; } } } },
    document: { addEventListener() {} },
    window: {},
  });
  const first = context.__voiceToTextProContentInstance;
  vm.runInContext(fs.readFileSync(path.join(projectRoot, "content.js"), "utf8"), context);
  assert.equal(context.__voiceToTextProContentInstance, first);
  assert.equal(listeners, 1);
});

test("punctuation follows the speech language, including Cyrillic boundaries", () => {
  const context = loadScript("sidepanel.js", {
    chrome: { runtime: { onMessage: { addListener() {} } } },
    document: { addEventListener() {} },
  });
  vm.runInContext(fs.readFileSync(path.join(projectRoot, "i18n.js"), "utf8"), context);
  const App = vm.runInContext("SpeechToTextPro", context);
  const app = Object.create(App.prototype);
  app.pack = context.AppI18n.getPack("en-US");
  app.autoPunctuationLevel = "high";
  app.finalTranscript = "";
  app.currentLanguage = "ru-RU";
  assert.equal(app.formatText("почему не работает"), "Почему не работает? ");
  app.currentLanguage = "uk-UA";
  assert.equal(app.formatText("чому так сталося"), "Чому так сталося? ");
  assert.equal(app.formatText("сьогодні все добре"), "Сьогодні все добре. ");
  assert.equal(app.formatText("   "), "");
});

test("on-close draft mode keeps text out of persistent storage", () => {
  let saved;
  const context = loadScript("sidepanel.js", {
    chrome: {
      runtime: { onMessage: { addListener() {} } },
      storage: { local: { set(value) { saved = value; } } },
    },
    document: { addEventListener() {} },
  });
  const App = vm.runInContext("SpeechToTextPro", context);
  const app = Object.create(App.prototype);
  app.output = { value: "private draft" };
  app.draftRetention = "on-close";
  app.flushTextDraft();
  assert.equal(saved.textDraft, "");
  assert.equal(app.output.value, "private draft");
  app.draftRetention = "keep";
  app.flushTextDraft();
  assert.equal(saved.textDraft, "private draft");
});

function recorderHarness(search = "?autostart=1") {
  const messages = [];
  const elements = new Map();
  let onCommand;
  let resolveMic;
  let micRequests = 0;
  let starts = 0;
  const mic = new Promise((resolve) => { resolveMic = resolve; });
  const context = loadScript("recorder.js", {
    location: { search },
    URLSearchParams,
    AppI18n: { getPack() { return {}; }, normalizeLocale(code) { return code; } },
    navigator: { mediaDevices: { getUserMedia() { micRequests++; return mic; } } },
    window: { SpeechRecognition: class { start() { starts++; this.onstart(); } stop() { this.onend(); } } },
    document: {
      documentElement: {},
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, { style: {}, addEventListener(type, listener) { this[type] = listener; } });
        return elements.get(id);
      },
    },
    chrome: {
      storage: { local: { get(keys, callback) { callback({ privacyConsentAccepted: true }); } } },
      runtime: { connect() { return {
        onMessage: { addListener(fn) { onCommand = fn; } },
        onDisconnect: { addListener() {} },
        postMessage(message) { messages.push(message); },
      }; } },
    },
    setTimeout() { return 1; },
    clearTimeout() {},
  });
  return {
    messages,
    command(type) { onCommand({ type }); },
    grant() { resolveMic({ getTracks: () => [{ stop() {} }] }); },
    get micRequests() { return micRequests; },
    get starts() { return starts; },
    context,
  };
}

test("recorder waits for a start command and starts only once", async () => {
  const recorder = recorderHarness();
  assert.equal(recorder.micRequests, 0);
  recorder.command("startRecording");
  recorder.command("startRecording");
  assert.equal(recorder.micRequests, 1);
  recorder.grant();
  await new Promise(setImmediate);
  assert.equal(recorder.starts, 1);
  assert.equal(recorder.messages.filter((msg) => msg.type === "recorderStarted").length, 1);
});

test("stopping before mic authorization completes prevents late recognition", async () => {
  const recorder = recorderHarness();
  recorder.command("startRecording");
  recorder.command("stopRecording");
  recorder.grant();
  await new Promise(setImmediate);
  assert.equal(recorder.starts, 0);
  assert.equal(recorder.messages.some((msg) => msg.type === "recorderStarted"), false);
  assert.equal(recorder.messages.some((msg) => msg.type === "recorderStopped"), true);
});

test("clear button uses an in-panel confirmation dialog instead of window.confirm", () => {
  const html = fs.readFileSync(path.join(projectRoot, "sidepanel.html"), "utf8");
  const js = fs.readFileSync(path.join(projectRoot, "sidepanel.js"), "utf8");
  assert.doesNotMatch(js, /window\.confirm\s*\(/);
  assert.match(html, /id="clearConfirmModal"/);
  assert.match(html, /id="clearCancelBtn"/);
  assert.match(html, /id="clearConfirmBtn"/);

  let saved;
  let clearedToast = false;
  let focused = null;
  const context = loadScript("sidepanel.js", {
    chrome: {
      runtime: { onMessage: { addListener() {} } },
      storage: { local: { set(value) { saved = value; } } },
    },
    document: { addEventListener() {} },
  });
  const App = vm.runInContext("SpeechToTextPro", context);
  const app = Object.create(App.prototype);
  app.output = { value: "Hello draft" };
  app.finalTranscript = "Hello draft";
  app.interimTranscript = "";
  app.pack = { toastCleared: "Cleared" };
  app.clearConfirmModal = { style: { display: "none" } };
  app.clearCancelBtn = { focus() { focused = "cancel"; } };
  app.clearBtn = { focus() { focused = "clear"; } };
  app.updateStats = () => {};
  app.updateEditorOverlay = () => {};
  app.showTransientStatus = (msg) => { clearedToast = msg === "Cleared"; };

  app.clearText();
  assert.equal(app.clearConfirmModal.style.display, "flex");
  assert.equal(app.output.value, "Hello draft");
  assert.equal(focused, "cancel");

  app.hideClearConfirm();
  assert.equal(app.clearConfirmModal.style.display, "none");
  assert.equal(app.output.value, "Hello draft");
  assert.equal(focused, "clear");

  app.clearText();
  app.confirmClearText();
  assert.equal(app.clearConfirmModal.style.display, "none");
  assert.equal(app.output.value, "");
  assert.equal(saved.textDraft, "");
  assert.equal(clearedToast, true);
});

test("auto-clear gradually deletes words from the beginning and supports cancel", () => {
  const html = fs.readFileSync(path.join(projectRoot, "sidepanel.html"), "utf8");
  const css = fs.readFileSync(path.join(projectRoot, "styles.css"), "utf8");
  assert.match(html, /id="autoClearToast"/);
  assert.match(html, /id="autoClearCancelBtn"/);
  assert.doesNotMatch(html, /class="confirm-overlay"/);
  assert.doesNotMatch(css, /\.confirm-overlay/);

  let saved;
  let clearedToast = false;
  const context = loadScript("sidepanel.js", {
    chrome: {
      runtime: { onMessage: { addListener() {} } },
      storage: { local: { set(value) { saved = value; } } },
    },
    document: { addEventListener() {} },
  });
  const App = vm.runInContext("SpeechToTextPro", context);
  const app = Object.create(App.prototype);
  app.output = { value: "One two three four" };
  app.finalTranscript = "One two three four";
  app.interimTranscript = "";
  app.pack = {
    toastCleared: "Cleared",
    autoClearIn: "Auto-clear in {s}s",
    autoClearing: "Clearing…",
  };
  app.autoClearToast = { style: { display: "none" } };
  app.autoClearMessage = { textContent: "" };
  app.updateStats = () => {};
  app.updateEditorOverlay = () => {};
  app.showTransientStatus = (msg) => {
    clearedToast = msg === "Cleared";
  };

  assert.equal(app.eraseFirstWordStep(), true);
  assert.equal(app.output.value, "two three four");
  assert.equal(app.eraseFirstWordStep(), true);
  assert.equal(app.output.value, "three four");
  assert.equal(app.eraseFirstWordStep(), true);
  assert.equal(app.output.value, "four");
  assert.equal(app.eraseFirstWordStep(), false);
  assert.equal(app.output.value, "");
  assert.equal(saved.textDraft, "");
  assert.equal(clearedToast, true);
});
