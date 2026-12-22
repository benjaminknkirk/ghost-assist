// Speech to text on recorded chunks, main process only.
// v0.1: chunked Whisper via Groq (fast, cheap) or OpenAI.
// v0.2 candidates from research: streaming Deepgram or AssemblyAI websockets,
// local Whisper via transformers.js, NVIDIA Parakeet via sherpa-onnx.

async function transcribe({ settings, getKey, audioBuffer, mimeType }) {
  const provider = settings.sttProvider || "groq";
  const isGroq = provider === "groq";
  const url = isGroq
    ? "https://api.groq.com/openai/v1/audio/transcriptions"
    : "https://api.openai.com/v1/audio/transcriptions";
  const key = getKey(settings, isGroq ? "groq" : "openai");
  if (!key) throw new Error("No " + (isGroq ? "Groq" : "OpenAI") + " key set for transcription");

  const form = new FormData();
  const ext = (mimeType || "").includes("webm") ? "webm" : "wav";
  form.append("file", new Blob([audioBuffer], { type: mimeType || "audio/webm" }), "chunk." + ext);
  form.append("model", isGroq ? "whisper-large-v3-turbo" : "whisper-1");
  form.append("response_format", "json");

  const res = await fetch(url, { method: "POST", headers: { Authorization: "Bearer " + key }, body: form });
  if (!res.ok) throw new Error("STT " + res.status + ": " + (await res.text()).slice(0, 300));
  const data = await res.json();
  return (data.text || "").trim();
}

module.exports = { transcribe };
