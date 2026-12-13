import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNTITLED_TITLE, saveNote, type Note } from './note.ts';

const NOW = '2026-01-02T03:04:05.000Z';
const ctx = { now: NOW, newId: () => 'n1' };

test('T-NOTES-UNIT-001 a saved note gets an id and timestamps, a blank title becomes the first non-empty body line cut at 80 characters, an edit keeps id and creation time, and a limit is refused with its reason', () => {
	const body = `\n  \n   ${'x'.repeat(100)}  \nsecond line`;
	const saved = saveNote(undefined, { title: '   ', body, groupId: null, tags: [] }, ctx);
	assert.ok(saved.ok);
	assert.equal(saved.value.id, 'n1');
	assert.equal(saved.value.createdAt, NOW);
	assert.equal(saved.value.updatedAt, NOW);
	assert.equal(saved.value.title, 'x'.repeat(80));
	assert.equal(saved.value.body, body);

	const blank = saveNote(undefined, { title: '', body: ' \n\t', groupId: null, tags: [] }, ctx);
	assert.ok(blank.ok);
	assert.equal(blank.value.title, UNTITLED_TITLE);

	const kept = saveNote(undefined, { title: '  My title ', body: 'text', groupId: null, tags: [] }, ctx);
	assert.ok(kept.ok);
	assert.equal(kept.value.title, 'My title');

	// An edit keeps the id and creation time, moves the update time, and tags stay unique.
	{
	const first = saveNote(undefined, { title: 'a', body: '', groupId: 'g1', tags: ['Work', ' work ', 'home'] }, ctx);
	assert.ok(first.ok);
	assert.deepEqual(first.value.tags, ['work', 'home']);
	const later = '2026-02-02T00:00:00.000Z';
	const edited = saveNote(first.value, { title: 'b', body: 'x', groupId: null, tags: ['home'] }, { now: later, newId: () => 'other' });
	assert.ok(edited.ok);
	const note: Note = edited.value;
	assert.equal(note.id, 'n1');
	assert.equal(note.createdAt, NOW);
	assert.equal(note.updatedAt, later);
	assert.equal(note.groupId, null);
	}

	// A title, body or tag over its limit is refused with its reason.
	const refused = saveNote(undefined, { title: 't'.repeat(201), body: 'b'.repeat(200_001), groupId: null, tags: ['t'.repeat(41)] }, ctx);
	assert.ok(!refused.ok);
	assert.deepEqual(refused.errors.sort(), ['bodyTooLong', 'tagTooLong', 'titleTooLong']);
});
