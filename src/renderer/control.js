// Control panel logic, mirroring Cluely's settings layout page by page.
// Audio chunks are recorded here and sent to the main process for
// transcription, so keys never live in this window.
let recorder = null;
let stream = null;
let chunksTimer = null;
let listening = false;
let listenStartedAt = 0;
let listenTimer = null;
const transcriptLines = [];
const sessionAnswers = [];
let answerInFlight = false;
let streamingAnswerText = "";

const $ = (id) => document.getElementById(id);

// ---------- Navigation ----------
function goToPane(name) {
  document.querySelectorAll(".nav").forEach(n => n.classList.toggle("active", n.dataset.pane === name));
  $("profileRow").classList.toggle("active", name === "account");
  document.querySelectorAll(".pane").forEach(p => p.classList.remove("active"));
  const pane = $("pane-" + name);
  if (pane) pane.classList.add("active");
  if (name === "usage") loadUsage(false);
  if (name === "calendar") loadCalendar(false);
}
document.querySelectorAll(".nav").forEach(nav => nav.addEventListener("click", () => goToPane(nav.dataset.pane)));
$("profileRow").addEventListener("click", () => goToPane("account"));

// ---------- Usage ----------
let usageLoaded = false;
async function loadUsage(force) {
  if (usageLoaded && !force) return;
  usageLoaded = true;
  const list = $("usageList");
  list.innerHTML = '<div class="muted">Checking your providers...</div>';
  try {
    const rows = await window.ghost.getUsage();
    list.innerHTML = rows.map(r =>
      '<div class="card" style="margin-bottom:12px"><div class="rowline"><div class="grow"><div class="t">' +
      r.name + "</div>" + r.lines.map(l => '<div class="d">' + l + "</div>").join("") +
      '</div><span class="val">' + r.badge + "</span></div></div>").join("");
    $("usageChecked").textContent = "Last checked " + new Date().toLocaleTimeString();
  } catch (e) {
    list.innerHTML = '<div class="muted">Usage check failed: ' + e.message + "</div>";
  }
}
$("usageRefreshBtn").addEventListener("click", () => loadUsage(true));

// ---------- Calendar ----------
// Events come from the Mac Calendar app through the native helper
// (EventKit). The main process runs it; this pane only renders.
let calendarLoaded = false;
function calendarEventRow(ev) {
  const start = new Date(ev.startISO);
  const end = new Date(ev.endISO);
  const card = document.createElement("div");
  card.className = "card";
  card.style.marginBottom = "12px";
  const row = document.createElement("div");
  row.className = "rowline";
  const grow = document.createElement("div");
  grow.className = "grow";
  const title = document.createElement("div");
  title.className = "t";
  title.textContent = ev.title || "Untitled event";
  grow.appendChild(title);
  const when = document.createElement("div");
  when.className = "d";
  if (ev.allDay) {
    when.textContent = "All day · " + start.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  } else {
    const day = start.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    const from = start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const to = end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    when.textContent = day + " · " + from + " - " + to;
  }
  grow.appendChild(when);
  const meta = document.createElement("div");
  meta.className = "d";
  meta.textContent = ev.location ? (ev.calendar + " · " + ev.location) : ev.calendar;
  grow.appendChild(meta);
  row.appendChild(grow);
  card.appendChild(row);
  return card;
}
function calendarGroup(heading, events) {
  const wrap = document.createElement("div");
  const h = document.createElement("h2");
  h.className = "section";
  h.textContent = heading;
  wrap.appendChild(h);
  if (!events.length) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = heading === "Today" ? "Nothing left today." : "Nothing coming up.";
    wrap.appendChild(p);
  }
  for (const ev of events) wrap.appendChild(calendarEventRow(ev));
  return wrap;
}
async function loadCalendar(force) {
  if (calendarLoaded && !force) return;
  calendarLoaded = true;
  const list = $("calendarList");
  const status = $("calendarStatus");
  list.innerHTML = "";
  status.textContent = "Loading your calendar...";
  let result = null;
  try { result = await window.ghost.getCalendar(force); } catch (e) { result = { error: e.message }; }
  if (!result || result.error) {
    status.textContent = ((result && result.error) || "Calendar could not be read.") +
      " Access is granted in System Settings under Privacy and Security, Calendars.";
    return;
  }
  const events = Array.isArray(result.events) ? result.events : [];
  if (!events.length) {
    status.textContent = "No events in the next 7 days.";
    return;
  }
  const now = new Date();
  const today = [];
  const upcoming = [];
  for (const ev of events) {
    const start = new Date(ev.startISO);
    const end = new Date(ev.endISO);
    const isToday = start.toDateString() === now.toDateString() || (start <= now && end >= now);
    (isToday ? today : upcoming).push(ev);
  }
  list.appendChild(calendarGroup("Today", today));
  list.appendChild(calendarGroup("Upcoming", upcoming));
  status.textContent = "Updated " + now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) +
    ". Events from now through the next 7 days.";
}
$("calendarRefreshBtn").addEventListener("click", () => loadCalendar(true));

