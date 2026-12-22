// Settings store. Keys are kept in the main process only and never
// sent to the renderer except as a masked "is set" flag.
const fs = require("fs");
const path = require("path");
const { app, safeStorage } = require("electron");

const DEFAULTS = {
  llmProvider: "gemini",        // gemini | openai | anthropic | ollama
  llmModel: "gemini-3.8-flash",
  sttProvider: "groq",          // groq | openai | deepgram (streaming)
  persona: "interview",
  activeMode: "general",        // mode key chosen in the Modes pane
  context: "",
  customInstructions: "",
  modeInstructions: {},         // modeKey -> edited instructions for that mode (auto-saved)
  hiddenModes: [],              // built-in mode keys the user has hidden from the list
  files: {},                    // modeKey -> [{ name, text, addedAt }] reference file texts, main process only
  autoSuggest: false,
  captureSystemAudio: true,
  openAtLogin: false,
  meetingNotifications: true,
  undetectable: true,
  keys: {}                      // provider -> encrypted base64, or plain in dev if safeStorage unavailable
};

function storePath() {
  return path.join(app.getPath("userData"), "ghost-assist-settings.json");
}

function load() {
  try {
    const raw = fs.readFileSync(storePath(), "utf8");
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(settings) {
  fs.mkdirSync(path.dirname(storePath()), { recursive: true });
  fs.writeFileSync(storePath(), JSON.stringify(settings, null, 2), { mode: 0o600 });
}

function setKey(settings, provider, plain) {
  if (!plain) { delete settings.keys[provider]; return; }
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    settings.keys[provider] = "enc:" + safeStorage.encryptString(plain).toString("base64");
  } else {
    settings.keys[provider] = "dev:" + Buffer.from(plain, "utf8").toString("base64");
  }
}

function getKey(settings, provider) {
  const v = settings.keys[provider];
  if (!v) return "";
  if (v.startsWith("enc:")) {
    try { return safeStorage.decryptString(Buffer.from(v.slice(4), "base64")); } catch { return ""; }
  }
  if (v.startsWith("dev:")) return Buffer.from(v.slice(4), "base64").toString("utf8");
  return "";
}

function publicView(settings) {
  const { keys, files, ...rest } = settings;
  const keyStatus = {};
  for (const p of ["gemini", "groq", "openai", "anthropic", "deepgram"]) keyStatus[p] = Boolean(keys && keys[p]);
  // File texts stay in the main process like keys do; the renderer only
  // gets names and sizes so it can list what is attached to each mode.
  const fileInfo = {};
  for (const [modeKey, list] of Object.entries(files || {})) {
    fileInfo[modeKey] = (list || []).map(f => ({ name: f.name, chars: (f.text || "").length }));
  }
  return { ...rest, keyStatus, fileInfo };
}

module.exports = { load, save, setKey, getKey, publicView, DEFAULTS };
