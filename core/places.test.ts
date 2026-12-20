import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryData, MemoryFiles } from '../tests/support/memory.ts';
import { addNote, listNotes } from './agent.ts';
import { restoreNote, trashNote, upsertNote } from './library.ts';
import { needsMirror, parseNote, saveNote, type Note } from './note.ts';
import { Places } from './places.ts';
import { COLLECTION } from './store.ts';

const T1 = '2026-02-01T00:00:00.000Z';
const T2 = '2026-02-02T00:00:00.000Z';
const make = (over: Partial<Note> & { id: string }): Note => {
	const parsed = parseNote({ title: over.id, body: 'body', createdAt: T1, updatedAt: T1, groupId: null, tags: [], ...over });
	assert.ok(parsed.ok, JSON.stringify(parsed));
	return parsed.value;
};
const fileText = (id: string, title: string, group = 'Work') =>
	`---\nid: "${id}"\ntitle: "${title}"\ngroup: "${group}"\ntags: []\ncreatedAt: "${T1}"\nupdatedAt: "${T1}"\n---\n\nbody of ${id}`;

function setup(now = T2) {
	const data = new MemoryData();
	const priv = new MemoryFiles();
	const vault = new MemoryFiles();
	const warnings: string[] = [];
	const places = new Places(data, (place) => (place === 'own' ? priv : vault), { now: () => now, warn: (w) => warnings.push(w) });
	const rows = () => data.keys(COLLECTION.Notes);
	const row = async (id: string) => {
		const found = await data.get(COLLECTION.Notes, id);
		const parsed = parseNote(found?.value);
		return parsed.ok ? parsed.value : undefined;
	};
	return { data, priv, vault, places, warnings, rows, row };
}

test('T-NOTES-UNIT-008 a note made by the module and one made by the agent are each visible to the other, and no row or file holds a credential or a folder path', async () => {
	const { data, priv, places } = setup();
	let n = 0;
	const ctx = { now: T1, newId: () => `n${++n}` };
	const made = saveNote(undefined, { title: 'From the module', body: 'm', groupId: null, tags: ['Idea'] }, ctx);
	assert.ok(made.ok);
	for (const change of upsertNote((await places.load()).snapshot, made.value).changes) await places.apply(change);
	// The agent's graft_data_* tools reach the same rows.
	const agent = await addNote(new Places(data, () => priv), { title: 'From the agent', body: 'a', tags: ['idea', 'agent'] }, ctx);
	assert.ok(agent.ok);

	const seen = (await places.load()).snapshot;
	assert.deepEqual(seen.notes.map((x) => x.title).sort(), ['From the agent', 'From the module']);
	assert.deepEqual(seen.tags, ['agent', 'idea']);
	assert.deepEqual((await listNotes(places)).map((x) => x.title).sort(), ['From the agent', 'From the module']);
	assert.deepEqual([...data.collections.keys()].sort(), ['notes', 'tags']);
	assert.deepEqual(data.keys('notes'), ['n1', 'n2']);
	assert.ok(seen.notes.every((x) => x.place === 'own'));
	assert.deepEqual([...priv.files.keys()].sort(), ['notes/from-the-agent-n2.md', 'notes/from-the-module-n1.md']);
	// A root is named by its id: no row holds a path or a secret.
	assert.ok(!JSON.stringify([...data.collections.values()].map((c) => [...c.values()])).match(/\/var|\/home|token|password/i));
});