// ---------- Modes ----------
const MODES = {
  general:      { label: "General", persona: "meeting", desc: "Flexible help for everyday conversations. Friday uses the conversation and any screen context you share to help you think, write, and respond.", instr: "" },
  interview:    { label: "Interview", persona: "interview", desc: "Help for live interviews. Answers you can say out loud, in first person, grounded in your own background.", instr: "Answer in first person, out loud length, with concrete examples from my background. No invented metrics." },
  behavioral:   { label: "Behavioral Interview", persona: "interview", desc: "Behavioral questions answered with real stories, structured so they are easy to follow.", instr: "Use STAR: situation, task, action, result. Keep each answer under two minutes spoken." },
  coding:       { label: "Coding Interview", persona: "interview", desc: "Talk through code the way interviewers want to hear it: approach first, then code, then complexity.", instr: "Explain my approach before code, name time and space complexity, and cover edge cases out loud." },
  systemdesign: { label: "System Design", persona: "interview", desc: "Structured system design answers, from requirements to tradeoffs.", instr: "Structure: clarify requirements, estimate scale, high level design, data model, bottlenecks, tradeoffs." },
  case:         { label: "Case Interview", persona: "interview", desc: "Consulting cases with clear structure, hypotheses, and math done step by step.", instr: "Structure the case first, state a hypothesis, do the math out loud step by step, end with a recommendation." },
  recruiter:    { label: "Recruiter Screen", persona: "recruiter", desc: "Short, warm answers for recruiter calls: background, motivation, and logistics.", instr: "Keep answers short and warm. Handle comp carefully, never invent numbers." },
  sales:        { label: "Sales", persona: "meeting", desc: "Discovery questions, objection handling, and crisp follow ups for sales calls.", instr: "Help me ask discovery questions and handle objections crisply." },
  recruiting:   { label: "Recruiting", persona: "meeting", desc: "Talking about roles, teams, and candidates with clarity.", instr: "Help me talk about roles, teams, and what great candidates look like." },
  teammeet:     { label: "Team Meet", persona: "meeting", desc: "Clear, prepared contributions for team meetings.", instr: "Help me give short updates with clear next steps." },
  lecture:      { label: "Lecture", persona: "lecture", desc: "Lectures turned into clean notes, definitions, and likely exam points.", instr: "Turn the lecture into clean notes, definitions, and likely exam points." }
};
let currentMode = "general";
let latestFileInfo = {};

// Modes loaded from friday-local-modes.json on this Mac (for example
// modes copied over from another app). They join the built-in list
// with a star icon and behave the same way when activated.
function mergeLocalModes(list) {
  if (!Array.isArray(list)) return;
  const box = $("modeList");
  for (const lm of list) {
    if (!lm || !lm.key || MODES[lm.key]) continue;
    MODES[lm.key] = { label: lm.label, persona: lm.persona || "meeting", desc: lm.desc || "", instr: lm.context || "", local: true };
    if (box) {
      const item = document.createElement("div");
      item.className = "modeItem";
      item.dataset.mode = lm.key;
      const icon = document.createElement("span");
      icon.className = "mic2";
      icon.textContent = "★";
      const name = document.createElement("span");
      name.textContent = lm.label;
      item.appendChild(icon);
      item.appendChild(name);
      item.addEventListener("click", () => previewMode(lm.key));
      box.appendChild(item);
    }
  }
}

// Per-mode instruction edits. Every mode keeps its own edited
// instructions, auto-saved as you type and whenever you switch
// modes, so an edit is never lost by clicking another mode.
let modeEdits = {};
let hiddenModes = new Set();
let activeModeKey = "general";
let modesReady = false;
let instrSaveTimer = null;

function effectiveInstr(key) {
  return modeEdits[key] !== undefined ? modeEdits[key] : (MODES[key] ? MODES[key].instr : "");
}

function captureModeEdit() {
  if (!modesReady || !MODES[currentMode]) return;
  const v = $("modeInstr").value;
  if (v !== effectiveInstr(currentMode)) modeEdits[currentMode] = v;
}

function persistModeEdits() {
  if (!modesReady) return;
  const patch = { modeInstructions: modeEdits, context: $("modeContext").value };
  if (currentMode === activeModeKey) patch.customInstructions = $("modeInstr").value;
  window.ghost.saveSettings(patch);
}

function scheduleInstrSave() {
  if (instrSaveTimer) clearTimeout(instrSaveTimer);
  instrSaveTimer = setTimeout(() => { captureModeEdit(); persistModeEdits(); }, 600);
}

function applyHiddenModes() {
  document.querySelectorAll(".modeItem[data-mode]").forEach(el => {
    el.style.display = hiddenModes.has(el.dataset.mode) ? "none" : "";
  });
  const old = $("unhideRow");
  if (old) old.remove();
  if (!hiddenModes.size) return;
  const row = document.createElement("div");
  row.className = "modeItem";
  row.id = "unhideRow";
  const icon = document.createElement("span");
  icon.className = "mic2";
  icon.textContent = "+";
  const name = document.createElement("span");
  name.textContent = "Show " + hiddenModes.size + " hidden mode" + (hiddenModes.size === 1 ? "" : "s");
  row.appendChild(icon);
  row.appendChild(name);
  row.addEventListener("click", async () => {
    hiddenModes.clear();
    await window.ghost.saveSettings({ hiddenModes: [] });
    applyHiddenModes();
  });
  $("modeList").appendChild(row);
}

