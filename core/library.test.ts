import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GroupDelete, deleteGroup, mergeTag } from './library.ts';
import { parseNote, type Note, type Snapshot } from './note.ts';

const T = '2026-01-01T00:00:00.000Z';
const note = (id: string, groupId: string | null, tags: string[] = []): Note => {
	const parsed = parseNote({ id, title: id, body: '', createdAt: T, updatedAt: T, groupId, tags });
	assert.ok(parsed.ok);
	return parsed.value;
};

test('T-NOTES-UNIT-002 deleting a group moves its notes to Ungrouped, trashes them, or changes nothing when cancelled', () => {
	const snap: Snapshot = {
		groups: [{ id: 'g1', name: 'Work' }, { id: 'g2', name: 'Home' }],
		tags: [],
		notes: [note('a', 'g1'), note('b', 'g1'), note('c', 'g1'), note('d', 'g2')]
	};

	const moved = deleteGroup(snap, 'g1', GroupDelete.Ungroup);
	assert.deepEqual(moved.snapshot.groups.map((g) => g.id), ['g2']);
	assert.deepEqual(moved.snapshot.notes.map((n) => [n.id, n.groupId]), [['a', null], ['b', null], ['c', null], ['d', 'g2']]);
	assert.ok(moved.snapshot.notes.every((n) => n.groupId === null || moved.snapshot.groups.some((g) => g.id === n.groupId)));

	const gone = deleteGroup(snap, 'g1', GroupDelete.DeleteNotes, T);
	// The notes of the group go to the trash, still there for a restore; no row is removed.
	assert.deepEqual(gone.snapshot.notes.map((n) => [n.id, n.trashedAt]), [['a', T], ['b', T], ['c', T], ['d', null]]);
	assert.deepEqual(gone.snapshot.groups.map((g) => g.id), ['g2']);
	assert.ok(gone.changes.every((c) => c.op !== 'delete-note'));

	const cancelled = deleteGroup(snap, 'g1', GroupDelete.Cancel);
	assert.deepEqual(cancelled.snapshot, snap);
	assert.deepEqual(cancelled.changes, []);
});

test('T-NOTES-UNIT-003 merging a tag replaces it on every note, whatever its case, without duplicates', () => {
	const snap: Snapshot = {
		groups: [],
		tags: ['work', 'work-notes'],
		notes: [note('a', null, ['work']), note('b', null, ['work', 'x']), note('c', null, ['Work']), note('d', null, ['x'])]
	};
	const merged = mergeTag(snap, 'work', 'work-notes');
	assert.deepEqual(merged.snapshot.notes.map((n) => n.tags), [['work-notes'], ['work-notes', 'x'], ['work-notes'], ['x']]);
	assert.deepEqual(merged.snapshot.tags, ['work-notes']);
	// A note that already had both keeps one.
	const both = mergeTag({ ...snap, notes: [note('e', null, ['work', 'work-notes'])] }, 'WORK', 'work-notes');
	assert.deepEqual(both.snapshot.notes[0].tags, ['work-notes']);
	// Only the notes that changed are written, and the others keep their update time.
	assert.deepEqual(merged.changes.filter((c) => c.op === 'put-note').map((c) => c.op === 'put-note' && c.note.id).sort(), ['a', 'b', 'c']);
	assert.equal(merged.snapshot.notes[0].updatedAt, T);
});
