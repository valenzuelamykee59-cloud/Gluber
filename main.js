const { app, BrowserWindow, ipcMain, screen, systemPreferences, globalShortcut, dialog, clipboard, session, desktopCapturer } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const { createBackup, isValidNoteId, parseNotes, parseSummary } = require('./app-helpers');

const userDataDir = () => app.getPath('userData');
const notesDir = () => {
  const dir = path.join(userDataDir(), 'notes');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const configPath = () => path.join(userDataDir(), 'config.json');

function readConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath(), 'utf-8'));
    return parsed && typeof parsed === 'object'
      ? { anthropicApiKey: '', assemblyaiApiKey: '', ...parsed }
      : { anthropicApiKey: '', assemblyaiApiKey: '' };
  } catch (e) {
    return { anthropicApiKey: '', assemblyaiApiKey: '' };
  }
}

function writeConfig(cfg) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  const tempPath = `${configPath()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(cfg, null, 2));
  fs.renameSync(tempPath, configPath());
}

let mainWindow;

function createWindow() {
  const { width: screenW, height: screenH } = screen.getPrimaryDisplay().workAreaSize;
  const winWidth = 340;
  const winHeight = 440;

  mainWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: screenW - winWidth - 24,
    y: screenH - winHeight - 24,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    minWidth: 280,
    minHeight: 320,
    transparent: false,
    backgroundColor: '#12141A',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.setAlwaysOnTop(true, 'floating');
  // Keep visible across virtual desktops/workspaces on macOS
  if (process.platform === 'darwin') {
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(async () => {
  // Proactively request mic permission on macOS so getUserMedia doesn't silently fail
  if (process.platform === 'darwin') {
    const status = systemPreferences.getMediaAccessStatus('microphone');
    if (status !== 'granted') {
      await systemPreferences.askForMediaAccess('microphone');
    }
  }
  createWindow();

  // ---------- System audio (loopback) support for "Record full call" ----------
  // Lets the renderer call getDisplayMedia({ audio: true }) to capture system audio
  // (other call participants) alongside the mic, without showing OS screen-share picker.
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      callback({ video: sources[0], audio: 'loopback' });
    } catch (e) {
      console.error('Failed to set up loopback audio:', e);
      callback({});
    }
  }, { useSystemPicker: false });

  // ---------- Auto-update ----------
  // Checks GitHub Releases for a newer version, downloads in the background,
  // and prompts to restart once ready. No-ops harmlessly in dev (unpackaged) runs.
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (info) => {
    if (mainWindow) mainWindow.webContents.send('update:status', { state: 'downloading', version: info.version });
  });

  autoUpdater.on('update-not-available', () => {
    if (mainWindow) mainWindow.webContents.send('update:status', { state: 'up-to-date' });
  });

  autoUpdater.on('error', (err) => {
    console.error('Auto-update error:', err);
    if (mainWindow) mainWindow.webContents.send('update:status', { state: 'error', detail: String(err) });
  });

  autoUpdater.on('update-downloaded', (info) => {
    if (mainWindow) mainWindow.webContents.send('update:status', { state: 'ready', version: info.version });
  });

  if (app.isPackaged) {
    autoUpdater.checkForUpdates().catch(e => console.error('Update check failed:', e));
  }

  ipcMain.handle('update:install-now', () => {
    autoUpdater.quitAndInstall();
  });

  // Global hotkey: toggle recording from anywhere, even while another app is focused
  const registered = globalShortcut.register('CommandOrControl+Shift+R', () => {
    if (mainWindow) {
      mainWindow.webContents.send('hotkey:toggle-record');
      if (!mainWindow.isVisible()) mainWindow.show();
    }
  });
  if (!registered) {
    console.warn('Global hotkey Ctrl/Cmd+Shift+R could not be registered (may be in use by another app).');
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

// ---------- IPC: window controls ----------
ipcMain.handle('window:minimize', () => mainWindow.minimize());
ipcMain.handle('window:close', () => mainWindow.close());
ipcMain.handle('window:toggle-pin', (_evt, pinned) => {
  mainWindow.setAlwaysOnTop(pinned, 'floating');
  return pinned;
});

// ---------- IPC: notes persistence ----------
function readNotes() {
  const dir = notesDir();
  const files = fs.readdirSync(dir)
    .filter(f => f.endsWith('.json'))
    .map(name => ({ name, content: fs.readFileSync(path.join(dir, name), 'utf-8') }));
  return parseNotes(files);
}

ipcMain.handle('notes:list', () => readNotes());

ipcMain.handle('notes:save', (_evt, note) => {
  if (!note || typeof note !== 'object' || !isValidNoteId(note.id)) {
    throw new Error('Invalid note');
  }
  fs.writeFileSync(path.join(notesDir(), `${note.id}.json`), JSON.stringify(note, null, 2));
  return true;
});

ipcMain.handle('notes:delete', (_evt, id) => {
  if (!isValidNoteId(id)) {
    throw new Error('Invalid note id');
  }
  const p = path.join(notesDir(), `${id}.json`);
  if (fs.existsSync(p)) fs.unlinkSync(p);
  return true;
});

// ---------- IPC: clipboard ----------
ipcMain.handle('clipboard:write', (_evt, text) => {
  clipboard.writeText(text);
  return true;
});

// ---------- IPC: export to markdown ----------
ipcMain.handle('notes:export', async (_evt, note) => {
  if (!note || typeof note !== 'object') return { canceled: true };
  const defaultName = (note.title || 'note').replace(/[\\/:*?"<>|]/g, '').slice(0, 60) + '.md';
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Export note as Markdown',
    defaultPath: defaultName,
    filters: [{ name: 'Markdown', extensions: ['md'] }]
  });
  if (canceled || !filePath) return { canceled: true };

  const lines = [];
  lines.push(`# ${note.title || 'Untitled recording'}`);
  lines.push('');
  const duration = Number.isFinite(note.duration) ? Math.max(0, note.duration) : 0;
  lines.push(`_${new Date(note.createdAt).toLocaleString()} · ${Math.floor(duration / 60)}:${(duration % 60).toString().padStart(2, '0')}_`);
  lines.push('');
  if (note.bullets && note.bullets.length) {
    lines.push('## Key points');
    note.bullets.forEach(b => lines.push(`- ${b}`));
    lines.push('');
  }
  if (note.actionItems && note.actionItems.length) {
    lines.push('## Action items');
    note.actionItems.forEach(a => lines.push(`- [ ] ${a}`));
    lines.push('');
  }
  lines.push('## Transcript');
  lines.push('');
  lines.push(note.transcript);

  fs.writeFileSync(filePath, lines.join('\n'), 'utf-8');
  return { canceled: false, filePath };
});