function updateModeDeleteBtn() {
  const btn = $("deleteModeBtn");
  if (!btn) return;
  btn.dataset.confirm = "";
  if (currentMode === "general" || !MODES[currentMode]) { btn.style.display = "none"; return; }
  btn.style.display = "";
  btn.textContent = MODES[currentMode].local ? "Delete mode" : "Hide mode";
}

function renderModeFiles(key) {
  const box = $("modeFiles");
  box.innerHTML = "";
  const list = latestFileInfo[key] || [];
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.style.fontSize = "13.5px";
    empty.style.marginTop = "8px";
    empty.textContent = "No files attached to this mode yet.";
    box.appendChild(empty);
    return;
  }
  list.forEach((f, i) => {
    const row = document.createElement("div");
    row.className = "modeFileRow";
    const name = document.createElement("span");
    name.className = "fname";
    name.textContent = f.name;
    const meta = document.createElement("span");
    meta.className = "fmeta";
    meta.textContent = f.chars >= 1000 ? Math.round(f.chars / 100) / 10 + "k characters" : f.chars + " characters";
    const remove = document.createElement("button");
    remove.className = "fremove";
    remove.textContent = "×";
    remove.title = "Remove " + f.name;
    remove.addEventListener("click", async () => {
      const keep = currentMode;
      await window.ghost.removeFile(keep, i);
      await loadSettings();
      previewMode(keep);
    });
    row.appendChild(name);
    row.appendChild(meta);
    row.appendChild(remove);
    box.appendChild(row);
  });
}

function previewMode(key) {
  if (key !== currentMode) { captureModeEdit(); persistModeEdits(); }
  currentMode = key;
  const m = MODES[key];
  document.querySelectorAll(".modeItem[data-mode]").forEach(el => el.classList.toggle("active", el.dataset.mode === key));
  $("modeName").textContent = m.label;
  $("modeDesc").textContent = m.desc;
  $("modeInstr").value = effectiveInstr(key);
  $("previewLabel").textContent = "Previewing " + m.label;
  renderModeFiles(key);
  updateModeDeleteBtn();
}
$("attachFilesBtn").addEventListener("click", async () => {
  const keep = currentMode;
  await window.ghost.pickFiles(keep);
  await loadSettings();
  previewMode(keep);
});
$("modeInstr").addEventListener("input", scheduleInstrSave);
$("modeContext").addEventListener("input", scheduleInstrSave);
$("deleteModeBtn").addEventListener("click", async () => {
  const key = currentMode;
  const btn = $("deleteModeBtn");
  if (!MODES[key] || key === "general") return;
  if (btn.dataset.confirm !== key) {
    btn.dataset.confirm = key;
    btn.textContent = MODES[key].local ? "Click again to delete" : "Click again to hide";
    setTimeout(() => { if (btn.dataset.confirm === key) updateModeDeleteBtn(); }, 3000);
    return;
  }
  btn.dataset.confirm = "";
  if (MODES[key].local) {
    await window.ghost.deleteLocalMode(key);
    delete MODES[key];
    delete modeEdits[key];
    const item = document.querySelector('.modeItem[data-mode="' + key + '"]');
    if (item) item.remove();
  } else {
    hiddenModes.add(key);
    await window.ghost.saveSettings({ hiddenModes: [...hiddenModes] });
    applyHiddenModes();
  }
  previewMode("general");
});
document.querySelectorAll(".modeItem[data-mode]").forEach(el => el.addEventListener("click", () => previewMode(el.dataset.mode)));
$("newModeBtn").addEventListener("click", () => { previewMode("general"); $("modeInstr").focus(); });
$("activateBtn").addEventListener("click", async () => {
  await saveAll();
  $("status").textContent = MODES[currentMode].label + " active";
});

