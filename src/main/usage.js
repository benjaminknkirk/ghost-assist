// Usage lookups for the Settings Usage tab. Runs in the main process
// so keys never leave it. Every provider gets an honest result: real
// numbers where the provider exposes a usage API, a plain note where
// it does not, and a clear line when the saved key lacks the scope.
async function jget(url, headers) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function deepgram(key) {
  const auth = { Authorization: "Token " + key };
  const projects = await jget("https://api.deepgram.com/v1/projects", auth);
  const list = projects.projects || [];
  if (!list.length) return { status: "error", badge: "Key limited", lines: ["No Deepgram project found for this key."] };
  const pid = list[0].project_id;
  const lines = [];
  let readable = false;
  try {
    const bal = await jget("https://api.deepgram.com/v1/projects/" + pid + "/balances", auth);
    const total = (bal.balances || []).reduce((s, b) => s + (Number(b.amount) || 0), 0);
    lines.push("Credit remaining: $" + total.toFixed(2));
    readable = true;
  } catch { lines.push("Balance is not readable with this key. It needs the billing read scope."); }
  try {
    const end = new Date();
    const start = new Date(Date.now() - 30 * 864e5);
    const qs = "start=" + start.toISOString().slice(0, 10) + "&end=" + end.toISOString().slice(0, 10);
    const u = await jget("https://api.deepgram.com/v1/projects/" + pid + "/usage/breakdown?" + qs, auth);
    let reqs = 0, secs = 0;
    for (const r of (u.results || [])) {
      reqs += Number(r.requests) || 0;
      if (Number(r.duration)) secs += Number(r.duration);
      else if (Number(r.hours)) secs += Number(r.hours) * 3600;
    }
    lines.push("Last 30 days: " + reqs + " requests, " + (secs / 3600).toFixed(1) + " hours of audio");
    readable = true;
  } catch { lines.push("Usage history is not readable with this key. It needs the usage read scope."); }
  return { status: readable ? "ok" : "error", badge: readable ? "Live" : "Key limited", lines };
}

async function openai(key) {
  const now = Math.floor(Date.now() / 1000);
  const data = await jget("https://api.openai.com/v1/organization/costs?start_time=" + (now - 30 * 86400) + "&end_time=" + now,
    { Authorization: "Bearer " + key });
  let cents = 0;
  for (const bucket of (data.data || [])) for (const r of (bucket.results || [])) cents += Number(r.amount && r.amount.value) || 0;
  return { status: "ok", badge: "Live", lines: ["Last 30 days: $" + (cents / 100).toFixed(2) + " of usage"] };
}

async function anthropic(key) {
  const end = new Date();
  const start = new Date(Date.now() - 30 * 864e5);
  const qs = "starting_at=" + start.toISOString() + "&ending_at=" + end.toISOString();
  const data = await jget("https://api.anthropic.com/v1/organizations/usage_report/messages?" + qs,
    { "x-api-key": key, "anthropic-version": "2023-06-01" });
  let tokens = 0;
  for (const bucket of (data.data || [])) for (const r of (bucket.results || [])) {
    tokens += (Number(r.input_tokens) || 0) + (Number(r.output_tokens) || 0);
  }
  return { status: "ok", badge: "Live", lines: ["Last 30 days: " + tokens.toLocaleString() + " tokens"] };
}

const NO_API = {
  gemini: "Google does not expose usage for AI Studio keys by API. See it in Google AI Studio under Usage.",
  groq: "Groq does not expose account usage by API. See it in the Groq console under Usage and Billing."
};

async function report(settings, getKey) {
  const defs = [
    { id: "deepgram", name: "Deepgram, streaming transcription", run: deepgram },
    { id: "gemini", name: "Gemini, answers", run: null },
    { id: "groq", name: "Groq, transcription fallback", run: null },
    { id: "openai", name: "OpenAI", run: openai, limited: "This key cannot read usage. OpenAI only lets Admin keys read costs; a normal key still works for answers." },
    { id: "anthropic", name: "Anthropic", run: anthropic, limited: "This key cannot read usage. Anthropic only lets Admin keys read the usage report; a normal key still works for answers." }
  ];
  const out = [];
  for (const d of defs) {
    const key = getKey(settings, d.id);
    if (!key) { out.push({ name: d.name, status: "nokey", badge: "No key", lines: ["No key saved. Add one in Security."] }); continue; }
    if (!d.run) { out.push({ name: d.name, status: "noapi", badge: "Console only", lines: [NO_API[d.id]] }); continue; }
    try { out.push({ name: d.name, ...(await d.run(key)) }); }
    catch { out.push({ name: d.name, status: "error", badge: "Key limited", lines: [d.limited] }); }
  }
  return out;
}

module.exports = { report };
