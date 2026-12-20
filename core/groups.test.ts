import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultGroupName, groupRows } from './groups.ts';
import { groupNameError } from './library.ts';
import { parseNote, type Group, type Note, type Snapshot } from './note.ts';

const T = '2026-01-01T00:00:00.000Z';
const note = (id: string, groupId: string | null): Note => {
	const parsed = parseNote({ id, title: id, body: '', createdAt: T, updatedAt: T, groupId, tags: [] });
	assert.ok(parsed.ok);
	return parsed.value;
};
const groups: Group[] = [{ id: 'g1', name: 'Work' }, { id: 'g2', name: 'home' }, { id: 'g3', name: 'Empty' }];

test('T-NOTES-UNIT-015 notes are grouped A to Z with their counts, Ungrouped last, a group with no match left out, and the sort kept inside a group', () => {
	const snap: Snapshot = { groups, tags: [], notes: [note('a', 'g1'), note('b', 'g2'), note('c', 'g1'), note('d', null)] };
	const rows = groupRows(snap, snap.notes, 'Ungrouped');
	assert.deepEqual(
		rows.map((r) => [r.id, r.name, r.notes.map((n) => n.id)]),
		[['g2', 'home', ['b']], ['g1', 'Work', ['a', 'c']], [null, 'Ungrouped', ['d']]]
	);
	// The notes inside a row keep the order they came in (the page's sort).
	assert.deepEqual(groupRows(snap, [snap.notes[2], snap.notes[0]], 'Ungrouped')[0].notes.map((n) => n.id), ['c', 'a']);
	// A search that matches one note leaves out every other row, an empty Ungrouped included.
	assert.deepEqual(groupRows(snap, [snap.notes[2]], 'Ungrouped').map((r) => r.name), ['Work']);
	assert.deepEqual(groupRows(snap, [], 'Ungrouped'), []);
	// A note of a group that is gone is Ungrouped.
	assert.deepEqual(groupRows({ ...snap, groups: [] }, [note('x', 'g9')], 'Ungrouped').map((r) => r.name), ['Ungrouped']);
});

test('T-NOTES-UNIT-016 a group name is refused when blank, over 80 characters or taken whatever the case, and a new group gets the first free default name', () => {
	const taken: Group[] = [{ id: 'g1', name: 'Work' }, { id: 'g2', name: 'work 2' }];
	assert.equal(groupNameError(taken, 'work'), 'exists');
	assert.equal(groupNameError(taken, '  WORK '), 'exists');
	assert.equal(groupNameError(taken, '   '), 'blank');
	assert.equal(groupNameError(taken, 'x'.repeat(81)), 'tooLong');
	assert.equal(groupNameError(taken, 'x'.repeat(80)), null);
	assert.equal(groupNameError(taken, 'Home'), null);
	// A group may change the case of its own name, never take another's.
	assert.equal(groupNameError(taken, 'WORK', 'g1'), null);
	assert.equal(groupNameError(taken, 'work 2', 'g1'), 'exists');

	assert.equal(defaultGroupName([], 'New group'), 'New group');
	assert.equal(defaultGroupName([{ id: 'g', name: 'new group' }], 'New group'), 'New group 2');
	assert.equal(defaultGroupName([{ id: 'g', name: 'New group' }, { id: 'h', name: 'New group 2' }], 'New group'), 'New group 3');
});