// ---------- Settings ----------
const interimBySpeaker = { you: "", them: "" };
function speakerLabel(speaker) {
  return speaker === "you" ? "You: " : speaker === "sys" ? "" : "Them: ";
}
// Incremental rendering (v0.8.3): interims arrive several times a
// second, and rebuilding the whole transcript for each one froze the
// window solid in long sessions. Committed lines are appended as
// text nodes, the in-progress line lives in its own small element,
// bursts are coalesced to one paint per frame, and the overlay gets
// only the lines it has not seen yet.
let renderedCommitted = 0;
let sentCommitted = 0;
let renderQueued = false;
function renderTranscript() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderTranscriptNow(); });
}
function renderTranscriptNow() {
  const box = $("transcript");
  if (transcriptLines.length < renderedCommitted) { box.textContent = ""; renderedCommitted = 0; }
  while (renderedCommitted < transcriptLines.length) {
    const l = transcriptLines[renderedCommitted];
    box.appendChild(document.createTextNode((renderedCommitted ? "\n" : "") + speakerLabel(l.speaker) + l.text));
    renderedCommitted++;
  }
  let interimEl = $("transcriptInterim");
  if (!interimEl) {
    interimEl = document.createElement("div");
    interimEl.id = "transcriptInterim";
    box.after(interimEl);
  }
  const parts = [];
  for (const speaker of ["you", "them"]) {
    if (interimBySpeaker[speaker]) parts.push(speakerLabel(speaker) + interimBySpeaker[speaker]);
  }
  interimEl.textContent = parts.join("\n");
  if (window.ghost.transcript) {
    const reset = sentCommitted > transcriptLines.length;
    const append = reset ? transcriptLines.slice() : transcriptLines.slice(sentCommitted);
    sentCommitted = transcriptLines.length;
    window.ghost.transcript({
      append, reset,
      interim: interimBySpeaker.you || interimBySpeaker.them || "",
      interims: { ...interimBySpeaker }
    });
  }
}
let lastSttError = "";
function noteSttError(msg) {
  $("status").textContent = "Transcription: " + msg;
  if (msg !== lastSttError) {
    lastSttError = msg;
    transcriptLines.push({ speaker: "sys", text: "Transcription problem: " + msg });
    renderTranscript();
  }
}
function transcriptText() {
  // What an assist sees: committed lines plus whatever is being said
  // right now. The live partial (interimBySpeaker) holds the current
  // uncommitted utterance, finished segments and all, so triggering
  // mid-sentence answers from the words spoken so far instead of
  // acting as if nothing has been said yet.
  const lines = transcriptLines.map(l => speakerLabel(l.speaker) + l.text);
  for (const speaker of ["you", "them"]) {
    if (interimBySpeaker[speaker]) lines.push(speakerLabel(speaker) + interimBySpeaker[speaker] + " (still speaking)");
  }
  return lines.join("\n");
}
function fmtElapsed(ms) {
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
function elapsedNow() {
  if (!listening) return 0;
  return paused ? elapsedBase : Date.now() - listenStartedAt;
}
let paused = false;
let elapsedBase = 0;
function startSessionClock() {
  listenStartedAt = Date.now() - elapsedBase;
  $("listenTimer").classList.add("on");
  $("listenClock").textContent = fmtElapsed(elapsedBase);
  if (listenTimer) clearInterval(listenTimer);
  listenTimer = setInterval(() => { $("listenClock").textContent = fmtElapsed(Date.now() - listenStartedAt); }, 500);
  window.ghost.listening({ state: "active", active: true, startedAt: listenStartedAt, resumed: elapsedBase > 0 });
}
function pauseSessionClock() {
  elapsedBase = Date.now() - listenStartedAt;
  if (listenTimer) clearInterval(listenTimer);
  listenTimer = null;
  $("listenClock").textContent = fmtElapsed(elapsedBase);
  window.ghost.listening({ state: "paused", active: true, elapsedMs: elapsedBase });
}
function stopSessionClock() {
  if (listenTimer) clearInterval(listenTimer);
  listenTimer = null;
  elapsedBase = 0;
  $("listenTimer").classList.remove("on");
  $("listenClock").textContent = "0:00";
  window.ghost.listening({ state: "idle", active: false });
}

async function loadSettings() {
  const s = await window.ghost.getSettings();
  latestFileInfo = s.fileInfo || {};
  mergeLocalModes(s.localModes);
  modeEdits = s.modeInstructions || {};
  hiddenModes = new Set(s.hiddenModes || []);
  activeModeKey = s.activeMode || "general";
  if (s.customInstructions && s.activeMode && MODES[s.activeMode] && modeEdits[s.activeMode] === undefined && MODES[s.activeMode].instr !== s.customInstructions) {
    modeEdits[s.activeMode] = s.customInstructions;
  }
  $("modeContext").value = s.context || "";
  $("llmProvider").value = s.llmProvider || "gemini";
  await populateModels(s.llmProvider || "gemini", s.llmModel);
  $("sttProvider").value = s.sttProvider || "groq";
  $("tglLogin").checked = Boolean(s.openAtLogin);
  if (typeof s.meetingNotifications === "boolean") $("tglMeet").checked = s.meetingNotifications;
  if (typeof s.undetectable === "boolean") $("tglUndetect").checked = s.undetectable;
  $("tglSysAudio").checked = s.captureSystemAudio !== false;
  $("tglAutoSuggest").checked = Boolean(s.autoSuggest);
  $("kGemini").textContent = s.keyStatus?.gemini ? "Saved on this Mac" : "Not set";
  $("kGroq").textContent = s.keyStatus?.groq ? "Saved on this Mac" : "Not set";
  $("kDeepgram").textContent = s.keyStatus?.deepgram ? "Saved on this Mac" : "Not set";
  $("kOpenai").textContent = s.keyStatus?.openai ? "Saved on this Mac" : "Not set";
  $("kAnthropic").textContent = s.keyStatus?.anthropic ? "Saved on this Mac" : "Not set";
  const match = Object.entries(MODES).find(([, m]) => m.persona === s.persona && (m.instr === (s.customInstructions || "") || (!m.instr && !s.customInstructions)));
  const startMode = (s.activeMode && MODES[s.activeMode]) ? s.activeMode
    : (match ? match[0] : (Object.keys(MODES).find(k => MODES[k].persona === s.persona) || "general"));
  previewMode(startMode);
  applyHiddenModes();
  modesReady = true;
}

// ---------- Model dropdown ----------
// Options come from the active provider, fetched live with its key.
async function populateModels(provider, selected) {
  const sel = $("llmModel");
  sel.innerHTML = "";
  const loading = document.createElement("option");
  loading.textContent = "Loading models...";
  sel.appendChild(loading);
  let models = [];
  try { models = await window.ghost.listModels(provider); } catch {}
  sel.innerHTML = "";
  for (const m of models) {
    const o = document.createElement("option");
    o.value = m; o.textContent = m;
    sel.appendChild(o);
  }
  if (selected && !models.includes(selected)) {
    const o = document.createElement("option");
    o.value = selected; o.textContent = selected + " (saved)";
    sel.appendChild(o);
  }
  const has = selected && [...sel.options].some(o => o.value === selected);
  sel.value = has ? selected : (models[0] || "");
}
$("llmProvider").addEventListener("change", () => populateModels($("llmProvider").value, null));

async function saveAll() {
  captureModeEdit();
  const apiKeys = {};
  if ($("keyGemini").value) apiKeys.gemini = $("keyGemini").value;
  if ($("keyGroq").value) apiKeys.groq = $("keyGroq").value;
  if ($("keyDeepgram").value) apiKeys.deepgram = $("keyDeepgram").value;
  if ($("keyOpenai").value) apiKeys.openai = $("keyOpenai").value;
  if ($("keyAnthropic").value) apiKeys.anthropic = $("keyAnthropic").value;
  await window.ghost.saveSettings({
    persona: MODES[currentMode].persona, activeMode: currentMode, context: $("modeContext").value,
    customInstructions: $("modeInstr").value, modeInstructions: modeEdits, hiddenModes: [...hiddenModes],
    llmProvider: $("llmProvider").value,
    llmModel: $("llmModel").value, sttProvider: $("sttProvider").value,
    openAtLogin: $("tglLogin").checked, meetingNotifications: $("tglMeet").checked,
    undetectable: $("tglUndetect").checked, captureSystemAudio: $("tglSysAudio").checked,
    autoSuggest: $("tglAutoSuggest").checked, apiKeys
  });
  $("status").textContent = "Saved";
  loadSettings();
}
$("saveBtn").addEventListener("click", saveAll);
["tglLogin", "tglMeet", "tglUndetect", "tglSysAudio", "tglAutoSuggest"].forEach(id => $(id).addEventListener("change", saveAll));

$("updateBtn").addEventListener("click", async () => {
  if (updateDownloaded) { await window.ghost.installUpdate(); return; }
  $("status").textContent = "Checking";
  const info = await window.ghost.checkUpdate();
  $("status").textContent = info ? "Update ready: " + info.version : "Up to date";
  if (info) { goToPane("session"); $("answer").textContent = "Update ready: " + info.version + "\n" + (info.url || "Downloading in the background if this copy of Friday can update itself."); }
});
$("quitBtn").addEventListener("click", () => window.ghost.quit());
$("logOutBtn").addEventListener("click", async () => { await window.ghost.clearKeys(); $("status").textContent = "Keys removed"; loadSettings(); });
$("signOutBtn").addEventListener("click", async () => { await window.ghost.clearKeys(); $("status").textContent = "Keys removed"; loadSettings(); });
$("resetOnboardBtn").addEventListener("click", async () => {
  $("modeContext").value = ""; $("modeInstr").value = "";
  await saveAll(); $("status").textContent = "Onboarding reset";
});
$("wipeBtn").addEventListener("click", async () => { await window.ghost.wipe(); $("status").textContent = "All data deleted"; loadSettings(); });

// ---------- Session ----------
function captureLoop() {
  if (!stream) return;
  const rec = new MediaRecorder(stream, { mimeType: "audio/webm" });
  const parts = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  rec.onstop = async () => {
    if (!parts.length) return;
    try {
      const blob = new Blob(parts, { type: "audio/webm" });
      const buf = new Uint8Array(await blob.arrayBuffer());
      if (buf.length < 4000) return;
      const text = await window.ghost.transcribe(Array.from(buf), "audio/webm");
      if (text) { lastSttError = ""; transcriptLines.push({ speaker: "them", text, atMs: elapsedNow() }); renderTranscript(); maybeAutoSuggest(); }
    } catch (err) { noteSttError(err.message); }
  };
  rec.start();
  chunksTimer = setTimeout(() => { if (rec.state !== "inactive") rec.stop(); if (stream) captureLoop(); }, 5000);
  recorder = rec;
}
// ---------- Streaming transcription (Deepgram) ----------
// The mic is tapped as raw 16 kHz PCM and forwarded to the main process,
// which owns the Deepgram websocket. Interim results render live;
// utterances commit to the transcript when Deepgram ends them.
let audioCtx = null, srcNode = null, procNode = null, silentGain = null;
const pendingBySpeaker = { you: "", them: "" };
function isStreaming() { return $("sttProvider").value === "deepgram"; }
async function startStreaming() {
  await window.ghost.sttStart();
  audioCtx = new AudioContext({ sampleRate: 16000 });
  srcNode = audioCtx.createMediaStreamSource(stream);
  procNode = audioCtx.createScriptProcessor(1024, 1, 1);
  silentGain = audioCtx.createGain();
  silentGain.gain.value = 0;
  procNode.onaudioprocess = (e) => {
    const f32 = e.inputBuffer.getChannelData(0);
    const i16 = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) {
      const s = Math.max(-1, Math.min(1, f32[i]));
      i16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    window.ghost.streamAudio(new Uint8Array(i16.buffer));
  };
  srcNode.connect(procNode);
  procNode.connect(silentGain);
  silentGain.connect(audioCtx.destination);
}
function stopStreaming() {
  try { if (procNode) procNode.disconnect(); } catch {}
  try { if (srcNode) srcNode.disconnect(); } catch {}
  try { if (silentGain) silentGain.disconnect(); } catch {}
  if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
  procNode = null; srcNode = null; silentGain = null;
  for (const speaker of ["you", "them"]) {
    interimBySpeaker[speaker] = "";
    pendingBySpeaker[speaker] = "";
  }
  if (window.ghost.sttStop) window.ghost.sttStop().catch(() => {});
}
window.ghost.on("ga:sttResult", ({ text, isFinal, speechFinal, speaker }) => {
  lastSttError = "";
  const who = speaker === "them" ? "them" : "you";
  if (isFinal) {
    pendingBySpeaker[who] = pendingBySpeaker[who] ? pendingBySpeaker[who] + " " + text : text;
    if (speechFinal) {
      transcriptLines.push({ speaker: who, text: pendingBySpeaker[who], atMs: elapsedNow() });
      pendingBySpeaker[who] = "";
      interimBySpeaker[who] = "";
      if (who === "them") maybeAutoSuggest();
    } else {
      interimBySpeaker[who] = pendingBySpeaker[who];
    }
  } else {
    interimBySpeaker[who] = pendingBySpeaker[who] ? pendingBySpeaker[who] + " " + text : text;
  }
  renderTranscript();
});
window.ghost.on("ga:sttError", (m) => noteSttError(m));

function haltCapture() {
  stopStreaming();
  if (chunksTimer) clearTimeout(chunksTimer);
  if (recorder && recorder.state !== "inactive") { try { recorder.stop(); } catch {} }
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
}
async function startListening() {
  if (paused) return resumeListening();
  if (listening) return;
  stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    if (isStreaming()) await startStreaming(); else captureLoop();
  } catch (e) {
    stream.getTracks().forEach(t => t.stop()); stream = null;
    noteSttError(e.message);
    return;
  }
  listening = true;
  $("status").textContent = "Listening";
  startSessionClock();
  startAutosave();
}
async function resumeListening() {
  if (!paused) return;
  paused = false;
  stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    if (isStreaming()) await startStreaming(); else captureLoop();
  } catch (e) {
    stream.getTracks().forEach(t => t.stop()); stream = null; paused = true;
    noteSttError(e.message);
    return;
  }
  $("status").textContent = "Listening";
  startSessionClock();
}
function pauseListening() {
  if (!listening || paused) return;
  paused = true;
  haltCapture();
  pauseSessionClock();
  $("status").textContent = "Paused";
}
function stopListening() {
  try { haltCapture(); } catch {}
  stopAutosave();
  listening = false; paused = false; $("status").textContent = "Stopped";
  stopSessionClock();
  const st = deliveryStats();
  if (st) { $("sessionStats").textContent = st.text; $("sessionStatsCard").style.display = ""; }
  saveSession(false);
}

