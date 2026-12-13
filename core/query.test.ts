import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SortKey, searchNotes } from './query.ts';
import { parseNote, type Note, type Snapshot } from './note.ts';

const make = (id: string, title: string, body: string, groupId: string | null, tags: string[], createdAt: string, updatedAt: string): Note => {
	const parsed = parseNote({ id, title, body, groupId, tags, createdAt, updatedAt });
	assert.ok(parsed.ok);
	return parsed.value;
};
const snap: Snapshot = {
	groups: [{ id: 'g1', name: 'Kitchen' }, { id: 'g2', name: 'Office' }],
	tags: ['urgent', 'idea'],
	notes: [
		make('n1', 'Zebra plan', 'buy FLOUR', 'g1', ['urgent'], '2026-01-01T00:00:00Z', '2026-03-01T00:00:00Z'),
		make('n2', 'apple pie', 'recipe', 'g1', ['idea'], '2026-01-03T00:00:00Z', '2026-01-04T00:00:00Z'),
		make('n3', 'Mango', 'call the plumber', 'g2', ['urgent', 'idea'], '2026-01-02T00:00:00Z', '2026-02-01T00:00:00Z'),
		make('n4', 'Loose', 'no group', null, [], '2026-01-04T00:00:00Z', '2026-01-05T00:00:00Z')
	]
};
const ids = (q: Parameters<typeof searchNotes>[1]) => searchNotes(snap, q).map((n) => n.id);

test('T-NOTES-UNIT-004 search matches title, body, group name and tags without regard to case', () => {
	assert.deepEqual(ids({ query: 'ZEBRA' }), ['n1']);
	assert.deepEqual(ids({ query: 'flour' }), ['n1']);
	assert.deepEqual(ids({ query: 'kitchen' }), ['n1', 'n2']);
	assert.deepEqual(ids({ query: 'URGENT' }), ['n1', 'n3']);
	assert.deepEqual(ids({ query: 'urgent plumber' }), ['n3']);
	assert.deepEqual(ids({ query: 'nothing like this' }), []);
});

test('the list filters by group or tag and sorts by updated time, created time or title', () => {
	assert.deepEqual(ids({}), ['n1', 'n3', 'n4', 'n2']);
	assert.deepEqual(ids({ groupId: 'g1' }), ['n1', 'n2']);
	assert.deepEqual(ids({ groupId: null }), ['n4']);
	assert.deepEqual(ids({ tag: 'IDEA' }), ['n3', 'n2']);
	assert.deepEqual(ids({ groupId: 'g1', tag: 'idea', query: 'pie' }), ['n2']);
	assert.deepEqual(ids({ sort: SortKey.Created }), ['n4', 'n2', 'n3', 'n1']);
	assert.deepEqual(ids({ sort: SortKey.Title }), ['n2', 'n4', 'n3', 'n1']);
	assert.deepEqual(ids({ sort: SortKey.Updated }), ['n1', 'n3', 'n4', 'n2']);
});
