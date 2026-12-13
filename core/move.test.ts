import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryData, MemoryFiles } from '../tests/support/memory.ts';
import { DatabaseStore } from './database-store.ts';
import { FilesStore } from './files-store.ts';
import { moveNotes, previewMove } from './move.ts';
import { parseNote, type Note, type Snapshot } from './note.ts';

const notes = Array.from({ length: 10 }, (_, i): Note => {
	const parsed = parseNote({ id: `n${i + 1}`, title: `Note ${i + 1}`, body: `body ${i + 1}`, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', groupId: null, tags: [] });
	assert.ok(parsed.ok);
	return parsed.value;
});
const source: Snapshot = { notes, groups: [], tags: [] };

test('T-NOTES-UNIT-007 a move that fails on write 7 leaves the old store active, undoes writes 1-6 and keeps all 10 source notes', async () => {
	const sourceData = new MemoryData();
	const from = new DatabaseStore(sourceData);
	for (const note of notes) await from.apply({ op: 'put-note', note });

	const files = new MemoryFiles();
	let writes = 0;
	files.setHook((op) => {
		if (op === 'write' && ++writes === 7) throw new Error('disk full');
	});
	const dest = new FilesStore(files, new MemoryData());
	let active = 'database';

	const preview = previewMove(source, (await dest.load()).snapshot);
	assert.deepEqual(preview, { notes: 10, groups: 0, tags: 0, overwrites: 0 });

	const result = await moveNotes({ snapshot: (await from.load()).snapshot, dest, activate: async () => void (active = 'files') });
	assert.ok(!result.ok);
	assert.match(result.error, /disk full/);
	assert.equal(active, 'database');
	assert.equal(files.files.size, 0, 'the files this move made are removed');
	assert.deepEqual(files.removed.length, 6);
	assert.equal((await from.load()).snapshot.notes.length, 10);
});

test('a move that succeeds writes every note, group and tag, then activates; a note already there is overwritten and a failed move restores it', async () => {
	const data = new MemoryData();
	const dest = new DatabaseStore(data);
	const old = { ...notes[0], title: 'Old title' };
	await dest.apply({ op: 'put-note', note: old });
	const snapshot: Snapshot = { notes: notes.slice(0, 3), groups: [{ id: 'g1', name: 'Work' }], tags: ['x'] };
	assert.equal(previewMove(snapshot, (await dest.load()).snapshot).overwrites, 1);

	let active = 'files';
	data.setHook((_, target) => {
		if (target === 'notes/n3') throw new Error('quota');
	});
	const failed = await moveNotes({ snapshot, dest, activate: async () => void (active = 'database') });
	assert.ok(!failed.ok);
	assert.equal(active, 'files');
	assert.deepEqual(data.keys('notes'), ['n1']);
	assert.equal((await dest.load()).snapshot.notes[0].title, 'Old title');
	assert.deepEqual(data.keys('groups'), []);

	data.setHook(() => {});
	const done = await moveNotes({ snapshot, dest, activate: async () => void (active = 'database') });
	assert.ok(done.ok);
	assert.equal(active, 'database');
	assert.deepEqual(data.keys('notes'), ['n1', 'n2', 'n3']);
	assert.deepEqual(data.keys('groups'), ['g1']);
	assert.equal((await dest.load()).snapshot.notes[0].title, 'Note 1');
});
