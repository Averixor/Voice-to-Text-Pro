// ===========================================
// background.js - service worker
// Commands, side panel + recorder ports, context menu, paste inject.
// ===========================================

const CONTEXT_MENU_I18N = {
  "ru-RU": "Вставить текст из Голос в Текст Pro",
  "uk-UA": "Вставити текст з Голос у Текст Pro",
  "en-US": "Insert text from Voice to Text Pro",
  "es-ES": "Insertar texto de Voz a Texto Pro",
  "fr-FR": "Insérer le texte depuis Voix en Texte Pro",
  "de-DE": "Text aus Sprache zu Text Pro einfügen",
  "it-IT": "Inserisci testo da Voce in Testo Pro",
  "ja-JP": "音声テキスト変換 Pro からテキストを挿入",
  "ko-KR": "음성을 텍스트로 Pro에서 텍스트 삽입",
  "zh-CN": "从语音转文本 Pro 插入文本",
};

const SUPPORTED_LOCALES = [
  "ru-RU",
  "uk-UA",
  "en-US",
  "es-ES",
  "fr-FR",
  "de-DE",
  "it-IT",
  "ja-JP",
  "ko-KR",
  "zh-CN",
];

const SESSION_KEY = "recorderSession";
const PANEL_GONE_MS = 4000;
const BROAD_HOST_ORIGINS = ["https://*/*", "http://*/*"];

/** @type {Set<chrome.runtime.Port>} */
const sidePanelPorts = new Set();

/** @type {Map<chrome.runtime.Port, number|null>} */
const panelWindowByPort = new Map();
const pendingStartWindows = new Map();

/** @type {chrome.runtime.Port|null} */
let recorderPort = null;

/** @type {number|null} */
let recorderTabId = null;

/** Tab to restore after recorder is running in the background. */
/** @type {number|null} */
let recorderReturnTabId = null;

/** @type {{ type: string, language?: string }|null} */
let pendingRecorderCommand = null;

/** Window whose panel owns the current dictation. */
/** @type {number|null} */
let dictationWindowId = null;

/** @type {ReturnType<typeof setTimeout>|null} */
let panelGoneTimer = null;
let creatingRecorderTab = null;
let commandGeneration = 0;
let recorderCloseTimer = null;

function defaultLocale() {
  const ui = chrome.i18n?.getUILanguage?.() || "en-US";
  if (SUPPORTED_LOCALES.includes(ui)) return ui;
  const base = String(ui).split("-")[0].toLowerCase();
  return (
    SUPPORTED_LOCALES.find((code) => code.toLowerCase().startsWith(base)) ||
    "en-US"
  );
}

function contextMenuTitleForLanguage(code) {
  return CONTEXT_MENU_I18N[code] || CONTEXT_MENU_I18N["en-US"];
}

function createOrRefreshContextMenu(languageCode) {
  const title = contextMenuTitleForLanguage(languageCode || defaultLocale());
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "pasteTranscript",
      title,
      contexts: ["editable"],
    });
  });
}

function originFromTabUrl(url) {
  if (!url || !/^https?:/i.test(url)) return null;
  try {
    return new URL(url).origin + "/*";
  } catch {
    return null;
  }
}

function tabAccessKind(url) {
  if (!url) return "unknown";
  if (/^file:/i.test(url)) return "file";
  if (/\.pdf(?:$|[?#])/i.test(url)) return "pdf";
  if (
    /^(chrome|chrome-untrusted|edge|about|devtools|view-source|chrome-extension):/i.test(
      url,
    )
  ) {
    return "restricted";
  }
  if (/^https?:/i.test(url)) return "web";
  return "restricted";
}

function hostOriginsFor(url) {
  const originPattern = originFromTabUrl(url);
  return originPattern ? [originPattern] : BROAD_HOST_ORIGINS.slice();
}

function persistRecorderSession() {
  if (!chrome.storage?.session) return;
  chrome.storage.session
    .set({
      [SESSION_KEY]: {
        recorderTabId,
        recorderReturnTabId,
        pendingRecorderCommand,
        dictationWindowId,
      },
    })
    .catch(() => {});
}

function clearRecorderTabState() {
  recorderTabId = null;
  recorderReturnTabId = null;
  recorderPort = null;
  pendingRecorderCommand = null;
  persistRecorderSession();
}

function restoreRecorderSession() {
  if (!chrome.storage?.session) return Promise.resolve();
  return chrome.storage.session
    .get(SESSION_KEY)
    .then((stored) => {
      const session = stored?.[SESSION_KEY];
      if (!session) return;
      recorderTabId = Number.isInteger(session.recorderTabId)
        ? session.recorderTabId
        : null;
      recorderReturnTabId = Number.isInteger(session.recorderReturnTabId)
        ? session.recorderReturnTabId
        : null;
      pendingRecorderCommand = session.pendingRecorderCommand || null;
      dictationWindowId = Number.isInteger(session.dictationWindowId)
        ? session.dictationWindowId
        : null;
      if (recorderTabId == null) return;
      return chrome.tabs
        .get(recorderTabId)
        .then(() => {
          scheduleStopWhenPanelGone();
        })
        .catch(() => {
          clearRecorderTabState();
        });
    })
    .catch(() => {});
}

async function injectPasteHelper(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["content.js"],
    });
    return true;
  } catch (allFramesError) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
    return false;
  }
}