ipcMain.handle('notes:export-all', async () => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Back up all Gluber notes',
    defaultPath: `gluber-notes-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON backup', extensions: ['json'] }]
  });
  if (canceled || !filePath) return { canceled: true };

  const backup = createBackup(readNotes());
  fs.writeFileSync(filePath, JSON.stringify(backup, null, 2), 'utf-8');
  return { canceled: false, filePath, count: backup.notes.length };
});

// ---------- IPC: config (API key) ----------
ipcMain.handle('config:get', () => {
  const cfg = readConfig();
  return {
    anthropicConfigured: Boolean(cfg.anthropicApiKey),
    assemblyaiConfigured: Boolean(cfg.assemblyaiApiKey)
  };
});
ipcMain.handle('config:set', (_evt, cfg) => {
  if (!cfg || typeof cfg !== 'object') throw new Error('Invalid config');
  const updates = {};
  if (typeof cfg.anthropicApiKey === 'string') updates.anthropicApiKey = cfg.anthropicApiKey.trim();
  if (typeof cfg.assemblyaiApiKey === 'string') updates.assemblyaiApiKey = cfg.assemblyaiApiKey.trim();
  writeConfig({ ...readConfig(), ...updates });
  return true;
});

// ---------- IPC: full-call transcription via AssemblyAI (speaker labels) ----------
// Renderer records mic + system audio together, sends the raw bytes here.
// Main process holds the API key and does upload -> submit -> poll -> return.
ipcMain.handle('call:transcribe', async (_evt, audioBuffer) => {
  const cfg = readConfig();
  if (!cfg.assemblyaiApiKey) {
    return { error: 'no-api-key' };
  }
  try {
    // 1. Upload the audio file
    const uploadRes = await fetch('https://api.assemblyai.com/v2/upload', {
      method: 'POST',
      headers: { 'authorization': cfg.assemblyaiApiKey },
      body: Buffer.from(audioBuffer)
    });
    if (!uploadRes.ok) {
      const body = await uploadRes.text();
      return { error: 'upload-error', detail: `${uploadRes.status}: ${body.slice(0, 200)}` };
    }
    const { upload_url } = await uploadRes.json();

    // 2. Submit the transcription job with speaker labels enabled
    const submitRes = await fetch('https://api.assemblyai.com/v2/transcript', {
      method: 'POST',
      headers: {
        'authorization': cfg.assemblyaiApiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ audio_url: upload_url, speaker_labels: true })
    });
    if (!submitRes.ok) {
      const body = await submitRes.text();
      return { error: 'submit-error', detail: `${submitRes.status}: ${body.slice(0, 200)}` };
    }
    const { id } = await submitRes.json();

    // 3. Poll until the job completes (typically takes roughly as long as the audio itself)
    const pollUrl = `https://api.assemblyai.com/v2/transcript/${id}`;
    const maxAttempts = 180; // ~15 minutes at 5s intervals, generous ceiling for long calls
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise(r => setTimeout(r, 5000));
      const pollRes = await fetch(pollUrl, { headers: { 'authorization': cfg.assemblyaiApiKey } });
      if (!pollRes.ok) continue;
      const data = await pollRes.json();

      if (mainWindow) {
        mainWindow.webContents.send('call:transcribe-progress', { status: data.status });
      }

      if (data.status === 'completed') {
        let formatted = data.text || '';
        if (data.utterances && data.utterances.length) {
          formatted = data.utterances.map(u => `Speaker ${u.speaker}: ${u.text}`).join('\n\n');
        }
        return { result: { transcript: formatted } };
      }
      if (data.status === 'error') {
        return { error: 'transcription-error', detail: data.error || 'Unknown transcription error' };
      }
      // else status is 'queued' or 'processing' — keep polling
    }
    return { error: 'timeout', detail: 'Transcription took too long and timed out.' };
  } catch (e) {
    return { error: 'network-error', detail: String(e) };
  }
});

