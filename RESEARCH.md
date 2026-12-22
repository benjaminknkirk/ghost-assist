# What we borrowed as ideas, not code

Researched Dec 21, 2026. All code in this repo is original.
Licenses matter: we did not copy GPL code into this project.

## Cheating Daddy, GPL-3.0
Source: github.com/sohzm/cheating-daddy
Ideas borrowed:
- Profiles for interview, meeting, sales, presentation
- Click through overlay, hide/show hotkey, move with arrow hotkeys
- Cmd/Ctrl + Enter for a manual assist
- macOS system audio via a separate SystemAudioDump style helper, Windows via loopback
- Bring your own Gemini or Groq key, plus a local mode
Lesson: the product is mostly hotkeys and staying out of the way.

## Open-Cluely, license in repo
Source: github.com/shubhamshnd/Open-Cluely
Ideas borrowed:
- Dual source transcription, system/host and mic, labeled separately
- Four distinct actions instead of one generic answer button:
  Suggest (short, speakable), Ask (full context), Screen (screenshot only), Notes (structured record)
- Per message on/off toggles so noisy transcript chunks can be excluded from the next prompt
- setContentProtection for screen share hiding, noted as macOS and Windows only, not Linux
- Bounded screenshot retention
Lesson: separating Suggest from Ask is the best UX idea in the category. One gives you an opening line in 2 seconds, the other gives depth.

## Keet, MIT
Source: github.com/eeshsaxena/keet
Ideas borrowed:
- Two windows: a normal control panel and a separate stealth overlay
- Keys live in the main process only, never in the renderer or DOM
- Voice activity detection to cut audio into utterances instead of fixed chunks
- Persona modes plus context injection: role, resume, job description, freeform context
- Auto answer when the other side stops speaking, with a questions only filter
- Pluggable STT and LLM: local Whisper later, Groq/OpenAI now, Claude/OpenAI/Ollama for answers
Lesson: the cleanest architecture in the group, and the right privacy story.

## Natively and others, from search results
Ideas noted:
- Screenshot hotkey for coding problems, answer with approach, code, complexity
- Answers that know your uploaded projects and resume

## Deeper pass, same day
- Natively is not OSI open source, it is a personal use source license. Ideas only, no code. It is also the most built out, and the most honest about stealth limits: setContentProtection is best effort, Zoom only respects it in advanced capture with window filtering, and newer macOS capture tools can still see an overlay.
- AI Interview Helper (MIT) solves macOS system audio with zero native code: install BlackHole, route system audio in as an input device, label it Interviewer vs My mic. That is our v0.1 route for the other side of a call.
- Endpointing matters: a tunable silence threshold around 1.8 seconds, plus voice activity detection, beats fixed chunks. Fixed 5 second chunks are our v0.1 placeholder, VAD is v0.2.
- Streaming transcription (AssemblyAI or Deepgram websockets) is the sub 500ms route. Chunked Whisper will feel slower, accept that in v0.1, upgrade in v0.2.
- Multi key failover and provider fallback on rate limits are cheap and save live calls. On the v0.2 list.

## Our choices for Ghost Assist v0.1
- Electron, plain JavaScript, no build step, so it is easy to vibe code further
- Control window + overlay window, overlay uses setContentProtection(true)
- Transcription: Groq Whisper or OpenAI Whisper on 5 second chunks in v0.1, streaming Deepgram/AssemblyAI and local Whisper are v0.2
- LLM: Gemini by default (free tier key), plus OpenAI compatible, Anthropic, and Ollama
- Actions: Suggest, Ask, Screen, Notes, with original prompts written for Ben: brief, position heavy, resume is context not the headline
- System audio on macOS is the known hard part. v0.1 captures mic reliably and tries display media loopback. A native SystemAudioDump style helper is the v0.2 step, same route Cheating Daddy uses.
