// Updates, two layers.
// Layer one is a plain version check against GitHub Releases, used by
// the Settings button and the launch check. It works in any build.
// Layer two is real one-click updating through electron-updater: when
// Friday was installed from a signed GitHub release, new releases
// download in the background and install on restart. It needs the
// signed build because macOS will not let an ad-hoc copy replace
// itself; a locally built copy simply stays on layer one and the
// updater quietly does nothing.
const REPO = "benjaminknkirk/ghost-assist";

function isNewer(remote, local) {
  const r = String(remote).replace(/^v/, "").split(".").map(n => parseInt(n, 10) || 0);
  const l = String(local).replace(/^v/, "").split(".").map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(r.length, l.length); i++) {
    if ((r[i] || 0) > (l[i] || 0)) return true;
    if ((r[i] || 0) < (l[i] || 0)) return false;
  }
  return false;
}

async function checkForUpdate(currentVersion) {
  try {
    const res = await fetch("https://api.github.com/repos/" + REPO + "/releases/latest", {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "GhostAssist" }
    });
    if (!res.ok) return null; // no releases yet, or offline: stay quiet
    const data = await res.json();
    if (!data.tag_name || !isNewer(data.tag_name, currentVersion)) return null;
    const dmg = (data.assets || []).find(a => a.name.endsWith(".dmg"));
    return {
      version: data.tag_name,
      url: (dmg && dmg.browser_download_url) || data.html_url,
      notes: data.name || ""
    };
  } catch {
    return null;
  }
}

// ---------- electron-updater wiring ----------
// send(payload) delivers a ga:update payload to the control window:
// { state: "available" | "progress" | "downloaded" | "none" | "error",
//   version, percent, message }
let updater = null;
let updaterReady = false;

function setupAutoUpdater(send) {
  let autoUpdater = null;
  try {
    ({ autoUpdater } = require("electron-updater"));
  } catch {
    return false; // dependency missing (dev run): layer one still works
  }
  if (!autoUpdater) return false;
  updater = autoUpdater;
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on("update-available", (info) => {
    updaterReady = true;
    send({ state: "available", version: info && info.version ? "v" + info.version : "" });
  });
  updater.on("download-progress", (p) => {
    send({ state: "progress", percent: Math.round(p && p.percent ? p.percent : 0) });
  });
  updater.on("update-downloaded", (info) => {
    send({ state: "downloaded", version: info && info.version ? "v" + info.version : "" });
  });
  updater.on("update-not-available", () => send({ state: "none" }));
  updater.on("error", (err) => {
    // Most errors here are the ad-hoc local build being unable to
    // verify a signature. That is expected, not a failure to report.
    send({ state: "error", message: String((err && err.message) || err || "").slice(0, 200) });
  });
  return true;
}

async function checkWithUpdater() {
  if (!updater) return null;
  try {
    const res = await updater.checkForUpdates();
    return res && res.updateInfo ? { version: "v" + res.updateInfo.version } : null;
  } catch {
    return null;
  }
}

function installUpdate() {
  if (updater) updater.quitAndInstall();
}

module.exports = { checkForUpdate, isNewer, REPO, setupAutoUpdater, checkWithUpdater, installUpdate };
