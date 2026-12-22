// Friday (formerly Ghost Assist), main process.
// Two windows, an idea borrowed from Keet: a normal control panel and a
// separate overlay. The overlay sets content protection so it is excluded
// from screen shares on macOS and Windows (not Linux).
const { app, BrowserWindow, globalShortcut, ipcMain, desktopCapturer, screen } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const store = require("./store");
const llm = require("./llm");
const stt = require("./stt");
const { DeepgramStream } = require("./stt-stream");
const { ACTIONS, buildSystemPrompt } = require("../prompts/prompts");
const { checkForUpdate } = require("./update");
const usage = require("./usage");
const models = require("./models");
const { shell } = require("electron");
// Keep the original userData folder after the rename to Friday, so
// saved settings, context, and API keys carry over.
try { app.setPath("userData", path.join(app.getPath("appData"), "Ghost Assist")); } catch {}

let settings = null;
let controlWin = null;
let overlayWin = null;
let clickThrough = false;
const screenshots = []; // base64 strings, bounded
const MAX_SCREENSHOTS = 20;
let useScreen = false;

function createControl() {
  controlWin = new BrowserWindow({
    width: 980, height: 760, title: "Friday",
    webPreferences: { preload: path.join(__dirname, "..", "preload", "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  controlWin.loadFile(path.join(__dirname, "..", "renderer", "control.html"));
}

function createOverlay() {
  const { width } = screen.getPrimaryDisplay().workAreaSize;
  overlayWin = new BrowserWindow({
    width: 680, height: 118, x: Math.round((width - 680) / 2), y: 90,
    frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true,
    resizable: true, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, "..", "preload", "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  overlayWin.setContentProtection(true);
  overlayWin.setAlwaysOnTop(true, "screen-saver");
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadFile(path.join(__dirname, "..", "renderer", "overlay.html"));
}

function sendOverlay(channel, payload) {
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.webContents.send(channel, payload);
  if (controlWin && !controlWin.isDestroyed()) controlWin.webContents.send(channel, payload);
}

async function captureScreenshot() {
  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1600, height: 1000 } });
  if (!sources.length) throw new Error("No screen source");
  const b64 = sources[0].thumbnail.toPNG().toString("base64");
  screenshots.push(b64);
  if (screenshots.length > MAX_SCREENSHOTS) screenshots.shift();
  sendOverlay("ga:status", "Screenshot captured, " + screenshots.length + " in context");
  return screenshots.length;
}

async function runAction(actionKey, transcriptText, extraText) {
  const action = ACTIONS[actionKey];
  if (!action) throw new Error("Unknown action " + actionKey);
  const system = buildSystemPrompt(settings);
  if (useScreen && actionKey !== "screen") { try { await captureScreenshot(); } catch {} }
  const image = (actionKey === "screen" || useScreen) ? screenshots[screenshots.length - 1] : undefined;
  const user = [action.instruction, "", "Transcript:", transcriptText || "(empty)",
    extraText ? "\nUser note: " + extraText : ""].join("\n");
  sendOverlay("ga:status", "Thinking");
  const text = await llm.answer({ settings, getKey: store.getKey, system, user, imageBase64: image });
  if (overlayWin && !overlayWin.isDestroyed()) { const b = overlayWin.getBounds(); overlayWin.setBounds({ ...b, height: 400 }); }
  sendOverlay("ga:answer", { action: actionKey, text });
  sendOverlay("ga:status", "Ready");
  return text;
}

app.whenReady().then(() => {
  settings = store.load();
  createControl();
  createOverlay();

  // Hotkeys, ideas from Cheating Daddy and Open-Cluely, bindings are ours.
  globalShortcut.register("CommandOrControl+\\", () => {
    if (!overlayWin) return;
    overlayWin.isVisible() ? overlayWin.hide() : overlayWin.showInactive();
  });
  globalShortcut.register("CommandOrControl+Enter", () => {
    if (controlWin && !controlWin.isDestroyed()) controlWin.webContents.send("ga:hotkey", { action: "suggest", extra: "" });
  });
  globalShortcut.register("CommandOrControl+M", () => {
    clickThrough = !clickThrough;
    if (overlayWin) overlayWin.setIgnoreMouseEvents(clickThrough, { forward: true });
    sendOverlay("ga:status", clickThrough ? "Click through on" : "Click through off");
  });
  globalShortcut.register("CommandOrControl+,", () => {
    if (!controlWin || controlWin.isDestroyed()) createControl();
    controlWin.show(); controlWin.focus();
  });
  globalShortcut.register("Shift+CommandOrControl+\\", () => {
    if (controlWin && !controlWin.isDestroyed()) controlWin.webContents.send("ga:hotkey", { action: "session", extra: "" });
  });
  globalShortcut.register("CommandOrControl+R", () => {
    if (controlWin && !controlWin.isDestroyed()) controlWin.webContents.send("ga:hotkey", { action: "newchat", extra: "" });
    sendOverlay("ga:clear", null);
  });
  const moveOverlay = (dx, dy) => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    const b = overlayWin.getBounds();
    overlayWin.setBounds({ ...b, x: b.x + dx, y: b.y + dy });
  };
  globalShortcut.register("CommandOrControl+Up", () => moveOverlay(0, -20));
  globalShortcut.register("CommandOrControl+Down", () => moveOverlay(0, 20));
  globalShortcut.register("CommandOrControl+Left", () => moveOverlay(-20, 0));
  globalShortcut.register("CommandOrControl+Right", () => moveOverlay(20, 0));
  globalShortcut.register("Shift+CommandOrControl+Up", () => sendOverlay("ga:scroll", -1));
  globalShortcut.register("Shift+CommandOrControl+Down", () => sendOverlay("ga:scroll", 1));

  ipcMain.handle("ga:getSettings", () => store.publicView(settings));
  ipcMain.handle("ga:saveSettings", (_e, patch) => {
    const { apiKeys, ...rest } = patch || {};
    settings = { ...settings, ...rest };
    if (apiKeys) for (const [provider, plain] of Object.entries(apiKeys)) {
      if (plain) store.setKey(settings, provider, plain);
    }
    store.save(settings);
    try { app.setLoginItemSettings({ openAtLogin: Boolean(settings.openAtLogin) }); } catch {}
    return store.publicView(settings);
  });
  ipcMain.handle("ga:transcribe", async (_e, { audio, mimeType }) => {
    const text = await stt.transcribe({ settings, getKey: store.getKey, audioBuffer: Buffer.from(audio), mimeType });
    return text;
  });
  let dgStream = null;
  let sysStream = null;
  let sysProcess = null;
  let dgKeepAlive = null;
  let sysAudioErrorSent = false;

  const sendSttResult = (r) => {
    if (controlWin && !controlWin.isDestroyed()) controlWin.webContents.send("ga:sttResult", r);
  };
  const sendSttError = (m) => {
    if (controlWin && !controlWin.isDestroyed()) controlWin.webContents.send("ga:sttError", m);
  };
  const sendSystemAudioError = (detail) => {
    if (sysAudioErrorSent) return;
    sysAudioErrorSent = true;
    const clean = String(detail || "unknown error").replace(/\s+/g, " ").trim();
    sendSttError("System audio unavailable: " + clean);
  };
  const sysAudioHelperPath = () => app.isPackaged
    ? path.join(process.resourcesPath, "sysaudio")
    : path.join(__dirname, "..", "..", "build", "sysaudio");

  const stopStream = () => {
    if (dgKeepAlive) { clearInterval(dgKeepAlive); dgKeepAlive = null; }
    if (sysProcess) {
      const proc = sysProcess;
      sysProcess = null;
      try { proc.kill("SIGTERM"); } catch {}
    }
    if (sysStream) { sysStream.close(); sysStream = null; }
    if (dgStream) { dgStream.close(); dgStream = null; }
  };

  const startSystemAudio = (key) => {
    if (!settings || settings.captureSystemAudio === false) return;
    sysAudioErrorSent = false;
    const helperPath = sysAudioHelperPath();
    if (!fs.existsSync(helperPath)) {
      sendSystemAudioError("capture helper not found at " + helperPath);
      return;
    }

    sysStream = new DeepgramStream(key, {
      speaker: "them",
      onResult: sendSttResult,
      onError: sendSttError
    });
    sysStream.connect();

    let stderrText = "";
    let proc = null;
    try {
      proc = spawn(helperPath, [], { stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      sendSystemAudioError(err.message);
      if (sysStream) { sysStream.close(); sysStream = null; }
      return;
    }
    sysProcess = proc;

    proc.stdout.on("data", (chunk) => {
      if (sysProcess === proc && sysStream) sysStream.send(chunk);
    });
    proc.stderr.on("data", (chunk) => {
      stderrText = (stderrText + chunk.toString()).slice(-2000);
    });
    proc.on("error", (err) => {
      if (sysProcess === proc) sysProcess = null;
      sendSystemAudioError(err.message);
    });
    proc.on("exit", (code, signal) => {
      if (sysProcess === proc) sysProcess = null;
      if (code === 0 || signal === "SIGTERM") return;
      const lines = stderrText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const detail = lines.length ? lines[lines.length - 1] : ("helper exited with code " + code);
      sendSystemAudioError(detail.replace(/^sysaudio:\s*/, ""));
    });
  };

  ipcMain.handle("ga:sttStart", () => {
    const key = store.getKey(settings, "deepgram");
    if (!key) throw new Error("No Deepgram key set for transcription");
    stopStream();
    dgStream = new DeepgramStream(key, {
      speaker: "you",
      onResult: sendSttResult,
      onError: sendSttError
    });
    dgStream.connect();
    startSystemAudio(key);
    dgKeepAlive = setInterval(() => {
      if (dgStream) dgStream.keepAlive();
      if (sysStream) sysStream.keepAlive();
    }, 5000);
    return true;
  });
  ipcMain.on("ga:sttAudio", (_e, buf) => { if (dgStream && buf) dgStream.send(Buffer.from(buf)); });
  ipcMain.handle("ga:sttStop", () => { stopStream(); return true; });
  ipcMain.handle("ga:getCalendar", async () => {
    const helperPath = sysAudioHelperPath();
    if (!fs.existsSync(helperPath)) {
      return { error: "Calendar helper not found at " + helperPath };
    }
    return new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let proc = null;
      try {
        proc = spawn(helperPath, ["calendar"], { stdio: ["ignore", "pipe", "pipe"] });
      } catch (err) {
        resolve({ error: err.message });
        return;
      }
      proc.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
      proc.stderr.on("data", (chunk) => { stderr = (stderr + chunk.toString()).slice(-2000); });
      proc.on("error", (err) => resolve({ error: err.message }));
      proc.on("close", (code) => {
        let parsed = null;
        try { parsed = JSON.parse(stdout.trim()); } catch {}
        if (Array.isArray(parsed)) { resolve({ events: parsed }); return; }
        if (parsed && typeof parsed.error === "string") { resolve({ error: parsed.error }); return; }
        if (code !== 0) {
          const detail = stderr.replace(/\s+/g, " ").trim();
          resolve({ error: detail || ("Calendar helper exited with code " + code) });
          return;
        }
        resolve({ error: "Calendar helper returned unreadable output." });
      });
    });
  });
  ipcMain.handle("ga:action", async (_e, { action, transcript, extra }) => runAction(action, transcript, extra));
  ipcMain.handle("ga:screenshot", async () => captureScreenshot());
  ipcMain.handle("ga:screenMode", async (_e, on) => {
    useScreen = Boolean(on);
    if (useScreen) { try { await captureScreenshot(); } catch {} }
    return useScreen;
  });
  ipcMain.handle("ga:listening", (_e, payload) => { sendOverlay("ga:listening", payload || {}); return true; });
  ipcMain.handle("ga:transcriptPush", (_e, payload) => { sendOverlay("ga:transcript", payload || {}); return true; });
  ipcMain.handle("ga:overlayHeight", (_e, h) => {
    if (overlayWin && !overlayWin.isDestroyed()) {
      const b = overlayWin.getBounds();
      const nh = Math.max(118, Math.min(640, Math.round(Number(h)) || 118));
      if (b.height !== nh) overlayWin.setBounds({ ...b, height: nh });
    }
    return true;
  });
  ipcMain.handle("ga:setOpacity", (_e, v) => { if (overlayWin) overlayWin.setOpacity(Math.min(1, Math.max(0.25, v))); });
  ipcMain.handle("ga:quit", () => app.quit());
  ipcMain.handle("ga:openUpdate", (_e, url) => { if (url) shell.openExternal(url); });
  ipcMain.handle("ga:version", () => app.getVersion());
  ipcMain.handle("ga:usage", async () => usage.report(settings, store.getKey));
  ipcMain.handle("ga:listModels", async (_e, provider) => models.listModels(settings, store.getKey, provider));
  ipcMain.handle("ga:checkUpdate", async () => {
    const info = await checkForUpdate(app.getVersion());
    if (info) sendOverlay("ga:update", info);
    return info;
  });
  ipcMain.handle("ga:fromOverlay", async (_e, { action, extra }) => {
    if (controlWin && !controlWin.isDestroyed()) controlWin.webContents.send("ga:hotkey", { action, extra: extra || "" });
    return true;
  });

  // Cloud update check: quiet if there is nothing new or no release exists yet.
  checkForUpdate(app.getVersion()).then(info => {
    if (info) sendOverlay("ga:update", info);
  }).catch(() => {});
});

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
