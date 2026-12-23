// LLM calls, main process only so keys never reach the renderer.
// Providers: Gemini (default, free tier), OpenAI, Anthropic, Ollama (local).
// Answers stream token by token when the provider cooperates; if a stream
// dies before its first token, the plain call for that provider runs
// instead. If the chosen provider fails outright, other providers with
// saved keys answer in its place (see answerWithFallback).

const PROVIDER_LABELS = { gemini: "Gemini", openai: "OpenAI", anthropic: "Anthropic", ollama: "Ollama" };
const DEFAULT_MODELS = { gemini: "gemini-3.8-flash", openai: "gpt-4o-mini", anthropic: "claude-sonnet-4-5", ollama: "llama3.1" };

function providerLabel(p) { return PROVIDER_LABELS[p] || p; }

// The model saved in settings belongs to the selected provider; a
// fallback provider gets its own sensible default instead.
function modelFor(settings, provider) {
  if (provider === settings.llmProvider && settings.llmModel) return settings.llmModel;
  return DEFAULT_MODELS[provider] || settings.llmModel;
}

function argsFor(settings, getKey, provider, system, user, imageBase64, modelOverride) {
  const model = modelOverride || modelFor(settings, provider);
  if (provider === "gemini") return { key: getKey(settings, "gemini"), model, system, user, imageBase64 };
  if (provider === "anthropic") return { key: getKey(settings, "anthropic"), model, system, user, imageBase64 };
  if (provider === "ollama") return { key: "", model, system, user, imageBase64, baseUrl: "http://localhost:11434/v1" };
  return { key: getKey(settings, "openai"), model, system, user, imageBase64 };
}

// ---------- Non-streaming calls (the original paths) ----------

async function callGemini({ key, model, system, user, imageBase64 }) {
  const parts = [{ text: user }];
  if (imageBase64) parts.push({ inline_data: { mime_type: "image/png", data: imageBase64 } });
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
    { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents: [{ parts }] }) }
  );
  if (!res.ok) throw new Error("Gemini " + res.status + ": " + (await res.text()).slice(0, 300));
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
}

async function callOpenAICompatible({ key, model, system, user, imageBase64, baseUrl }) {
  const content = imageBase64
    ? [{ type: "text", text: user }, { type: "image_url", image_url: { url: "data:image/png;base64," + imageBase64 } }]
    : user;
  const res = await fetch((baseUrl || "https://api.openai.com/v1") + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: "Bearer " + key } : {}) },
    body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content }] })
  });
  if (!res.ok) throw new Error("LLM " + res.status + ": " + (await res.text()).slice(0, 300));
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}

async function callAnthropic({ key, model, system, user, imageBase64 }) {
  const content = imageBase64
    ? [{ type: "image", source: { type: "base64", media_type: "image/png", data: imageBase64 } }, { type: "text", text: user }]
    : user;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: model || "claude-sonnet-4-5", max_tokens: 1500, system, messages: [{ role: "user", content }] })
  });
  if (!res.ok) throw new Error("Anthropic " + res.status + ": " + (await res.text()).slice(0, 300));
  const data = await res.json();
  return (data?.content || []).map(b => b.text || "").join("");
}

function callWithProvider(provider, args) {
  if (provider === "gemini") return callGemini(args);
  if (provider === "anthropic") return callAnthropic(args);
  return callOpenAICompatible(args); // openai and ollama share this shape
}

async function answer({ settings, getKey, system, user, imageBase64, deep }) {
  const p = settings.llmProvider;
  const override = deep ? await deepModelFor(settings, getKey, p) : null;
  return callWithProvider(p, argsFor(settings, getKey, p, system, user, imageBase64, override));
}

// ---------- Streaming calls ----------
// All three APIs speak server-sent events with one JSON payload per
// "data:" line, so one line reader serves every provider.
async function readSSE(res, onData) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line.startsWith("data:")) {
        const data = line.slice(5).trim();
        if (data) onData(data);
      }
    }
  }
}