// ---------- IPC: summarization (main process holds the API key) ----------
ipcMain.handle('summarize', async (_evt, transcript) => {
  const cfg = readConfig();
  if (!cfg.anthropicApiKey) {
    return { error: 'no-api-key' };
  }
  if (typeof transcript !== 'string' || !transcript.trim()) {
    return { error: 'invalid-transcript' };
  }
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.anthropicApiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: `You are summarizing a transcribed lecture or meeting for a student's notes app. Given the transcript, produce a short title (under 8 words), 3-6 key-point bullets, and any action items. Respond ONLY with valid JSON, no markdown fences: {"title": "...", "bullets": ["..."], "actionItems": ["..."]}\n\nTranscript:\n"""\n${transcript}\n"""`
        }]
      })
    });
    if (!res.ok) {
      const body = await res.text();
      return { error: 'api-error', detail: `${res.status}: ${body.slice(0, 200)}` };
    }
    const data = await res.json();
    const text = (data.content || []).map(b => b.text || '').join('\n').trim();
    try {
      const result = parseSummary(text);
      return {
        result
      };
    } catch (parseError) {
      console.error('Failed to parse summary JSON:', parseError);
      return { error: 'invalid-response', detail: 'The summary provider returned invalid JSON.' };
    }
  } catch (e) {
    return { error: 'network-error', detail: String(e) };
  }
});