async function pasteInTab(tabId, textToPaste, frameId) {
  const target = { tabId };
  if (Number.isInteger(frameId)) {
    target.frameIds = [frameId];
    await chrome.scripting.executeScript({ target, files: ["content.js"] });
  } else if (await injectPasteHelper(tabId)) {
    target.allFrames = true;
  }

  const probe = await chrome.scripting.executeScript({
    target,
    func: () => {
      const helper = globalThis.__voiceToTextProContentInstance;
      if (!helper || typeof helper.getPasteTarget !== "function") {
        return { hasTarget: false };
      }
      const deep =
        typeof helper.deepActiveElement === "function"
          ? helper.deepActiveElement(document.activeElement)
          : document.activeElement;
      const found = helper.getPasteTarget();
      return {
        hasTarget: Boolean(found),
        focused: document.hasFocus(),
        activeIsTarget: Boolean(
          found && (deep === found || document.activeElement === found),
        ),
      };
    },
  });

  const frames = probe || [];
  const chosen =
    frames.find((frame) => frame.result?.activeIsTarget) ||
    frames.find((frame) => frame.result?.focused && frame.result?.hasTarget) ||
    frames.find((frame) => frame.result?.hasTarget);

  if (!chosen || chosen.frameId == null) {
    return { success: false, reason: "no-field" };
  }

  const pasted = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [chosen.frameId] },
    func: (text) => {
      const helper = globalThis.__voiceToTextProContentInstance;
      if (!helper || typeof helper.pasteText !== "function") {
        return { success: false, reason: "no-helper" };
      }
      const ok = helper.pasteText(text);
      return { success: Boolean(ok), reason: ok ? "ok" : "no-field" };
    },
    args: [textToPaste],
  });

  const result = pasted?.[0]?.result;
  if (result?.success) return { success: true, reason: "ok" };
  return { success: false, reason: result?.reason || "no-field" };
}

/**
 * Paste after a user gesture: inject all frames → optional host grant → retry.
 * When the tab URL is hidden, the caller asks for all http and https origins.
 * @param {number} tabId
 * @param {string} textToPaste
 * @param {{ requestPermission?: boolean, tabUrl?: string }} [options]
 */
async function sendPasteToTab(tabId, textToPaste, options = {}) {
  const requestPermission = options.requestPermission !== false;
  const tabUrl = options.tabUrl || "";
  const kind = tabAccessKind(tabUrl);

  if (kind === "restricted") return { success: false, reason: "restricted" };
  if (kind === "file") return { success: false, reason: "file" };
  if (kind === "pdf") return { success: false, reason: "pdf" };

  try {
    return await pasteInTab(tabId, textToPaste, options.frameId);
  } catch (injectError) {
    const origins = hostOriginsFor(tabUrl);
    const originPattern = origins.length === 1 ? origins[0] : undefined;
    if (requestPermission && chrome.permissions?.request) {
      const granted = await chrome.permissions.request({ origins }).catch(() => false);
      if (!granted) {
        return {
          success: false,
          needsHostAccess: true,
          origins,
          originPattern,
          reason: "needs-host",
        };
      }
      try {
        return await pasteInTab(tabId, textToPaste, options.frameId);
      } catch (retryError) {
        return {
          success: false,
          reason: "inject-failed",
          error: String(retryError?.message || retryError),
        };
      }
    }

    return {
      success: false,
      needsHostAccess: true,
      origins,
      originPattern,
      reason: "needs-host",
      error: String(injectError?.message || injectError),
    };
  }
}

function openSidePanelForTab(tabId) {
  return chrome.sidePanel.open({ tabId }).catch(() => {});
}

