# Ghost Assist first run

One terminal session on your Mac, then it is a normal app in Applications.

## 1. Build it (once)

Unzip this folder somewhere easy, like your Desktop or home folder. You need Node 20 or newer (`node -v` to check; get it at nodejs.org if missing).

```
cd ghost-assist
npm install
npm run dist:mac
```

That makes a dmg in `dist/`. Open it, drag Ghost Assist to Applications.

First launch: it is your own unsigned build, so macOS warns once. If right click > Open does not offer an Open button (newer macOS removed that shortcut), go to System Settings > Privacy and Security, scroll down, and click Open Anyway next to Ghost Assist. After that it launches like any app, Spotlight or Dock.

Grant microphone permission when asked. Screen recording permission (System Settings > Privacy and Security > Screen Recording) is only needed for the Screen action.

## 2. Keys (both free tier)

- Gemini, for answers: aistudio.google.com/apikey
- Groq, for transcription: console.groq.com/keys

Paste both into the control panel, Save settings. They are stored encrypted on your Mac and never leave it except to those two services.

## 3. Context box, paste this in

Brief and position heavy, swap the last line per role:

```
Ben Kirk. UCLA Anderson MSBA, graduating Dec 2027. UCLA BA Economics 2026.
Founder and CEO, The Inside Visit (Feb 2026, launched July 2026): athlete only
platform where verified college athletes review their programs. 1,200+ verified
athletes, 4 brand partnerships. Verification by school email and roster page.
Rocket Lawyer, AI Product Manager Intern, Jun to Sep 2026.
Style: brief, position first, sound like a person talking. Do not recite my resume.
This conversation: [role / company / what this call is]
```

## 4. Test it in 60 seconds

1. Start listening.
2. Say a question out loud, like "Tell me about yourself."
3. Hit Cmd + Enter. Suggest should give you 2 to 4 speakable sentences plus key points.
4. Cmd + \ hides and shows the overlay. Cmd + M toggles click through.

If transcription is empty: check the mic permission above, and that the right input device is selected in System Settings > Sound. v0.1 hears your mic only. Hearing the other side of a call needs BlackHole routing for now (steps in README.md), native system audio is the v0.2 build.

## Honest limits, same as before

- Overlay hiding from screen share is best effort. Zoom only respects it with advanced capture and window filtering on.
- Transcription is chunked, so answers lag a few seconds behind Cluely. Streaming is v0.2.
- Built for prep, mocks, meetings, and classes. Undisclosed use in a real interview carries the same risk no matter who built the tool.