// ---------- Delivery stats ----------
// From your own channel only: how much you talked, how much of the
// conversation that was, and how often filler words showed up.
// Saved with the session notes so the trend is there to see.
const FILLER_PATTERNS = [/\bum+\b/gi, /\buh+\b/gi, /\berm\b/gi, /\byou know\b/gi, /\bi mean\b/gi, /\bkind of\b/gi, /\bsort of\b/gi, /\bbasically\b/gi, /\bactually\b/gi, /\bliterally\b/gi];

function deliveryStats() {
  const count = (l) => (l.text || "").trim().split(/\s+/).filter(Boolean).length;
  const mine = transcriptLines.filter(l => l.speaker === "you" && l.text && l.text.trim());
  if (!mine.length) return null;
  const words = mine.reduce((n, l) => n + count(l), 0);
  const totalWords = transcriptLines.filter(l => l.text && l.text.trim()).reduce((n, l) => n + count(l), 0);
  let fillers = 0;
  for (const l of mine) for (const re of FILLER_PATTERNS) { const m = l.text.match(re); if (m) fillers += m.length; }
  const timed = mine.filter(l => typeof l.atMs === "number");
  const spanMin = timed.length > 1 ? (timed[timed.length - 1].atMs - timed[0].atMs) / 60000 : 0;
  const share = totalWords ? Math.round(100 * words / totalWords) : 0;
  const longest = mine.reduce((n, l) => Math.max(n, count(l)), 0);
  let text = "You spoke " + words + " words, " + share + "% of the conversation. Filler words: " + fillers + ".";
  if (spanMin >= 0.5) text += " Across the " + spanMin.toFixed(1) + " minutes you were speaking, that is about " + Math.round(words / spanMin) + " words per minute and " + (fillers / spanMin).toFixed(1) + " fillers per minute.";
  text += " Longest single turn: " + longest + " words.";
  return { text, words, fillers, share };
}
$("startBtn").addEventListener("click", () => startListening().catch(e => { $("status").textContent = e.message; }));
$("pauseBtn").addEventListener("click", () => { if (paused) resumeListening().catch(e => { $("status").textContent = e.message; }); else pauseListening(); });
$("stopBtn").addEventListener("click", stopListening);

