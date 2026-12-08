const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gluber', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  close: () => ipcRenderer.invoke('window:close'),
  togglePin: (pinned) => ipcRenderer.invoke('window:toggle-pin', pinned),

  listNotes: () => ipcRenderer.invoke('notes:list'),
  saveNote: (note) => ipcRenderer.invoke('notes:save', note),
  deleteNote: (id) => ipcRenderer.invoke('notes:delete', id),
  exportAllNotes: () => ipcRenderer.invoke('notes:export-all'),

  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (cfg) => ipcRenderer.invoke('config:set', cfg),

  summarize: (transcript) => ipcRenderer.invoke('summarize', transcript),

  copyToClipboard: (text) => ipcRenderer.invoke('clipboard:write', text),
  exportNote: (note) => ipcRenderer.invoke('notes:export', note),

  transcribeCall: (audioBuffer) => ipcRenderer.invoke('call:transcribe', audioBuffer),
  onCallTranscribeProgress: (callback) => ipcRenderer.on('call:transcribe-progress', (_evt, data) => callback(data)),

  onToggleRecordHotkey: (callback) => ipcRenderer.on('hotkey:toggle-record', callback),

  onUpdateStatus: (callback) => ipcRenderer.on('update:status', (_evt, data) => callback(data)),
  installUpdateNow: () => ipcRenderer.invoke('update:install-now')
});
