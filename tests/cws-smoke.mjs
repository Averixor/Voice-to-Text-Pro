/**
 * Static + Chrome CDP smoke for 3.4.3 CWS readiness.
 * Usage: node tests/cws-smoke.mjs
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chromeBin = process.env.CHROME_BIN || (
  process.platform === "win32"
    ? path.join(process.env.ProgramFiles || "C:/Program Files", "Google/Chrome/Application/chrome.exe")
    : "/usr/bin/google-chrome"
);
let profileDir;

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function checkManifest() {
  const manifest = readJson(path.join(root, "manifest.json"));
  const expected = [
    "activeTab",
    "storage",
    "contextMenus",
    "sidePanel",
    "scripting",
  ].sort();
  assert.deepEqual([...manifest.permissions].sort(), expected);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.ok(
    Array.isArray(manifest.optional_host_permissions),
    "optional_host_permissions must remain — used by chrome.permissions.request on paste",
  );
  assert.deepEqual(manifest.optional_host_permissions, [
    "https://*/*",
    "http://*/*",
  ]);
  assert.equal(manifest.version, "3.4.3");
  console.log("OK manifest permissions minimal + optional hosts present");
}

function checkOptionalHostUsage() {
  const bg = fs.readFileSync(path.join(root, "background.js"), "utf8");
  const panel = fs.readFileSync(path.join(root, "sidepanel.js"), "utf8");
  assert.match(bg, /chrome\.permissions\.request/);
  assert.match(panel, /chrome\.permissions\.request/);
  assert.match(bg, /needsHostAccess/);
  assert.match(bg, /originPattern/);
  console.log("OK optional_host_permissions is used in paste path");
}

function checkPasswordIgnored() {
  const context = vm.createContext({
    Node: { ELEMENT_NODE: 1 },
    chrome: {
      runtime: {
        onMessage: { addListener() {} },
        sendMessage() {
          return Promise.resolve();
        },
      },
    },
    document: { addEventListener() {} },
    window: {},
    console,
  });
  context.globalThis = context;
  vm.runInContext(
    fs.readFileSync(path.join(root, "content.js"), "utf8"),
    context,
  );
  const Helper = vm.runInContext("VoiceToTextPasteHelper", context);
  const helper = Object.create(Helper.prototype);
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
  console.log("OK password fields are not paste targets");
}

function checkPrivacyArtifacts() {
  assert.ok(fs.existsSync(path.join(root, "privacy.html")));
  assert.ok(fs.existsSync(path.join(root, "LICENSE")));
  const html = fs.readFileSync(path.join(root, "sidepanel.html"), "utf8");
  assert.match(html, /id="privacyConsent"/);
  assert.match(html, /id="privacyAcceptBtn"/);
  const panel = fs.readFileSync(path.join(root, "sidepanel.js"), "utf8");
  assert.match(panel, /privacyConsentAccepted/);
  assert.match(panel, /acceptPrivacyConsent/);
  console.log("OK privacy consent UI + privacy.html + LICENSE");
}