// ---------- Save session ----------
// The main process writes the Markdown file (Documents/Friday
// Sessions) and hands back its path, which shows in the status pill.
async function saveSession(manual) {
  const lines = transcriptLines.filter(l => l.text && l.text.trim());
  if (!lines.length) {
    if (manual) $("status").textContent = "Nothing to save yet";
    return;
  }
  try {
    const st = deliveryStats();
    const res = await window.ghost.saveSession({ lines, answers: sessionAnswers, stats: st ? st.text : "" });
    if (res && res.path) {
      const shown = "Saved: " + res.path;
      $("status").textContent = shown;
      setTimeout(() => {
        if ($("status").textContent === shown) $("status").textContent = listening ? "Listening" : "Ready";
      }, 4000);
    }
  } catch (e) {
    if (manual) $("status").textContent = "Save failed: " + e.message;
  }
}

// ---------- Autosave ----------
// Every minute during a session, the transcript so far is written
// to one autosave file, so a frozen or crashed window can lose at
// most the last minute instead of the whole meeting (v0.8.3). The
// main process deletes the autosave when a session saves for real.
let autosaveTimer = null;
let lastAutosavedCount = 0;
function startAutosave() {
  stopAutosave();
  autosaveTimer = setInterval(() => {
    if (!listening || transcriptLines.length <= lastAutosavedCount) return;
    lastAutosavedCount = transcriptLines.length;
    const lines = transcriptLines.filter(l => l.text && l.text.trim());
    if (!lines.length) return;
    window.ghost.saveSession({ lines, answers: sessionAnswers, stats: "", autosave: true }).catch(() => {});
  }, 60000);
}
function stopAutosave() { if (autosaveTimer) { clearInterval(autosaveTimer); autosaveTimer = null; } }
$("saveSessionBtn").addEventListener("click", () => saveSession(true));
$("testMicBtn").addEventListener("click", async () => {
  $("micStatus").textContent = "Listening for 3 seconds, say something";
  try {
    await startListening();
    setTimeout(() => { stopListening(); $("micStatus").textContent = "Microphone works. Default - MacBook Pro Microphone (Built-in)"; }, 3200);
  } catch (e) { $("micStatus").textContent = "Microphone error: " + e.message; }
});
$("shotBtn").addEventListener("click", async () => { await window.ghost.screenshot(); });

