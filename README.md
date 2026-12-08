# Gluber Desktop

A small, always-on-top floating widget that records lectures or meetings via your mic, transcribes them live, and generates a summary + action items.

## Setup

```bash
npm install
npm start
```

Requires Node.js 18+ and works on macOS, Windows, and Linux (Electron/Chromium).

## Using it

- **🎙 Record** starts live transcription using your microphone only (mic-only, live on-screen). No API key needed — uses Chromium's built-in speech recognition.
- **🎧 Record full call (hear others)** captures your mic *and* system audio (other call participants) together, then transcribes with speaker labels ("Speaker A:", "Speaker B:") after you stop. This needs an AssemblyAI API key and processes after the call ends rather than live, since browser speech recognition can't do this.
- **■ Stop & save** / **■ Stop & transcribe** finalizes the note and (if a key is set) generates a title, key points, and action items.
- **📌** toggles whether the window stays on top of other apps.
- **⚙** opens settings, where you add your Anthropic key (for summaries) and AssemblyAI key (for full-call transcripts with speaker labels).
- **Ctrl+Shift+R** (Cmd on Mac) toggles the mic-only recording from anywhere, even while another app is focused.
- Search notes, rename titles, copy or export any note to Markdown from its detail view. Failed summaries can be retried after adding or fixing your Anthropic API key.
- Use **Export all notes backup** to save a portable JSON backup of your notes. Deleting a note asks for confirmation.
- Settings show whether each API key is configured; entering a new key replaces it, while leaving its field blank clears it.
- Drag the title bar to reposition the widget anywhere on screen.

### System audio capture — what to know

- On **Windows**, system audio (loopback) capture works out of the box.
- On **macOS**, this requires macOS 13+ and the app needs Screen Recording permission (System Settings → Privacy & Security → Screen Recording) — macOS ties audio loopback to screen-capture permission even though no video is saved.
- On **Linux**, system audio loopback support varies by desktop environment and may not work.
- This captures whatever your system is playing (e.g. the other side of a Zoom/Meet call), not a live on-screen transcript — processing happens after you stop.


## Where your data lives

Notes and your API keys are stored locally on your machine (Electron's `userData` folder — e.g. `~/Library/Application Support/Gluber` on macOS, `%APPDATA%/Gluber` on Windows). When you use cloud features, transcripts are sent to Anthropic for summaries and full-call audio is sent to AssemblyAI for transcription. The all-notes backup is written only to the location you choose.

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
