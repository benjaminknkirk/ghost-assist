// LLM calls, main process only so keys never reach the renderer.
// Providers: Gemini (default, free tier), OpenAI, Anthropic, Ollama (local).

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

async function answer({ settings, getKey, system, user, imageBase64 }) {
  const p = settings.llmProvider;
  if (p === "gemini") return callGemini({ key: getKey(settings, "gemini"), model: settings.llmModel, system, user, imageBase64 });
  if (p === "anthropic") return callAnthropic({ key: getKey(settings, "anthropic"), model: settings.llmModel, system, user, imageBase64 });
  if (p === "ollama") return callOpenAICompatible({ key: "", model: settings.llmModel || "llama3.1", system, user, imageBase64, baseUrl: "http://localhost:11434/v1" });
  return callOpenAICompatible({ key: getKey(settings, "openai"), model: settings.llmModel || "gpt-4o-mini", system, user, imageBase64 });
}

module.exports = { answer };
