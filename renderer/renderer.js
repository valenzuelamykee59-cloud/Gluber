function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function fmtTime(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' +
    d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
function fmtDur(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const els = {
  pinBtn: document.getElementById('pin-btn'),
  settingsBtn: document.getElementById('settings-btn'),
  settingsPanel: document.getElementById('settings-panel'),
  apiKeyInput: document.getElementById('api-key-input'),
  saveKeyBtn: document.getElementById('save-key-btn'),
  minimizeBtn: document.getElementById('minimize-btn'),
  closeBtn: document.getElementById('close-btn'),

  viewList: document.getElementById('view-list'),
  viewRecording: document.getElementById('view-recording'),
  viewDetail: document.getElementById('view-detail'),

  recordBtn: document.getElementById('record-btn'),
  recordCallBtn: document.getElementById('record-call-btn'),
  notesList: document.getElementById('notes-list'),
  searchInput: document.getElementById('search-input'),

  viewCallRecording: document.getElementById('view-call-recording'),
  viewProcessing: document.getElementById('view-processing'),
  callRecTimer: document.getElementById('call-rec-timer'),
  stopCallBtn: document.getElementById('stop-call-btn'),
  processingStatus: document.getElementById('processing-status'),

  assemblyaiKeyInput: document.getElementById('assemblyai-key-input'),

  recTimer: document.getElementById('rec-timer'),
  recTranscript: document.getElementById('rec-transcript'),
  stopBtn: document.getElementById('stop-btn'),

  detailMeta: document.getElementById('detail-meta'),
  detailTitle: document.getElementById('detail-title'),
  detailTitleInput: document.getElementById('detail-title-input'),
  editTitleBtn: document.getElementById('edit-title-btn'),
  detailStatus: document.getElementById('detail-status'),
  retrySummaryBtn: document.getElementById('retry-summary-btn'),
  detailBullets: document.getElementById('detail-bullets'),
  detailActions: document.getElementById('detail-actions'),
  detailTranscript: document.getElementById('detail-transcript'),
  copyBtn: document.getElementById('copy-btn'),
  exportBtn: document.getElementById('export-btn'),
  backupNotesBtn: document.getElementById('backup-notes-btn'),
  anthropicKeyStatus: document.getElementById('anthropic-key-status'),
  assemblyaiKeyStatus: document.getElementById('assemblyai-key-status')
};

let pinned = true;
let notes = [];
let recognition = null;
let recognizing = false;
let finalTranscript = '';
let elapsed = 0;
let timerHandle = null;
let searchQuery = '';
let currentDetailId = null;
let cancelTitleEdit = false;

function showView(name) {
  els.viewList.classList.toggle('hidden', name !== 'list');
  els.viewRecording.classList.toggle('hidden', name !== 'recording');
  els.viewDetail.classList.toggle('hidden', name !== 'detail');
  els.viewCallRecording.classList.toggle('hidden', name !== 'call-recording');
  els.viewProcessing.classList.toggle('hidden', name !== 'processing');
}

async function loadNotes() {
  notes = await window.gluber.listNotes();
  renderNotesList();
}

function renderNotesList() {
  els.notesList.innerHTML = '';

  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? notes.filter(n => (n.title || '').toLowerCase().includes(q) || (n.transcript || '').toLowerCase().includes(q))
    : notes;

  if (notes.length === 0) {
    els.notesList.innerHTML = '<div class="empty-state">No recordings yet. Hit Record to start.</div>';
    return;
  }
  if (filtered.length === 0) {
    els.notesList.innerHTML = '<div class="empty-state">No notes match your search.</div>';
    return;
  }
  for (const note of filtered) {
    const row = document.createElement('div');
    row.className = 'note-row';
    row.innerHTML = `
      <div style="min-width:0;flex:1;">
        <div class="note-title">${note.summaryStatus === 'pending' ? '⏳ ' : ''}${escapeHtml(note.title)}</div>
        <div class="note-meta">${fmtTime(note.createdAt)} · ${fmtDur(note.duration)}</div>
      </div>
      <button class="note-delete" title="Delete">🗑</button>
    `;
    row.querySelector('.note-title, div').addEventListener('click', () => openDetail(note.id));
    row.addEventListener('click', (e) => {
      if (e.target.classList.contains('note-delete')) return;
      openDetail(note.id);
    });
    row.querySelector('.note-delete').addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm(`Delete "${note.title || 'Untitled recording'}"? This cannot be undone.`)) return;
      await window.gluber.deleteNote(note.id);
      await loadNotes();
      if (currentDetailId === note.id) {
        currentDetailId = null;
        showView('list');
      }
    });
    els.notesList.appendChild(row);
  }
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str || '';
  return d.innerHTML;
}

