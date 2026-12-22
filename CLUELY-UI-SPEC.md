# Cluely UI spec, captured live from Ben's Cluely (New) v2.1.47, Dec 21, 2026
# Via Mac computer control: every settings page opened and screenshotted.
# The floating bar's idle state is from Ben's own screenshot in this chat;
# its expanded states need an active session and were not summoned.

## Global style
- Warm dark theme. Window bg near #262322, sidebar a touch lighter (#322F2C),
  main pane #2A2725, cards #3A3633, radius ~12, hairline borders rgba(255,255,255,0.06).
- Text #F5F2EF, muted #A79E97. Accent blue #0A84FF (toggles on, primary buttons).
  Toggle off is gray brown. Orange pill #F5811F for "Current". Danger text salmon #E0655F.
- Every pane: top left a dark pill with back/forward chevrons. General and
  Calendar add a hero card; other panes put the page title inline next to the pill.
- Sidebar (~245px): Search field, profile row (photo, "Ben kirk", "Account Settings"),
  nav rows with 26px colored icon tiles: General (gray gear), Calendar (red),
  Modes (purple), Keyboard Shortcuts (gray), Security (gray key), Billing (green),
  About (blue). Selected row has a lighter pill background.
  Footer: Cluely mark + "Cluely" in muted text.

## General (hero: light gradient gear tile, "General", subtitle
"Manage how Cluely works on your Mac, including software updates, language, and audio.")
- Software Update card: download icon tile, "Cluely", "Version 2.1.47",
  right pill button "Check for updates".
- Preferences card, rows with icon tile, title, subtext, iOS toggle:
  Undetectability "Hide Cluely from screen sharing and recordings." (off)
  Open at login "Automatically open Cluely when you log in." (on)
  Meeting notifications "Notify you one minute before scheduled meetings." (on)
- Meetings section: Meeting usage row, value "Unlimited",
  subtext "Your plan includes unlimited meetings and audio sessions."
- Language section, rows with dropdown on the right:
  App language (System) "The language of Cluely's menus and screens."
  Transcription language (English (recommended)) "Select the language you speak in meetings."
  Output language (English) "Your preferred language for AI and meeting notes."
- Audio section: Microphone Source row, value "Default - MacBook Pro Microphone
  (Built-in)", "Test Microphone" button.
- Account and app section: buttons "Reset onboarding", "Log out", "Quit".

## Calendar (hero: red calendar tile, "Calendar", subtitle "Connect your calendar
to see upcoming meetings and get reminders before they start.")
- One row: blue date badge "21", "benjaminknkirk@gmail.com", subtext
  "Google Calendar", right pill button "Manage".

## Modes (title inline, subtitle "Tailor Cluely's responses with instructions and
reference files. Preview a mode below, then activate it when you're ready.")
- Two columns split by a vertical rule.
- Left: "+ New Mode", selected pill "General", section label "Looking for work",
  template rows with small icons: Interview, Behavioral Interview, Coding
  Interview, System Design, Case Interview, Recruiter Screen, Sales, Recruiting,
  Team Meet, Lecture.
- Right: mode name, description paragraph, divider, "Instructions" label + text,
  divider, "Reference files" label + text ("No files attached. Create a mode to
  add your own documents and context."), muted helper "For a specific task,
  choose a template on the left or start with New Mode."
- Bottom bar: "Previewing General" + "Activate to use it in your conversations."
  left, blue button "Use this mode" (with check) right.

## Keyboard Shortcuts (title inline)
- Table, header row "Name" centered-ish, "Hotkey" right. Rows: small outline
  icon, name, key caps (each key its own dark cap), faint reset circle arrow.
  Toggle visibility of Cluely: Cmd + \
  Ask Cluely about your screen or audio: Cmd + Enter
  Start a new chat: Cmd + R
  Open Cluely settings: Cmd + ,
  Start or stop a Cluely session: Shift + Cmd + \
  Move the window position up/down/left/right: Cmd + arrows
  Scroll the response window up/down: Shift + Cmd + up/down
- Footer: "Click a hotkey to change it. Press Esc to cancel or Delete to clear.
  Use the reset arrow to restore its default."

## Security (title inline; account security, no hero)
- "Sign-in" section: key icon row, "Password", "Add a password to your account.",
  right text button "Set password" with chevron.
- "Active devices" section: device rows (laptop/phone icon, name, client and
  city line, "Last active ..." line), right: muted "This device" or "Sign out" pill.
- "Account" section: trash icon row, "Delete account" in salmon,
  "Permanently delete your Cluely account.", chevron right.

## Billing (title inline)
- Current state for Pro Plus: "Choose your plan", "Current Plan: Pro Plus",
  centered muted line with Cluely mark "You have the best plan", one centered
  lavender gradient card: "Pro + Undetectability", "Popular" pill, orange
  "Current" pill right, "$44.99 /month", feature row with blue check circle
  "Cluely Undetectability" + subtext, illustration, bottom full width button
  "Current plan" with check. Under card: "View billing details" with card icon.
- Alternate state seen in accessibility pass: period radios Monthly -40%,
  Quarterly -50%, Annual -60%, two plan cards (Pro $66.99 struck to $24.99,
  Pro + Undetectability $249.99 struck to $79.99), feature list.

## About (title inline) = changelog feed
- Cards: doc icon tile, bold headline + muted "v2.1.36 - December 3, 2026",
  summary line, bullet list. Entries seen: Quarterly plans and a quicker start
  (2.1.36), Easier chat recovery (2.1.33), Easier sign-in (2.1.31),
  Smoother switching between Glass and your browser (2.1.30).

## Account Settings (profile click; sidebar profile row highlights)
- Hero card: big round photo, "Ben kirk", muted "Account Settings".
- "Personal information" card: Name row (person icon, value "Ben kirk", chevron),
  Email row (envelope icon, value right, no chevron).
- "Connected accounts" card: Google "G" row, email center, "Connected" pill;
  "Manage connected accounts" row with chevron.
- "Sign out" pill button bottom right.

## Floating bar (from Ben's screenshot, idle state)
- Wide dark translucent pill, rounded ~16, two rows.
- Top row lighter strip: placeholder "Ask or search anything" left,
  small rounded enter button right.
- Bottom row darker strip: circular logo mark far left; centered icons
  (image, eye, grid, waveform); right "History" text + small chevron button.

## Floating bar, in-session state (from Ben's screenshot, Dec 22, 2026)
Source: Ben's own screenshot of Cluely mid-session, sent Dec 22, 2026, the state that could not be summoned during the Dec 21 walkthrough.
- Top row: shows response text (truncated, e.g. "...anything about the meeting") with the round return/enter button at the right end.
- Bottom row, left to right: logo/start area, image icon, eye icon, grid icon, thin vertical divider, pause button (two bars), stop button (white filled circle with a dark square), then the session timer as plain text (e.g. 0:22, minutes:seconds, no leading zero on minutes).
- Starting a session replaces the Start Audio Session (waveform) button with that pause/stop/timer cluster; History is gone from the bar while a session runs.
- A Transcript button (document icon + "Transcript") sits at the far right end of the same bottom row, in the spot History occupies when idle. It is inside the bar, not below it (Ben corrected the first read of this screenshot with "Look down" on Dec 22, 2026: the button is in the bar's bottom row).
- Friday v0.4.4 mirrors this: body.session-on swaps waveform/History for the cluster plus the Transcript button, timer runs off the control window's adjusted start time, pause freezes the timer and becomes a play/resume button, and the Transcript button toggles a live transcript panel below the bar, fed by the control window's transcript lines.
