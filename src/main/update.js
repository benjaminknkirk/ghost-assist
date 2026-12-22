// Update check, no auto install.
// Why not silent auto update: macOS will not silently install an unsigned
// app, and Ghost Assist is unsigned until it is built with an Apple
// Developer ID certificate. So the honest flow is:
// app checks GitHub Releases on launch, tells the user a new version is
// ready, one click opens the release, user drags the new app over the old.
// No terminal, no reinstall of settings: settings live in userData,
// outside the app bundle, and survive replacement.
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

module.exports = { checkForUpdate, isNewer, REPO };