async function streamGemini({ key, model, system, user, imageBase64 }, onDelta) {
  const parts = [{ text: user }];
  if (imageBase64) parts.push({ inline_data: { mime_type: "image/png", data: imageBase64 } });
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`,
    { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents: [{ parts }] }) }
  );
  if (!res.ok) throw new Error("Gemini " + res.status + ": " + (await res.text()).slice(0, 300));
  let full = "";
  await readSSE(res, (data) => {
    let json = null;
    try { json = JSON.parse(data); } catch {}
    const text = json?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
    if (text) { full += text; onDelta(text); }
  });
  return full;
}

async function streamOpenAICompatible({ key, model, system, user, imageBase64, baseUrl }, onDelta) {
  const content = imageBase64
    ? [{ type: "text", text: user }, { type: "image_url", image_url: { url: "data:image/png;base64," + imageBase64 } }]
    : user;
  const res = await fetch((baseUrl || "https://api.openai.com/v1") + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: "Bearer " + key } : {}) },
    body: JSON.stringify({ model, stream: true, messages: [{ role: "system", content: system }, { role: "user", content }] })
  });
  if (!res.ok) throw new Error("LLM " + res.status + ": " + (await res.text()).slice(0, 300));
  let full = "";
  await readSSE(res, (data) => {
    if (data === "[DONE]") return;
    let json = null;
    try { json = JSON.parse(data); } catch {}
    const text = json?.choices?.[0]?.delta?.content || "";
    if (text) { full += text; onDelta(text); }
  });
  return full;
}

async function streamAnthropic({ key, model, system, user, imageBase64 }, onDelta) {
  const content = imageBase64
    ? [{ type: "image", source: { type: "base64", media_type: "image/png", data: imageBase64 } }, { type: "text", text: user }]
    : user;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: model || "claude-sonnet-4-5", max_tokens: 1500, stream: true, system, messages: [{ role: "user", content }] })
  });
  if (!res.ok) throw new Error("Anthropic " + res.status + ": " + (await res.text()).slice(0, 300));
  let full = "";
  await readSSE(res, (data) => {
    let json = null;
    try { json = JSON.parse(data); } catch {}
    if (!json) return;
    if (json.type === "error") throw new Error("Anthropic stream error: " + (json.error?.message || "unknown"));
    if (json.type === "content_block_delta" && json.delta && typeof json.delta.text === "string") {
      full += json.delta.text;
      onDelta(json.delta.text);
    }
  });
  return full;
}

function streamWithProvider(provider, args, onDelta) {
  if (provider === "gemini") return streamGemini(args, onDelta);
  if (provider === "anthropic") return streamAnthropic(args, onDelta);
  return streamOpenAICompatible(args, onDelta); // openai and ollama
}

// One provider's best shot: stream it, and if the stream dies before
// producing a single token, make the plain call instead. A stream that
// fails mid-answer keeps its error, since half an answer is already on
// screen and quietly restarting would garble it.
// ---------- Deep mode ----------
// Deep answers trade speed for the strongest model the key can use.
// The pick comes from the provider's own live model list, cached for
// a few minutes: a pro or flagship tier when one exists, otherwise
// the first model that is not a flash, mini, nano, or lite variant.
const models = require("./models");
const deepCache = new Map();

async function deepModelFor(settings, getKey, provider) {
  const hit = deepCache.get(provider);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.model;
  let model = null;
  try {
    const list = await models.listModels(settings, getKey, provider);
    model = list.find(m => /pro|opus/i.test(m) && !/flash/i.test(m))
      || list.find(m => !/flash|mini|nano|lite|haiku/i.test(m))
      || null;
  } catch { model = null; }
  deepCache.set(provider, { at: Date.now(), model });
  return model;
}

async function attemptProvider(provider, { settings, getKey, system, user, imageBase64, deep }, onDelta) {
  const override = deep ? await deepModelFor(settings, getKey, provider) : null;
  const args = argsFor(settings, getKey, provider, system, user, imageBase64, override);
  let produced = false;
  const tracking = (d) => { if (d) { produced = true; onDelta(d); } };
  try {
    return await streamWithProvider(provider, args, tracking);
  } catch (err) {
    if (produced) throw err;
    return callWithProvider(provider, args);
  }
}

// Try the selected provider first. On failure with nothing produced
// yet, try the other keyed providers in a fixed order. Ollama joins in
// only when it is the selected provider (it has no key to check).
// Returns { text, providerUsed, failedProvider }.
async function answerWithFallback({ settings, getKey, system, user, imageBase64, onDelta, deep }) {
  const selected = settings.llmProvider || "gemini";
  const order = [selected];
  for (const p of ["gemini", "openai", "anthropic"]) {
    if (p !== selected && getKey(settings, p)) order.push(p);
  }
  let emitted = false;
  const tracking = (d) => { if (d) { emitted = true; if (onDelta) onDelta(d); } };
  let firstError = null;
  for (const provider of order) {
    try {
      const text = await attemptProvider(provider, { settings, getKey, system, user, imageBase64, deep }, tracking);
      return { text, providerUsed: provider, failedProvider: provider === selected ? null : selected };
    } catch (err) {
      if (!firstError) firstError = err;
      if (emitted) break; // text is already on screen; switching would garble it
    }
  }
  throw firstError || new Error("No provider could answer");
}

module.exports = { answer, answerWithFallback, providerLabel };
