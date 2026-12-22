// Streaming speech to text, main process only. The renderer sends raw
// 16 kHz mono PCM from the mic; this module owns the Deepgram websocket
// so the API key never leaves the main process. Interim results stream
// back within a few hundred milliseconds; final results are committed
// when Deepgram closes an utterance (speech_final).
const WebSocket = require("ws");

class DeepgramStream {
  constructor(key, { onResult, onError, speaker = "you" }) {
    this.key = key;
    this.onResult = onResult || (() => {});
    this.onError = onError || (() => {});
    this.speaker = speaker || "you";
    this.ws = null;
  }

  connect() {
    const params = new URLSearchParams({
      model: "nova-3",
      language: "en-US",
      smart_format: "true",
      punctuate: "true",
      interim_results: "true",
      endpointing: "300",
      encoding: "linear16",
      sample_rate: "16000",
      channels: "1"
    });
    const ws = new WebSocket("wss://api.deepgram.com/v1/listen?" + params.toString(), {
      headers: { Authorization: "Token " + this.key }
    });
    this.ws = ws;
    ws.on("message", (data) => {
      let msg;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (msg.type !== "Results") return;
      const alt = msg.channel && msg.channel.alternatives && msg.channel.alternatives[0];
      const text = ((alt && alt.transcript) || "").trim();
      if (!text) return;
      this.onResult({
        text,
        isFinal: Boolean(msg.is_final),
        speechFinal: Boolean(msg.speech_final),
        speaker: this.speaker
      });
    });
    ws.on("error", (err) => this.onError("Deepgram stream error: " + err.message));
    ws.on("unexpected-response", (_req, res) => {
      this.onError("Deepgram refused the connection (" + res.statusCode + "). Check the Deepgram API key.");
    });
  }

  send(buf) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try { this.ws.send(buf); } catch {}
    }
  }

  keepAlive() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try { this.ws.send(JSON.stringify({ type: "KeepAlive" })); } catch {}
    }
  }

  close() {
    if (!this.ws) return;
    try {
      if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: "CloseStream" }));
      this.ws.close();
    } catch {}
    this.ws = null;
  }
}

module.exports = { DeepgramStream };