function closeRecorderTab() {
  clearTimeout(recorderCloseTimer);
  recorderCloseTimer = null;
  const id = recorderTabId;
  clearRecorderTabState();
  if (id === null) return Promise.resolve();
  return chrome.tabs.remove(id).catch(() => {});
}

/** Leave the recorder tab open but switch back to the user's page. */
function backgroundRecorderTab() {
  if (recorderReturnTabId === null) return Promise.resolve();
  return chrome.tabs
    .get(recorderReturnTabId)
    .then(() => chrome.tabs.get(recorderTabId))
    .then((tab) => tab.active ? chrome.tabs.update(recorderReturnTabId, { active: true }) : undefined)
    .catch(() => {
      recorderReturnTabId = null;
      persistRecorderSession();
    });
}

function closeSidePanelForTab(tabId, windowId) {
  if (chrome.sidePanel.close && Number.isInteger(windowId)) {
    return chrome.sidePanel.close({ windowId }).catch(() => {});
  }
  return chrome.sidePanel
    .setOptions({ tabId, enabled: false })
    .then(() =>
      chrome.sidePanel.setOptions({ tabId, enabled: true }).catch(() => {}),
    )
    .catch(() => {});
}

function isSidePanelConnected(windowId) {
  return [...sidePanelPorts].some((port) => panelWindowByPort.get(port) === windowId);
}

function rememberPanelWindow(port, windowId) {
  if (!Number.isInteger(windowId)) return;
  panelWindowByPort.set(port, windowId);
}

function dictationPanelConnected() {
  if (dictationWindowId == null) return sidePanelPorts.size > 0;
  for (const port of sidePanelPorts) {
    if (panelWindowByPort.get(port) === dictationWindowId) return true;
  }
  return false;
}

function clearPanelGoneTimer() {
  if (panelGoneTimer !== null) {
    clearTimeout(panelGoneTimer);
    panelGoneTimer = null;
  }
}

function scheduleStopWhenPanelGone() {
  clearPanelGoneTimer();
  if (dictationPanelConnected()) return;
  if (recorderTabId === null && !recorderPort) return;
  panelGoneTimer = setTimeout(() => {
    panelGoneTimer = null;
    if (dictationPanelConnected()) return;
    const told = postToRecorder({ type: "stopRecording" });
    const tabId = recorderTabId;
    recorderCloseTimer = setTimeout(() => {
      if (recorderTabId === tabId && !dictationPanelConnected()) closeRecorderTab();
    }, told ? 1200 : 0);
  }, PANEL_GONE_MS);
}

function postToSidePanels(message, windowId) {
  let delivered = 0;
  for (const port of sidePanelPorts) {
    const portWindow = panelWindowByPort.get(port);
    if (windowId != null && portWindow !== windowId) {
      continue;
    }
    try {
      port.postMessage(message);
      delivered += 1;
    } catch (e) {
      sidePanelPorts.delete(port);
      panelWindowByPort.delete(port);
    }
  }
  return delivered;
}

function relayToSidePanel(message, windowId) {
  if (postToSidePanels(message, windowId) === 0) {
    return Promise.reject(new Error("no-panel"));
  }
  return Promise.resolve({ success: true });
}

function postToRecorder(message) {
  if (!recorderPort) return false;
  try {
    recorderPort.postMessage(message);
    return true;
  } catch (e) {
    recorderPort = null;
    return false;
  }
}

function requestLiveDraft(windowId) {
  return new Promise((resolve) => {
    let port = null;
    for (const candidate of sidePanelPorts) {
      if (windowId == null || panelWindowByPort.get(candidate) === windowId) {
        port = candidate;
        break;
      }
    }

    const fromStorage = () => {
      chrome.storage.local.get(["textDraft", "textDraftSavedAt", "draftRetention"], (result) => {
        const expired = result.draftRetention === "7d" && result.textDraftSavedAt &&
          Date.now() - result.textDraftSavedAt >= 7 * 24 * 60 * 60 * 1000;
        if (expired || result.draftRetention === "on-close") {
          chrome.storage.local.set({ textDraft: "", textDraftSavedAt: Date.now() });
          resolve("");
        } else {
          resolve(result.textDraft || "");
        }
      });
    };
    if (!port) {
      fromStorage();
      return;
    }
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const timer = setTimeout(() => {
      port.onMessage.removeListener(onDraft);
      fromStorage();
    }, 400);
    function onDraft(msg) {
      if (msg?.type !== "liveDraft" || msg.requestId !== requestId) return;
      clearTimeout(timer);
      port.onMessage.removeListener(onDraft);
      resolve(msg.text || "");
    }
    port.onMessage.addListener(onDraft);
    try {
      port.postMessage({ type: "getLiveDraft", requestId });
    } catch (e) {
      clearTimeout(timer);
      port.onMessage.removeListener(onDraft);
      fromStorage();
    }
  });
}