test('T-NOTES-UNIT-011 the private copy is written with each save, a failed write keeps the note and marks it not mirrored, the copies the agent skipped are caught up, and Rebuild writes every one', async () => {
	const { data, priv, places, warnings, row } = setup();
	const a = make({ id: 'na', title: 'Soup' });
	await places.apply({ op: 'put-note', note: a });
	assert.deepEqual([...priv.files.keys()], ['notes/soup-na.md']);
	assert.equal((await row('na'))?.mirroredAt, T2);
	assert.match(priv.files.get('notes/soup-na.md')!, /^---\nid: "na"\ntitle: "Soup"/);

	// A failed copy never fails the save: the row is there, marked not mirrored, with a warning.
	priv.setHook((op) => {
		if (op === 'write') throw new Error('disk full');
	});
	const b = make({ id: 'nb', title: 'Bread' });
	await places.apply({ op: 'put-note', note: b });
	priv.setHook(() => {});
	assert.deepEqual(warnings, ['disk full']);
	const saved = await row('nb');
	assert.ok(saved && needsMirror(saved));
	assert.equal(await places.missing(), 1);

	// The agent writes rows without a copy (a new note and a changed one); opening the page catches them up.
	await places.catchUp();
	assert.ok(priv.files.has('notes/bread-nb.md'));
	assert.equal(await places.missing(), 0);
	assert.deepEqual(await places.catchUp(), { written: 0, failed: 0 });

	// A note changed after its copy (by the agent: `updatedAt` moves, `mirroredAt` does not) has an out-of-date copy.
	const changed = { ...(await row('na'))!, title: 'Soup v2', updatedAt: '2026-02-03T00:00:00.000Z' };
	await data.put(COLLECTION.Notes, 'na', changed);
	assert.equal(await places.missing(), 1);
	await places.catchUp();
	assert.ok(priv.files.has('notes/soup-v2-na.md') && !priv.files.has('notes/soup-na.md'), 'the copy follows the new title');

	// Rebuild writes every note and every trashed note again.
	await places.apply({ op: 'put-note', note: { ...(await row('nb'))!, trashedAt: T2 } });
	priv.files.clear();
	assert.deepEqual(await places.catchUp({ rebuild: true }), { written: 2, failed: 0 });
	assert.deepEqual([...priv.files.keys()].sort(), ['notes/soup-v2-na.md', 'trash/bread-nb.md']);
});

test('T-NOTES-UNIT-012 a granted folder is read as files: valid notes, a moved note and a new group come in, a bad or duplicate file is a problem left untouched, a removed file is removed, an unreadable folder changes nothing', async () => {
	const { data, vault, places, rows, row } = setup();
	vault.files.set('a.md', fileText('n1', 'First'));
	vault.files.set('sub/deep/b.md', fileText('n2', 'Moved into a subfolder', 'Home'));
	vault.files.set('bad.md', '---\ntitle: no id\n---\nx');
	vault.files.set('dup.md', fileText('n1', 'Same id again'));
	vault.files.set('README.txt', 'not markdown');
	await data.put(COLLECTION.Notes, 'n9', make({ id: 'n9', place: 'g1' }));
	await data.put(COLLECTION.Notes, 'mine', make({ id: 'mine' }));
	const before = new Map(vault.files);

	const done = await places.syncPlace('g1');
	assert.equal(done.unreadable, undefined);
	assert.deepEqual(rows(), ['mine', 'n1', 'n2']);
	assert.equal((await row('n1'))?.place, 'g1');
	assert.equal((await row('n2'))?.title, 'Moved into a subfolder');
	assert.deepEqual(done.problems.map((p) => [p.path, p.reason]), [['bad.md', 'id'], ['dup.md', 'duplicate']]);
	assert.deepEqual([...vault.files], [...before], 'no file was written or removed');
	const groups = (await places.load()).snapshot.groups.map((g) => g.name).sort();
	assert.deepEqual(groups, ['Home', 'Work']);

	// A write goes to the file first: when it fails the row is as it was.
	vault.setHook((op) => {
		if (op === 'write') throw new Error('read-only mount');
	});
	await assert.rejects(places.apply({ op: 'put-note', note: { ...(await row('n1'))!, title: 'Renamed' } }), /read-only mount/);
	vault.setHook(() => {});
	assert.equal((await row('n1'))?.title, 'First');
	await places.apply({ op: 'put-note', note: { ...(await row('n1'))!, title: 'Renamed', groupId: null } });
	assert.match(vault.files.get('a.md')!, /title: "Renamed"/, 'the file stays where the user put it');

	// A file removed since is removed from the database; an unreadable folder changes nothing.
	vault.files.delete('sub/deep/b.md');
	await places.syncPlace('g1');
	assert.deepEqual(rows(), ['mine', 'n1']);
	vault.setHook((op) => {
		if (op === 'list') throw new Error('computer offline');
	});
	const offline = await places.syncPlace('g1');
	assert.equal(offline.unreadable, 'computer offline');
	assert.deepEqual(rows(), ['mine', 'n1']);
});

