import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftTargets, DraftKind } from './draft.ts';
import type { Edit } from './library.ts';
import { parseNote, type Snapshot } from './note.ts';

const T = '2026-01-01T00:00:00.000Z';
const note = (id: string, groupId: string | null, tags: string[]) => {
	const parsed = parseNote({ id, title: id, body: `${id} body`, createdAt: T, updatedAt: T, groupId, tags });
	assert.ok(parsed.ok);
	return parsed.value;
};

function setup() {
	let snap: Snapshot = { groups: [{ id: 'g1', name: 'Work' }], tags: ['old', 'x'], notes: [note('a', 'g1', ['old']), note('b', null, [])] };
	const committed: Edit[] = [];
	const targets = () =>
		draftTargets({
			snapshot: () => snap,
			commit: async (edit) => {
				committed.push(edit);
				snap = edit.snapshot;
			},
			clock: () => ({ now: '2026-05-05T00:00:00.000Z', newGroupId: () => 'gnew' }),
			labels: { note: { label: 'Notes', description: 'd' }, group: { label: 'Groups', description: 'd' }, tag: { label: 'Tags', description: 'd' } },
			explain: (code, detail) => `${code}${detail ? `:${detail}` : ''}`
		});
	const kind = (k: string) => targets().find((t) => t.kind === k)!;
	return { kind, committed, snap: () => snap };
}

test('Draft targets: building them writes nothing, and each approved change goes through the note rules', async () => {
	const { kind, committed, snap } = setup();
	assert.deepEqual(kind(DraftKind.Note).items.map((i) => i.name), ['a', 'b']);
	assert.deepEqual(kind(DraftKind.Note).items[0].value, { title: 'a', body: 'a body', group: 'Work', tags: ['old'] });
	assert.equal(committed.length, 0);

	// A new note in a new group: the group is made first, the title comes from the body.
	await kind(DraftKind.Note).save('c', { body: '\nhello there', group: 'Home', tags: ['Fresh'] }, 'create');
	assert.deepEqual(snap().groups.map((g) => g.name), ['Work', 'Home']);
	const c = snap().notes.find((n) => n.id === 'c')!;
	assert.deepEqual([c.title, c.groupId, c.tags], ['hello there', 'gnew', ['fresh']]);

	// An update keeps what it does not name.
	await kind(DraftKind.Note).save('a', { tags: ['x'] }, 'update');
	const a = snap().notes.find((n) => n.id === 'a')!;
	assert.deepEqual([a.title, a.groupId, a.tags, a.createdAt], ['a', 'g1', ['x'], T]);

	// Tags rename into a name nobody uses; groups rename; removals are explicit.
	await kind(DraftKind.Tag).save('x', { name: 'done' }, 'update');
	assert.deepEqual(snap().notes.find((n) => n.id === 'a')!.tags, ['done']);
	await kind(DraftKind.Group).save('g1', { name: 'Job' }, 'update');
	assert.equal(snap().groups[0].name, 'Job');
	await kind(DraftKind.Group).remove('g1');
	assert.equal(snap().notes.find((n) => n.id === 'a')!.groupId, null);
	await kind(DraftKind.Note).remove('b');
	// A removal goes to the trash: the note is still there, trashed, and no longer offered.
	assert.ok(snap().notes.find((n) => n.id === 'b')!.trashedAt);
	assert.ok(!kind(DraftKind.Note).items.some((i) => i.name === 'b'));
});

test('Draft targets: a change that breaks the rules is refused and writes nothing', async () => {
	const { kind, committed } = setup();
	await assert.rejects(kind(DraftKind.Note).save('../x', { title: 't' }, 'create'), /badId/);
	await assert.rejects(kind(DraftKind.Note).save('c', { title: 't', secret: 1 }, 'create'), /unknownField:secret/);
	await assert.rejects(kind(DraftKind.Note).save('c', { title: 5 }, 'create'), /badField:title/);
	await assert.rejects(kind(DraftKind.Group).save('g2', { name: 'work' }, 'create'), /exists/);
	assert.equal(committed.length, 0);
});