function openDetail(id) {
  const note = notes.find(n => n.id === id);
  if (!note) return;
  currentDetailId = id;
  els.detailTitleInput.classList.add('hidden');
  els.detailTitle.classList.remove('hidden');
  els.detailMeta.textContent = `${fmtTime(note.createdAt)} · ${fmtDur(note.duration)}`;
  els.detailTitle.textContent = note.title;
  els.detailStatus.textContent = note.summaryStatus === 'pending' ? 'Summarizing…' :
    note.summaryStatus === 'failed' ? (note.summaryError || 'Summary unavailable — see transcript below.') : '';
  els.detailStatus.style.color = note.summaryStatus === 'failed' ? '#E0A0A0' : '#5EEAD4';
  els.retrySummaryBtn.classList.toggle('hidden', note.summaryStatus !== 'failed');
  els.retrySummaryBtn.disabled = false;
  els.retrySummaryBtn.textContent = 'Retry summary';

  els.detailBullets.innerHTML = (note.bullets && note.bullets.length)
    ? '<div class="section-label">Key points</div><ul>' + note.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('') + '</ul>'
    : '';
  els.detailActions.innerHTML = (note.actionItems && note.actionItems.length)
    ? '<div class="section-label">Action items</div><ul>' + note.actionItems.map(a => `<li>${escapeHtml(a)}</li>`).join('') + '</ul>'
    : '';
  els.detailTranscript.textContent = note.transcript;

  showView('detail');
}

async function summarizeNote(note) {
  const pendingNote = { ...note, summaryStatus: 'pending', summaryError: '' };
  await window.gluber.saveNote(pendingNote);
  notes = notes.map(item => item.id === pendingNote.id ? pendingNote : item);
  renderNotesList();
  if (currentDetailId === pendingNote.id) openDetail(pendingNote.id);

  let response;
  try {
    response = await window.gluber.summarize(pendingNote.transcript);
  } catch (error) {
    console.error('Summary request failed:', error);
    response = { error: 'request-failed' };
  }

  const updatedNote = response.error
    ? {
      ...pendingNote,
      summaryStatus: 'failed',
      summaryError: response.error === 'no-api-key'
        ? 'Add an Anthropic API key in Settings, then retry.'
        : 'Summary unavailable. Check your connection or API key, then retry.'
    }
    : {
      ...pendingNote,
      title: response.result.title || pendingNote.title,
      bullets: response.result.bullets || [],
      actionItems: response.result.actionItems || [],
      summaryStatus: 'done',
      summaryError: ''
    };

  await window.gluber.saveNote(updatedNote);
  await loadNotes();
  if (currentDetailId === updatedNote.id) openDetail(updatedNote.id);
}

// ---------- Recording ----------
function startRecording() {
  if (callMediaRecorder) {
    alert('Stop full-call recording before starting mic-only recording.');
    return;
  }
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    alert('Speech recognition is not available in this build.');
    return;
  }
  finalTranscript = '';
  elapsed = 0;
  els.recTranscript.textContent = 'Listening…';
  els.recTimer.textContent = '0:00';
  showView('recording');

  recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-US';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalTranscript += t + ' ';
      else interim += t;
    }
    els.recTranscript.textContent = (finalTranscript + interim) || 'Listening…';
  };

  recognition.onerror = (event) => {
    if (event.error !== 'no-speech') {
      console.error('Speech recognition error:', event.error);
    }
  };

  recognition.onend = () => {
    if (recognizing) {
      try { recognition.start(); } catch (e) { /* already running */ }
    }
  };

  recognizing = true;
  try {
    recognition.start();
  } catch (e) {
    recognizing = false;
    console.error('Failed to start speech recognition:', e);
    alert('Speech recognition could not start. Check your microphone and browser permissions.');
    showView('list');
    return;
  }

  timerHandle = setInterval(() => {
    elapsed += 1;
    els.recTimer.textContent = fmtDur(elapsed);
  }, 1000);
}