test('T-NOTES-UNIT-013 a note is trashed and restored in both places, its file moving to trash and back, and a permanent delete removes the row and the file', async () => {
	const { vault, priv, places, rows, row } = setup();
	const own = make({ id: 'np', title: 'Private one' });
	await places.apply({ op: 'put-note', note: own });
	vault.files.set('v.md', fileText('nv', 'Vault one'));
	await places.syncPlace('g1');

	let snap = (await places.load()).snapshot;
	for (const id of ['np', 'nv']) for (const c of trashNote(snap, id, T2).changes) await places.apply(c);
	assert.deepEqual([...priv.files.keys()], ['trash/private-one-np.md']);
	assert.deepEqual([...vault.files.keys()], ['.trash/v.md']);
	assert.equal((await row('np'))?.trashedAt, T2);
	// A sync keeps a trashed note trashed.
	await places.syncPlace('g1');
	assert.equal((await row('nv'))?.trashedAt, T2);
	assert.deepEqual(trashNote((await places.load()).snapshot, 'np', T2).changes, [], 'trashing a trashed note is a no-op');

	snap = (await places.load()).snapshot;
	for (const id of ['np', 'nv']) for (const c of restoreNote(snap, id).changes) await places.apply(c);
	assert.deepEqual([...priv.files.keys()], ['notes/private-one-np.md']);
	assert.deepEqual([...vault.files.keys()], ['v.md']);
	assert.equal((await row('nv'))?.trashedAt, null);

	snap = (await places.load()).snapshot;
	for (const id of ['np', 'nv']) for (const c of trashNote(snap, id, T2).changes) await places.apply(c);
	for (const id of ['np', 'nv']) await places.apply({ op: 'delete-note', id });
	assert.deepEqual(rows(), []);
	assert.equal(priv.files.size + vault.files.size, 0);
});

test('T-NOTES-UNIT-014 a note is copied with a new id and moved keeping its id, a move removes the source only after the destination wrote, and a failed write leaves the source', async () => {
	const { vault, priv, places, rows, row } = setup();
	await places.apply({ op: 'put-note', note: make({ id: 'n1', title: 'Soup', groupId: null }) });

	const copy = await places.copyTo((await row('n1'))!, 'g1', 'ncopy');
	assert.equal(copy.id, 'ncopy');
	assert.deepEqual(rows(), ['n1', 'ncopy']);
	assert.equal((await row('ncopy'))?.place, 'g1');
	assert.equal((await row('n1'))?.place, 'own');
	assert.deepEqual([...vault.files.keys()], ['soup-ncopy.md']);
	assert.deepEqual([...priv.files.keys()], ['notes/soup-n1.md']);

	// A failed destination write leaves the note in its source, row and file.
	vault.setHook((op) => {
		if (op === 'write') throw new Error('no space');
	});
	await assert.rejects(places.moveTo((await row('n1'))!, 'g1'), /no space/);
	vault.setHook(() => {});
	assert.equal((await row('n1'))?.place, 'own');
	assert.deepEqual([...priv.files.keys()], ['notes/soup-n1.md']);

	await places.moveTo((await row('n1'))!, 'g1');
	assert.equal((await row('n1'))?.place, 'g1');
	assert.deepEqual([...vault.files.keys()].sort(), ['soup-n1.md', 'soup-ncopy.md']);
	assert.equal(priv.files.size, 0, 'the source copy is removed after the destination wrote');
});
