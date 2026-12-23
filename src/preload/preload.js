// Thin bridge. Renderer never gets Node, keys, or raw IPC.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ghost", {
  getSettings: () => ipcRenderer.invoke("ga:getSettings"),
  saveSettings: (patch) => ipcRenderer.invoke("ga:saveSettings", patch),
  transcribe: (audioArray, mimeType) => ipcRenderer.invoke("ga:transcribe", { audio: audioArray, mimeType }),
  sttStart: () => ipcRenderer.invoke("ga:sttStart"),
  sttStop: () => ipcRenderer.invoke("ga:sttStop"),
  streamAudio: (buf) => ipcRenderer.send("ga:sttAudio", buf),
  action: (action, transcript, extra, opts) => ipcRenderer.invoke("ga:action", { action, transcript, extra, opts }),
  screenshot: () => ipcRenderer.invoke("ga:screenshot"),
  setOpacity: (v) => ipcRenderer.invoke("ga:setOpacity", v),
  quit: () => ipcRenderer.invoke("ga:quit"),
  openUpdate: (url) => ipcRenderer.invoke("ga:openUpdate", url),
  overlayAction: (action, extra) => ipcRenderer.invoke("ga:fromOverlay", { action, extra }),
  screenMode: (on) => ipcRenderer.invoke("ga:screenMode", on),
  listening: (payload) => ipcRenderer.invoke("ga:listening", payload),
  transcript: (payload) => ipcRenderer.invoke("ga:transcriptPush", payload),
  overlayHeight: (h) => ipcRenderer.invoke("ga:overlayHeight", h),
  checkUpdate: () => ipcRenderer.invoke("ga:checkUpdate"),
  getUsage: () => ipcRenderer.invoke("ga:usage"),
  listModels: (provider) => ipcRenderer.invoke("ga:listModels", provider),
  getCalendar: (force) => ipcRenderer.invoke("ga:getCalendar", force),
  pickFiles: (modeKey) => ipcRenderer.invoke("ga:pickFiles", modeKey),
  removeFile: (modeKey, index) => ipcRenderer.invoke("ga:removeFile", { modeKey, index }),
  deleteLocalMode: (key) => ipcRenderer.invoke("ga:deleteLocalMode", key),
  prepBrief: (payload) => ipcRenderer.invoke("ga:prepBrief", payload),
  installUpdate: () => ipcRenderer.invoke("ga:installUpdate"),
  saveSession: (payload) => ipcRenderer.invoke("ga:saveSession", payload),
  getVersion: () => ipcRenderer.invoke("ga:version"),
  quit: () => ipcRenderer.invoke("ga:quit"),
  clearKeys: () => ipcRenderer.invoke("ga:clearKeys"),
  wipe: () => ipcRenderer.invoke("ga:wipe"),
  on: (channel, fn) => {
    const allowed = ["ga:answer", "ga:answerChunk", "ga:status", "ga:hotkey", "ga:transcript", "ga:update", "ga:listening", "ga:sttResult", "ga:sttError", "ga:meetingSoon", "ga:clear", "ga:scroll"];
    if (allowed.includes(channel)) ipcRenderer.on(channel, (_e, data) => fn(data));
  }
});