async function stopRecording() {
  recognizing = false;
  if (recognition) {
    recognition.onend = null;
    recognition.stop();
    recognition = null;
  }
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }

  const transcript = finalTranscript.trim();
  if (!transcript) {
    showView('list');
    return;
  }

  const note = {
    id: uid(),
    createdAt: Date.now(),
    duration: elapsed,
    transcript,
    title: 'Untitled recording',
    bullets: [],
    actionItems: [],
    summaryStatus: 'pending'
  };

  await window.gluber.saveNote(note);
  await loadNotes();
  openDetail(note.id);
  await summarizeNote(note);
}

// ---------- Full call recording (mic + system audio, speaker-labeled) ----------
let callMediaRecorder = null;
let callChunks = [];
let callElapsed = 0;
let callTimerHandle = null;
let callAudioContext = null;
let callStreams = [];

async function startCallRecording() {
  if (recognizing) {
    alert('Stop mic-only recording before starting full-call recording.');
    return;
  }
  const cfg = await window.gluber.getConfig();
  if (!cfg.assemblyaiConfigured) {
    alert('Add an AssemblyAI API key in ⚙ settings first to record full calls.');
    return;
  }

  let micStream, systemStream;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    alert('Microphone access was denied.');
    return;
  }
  try {
    systemStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  } catch (e) {
    micStream.getTracks().forEach(t => t.stop());
    alert('System audio capture was denied or unavailable. On macOS this needs macOS 13+ and Screen Recording permission in System Settings.');
    return;
  }

  callStreams = [micStream, systemStream];
  callAudioContext = new AudioContext();
  const destination = callAudioContext.createMediaStreamDestination();

  const micSource = callAudioContext.createMediaStreamSource(micStream);
  micSource.connect(destination);

  if (systemStream.getAudioTracks().length > 0) {
    const sysSource = callAudioContext.createMediaStreamSource(systemStream);
    sysSource.connect(destination);
  }
  // Discard video — we only need the audio tracks from the display capture
  systemStream.getVideoTracks().forEach(t => t.stop());

  callChunks = [];
  const preferredMimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
    .find(type => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type));
  try {
    callMediaRecorder = preferredMimeType
      ? new MediaRecorder(destination.stream, { mimeType: preferredMimeType })
      : new MediaRecorder(destination.stream);
  } catch (e) {
    callStreams.forEach(s => s.getTracks().forEach(t => t.stop()));
    callAudioContext.close();
    callAudioContext = null;
    callStreams = [];
    alert(`Audio recording could not start: ${e.message || e}`);
    showView('list');
    return;
  }
  callMediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) callChunks.push(e.data); };
  callMediaRecorder.start();

  callElapsed = 0;
  els.callRecTimer.textContent = '0:00';
  showView('call-recording');

  callTimerHandle = setInterval(() => {
    callElapsed += 1;
    els.callRecTimer.textContent = fmtDur(callElapsed);
  }, 1000);
}

