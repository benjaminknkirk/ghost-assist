// Local modes: extra modes loaded from a JSON file in the userData
// folder (friday-local-modes.json). Personal mode content stays on
// the user's own machine and out of the app bundle and the repo.
// Format: { "modes": [ { "key", "label", "persona", "desc", "context" } ] }
// The context is the mode's full instructions text, used the same way
// a built-in mode's instructions are used.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");

function modesPath() {
  return path.join(app.getPath("userData"), "friday-local-modes.json");
}

function list() {
  try {
    const raw = fs.readFileSync(modesPath(), "utf8");
    const parsed = JSON.parse(raw);
    const modes = Array.isArray(parsed) ? parsed : parsed.modes;
    if (!Array.isArray(modes)) return [];
    return modes
      .filter(m => m && typeof m.key === "string" && typeof m.label === "string" && typeof m.context === "string")
      .map(m => ({
        key: m.key,
        label: m.label,
        persona: typeof m.persona === "string" ? m.persona : "meeting",
        desc: typeof m.desc === "string" ? m.desc : "",
        context: m.context
      }));
  } catch {
    return [];
  }
}

function remove(key) {
  try {
    const raw = fs.readFileSync(modesPath(), "utf8");
    const parsed = JSON.parse(raw);
    const modes = Array.isArray(parsed) ? parsed : parsed.modes;
    if (!Array.isArray(modes)) return list();
    const kept = modes.filter(m => !m || m.key !== key);
    fs.writeFileSync(modesPath(), JSON.stringify({ modes: kept }, null, 2), { mode: 0o600 });
  } catch {}
  return list();
}

module.exports = { list, remove, modesPath };