function placeRecorderBesideActiveTab(tabId) {
  const query = dictationWindowId == null ? { active: true, currentWindow: true } : { active: true, windowId: dictationWindowId };
  return chrome.tabs
    .query(query)
    .then((tabs) => {
      const active = tabs[0];
      if (!active || active.id === tabId) return;
      const index =
        typeof active.index === "number" ? active.index + 1 : undefined;
      const moveOpts = { windowId: active.windowId };
      if (typeof index === "number") moveOpts.index = index;
      return chrome.tabs.move(tabId, moveOpts).catch(() => {});
    });
}

function openRecorderTab(autostart) {
  const url = chrome.runtime.getURL("recorder.html") +
    (autostart ? "?autostart=1" : "?setup=1");
  if (creatingRecorderTab) return creatingRecorderTab;
  if (recorderTabId !== null) {
    return chrome.tabs.get(recorderTabId).catch(() => {
      const command = pendingRecorderCommand;
      clearRecorderTabState();
      pendingRecorderCommand = command;
      if (command?.type === "stopRecording") {
        pendingRecorderCommand = null;
        persistRecorderSession();
        postToSidePanels({ type: "recorderWindowClosed" }, dictationWindowId);
        return null;
      }
      return openRecorderTab(autostart);
    });
  }
  creatingRecorderTab = createRecorderTab(url, { active: true }).finally(() => {
    creatingRecorderTab = null;
  });
  return creatingRecorderTab;
}

function createRecorderTab(url, options = {}) {
  const active = options.active !== false;
  const query = dictationWindowId == null ? { active: true, currentWindow: true } : { active: true, windowId: dictationWindowId };
  return chrome.tabs
    .query(query)
    .then((tabs) => {
      const current = tabs[0];
      const returnId = current?.id ?? null;
      const createOpts = { url, active };
      if (current?.windowId != null) createOpts.windowId = current.windowId;
      if (current && typeof current.index === "number") {
        createOpts.index = current.index + 1;
        createOpts.openerTabId = current.id;
      }

      return chrome.tabs.create(createOpts).then((tab) => {
        recorderTabId = tab?.id ?? null;
        recorderReturnTabId =
          returnId != null && returnId !== recorderTabId ? returnId : null;
        persistRecorderSession();
        return tab;
      });
    });
}

/** Open/focus recorder beside the side-panel tab for the Chrome Allow prompt. */
function openRecorderTabForMicPrompt() {
  const url = chrome.runtime.getURL("recorder.html") + "?setup=1";

  if (recorderTabId !== null) {
    return chrome.tabs
      .get(recorderTabId)
      .then(async (tab) => {
        await placeRecorderBesideActiveTab(tab.id);
        return chrome.tabs.update(tab.id, { active: true });
      })
      .catch(() => {
        clearRecorderTabState();
        return createRecorderTab(url, { active: true });
      });
  }

  return openRecorderTab(false);
}

