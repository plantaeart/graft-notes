import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseNoteFile, serializeNote } from './frontmatter.ts';
import { parseNote } from './note.ts';

const body = '# Heading\n---\n* item `code` > quote\n| a | b |\n\n  indented: yes\n"quoted" \'single\' \\ back\nlast line\n';
const made = parseNote({
	id: 'nabc1',
	title: 'Café: "quotes" & #hash — 日本語 🎉',
	body,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	groupId: 'g1',
	tags: ['work', 'idée', 'a-b']
});

test('T-NOTES-UNIT-005 serialise then parse gives the same note, with Markdown punctuation, Unicode, a group and three tags', () => {
	assert.ok(made.ok);
	const text = serializeNote(made.value, 'Café & Co: "Work"');
	assert.ok(text.startsWith('---\n'));
	const back = parseNoteFile(text);
	assert.ok(back.ok);
	assert.deepEqual(back.value, { note: { ...made.value, groupId: null }, group: 'Café & Co: "Work"' });

	// A file edited by hand still opens: plain and single-quoted values and a `- item` list.
	const hand = parseNoteFile("---\nid: n1\ntitle: 'It''s'\ngroup: Work\ntags:\n  - a\n  - b\ncreatedAt: 2026-01-01T00:00:00.000Z\nupdatedAt: 2026-01-01T00:00:00.000Z\n---\n\ntext");
	assert.ok(hand.ok);
	assert.equal(hand.value.note.title, "It's");
	assert.deepEqual(hand.value.note.tags, ['a', 'b']);
	assert.equal(hand.value.group, 'Work');
});
