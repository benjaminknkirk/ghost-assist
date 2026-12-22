# How updates work

Short answer: after the first install, no terminal and no reinstalling everything.

## Two kinds of change

1. Prompts, personas, models, small fixes
These ship as a new app version, built in the cloud, see below. From your side it is: the app says an update is ready, you click, download the dmg, drag it over the old app in Applications. Thirty seconds.
Your settings, context, and API keys are not in the app. They live in the app's user data folder on your Mac, so they survive every update untouched.

2. What the AI says
That is driven live by the model provider (Gemini and friends) plus your context box, which you can edit in the app any time with no update at all.

## Cloud builds, so nobody builds on your Mac again

The repo has a GitHub Actions workflow (.github/workflows/release.yml):
- Code is pushed to github.com/benjaminknkirk/ghost-assist
- A version tag like v0.2.0 is pushed
- GitHub's Mac runners run the build and attach the dmg and zip to a Release
- Your installed app checks that Releases page on launch and flags the new version in the control panel and overlay

Setup needed once: create an empty public repo named ghost-assist under benjaminknkirk. Public matters here, a private repo would need a token inside the app for the update check, which is a bad place for a token. There is nothing sensitive in this code, your keys stay on your Mac, never in the repo.

Ghost cannot create the repo for you, GitHub App permissions do not include repo creation. It is a two click step on github.com.

## The one honest limit

Truly silent, automatic self update on macOS (the app updates itself while you sleep) requires the app to be signed with an Apple Developer ID certificate. Ghost Assist is unsigned for now, so macOS will not let it silently replace itself.
If that ever feels worth it, signing is a build setting plus your existing Apple Developer account, and the flow above becomes fully automatic. Until then, click, download, drag is the update.