function ensureRecorderAndCommand(command) {
  if (command.type === "stopRecording" && !recorderPort &&
      recorderTabId === null && !creatingRecorderTab) {
    pendingRecorderCommand = null;
    persistRecorderSession();
    postToSidePanels({ type: "recorderWindowClosed" }, dictationWindowId);
    return Promise.resolve({ success: true });
  }
  pendingRecorderCommand = command;
  persistRecorderSession();

  if (postToRecorder(command)) {
    pendingRecorderCommand = null;
    persistRecorderSession();
    return Promise.resolve({ success: true });
  }

  return openRecorderTab(command.type === "startRecording" || command.type === "resumeRecording").then(() => ({
    success: true,
    pending: true,
  }));
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === "sidePanel") {
    sidePanelPorts.add(port);
    port.onMessage.addListener(async (msg) => {
      await recorderSessionReady;
      if (!msg || !msg.type || !sidePanelPorts.has(port)) return;
      rememberPanelWindow(port, msg.windowId);

      if (msg.type === "panelHello") {
        const windowId = panelWindowByPort.get(port);
        const startAt = pendingStartWindows.get(windowId);
        pendingStartWindows.delete(windowId);
        if (startAt && Date.now() - startAt < 15000) {
          port.postMessage({ action: "startRecording" });
        }
        if (dictationPanelConnected()) clearPanelGoneTimer();
        else scheduleStopWhenPanelGone();
        return;
      }
      if (msg.type === "liveDraft") return;

      if (
        msg.type === "startRecording" ||
        msg.type === "stopRecording" ||
        msg.type === "pauseRecording" ||
        msg.type === "resumeRecording"
      ) {
        const portWindow = panelWindowByPort.get(port);
        if ((recorderTabId !== null || creatingRecorderTab || recorderPort) &&
            dictationWindowId != null && portWindow !== dictationWindowId) {
          port.postMessage({ type: "recorderError", error: "busy" });
          return;
        }
        if (Number.isInteger(portWindow)) dictationWindowId = portWindow;
        persistRecorderSession();
        const generation = ++commandGeneration;
        if (msg.type === "startRecording" || msg.type === "resumeRecording") {
          const stored = await chrome.storage.local.get("privacyConsentAccepted");
          if (generation !== commandGeneration) return;
          if (!stored.privacyConsentAccepted) {
            port.postMessage({ type: "recorderError", error: "consent-required" });
            return;
          }
        }
        if (!sidePanelPorts.has(port) || generation !== commandGeneration) return;
        ensureRecorderAndCommand({
          type: msg.type,
          language: msg.language || undefined,
        }).catch(() => {
          pendingRecorderCommand = null;
          persistRecorderSession();
          if (sidePanelPorts.has(port)) port.postMessage({ type: "recorderError", error: "start-failed" });
        });
      } else if (msg.type === "openRecorderSetup" || msg.type === "openRecorderForMicPrompt") {
        const portWindow = panelWindowByPort.get(port);
        if (recorderTabId !== null && dictationWindowId !== portWindow) {
          port.postMessage({ type: "recorderError", error: "busy" });
          return;
        }
        dictationWindowId = portWindow ?? null;
        openRecorderTabForMicPrompt().catch(() => {
          if (sidePanelPorts.has(port)) port.postMessage({ type: "recorderError", error: "start-failed" });
        });
      }
    });
    port.onDisconnect.addListener(() => {
      sidePanelPorts.delete(port);
      panelWindowByPort.delete(port);
      scheduleStopWhenPanelGone();
    });
    return;
  }

  if (port.name === "recorder") {
    port.onMessage.addListener(async (msg) => {
      await recorderSessionReady;
      if (creatingRecorderTab) await creatingRecorderTab.catch(() => {});
      if (!msg || !msg.type || recorderTabId === null ||
          port.sender?.tab?.id !== recorderTabId ||
          !port.sender?.url?.startsWith(chrome.runtime.getURL("recorder.html"))) return;
      if (msg.type === "recorderReady") recorderPort = port;
      if (recorderPort !== port) return;

      if (msg.type === "recorderReady") {
        scheduleStopWhenPanelGone();
        if (pendingRecorderCommand) {
          const cmd = pendingRecorderCommand;
          pendingRecorderCommand = null;
          persistRecorderSession();
          if (!postToRecorder(cmd)) {
            pendingRecorderCommand = cmd;
            persistRecorderSession();
          }
        }
        return;
      }

      if (msg.type === "recorderStarted" || msg.type === "micGranted") {
        backgroundRecorderTab();
      }

      if (msg.type === "needMicFocus") {
        postToSidePanels({ type: "needMicFocus" }, dictationWindowId);
        if (recorderTabId !== null) {
          placeRecorderBesideActiveTab(recorderTabId)
            .then(() => chrome.tabs.update(recorderTabId, { active: true }))
            .catch(() => {});
        }
        return;
      }

      if (msg.type === "closeRecorderWindow") {
        closeRecorderTab();
        postToSidePanels({ type: "recorderWindowClosed" }, dictationWindowId);
        return;
      }

      postToSidePanels(msg, dictationWindowId);
    });
    port.onDisconnect.addListener(() => {
      if (recorderPort === port) recorderPort = null;
    });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === recorderTabId) {
    clearRecorderTabState();
    postToSidePanels({ type: "recorderWindowClosed" }, dictationWindowId);
  }
  if (tabId === recorderReturnTabId) {
    recorderReturnTabId = null;
    persistRecorderSession();
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes.uiLanguage) return;
  const lang = changes.uiLanguage.newValue || defaultLocale();
  const title = contextMenuTitleForLanguage(lang);
  chrome.contextMenus.update("pasteTranscript", { title }, () => {
    if (chrome.runtime.lastError) {
      createOrRefreshContextMenu(lang);
    }
  });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) =>
      console.error("Failed to set side panel behavior:", error),
    );

  chrome.storage.local.get("uiLanguage", (stored) => {
    createOrRefreshContextMenu(stored.uiLanguage || defaultLocale());
  });

  chrome.storage.local.remove("sidePanelOpen");
});