async function stopCallRecording() {
  if (callTimerHandle) { clearInterval(callTimerHandle); callTimerHandle = null; }
  if (!callMediaRecorder) { showView('list'); return; }

  const recorder = callMediaRecorder;
  const stopped = new Promise(resolve => { recorder.onstop = resolve; });
  if (recorder.state !== 'inactive') recorder.stop();
  else recorder.onstop();
  await stopped;
  callMediaRecorder = null;

  callStreams.forEach(s => s.getTracks().forEach(t => t.stop()));
  if (callAudioContext) { callAudioContext.close(); callAudioContext = null; }

  if (callChunks.length === 0) {
    showView('list');
    return;
  }

  showView('processing');
  els.processingStatus.textContent = 'Uploading audio…';

  const blob = new Blob(callChunks, { type: 'audio/webm' });
  const arrayBuffer = await blob.arrayBuffer();

  const res = await window.gluber.transcribeCall(arrayBuffer);

  if (res.error) {
    showView('list');
    await loadNotes();
    alert(res.error === 'no-api-key'
      ? 'Add an AssemblyAI API key in settings.'
      : `Transcription failed: ${res.detail || res.error}`);
    return;
  }

  const note = {
    id: uid(),
    createdAt: Date.now(),
    duration: callElapsed,
    transcript: res.result.transcript,
    title: 'Untitled call recording',
    bullets: [],
    actionItems: [],
    summaryStatus: 'pending'
  };
  await window.gluber.saveNote(note);
  await loadNotes();
  openDetail(note.id);
  await summarizeNote(note);
}

window.gluber.onCallTranscribeProgress((data) => {
  const labels = { queued: 'Waiting in queue…', processing: 'Transcribing speakers…' };
  els.processingStatus.textContent = labels[data.status] || 'Processing…';
});

els.recordCallBtn.addEventListener('click', startCallRecording);
els.stopCallBtn.addEventListener('click', stopCallRecording);

// ---------- Wiring ----------
els.recordBtn.addEventListener('click', startRecording);
els.stopBtn.addEventListener('click', stopRecording);

// Search
els.searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderNotesList();
});

// Editable title
els.editTitleBtn.addEventListener('click', () => {
  const note = notes.find(n => n.id === currentDetailId);
  if (!note) return;
  cancelTitleEdit = false;
  els.detailTitleInput.value = note.title;
  els.detailTitle.classList.add('hidden');
  els.detailTitleInput.classList.remove('hidden');
  els.detailTitleInput.focus();
  els.detailTitleInput.select();
});

async function commitTitleEdit() {
  if (cancelTitleEdit) {
    cancelTitleEdit = false;
    return;
  }
  const note = notes.find(n => n.id === currentDetailId);
  if (!note) return;
  const newTitle = els.detailTitleInput.value.trim();
  els.detailTitleInput.classList.add('hidden');
  els.detailTitle.classList.remove('hidden');
  if (!newTitle || newTitle === note.title) return;

  const updated = { ...note, title: newTitle };
  await window.gluber.saveNote(updated);
  await loadNotes();
  openDetail(currentDetailId);
}

els.detailTitleInput.addEventListener('blur', commitTitleEdit);
els.detailTitleInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') els.detailTitleInput.blur();
  if (e.key === 'Escape') {
    cancelTitleEdit = true;
    els.detailTitleInput.classList.add('hidden');
    els.detailTitle.classList.remove('hidden');
    els.detailTitleInput.blur();
  }
});

// Copy to clipboard
els.copyBtn.addEventListener('click', async () => {
  const note = notes.find(n => n.id === currentDetailId);
  if (!note) return;
  const parts = [note.title, ''];
  if (note.bullets && note.bullets.length) {
    parts.push('Key points:');
    note.bullets.forEach(b => parts.push(`- ${b}`));
    parts.push('');
  }
  if (note.actionItems && note.actionItems.length) {
    parts.push('Action items:');
    note.actionItems.forEach(a => parts.push(`- ${a}`));
    parts.push('');
  }
  parts.push('Transcript:');
  parts.push(note.transcript);

  await window.gluber.copyToClipboard(parts.join('\n'));
  els.copyBtn.textContent = '✓ Copied';
  els.copyBtn.classList.add('copied');
  setTimeout(() => {
    els.copyBtn.textContent = '⧉ Copy';
    els.copyBtn.classList.remove('copied');
  }, 1500);
});

