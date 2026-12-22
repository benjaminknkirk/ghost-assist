// Model lists for the Settings model dropdown. Fetched live from the
// active provider with the saved key, so the dropdown only shows
// models that key can actually use. Falls back to a short built-in
// list when the fetch fails or no key is saved.
const FALLBACKS = {
  gemini: ["gemini-3.8-flash"],
  openai: ["gpt-4o-mini", "gpt-4o"],
  anthropic: ["claude-sonnet-4-5"],
  ollama: ["llama3.1"]
};

async function jget(url, headers) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function gemini(key) {
  const data = await jget("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(key), {});
  return (data.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map(m => String(m.name || "").replace(/^models\//, ""))
    .filter(Boolean);
}

async function openai(key) {
  const data = await jget("https://api.openai.com/v1/models", { Authorization: "Bearer " + key });
  const skip = ["audio", "realtime", "transcribe", "tts", "image", "search", "sora", "embedding", "moderation", "whisper", "dall-e", "babbage", "davinci"];
  return (data.data || [])
    .map(m => m.id)
    .filter(id => /^(gpt-|o\d|chatgpt-)/.test(id) && !skip.some(s => id.includes(s)))
    .sort()
    .slice(0, 40);
}

async function anthropic(key) {
  const data = await jget("https://api.anthropic.com/v1/models?limit=100",
    { "x-api-key": key, "anthropic-version": "2023-06-01" });
  return (data.data || []).map(m => m.id).filter(Boolean);
}

async function ollama() {
  const data = await jget("http://localhost:11434/v1/models", {});
  return (data.data || []).map(m => m.id).filter(Boolean);
}

const FETCHERS = { gemini, openai, anthropic, ollama };

async function listModels(settings, getKey, provider) {
  const fallback = FALLBACKS[provider] || [];
  const run = FETCHERS[provider];
  if (!run) return fallback;
  const key = provider === "ollama" ? "" : getKey(settings, provider);
  if (provider !== "ollama" && !key) return fallback;
  try {
    const models = await run(key);
    return models.length ? models : fallback;
  } catch {
    return fallback;
  }
}

module.exports = { listModels };
