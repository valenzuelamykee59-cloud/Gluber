# Gluber Desktop

A small, always-on-top floating widget that records lectures or meetings via your mic, transcribes them live, and generates a summary + action items.

## Setup

```bash
npm install
npm start
```

Requires Node.js 18+ and works on macOS, Windows, and Linux (Electron/Chromium).

## Using it

- **🎙 Record** starts live transcription using your microphone. It only captures what your mic picks up — not other apps' system audio.
- **■ Stop & save** finalizes the note, saves it locally, and (if you've added an API key) generates a title, key points, and action items.
- **📌** toggles whether the window stays on top of other apps.
- **⚙** opens settings, where you paste an Anthropic API key (from console.anthropic.com) to enable summaries. Without a key, recordings still save with the full transcript — just no auto-summary.
- Drag the title bar to reposition the widget anywhere on screen.

## Where your data lives

Notes and your API key are stored locally on your machine (Electron's `userData` folder — e.g. `~/Library/Application Support/Gluber` on macOS, `%APPDATA%/Gluber` on Windows). Nothing is sent anywhere except the transcript text sent to Anthropic's API when generating a summary.

## Building an installer

```bash
npm run dist
```

Uses `electron-builder` to produce a packaged app for your OS (see the `build` section in `package.json`).

## Auto-updates

Gluber checks GitHub Releases for new versions on startup and self-updates in the background. Here's the full release workflow, once this repo is on GitHub:

1. **Push the code once**, including the `.github/workflows/build.yml` file — GitHub Actions picks it up automatically.
2. **Bump the version** in `package.json` (e.g. `1.1.0` → `1.2.0`).
3. **Tag and push**:
   ```bash
   git add .
   git commit -m "v1.2.0"
   git tag v1.2.0
   git push && git push --tags
   ```
4. GitHub Actions spins up a real Windows runner, builds the `.exe` + installer, and publishes it as a GitHub Release automatically — no Wine, no manual zip building.
5. Anyone running an older Gluber will see an "Update ready — Restart now" banner next time they open the app.

No GitHub Actions secrets to configure — the built-in `GITHUB_TOKEN` handles publishing to your own repo's Releases automatically.

**Note:** auto-update only activates in the packaged app (`app.isPackaged`), so running via `npm start` during development never tries to update itself.

## Known limits

- Captures mic audio only — for other participants in a call, you'd need their audio routed through your system mic or a separate audio-loopback tool.
- Browser-based speech recognition (Chromium's Web Speech API) occasionally drops small gaps during very long sessions. Good for review and studying, not a verbatim legal transcript.
- Auto-updates are unsigned, so Windows SmartScreen may still prompt on first install of each version.
