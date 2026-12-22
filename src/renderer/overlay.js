// Overlay logic for the Cluely style floating bar.
// Ask row on top, icon toolbar under it, answer and history in a
// collapsible panel below. Buttons route actions to the control window,
// which owns recording, transcription, and settings.
const $ = (id) => document.getElementById(id);
const historyItems = [];
let dimmed = false;

function openPanel() { $("panel").classList.add("open"); }
function togglePanel() { $("panel").classList.toggle("open"); }

function askNow() {
  const text = $("ask").value.trim();
  openPanel();
  $("status").textContent = "Thinking";
  window.ghost.overlayAction("ask", text);
  if (text) $("ask").value = "";
}

$("sendBtn").addEventListener("click", askNow);
$("ask").addEventListener("keydown", (e) => { if (e.key === "Enter") askNow(); });
let screenUse = false;
$("screenBtn").addEventListener("click", () => {
  screenUse = !screenUse;
  $("screenBtn").classList.toggle("active", screenUse);
  $("screenBtn").dataset.tip = screenUse ? "Uses screen" : "Does not use screen";
  window.ghost.screenMode(screenUse);
});
$("waveBtn").addEventListener("click", () => { window.ghost.overlayAction("session", ""); });
$("gridBtn").addEventListener("click", togglePanel);
$("historyBtn").addEventListener("click", togglePanel);
$("chevBtn").addEventListener("click", togglePanel);
$("eyeBtn").addEventListener("click", () => {
  dimmed = !dimmed;
  document.getElementById("bar").style.opacity = dimmed ? "0.35" : "1";
  $("eyeBtn").dataset.tip = dimmed ? "Undetectable" : "Detectable";
});

window.ghost.on("ga:answer", ({ action, text }) => {
  openPanel();
  $("answer").textContent = text;
  historyItems.unshift((action || "answer") + ": " + text);
  if (historyItems.length > 12) historyItems.pop();
  $("history").innerHTML = "";
  for (const h of historyItems.slice(1)) {
    const div = document.createElement("div");
    div.className = "histItem";
    div.textContent = h;
    $("history").appendChild(div);
  }
});
window.ghost.on("ga:status", (s) => { $("status").textContent = s; });

let recTimer = null;
let recStart = 0;
function fmtElapsed(ms) {
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
window.ghost.on("ga:listening", (p) => {
  if (p && p.active) {
    recStart = p.startedAt || Date.now();
    $("recChip").classList.add("on");
    $("waveBtn").classList.add("active");
    $("waveBtn").dataset.tip = "Stop Audio Session";
    $("recTime").textContent = fmtElapsed(Date.now() - recStart);
    if (recTimer) clearInterval(recTimer);
    recTimer = setInterval(() => { $("recTime").textContent = fmtElapsed(Date.now() - recStart); }, 500);
  } else {
    if (recTimer) clearInterval(recTimer);
    recTimer = null;
    $("recChip").classList.remove("on");
    $("waveBtn").classList.remove("active");
    $("waveBtn").dataset.tip = "Start Audio Session";
    $("recTime").textContent = "0:00";
  }
});

window.ghost.on("ga:scroll", (dir) => { $("panel").scrollBy({ top: dir * 120, behavior: "smooth" }); });
window.ghost.on("ga:clear", () => { $("answer").textContent = "New chat. Ask anything above, or press the waveform for a suggestion."; $("history").innerHTML = ""; historyItems.length = 0; });
