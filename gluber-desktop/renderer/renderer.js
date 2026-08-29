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
  notesList: document.getElementById('notes-list'),
  searchInput: document.getElementById('search-input'),

  recTimer: document.getElementById('rec-timer'),
  recTranscript: document.getElementById('rec-transcript'),
  stopBtn: document.getElementById('stop-btn'),

  detailMeta: document.getElementById('detail-meta'),
  detailTitle: document.getElementById('detail-title'),
  detailTitleInput: document.getElementById('detail-title-input'),
  editTitleBtn: document.getElementById('edit-title-btn'),
  detailStatus: document.getElementById('detail-status'),
  detailBullets: document.getElementById('detail-bullets'),
  detailActions: document.getElementById('detail-actions'),
  detailTranscript: document.getElementById('detail-transcript'),
  copyBtn: document.getElementById('copy-btn'),
  exportBtn: document.getElementById('export-btn')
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

function showView(name) {
  els.viewList.classList.toggle('hidden', name !== 'list');
  els.viewRecording.classList.toggle('hidden', name !== 'recording');
  els.viewDetail.classList.toggle('hidden', name !== 'detail');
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
      await window.gluber.deleteNote(note.id);
      await loadNotes();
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
    note.summaryStatus === 'failed' ? 'Summary unavailable — see transcript below.' : '';
  els.detailStatus.style.color = note.summaryStatus === 'failed' ? '#E0A0A0' : '#5EEAD4';

  els.detailBullets.innerHTML = (note.bullets && note.bullets.length)
    ? '<div class="section-label">Key points</div><ul>' + note.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('') + '</ul>'
    : '';
  els.detailActions.innerHTML = (note.actionItems && note.actionItems.length)
    ? '<div class="section-label">Action items</div><ul>' + note.actionItems.map(a => `<li>${escapeHtml(a)}</li>`).join('') + '</ul>'
    : '';
  els.detailTranscript.textContent = note.transcript;

  showView('detail');
}

// ---------- Recording ----------
function startRecording() {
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
  recognition.start();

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

  const res = await window.gluber.summarize(transcript);
  let finalNote;
  if (res.error === 'no-api-key') {
    finalNote = { ...note, summaryStatus: 'failed' };
    els.detailStatus.textContent = 'Add an API key in ⚙ settings to enable summaries.';
    els.detailStatus.style.color = '#E0A0A0';
  } else if (res.error) {
    finalNote = { ...note, summaryStatus: 'failed' };
  } else {
    finalNote = {
      ...note,
      title: res.result.title || 'Untitled recording',
      bullets: res.result.bullets || [],
      actionItems: res.result.actionItems || [],
      summaryStatus: 'done'
    };
  }
  await window.gluber.saveNote(finalNote);
  await loadNotes();
  if (document.getElementById('view-detail') && !els.viewDetail.classList.contains('hidden')) {
    openDetail(finalNote.id);
  }
}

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
  els.detailTitleInput.value = note.title;
  els.detailTitle.classList.add('hidden');
  els.detailTitleInput.classList.remove('hidden');
  els.detailTitleInput.focus();
  els.detailTitleInput.select();
});

async function commitTitleEdit() {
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
    els.detailTitleInput.classList.add('hidden');
    els.detailTitle.classList.remove('hidden');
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

// Global hotkey: toggle recording from anywhere
window.gluber.onToggleRecordHotkey(() => {
  if (recognizing) {
    stopRecording();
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
});

els.saveKeyBtn.addEventListener('click', async () => {
  const key = els.apiKeyInput.value.trim();
  await window.gluber.setConfig({ anthropicApiKey: key });
  els.apiKeyInput.value = '';
  els.settingsPanel.classList.add('hidden');
});

els.minimizeBtn.addEventListener('click', () => window.gluber.minimize());
els.closeBtn.addEventListener('click', () => window.gluber.close());

document.querySelectorAll('.note-row .note-title, .note-row div').forEach(() => {}); // no-op, handled above

// back navigation: clicking title bar name returns to list from detail
document.getElementById('app-name').addEventListener('dblclick', () => {
  showView('list');
});

loadNotes();