// Export to markdown
els.exportBtn.addEventListener('click', async () => {
  const note = notes.find(n => n.id === currentDetailId);
  if (!note) return;
  const res = await window.gluber.exportNote(note);
  if (!res.canceled) {
    els.exportBtn.textContent = '✓ Exported';
    setTimeout(() => { els.exportBtn.textContent = '⬇ Export .md'; }, 1500);
  }
});

els.backupNotesBtn.addEventListener('click', async () => {
  const result = await window.gluber.exportAllNotes();
  if (result.canceled) return;
  const originalText = els.backupNotesBtn.textContent;
  els.backupNotesBtn.textContent = `✓ Exported ${result.count} notes`;
  setTimeout(() => { els.backupNotesBtn.textContent = originalText; }, 2000);
});

els.retrySummaryBtn.addEventListener('click', async () => {
  const note = notes.find(item => item.id === currentDetailId);
  if (!note || note.summaryStatus === 'pending') return;
  els.retrySummaryBtn.disabled = true;
  els.retrySummaryBtn.textContent = 'Retrying…';
  await summarizeNote(note);
});

// Global hotkey: toggle recording from anywhere
window.gluber.onToggleRecordHotkey(() => {
  if (recognizing) {
    stopRecording();
  } else if (callMediaRecorder) {
    stopCallRecording();
  } else if (els.viewRecording.classList.contains('hidden') === false) {
    // already mid-transition, ignore
  } else {
    startRecording();
  }
});

// ---------- Auto-update ----------
const updateBanner = document.getElementById('update-banner');
const updateBannerText = document.getElementById('update-banner-text');
const updateRestartBtn = document.getElementById('update-restart-btn');

window.gluber.onUpdateStatus((data) => {
  if (data.state === 'downloading') {
    updateBanner.classList.remove('hidden');
    updateBannerText.textContent = `Downloading update v${data.version}…`;
    updateRestartBtn.classList.add('hidden');
  } else if (data.state === 'ready') {
    updateBanner.classList.remove('hidden');
    updateBannerText.textContent = `Update v${data.version} ready.`;
    updateRestartBtn.classList.remove('hidden');
  } else if (data.state === 'error') {
    // Fail silently in the UI — auto-update errors shouldn't interrupt note-taking
    console.warn('Update check failed:', data.detail);
  }
  // 'up-to-date' — no banner needed
});

updateRestartBtn.addEventListener('click', () => {
  window.gluber.installUpdateNow();
});

els.pinBtn.addEventListener('click', async () => {
  pinned = !pinned;
  await window.gluber.togglePin(pinned);
  els.pinBtn.classList.toggle('active', pinned);
});

els.settingsBtn.addEventListener('click', () => {
  els.settingsPanel.classList.toggle('hidden');
  refreshKeyStatus();
});

async function refreshKeyStatus() {
  const config = await window.gluber.getConfig();
  els.anthropicKeyStatus.textContent = config.anthropicConfigured ? 'Configured' : 'Not configured';
  els.anthropicKeyStatus.classList.toggle('configured', config.anthropicConfigured);
  els.assemblyaiKeyStatus.textContent = config.assemblyaiConfigured ? 'Configured' : 'Not configured';
  els.assemblyaiKeyStatus.classList.toggle('configured', config.assemblyaiConfigured);
}

els.saveKeyBtn.addEventListener('click', async () => {
  await window.gluber.setConfig({
    anthropicApiKey: els.apiKeyInput.value,
    assemblyaiApiKey: els.assemblyaiKeyInput.value
  });
  els.apiKeyInput.value = '';
  els.assemblyaiKeyInput.value = '';
  els.settingsPanel.classList.add('hidden');
  await refreshKeyStatus();
});

els.minimizeBtn.addEventListener('click', () => window.gluber.minimize());
els.closeBtn.addEventListener('click', () => window.gluber.close());

document.querySelectorAll('.note-row .note-title, .note-row div').forEach(() => {}); // no-op, handled above

// back navigation: clicking title bar name returns to list from detail
document.getElementById('app-name').addEventListener('dblclick', () => {
  showView('list');
});

loadNotes();
refreshKeyStatus();