// ---------- Auto-suggest ----------
// When the other side finishes an utterance, give them a short beat,
// then draft a suggestion without being asked. Never while an answer
// is already on its way.
let autoSuggestTimer = null;
function maybeAutoSuggest() {
  const tgl = $("tglAutoSuggest");
  if (!tgl || !tgl.checked) return;
  if (!listening || answerInFlight) return;
  if (autoSuggestTimer) clearTimeout(autoSuggestTimer);
  autoSuggestTimer = setTimeout(() => {
    autoSuggestTimer = null;
    if (!listening || answerInFlight) return;
    if (!$("tglAutoSuggest").checked) return;
    runAction("suggest", "");
  }, 1200);
}

// ---------- Deep answers ----------
// One flag, two switches: the toggle here and the Deep button in
// the bar both set it, and every action call carries it to main.
let deepMode = false;
$("tglDeep").addEventListener("change", () => { deepMode = $("tglDeep").checked; });

async function runAction(action, extra) {
  if (answerInFlight) return;
  if (action.startsWith("screen")) { try { await window.ghost.screenshot(); } catch {} }
  answerInFlight = true;
  streamingAnswerText = "";
  $("status").textContent = deepMode ? "Thinking deeply" : "Thinking";
  try {
    const text = await window.ghost.action(action, transcriptText(), extra || $("extra").value, { deep: deepMode });
    $("answer").textContent = text;
    // The main process sends the closing status itself ("Ready", or a
    // note naming the fallback provider that stepped in).
  } catch (e) {
    $("answer").textContent = "Error: " + e.message;
    $("status").textContent = "Error";
  } finally {
    answerInFlight = false;
  }
}
document.querySelectorAll("[data-action]").forEach(btn => {
  btn.addEventListener("click", () => runAction(btn.dataset.action, ""));
});

