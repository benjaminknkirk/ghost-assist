// Overlay logic for the Cluely style floating bar.
// Ask row on top, icon toolbar under it, answer and history in a
// collapsible panel below. Buttons route actions to the control window,
// which owns recording, transcription, and settings.
const $ = (id) => document.getElementById(id);
const historyItems = [];
let dimmed = false;

function openPanel() { $("panel").classList.add("open"); syncHeight(); }
function togglePanel() { $("panel").classList.toggle("open"); syncHeight(); }

let streamingAnswerText = "";
function askNow() {
  const text = $("ask").value.trim();
  openPanel();
  streamingAnswerText = "";
  pendingChunks = "";
  $("status").textContent = "Thinking";
  window.ghost.overlayAction("ask", text);
  if (text) $("ask").value = "";
}

// ---------- Deep toggle ----------
// Deep answers use the strongest model the saved key can reach and
// take longer. The flag lives in the control window, which runs the
// actions; the bar just flips it.
let deepOn = false;
$("deepBtn").addEventListener("click", () => {
  deepOn = !deepOn;
  $("deepBtn").classList.toggle("active", deepOn);
  window.ghost.overlayAction("deep", deepOn ? "1" : "");
});

// ---------- Screen intents ----------
// One screenshot, three kinds of answer. The chips route to the
// control window like every other action.
document.querySelectorAll(".ichip").forEach(chip => {
  chip.addEventListener("click", () => {
    openPanel();
    pendingChunks = "";
    $("status").textContent = "Thinking";
    window.ghost.overlayAction(chip.dataset.intent, "");
  });
});

// ---------- Answer lock ----------
// Locking freezes the answer on screen. New answers collect behind
// the pill instead of scrolling the one being read away.
let answerLocked = false;
let pendingAnswer = null;
let pendingAction = "";
let pendingChunks = "";

function showAnswer(action, text) {
  streamingAnswerText = "";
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
}

function flushPending() {
  if (pendingAnswer === null) return;
  const a = pendingAction, t = pendingAnswer;
  pendingAnswer = null;
  pendingChunks = "";
  $("newAnswerPill").style.display = "none";
  showAnswer(a, t);
}

$("lockBtn").addEventListener("click", () => {
  answerLocked = !answerLocked;
  $("lockBtn").classList.toggle("active", answerLocked);
  $("lockBtn").textContent = answerLocked ? "Unlock answer" : "Lock answer";
  if (!answerLocked) flushPending();
});
$("newAnswerPill").addEventListener("click", flushPending);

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

window.ghost.on("ga:answerChunk", ({ text }) => {
  openPanel();
  if (answerLocked) {
    pendingChunks += text || "";
    $("newAnswerPill").style.display = "";
    return;
  }
  streamingAnswerText += text || "";
  $("answer").textContent = streamingAnswerText;
});
window.ghost.on("ga:answer", ({ action, text }) => {
  openPanel();
  if (answerLocked) {
    pendingAnswer = text;
    pendingAction = action || "";
    pendingChunks = "";
    $("newAnswerPill").style.display = "";
    return;
  }
  showAnswer(action, text);
});
window.ghost.on("ga:status", (s) => { $("status").textContent = s; });

// ---------- Session state, mirroring Cluely's in-session bar ----------
// Idle: waveform button starts a session. Active: the waveform is swapped
// for pause and stop buttons with a running timer, and a Transcript button
// pops up under the bar. Paused: timer freezes, pause becomes resume.
const PAUSE_ICON = '<svg viewBox="0 0 24 24"><path d="M9 5v14M15 5v14" stroke-width="2.4"/></svg>';
const PLAY_ICON = '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/></svg>';
let sessState = "idle";
let elapsedBase = 0;
let startedAt = 0;
let sessTimer = null;
const transcriptStore = [];
const interimLines = { you: "", them: "" };