function createCDP(chrome) {
  let nextId = 0;
  let buffer = "";
  const pending = new Map();
  chrome.stdio[4].setEncoding("utf8");
  chrome.stdio[4].on("data", (chunk) => {
    buffer += chunk;
    const messages = buffer.split("\0");
    buffer = messages.pop();
    for (const raw of messages) {
      const message = JSON.parse(raw);
      const request = pending.get(message.id);
      if (!request) continue;
      pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    }
  });
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP timeout: ${method}`));
    }, 10000);
    pending.set(id, { resolve, reject, timer });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}

function startStaticServer() {
  const fixture = path.join(root, "tests/fixtures/paste-targets.html");
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fs.readFileSync(fixture));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

async function checkChromeUnpacked(pageUrl) {
  const chrome = spawn(
    chromeBin,
    [
      `--user-data-dir=${profileDir}`,
      "--enable-unsafe-extension-debugging",
      "--remote-debugging-pipe",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-sync",
      "--disable-background-networking",
      "--headless=new",
      pageUrl,
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true },
  );
  chrome.on("error", (error) => console.error(error));
  const send = createCDP(chrome);
  const evaluate = async (sessionId, expression) => {
    const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    return response.result?.value;
  };
  const openPage = async (url) => {
    const { targetId } = await send("Target.createTarget", { url });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    return sessionId;
  };
  try {
    await send("Browser.getVersion");
    const { id } = await send("Extensions.loadUnpacked", { path: root });
    assert.match(id, /^[a-p]{32}$/);
    const base = `chrome-extension://${id}/`;
    const panel = await openPage(base + "sidepanel.html");
    let initialized = false;
    for (let i = 0; i < 20 && !initialized; i++) {
      initialized = await evaluate(panel,
        'Boolean(typeof sttAppInstance !== "undefined" && sttAppInstance?.settingsLoaded)');
      if (!initialized) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(initialized, "Side panel failed to initialize");
    assert.equal(await evaluate(panel, 'sttAppInstance.privacyConsentAccepted'), false);
    assert.equal(await evaluate(panel, 'getComputedStyle(document.querySelector("#privacyConsent")).display'), "flex");
    // Exercise actual UI and local settings (isolated browser profile).
    await evaluate(panel, `document.querySelector("#privacyAcceptBtn").click();
      document.querySelector("#draftRetention").value = "on-close";
      document.querySelector("#draftRetention").dispatchEvent(new Event("change"));
      sttAppInstance.output.value = "private draft";
      sttAppInstance.flushTextDraft();
      true`);
    const draft = await evaluate(panel, 'chrome.storage.local.get("textDraft").then(result => result.textDraft)');
    assert.equal(draft, "");
    const privacy = await openPage(base + "privacy.html");
    let title = "";
    for (let i = 0; i < 20 && !/Privacy/i.test(title); i++) {
      title = await evaluate(privacy, "document.title");
      if (!/Privacy/i.test(title)) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.match(title, /Privacy/i);

    // Apply the real paste helper to the fixture in an isolated JS world.
    const fixture = await openPage(pageUrl);
    const fixtureReady = await evaluate(fixture, 'new Promise(resolve => { if (document.readyState === "complete") resolve(true); else addEventListener("load", () => resolve(true), {once: true}); })');
    assert.ok(fixtureReady);
    const helperSource = fs.readFileSync(path.join(root, "content.js"), "utf8");
    const { frameTree } = await send("Page.getFrameTree", {}, fixture);
    const { executionContextId } = await send("Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: "vttp-paste-test" }, fixture);
    const isolate = async (expression) => {
      const response = await send("Runtime.evaluate", { expression, contextId: executionContextId, returnByValue: true }, fixture);
      if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
      return response.result?.value;
    };
    await isolate('globalThis.chrome = {runtime: {onMessage: {addListener() {}}}}; ' + helperSource);
    await isolate(helperSource);
    assert.equal(await isolate('document.querySelector("#textField").focus(); __voiceToTextProContentInstance.pasteText("hello");'), true);
    assert.match(await isolate('document.querySelector("#textField").value'), /hello/);
    assert.equal(await isolate('document.querySelector("#passwordField").focus(); __voiceToTextProContentInstance.pasteText("secret");'), false);
    console.log("OK Chrome loaded extension, consent, draft privacy, repeated injection, paste and password exclusion");
    console.log("MANUAL remaining: live microphone recognition and browser permission prompts");
  } finally {
    await send("Browser.close").catch(() => {});
    chrome.kill("SIGTERM");
    await new Promise((resolve) => {
      if (chrome.exitCode !== null || chrome.signalCode !== null) resolve();
      else chrome.once("exit", resolve);
      setTimeout(resolve, 2000).unref();
    });
    try {
      const resolved = path.resolve(profileDir);
      if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith("vttp-chrome-")) {
        fs.rmSync(resolved, { recursive: true, force: true });
      }
    } catch {
      // Browser handles may still be closing.
    }
  }
}

async function main() {
  checkManifest();
  checkOptionalHostUsage();
  checkPasswordIgnored();
  checkPrivacyArtifacts();

  if (!fs.existsSync(chromeBin)) {
    console.log("SKIP Chrome unpacked smoke — google-chrome not found");
    return;
  }

  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "vttp-chrome-"));
  const { server, url } = await startStaticServer();
  try {
    await checkChromeUnpacked(url);
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
