function parseNotes(files) {
  const notes = files.flatMap(({ name, content }) => {
    try {
      const note = JSON.parse(content);
      return note && typeof note === 'object' && typeof note.id === 'string' ? [note] : [];
    } catch (e) {
      console.error(`Skipping invalid note file ${name}:`, e);
      return [];
    }
  });
  return notes.sort((a, b) => b.createdAt - a.createdAt);
}

function isValidNoteId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id);
}

function parseSummary(text) {
  const clean = text.replace(/```json|```/g, '').trim();
  const result = JSON.parse(clean);
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error('Summary response must be an object');
  }
  return {
    title: typeof result.title === 'string' ? result.title : 'Untitled recording',
    bullets: Array.isArray(result.bullets) ? result.bullets.filter(b => typeof b === 'string') : [],
    actionItems: Array.isArray(result.actionItems) ? result.actionItems.filter(a => typeof a === 'string') : []
  };
}

function createBackup(notes, exportedAt = new Date()) {
  return {
    format: 'gluber-notes',
    version: 1,
    exportedAt: exportedAt.toISOString(),
    notes
  };
}

module.exports = { createBackup, isValidNoteId, parseNotes, parseSummary };
