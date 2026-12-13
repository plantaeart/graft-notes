import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryData, MemoryFiles } from '../tests/support/memory.ts';
import { parseNoteFile, serializeNote } from './frontmatter.ts';
import { FilesStore } from './files-store.ts';
import { parseNote, type Note } from './note.ts';

const make = (over: Partial<Note>): Note => {
	const parsed = parseNote({ id: 'n1', title: 'T', body: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', groupId: null, tags: [], ...over });
	assert.ok(parsed.ok);
	return parsed.value;
};

const body = '# Heading\n---\n* item `code` > quote\n| a | b |\n\n  indented: yes\n"quoted" \'single\' \\ back\nlast line\n';
const rich = make({
	id: 'nabc1',
	title: 'Café: "quotes" & #hash — 日本語 🎉',
	body,
	groupId: 'g1',
	tags: ['work', 'idée', 'a-b']
});

test('T-NOTES-UNIT-005 serialise then parse gives the same note, a moved file is still found, and a corrupt or duplicate file is reported once without stopping the others', async () => {
	// Round trip: Markdown punctuation, Unicode, a group name and three tags.
	const text = serializeNote(rich, 'Café & Co: "Work"');
	assert.ok(text.startsWith('---\n'));
	const back = parseNoteFile(text);
	assert.ok(back.ok);
	assert.deepEqual(back.value, { note: { ...rich, groupId: null }, group: 'Café & Co: "Work"' });

	// Through the store: the group is a name in the file, and a file moved into a subfolder keeps its note.
	const data = new MemoryData();
	const files = new MemoryFiles();
	const store = new FilesStore(files, data);
	await store.apply({ op: 'put-group', group: { id: 'g1', name: 'Café & Co: "Work"' } });
	await store.apply({ op: 'put-note', note: rich });
	const other = make({ id: 'n2', title: 'Second', body: 'two' });
	await store.apply({ op: 'put-note', note: other });
	const [path] = [...files.files.keys()].filter((p) => p.endsWith('-nabc1.md'));
	assert.equal(path, 'cafe-quotes-hash-nabc1.md');
	files.move(path, `projects/2026/${path}`);

	// Bad files: invalid front matter, a missing id, an id used twice, an unreadable name.
	files.files.set('broken.md', '---\nid: [oops\ntitle: x\n---\nbody');
	files.files.set('noid.md', '---\ntitle: No id\ncreatedAt: "2026-01-01T00:00:00.000Z"\nupdatedAt: "2026-01-01T00:00:00.000Z"\n---\nbody');
	files.files.set('copy-of-n2.md', files.files.get(files.files.keys().find((k) => k.endsWith('-n2.md'))!)!);
	files.files.set('readme.txt', 'not a note');
	const before = new Map(files.files);

	const fresh = new FilesStore(files, data);
	const loaded = await fresh.load();
	assert.deepEqual(loaded.snapshot.notes.map((n) => n.id).sort(), ['n2', 'nabc1']);
	const found = loaded.snapshot.notes.find((n) => n.id === 'nabc1')!;
	assert.equal(found.body, body);
	assert.deepEqual(found.tags, ['work', 'idée', 'a-b']);
	assert.equal(loaded.snapshot.groups.find((g) => g.id === found.groupId)?.name, 'Café & Co: "Work"');
	assert.deepEqual(loaded.problems.map((p) => [p.path, p.reason]).sort(), [['broken.md', 'frontmatter'], ['noid.md', 'id'], ['second-n2.md', 'duplicate']]);
	assert.equal(new Set(loaded.problems.map((p) => p.path)).size, loaded.problems.length);

	// A save never overwrites a corrupt file, and the corrupt files are untouched.
	assert.deepEqual([...files.files].filter(([k]) => before.has(k)), [...before]);
	files.files.set('broken-nabc9.md', '---\nbroken');
	const again = new FilesStore(files, data);
	await again.load();
	await again.apply({ op: 'put-note', note: make({ id: 'nabc9', title: 'broken' }) });
	assert.equal(files.files.get('broken-nabc9.md'), '---\nbroken');
	assert.ok(files.files.has('broken-nabc9-2.md'));
});
