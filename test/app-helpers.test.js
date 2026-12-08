const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackup, isValidNoteId, parseNotes, parseSummary } = require('../app-helpers');

test('parseNotes skips invalid files and sorts valid notes newest first', () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const notes = parseNotes([
      { name: 'old.json', content: JSON.stringify({ id: 'old', createdAt: 1 }) },
      { name: 'broken.json', content: '{invalid' },
      { name: 'new.json', content: JSON.stringify({ id: 'new', createdAt: 2 }) },
      { name: 'invalid.json', content: JSON.stringify({ createdAt: 3 }) }
    ]);
    assert.deepEqual(notes.map(note => note.id), ['new', 'old']);
  } finally {
    console.error = originalError;
  }
});

test('isValidNoteId rejects empty and path-like ids', () => {
  assert.equal(isValidNoteId('note_123'), true);
  assert.equal(isValidNoteId(''), false);
  assert.equal(isValidNoteId('../note'), false);
  assert.equal(isValidNoteId(123), false);
});

test('parseSummary accepts fenced JSON and filters malformed list values', () => {
  const result = parseSummary('```json\n{"title":"Meeting","bullets":["one",2],"actionItems":["todo",null]}\n```');
  assert.deepEqual(result, {
    title: 'Meeting',
    bullets: ['one'],
    actionItems: ['todo']
  });
});

test('parseSummary rejects non-object or invalid JSON responses', () => {
  assert.throws(() => parseSummary('not json'));
  assert.throws(() => parseSummary('[]'));
});

test('createBackup emits a versioned portable note archive', () => {
  const exportedAt = new Date('2026-12-08T00:00:00.000Z');
  const notes = [{ id: 'note-1' }];
  assert.deepEqual(createBackup(notes, exportedAt), {
    format: 'gluber-notes',
    version: 1,
    exportedAt: '2026-12-08T00:00:00.000Z',
    notes
  });
});