window.ghost.on("ga:answerChunk", ({ text }) => {
  streamingAnswerText += text || "";
  $("answer").textContent = streamingAnswerText;
});
window.ghost.on("ga:answer", ({ action, text }) => {
  streamingAnswerText = "";
  $("answer").textContent = text;
  if (text) sessionAnswers.push({ action: action || "", text });
});
window.ghost.on("ga:status", (s) => { $("status").textContent = s; });
window.ghost.on("ga:hotkey", (payload) => {
  const action = typeof payload === "string" ? payload : payload.action;
  const extra = typeof payload === "string" ? "" : (payload.extra || "");
  if (action === "deep") { deepMode = extra === "1"; const t = $("tglDeep"); if (t) t.checked = deepMode; $("status").textContent = deepMode ? "Deep answers on" : "Deep answers off"; return; }
  if (action === "erase") {
    try { haltCapture(); } catch {}
    stopAutosave();
    lastAutosavedCount = 0;
    listening = false; paused = false;
    stopSessionClock();
    transcriptLines.length = 0; sessionAnswers.length = 0;
    renderTranscript();
    $("answer").textContent = "";
    $("sessionStatsCard").style.display = "none";
    window.ghost.listening({ state: "idle" });
    $("status").textContent = "Erased";
    return;
  }
  if (action === "session") { listening ? stopListening() : startListening().catch(e => { $("status").textContent = e.message; }); return; }
  if (action === "pause") { if (paused) resumeListening().catch(e => { $("status").textContent = e.message; }); else pauseListening(); return; }
  if (action === "newchat") { transcriptLines.length = 0; sessionAnswers.length = 0; lastAutosavedCount = 0; renderTranscript(); $("answer").textContent = ""; $("status").textContent = "New chat"; return; }
  goToPane("session");
  runAction(action, extra);
});
let updateDownloaded = false;
window.ghost.on("ga:update", (info) => {
  if (!info) return;
  if (info.state === "downloaded") {
    updateDownloaded = true;
    $("updateBtn").textContent = "Restart to update";
    $("status").textContent = "Update downloaded: " + (info.version || "");
    $("answer").textContent = "Friday " + (info.version || "") + " is downloaded and ready. Restart to update from Settings, or just quit Friday and reopen it, the new version installs itself.";
    return;
  }
  if (info.state === "available") { $("status").textContent = "Downloading update " + (info.version || ""); return; }
  if (info.state === "progress") { $("status").textContent = "Downloading update, " + (info.percent || 0) + "%"; return; }
  if (info.state) return; // "none", and "error" from ad-hoc local builds: stay quiet
  if (info.version) {
    $("status").textContent = "Update ready: " + info.version;
    $("answer").textContent = "A new Friday version is ready: " + info.version + "\nOpen the release, download the dmg, and drag it over the old app in Applications. Your settings and keys are kept.\n" + info.url;
  }
});

// ---------- Meeting heads-up ----------
// Main watches the calendar and pings when a meeting starts. The
// banner offers a one-tap start with the mode picked from the title.
function pickModeForTitle(title) {
  const t = " " + String(title || "").toLowerCase() + " ";
  const rules = [
    [/jim|brasher|carter/, "local-jim-brasher"],
    [/ucaa|inside visit|\btiv\b|cooper/, "local-tiv-ucaa"],
    [/interview/, "local-interview"],
    [/lecture|class|course|mgmt|msba|seminar/, "local-lecture"],
    [/recruit/, "local-recruiter"],
    [/sales/, "local-sales"]
  ];
  for (const [re, key] of rules) if (re.test(t) && MODES[key]) return key;
  let best = null, bestScore = 0;
  for (const [key, m] of Object.entries(MODES)) {
    const words = m.label.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3);
    const score = words.filter(w => t.includes(w)).length;
    if (score > bestScore) { bestScore = score; best = key; }
  }
  return best || (MODES.teammeet ? "teammeet" : "general");
}

let bannerModeKey = "general";
window.ghost.on("ga:meetingSoon", (payload) => {
  if (!payload || listening) return;
  bannerModeKey = pickModeForTitle(payload.title);
  const label = MODES[bannerModeKey] ? MODES[bannerModeKey].label : "General";
  $("meetingBannerTitle").textContent = "Starting now: " + payload.title;
  $("meetingBannerSub").textContent = "One tap starts the session with " + label + " active.";
  $("meetingStartBtn").textContent = "Start with " + label;
  $("meetingBanner").style.display = "";
});
$("meetingDismissBtn").addEventListener("click", () => { $("meetingBanner").style.display = "none"; });
$("meetingStartBtn").addEventListener("click", async () => {
  $("meetingBanner").style.display = "none";
  previewMode(bannerModeKey);
  await saveAll();
  goToPane("session");
  startListening().catch(e => { $("status").textContent = e.message; });
});

// ---------- Prep brief ----------
$("prepBtn").addEventListener("click", async () => {
  const key = currentMode;
  const info = latestFileInfo[key] || [];
  $("prepOut").style.display = "";
  if (!info.length) {
    $("prepText").textContent = "Attach a file to this mode first (a resume, a job description, notes), then build the brief.";
    return;
  }
  $("prepText").textContent = "Building your brief...";
  try {
    const res = await window.ghost.prepBrief({ modeKey: key, label: MODES[key].label, instr: effectiveInstr(key) });
    $("prepText").textContent = (res && res.text) || "No brief came back.";
  } catch (e) {
    $("prepText").textContent = "Prep failed: " + e.message;
  }
});
$("prepCopyBtn").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("prepText").textContent); $("status").textContent = "Brief copied"; } catch {}
});

window.ghost.getVersion().then(v => {
  $("versionLine").textContent = "Version " + v;
  const dv = $("deviceVersion");
  if (dv) dv.textContent = "Friday " + v + " · This Mac";
}).catch(() => {});

loadSettings();