chrome.commands.onCommand.addListener((command) => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs[0];
    if (!activeTab || !activeTab.id) return;

    if (command === "start_recording") {
      relayToSidePanel({ action: "startRecording" }, activeTab.windowId).catch(
        () => {
          pendingStartWindows.set(activeTab.windowId, Date.now());
          openSidePanelForTab(activeTab.id);
        },
      );
    } else if (command === "stop_recording") {
      pendingStartWindows.delete(activeTab.windowId);
      relayToSidePanel({ action: "stopRecording" }, activeTab.windowId).catch(
        () => {
          openSidePanelForTab(activeTab.id);
        },
      );
    } else if (command === "toggle_side_panel") {
      if (isSidePanelConnected(activeTab.windowId)) {
        closeSidePanelForTab(activeTab.id, activeTab.windowId);
      } else {
        openSidePanelForTab(activeTab.id);
      }
    }
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "pasteTranscript" || !tab?.id) return;

  requestLiveDraft(tab.windowId)
    .then((textToPaste) => {
      if (!textToPaste) return;
      return sendPasteToTab(tab.id, textToPaste, {
        requestPermission: true,
        tabUrl: tab.url,
        frameId: info.frameId,
      }).then((result) => postToSidePanels({ type: "pasteCompleted", success: result.success }, tab.windowId));
    })
    .catch((error) => console.error("Context menu paste failed:", error));
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (!request || sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) {
    sendResponse({ success: false });
    return false;
  }
  if (request.action === "closeSidePanel") {
    const windowId = request.windowId ?? sender.tab?.windowId;
    const query = windowId != null ? { active: true, windowId } : { active: true, currentWindow: true };
    chrome.tabs.query(query, (tabs) => {
      const tab =
        (windowId != null
          ? tabs.find((item) => item.windowId === windowId)
          : null) || tabs[0];
      if (tab?.id) {
        closeSidePanelForTab(tab.id, tab.windowId).finally(() => {
          sendResponse({ success: true });
        });
      } else {
        sendResponse({ success: true });
      }
    });
    return true;
  }

  if (request.action === "pasteToActiveTab") {
    const textToPaste = request.textToPaste || "";
    const fromExtensionPage = Boolean(
      sender.url && sender.url.startsWith("chrome-extension://"),
    );
    const windowId = Number.isInteger(request.windowId)
      ? request.windowId
      : undefined;
    const query = windowId != null
      ? { active: true, windowId }
      : { active: true, currentWindow: true };
    chrome.tabs.query(query, (tabs) => {
      const activeTab = tabs[0];
      if (!activeTab?.id) {
        sendResponse({ success: false, reason: "no-tab" });
        return;
      }

      sendPasteToTab(activeTab.id, textToPaste, {
        requestPermission: !fromExtensionPage,
        tabUrl: activeTab.url,
      })
        .then((result) => sendResponse(result))
        .catch(() => sendResponse({ success: false, reason: "inject-failed" }));
    });
    return true;
  }

  if (request.action === "updateSettings") {
    const settings = {};

    if (request.autoPunctuation !== undefined) {
      settings.autoPunctuation = request.autoPunctuation;
    }

    if (request.language !== undefined) {
      settings.language = request.language;
    }

    if (request.uiLanguage !== undefined) {
      settings.uiLanguage = request.uiLanguage;
    }

    chrome.storage.local.set(settings);
    sendResponse({ success: true });
    return true;
  }

  if (request.action === "getSettings") {
    chrome.storage.local.get(
      ["autoPunctuation", "language", "uiLanguage"],
      (result) => {
        const fallback = defaultLocale();
        sendResponse({
          autoPunctuation: result.autoPunctuation || "medium",
          language: result.language || fallback,
          uiLanguage: result.uiLanguage || fallback,
        });
      },
    );
    return true;
  }

  sendResponse({ success: false });
  return true;
});

const recorderSessionReady = restoreRecorderSession();