function fmtElapsed(ms) {
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
function syncHeight() {
  let h = 118;
  if ($("panel").classList.contains("open") || $("transcriptPanel").classList.contains("open")) h = Math.max(h, 440);
  if (window.ghost.overlayHeight) window.ghost.overlayHeight(h);
}
function tickTimer() { $("sessTime").textContent = fmtElapsed(Date.now() - startedAt); }
function startTick() { if (sessTimer) clearInterval(sessTimer); tickTimer(); sessTimer = setInterval(tickTimer, 500); }
function stopTick() { if (sessTimer) clearInterval(sessTimer); sessTimer = null; }

function renderTranscript() {
  const box = $("transcriptLines");
  box.innerHTML = "";
  if (!transcriptStore.length && !interimLines.you && !interimLines.them) {
    const d = document.createElement("div");
    d.id = "transcriptEmpty";
    d.textContent = "Nothing transcribed yet. Speech from the session will appear here.";
    box.appendChild(d);
    return;
  }
  for (const l of transcriptStore) {
    const div = document.createElement("div");
    div.className = "tline";
    const sp = document.createElement("span");
    sp.className = "sp";
    sp.textContent = (l.speaker === "you" ? "You: " : l.speaker === "sys" ? "" : "Them: ");
    div.appendChild(sp);
    div.appendChild(document.createTextNode(l.text));
    box.appendChild(div);
  }
  for (const speaker of ["you", "them"]) {
    if (!interimLines[speaker]) continue;
    const div = document.createElement("div");
    div.className = "tline interim";
    const sp = document.createElement("span");
    sp.className = "sp";
    sp.textContent = speaker === "you" ? "You: " : "Them: ";
    div.appendChild(sp);
    div.appendChild(document.createTextNode(interimLines[speaker]));
    box.appendChild(div);
  }
  $("transcriptPanel").scrollTop = $("transcriptPanel").scrollHeight;
}

$("pauseBtn").addEventListener("click", () => { window.ghost.overlayAction("pause", ""); });
$("stopBtn").addEventListener("click", () => { window.ghost.overlayAction("session", ""); });
$("transcriptBtn").addEventListener("click", () => {
  $("transcriptPanel").classList.toggle("open");
  renderTranscript();
  syncHeight();
});

window.ghost.on("ga:transcript", (p) => {
  if (!p) return;
  if (p.reset || Array.isArray(p.lines)) transcriptStore.length = 0;
  const incoming = Array.isArray(p.append) ? p.append : (Array.isArray(p.lines) ? p.lines : []);
  for (const l of incoming) transcriptStore.push(l);
  if (p.interims && typeof p.interims === "object") {
    interimLines.you = p.interims.you || "";
    interimLines.them = p.interims.them || "";
  } else {
    interimLines.you = p.interim || "";
    interimLines.them = "";
  }
  if ($("transcriptPanel").classList.contains("open")) renderTranscript();
});

window.ghost.on("ga:listening", (p) => {
  const state = (p && p.state) || (p && p.active ? "active" : "idle");
  if (state === "active") {
    // Control sends startedAt already adjusted for time spent paused,
    // so elapsed is always just now minus startedAt.
    startedAt = (p && p.startedAt) || Date.now();
    sessState = "active";
    document.body.classList.add("session-on");
    $("pauseBtn").innerHTML = PAUSE_ICON;
    $("pauseBtn").dataset.tip = "Pause session";
    startTick();
  } else if (state === "paused") {
    if (p && typeof p.elapsedMs === "number") elapsedBase = p.elapsedMs;
    else elapsedBase = elapsedBase + (Date.now() - startedAt);
    sessState = "paused";
    stopTick();
    $("sessTime").textContent = fmtElapsed(elapsedBase);
    $("pauseBtn").innerHTML = PLAY_ICON;
    $("pauseBtn").dataset.tip = "Resume session";
  } else {
    sessState = "idle";
    stopTick();
    elapsedBase = 0;
    $("sessTime").textContent = "0:00";
    document.body.classList.remove("session-on");
    $("transcriptPanel").classList.remove("open");
    $("pauseBtn").innerHTML = PAUSE_ICON;
    $("pauseBtn").dataset.tip = "Pause session";
  }
  syncHeight();
});

window.ghost.on("ga:scroll", (dir) => { $("panel").scrollBy({ top: dir * 120, behavior: "smooth" }); });
window.ghost.on("ga:clear", () => { streamingAnswerText = ""; answerLocked = false; pendingAnswer = null; pendingChunks = ""; $("newAnswerPill").style.display = "none"; $("lockBtn").classList.remove("active"); $("lockBtn").textContent = "Lock answer"; $("answer").textContent = "New chat. Ask anything above, or press the waveform for a suggestion."; $("history").innerHTML = ""; historyItems.length = 0; transcriptStore.length = 0; interimLines.you = ""; interimLines.them = ""; if ($("transcriptPanel").classList.contains("open")) renderTranscript(); });
