import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryData, MemoryFiles } from '../tests/support/memory.ts';
import { addNote, groupCountsBlock, openActive } from './agent.ts';
import { createGroup } from './library.ts';
import { writeSettings } from './settings.ts';
import { StoreKind, applyAll } from './store.ts';

test('T-NOTES-UNIT-009 with the files store active, writing a note and asking for group counts use the files and the block holds counts, not bodies', async () => {
	const data = new MemoryData();
	const files = new MemoryFiles();
	await writeSettings(data, { store: StoreKind.Files, root: 'r1' });
	const roots = [{ id: 'r1', label: 'Vault', mode: 'read-write' as const }];
	const opened = await openActive({ data, roots, filesOf: (id) => (id === 'r1' ? files : (() => { throw new Error(`unknown folder ${id}`); })()) });
	assert.equal(opened.store.kind, StoreKind.Files);

	let n = 0;
	const ctx = { now: '2026-03-04T05:06:07.000Z', newId: () => `n${++n}`, newGroupId: () => 'g1' };
	const { snapshot } = await opened.store.load();
	const group = createGroup(snapshot, 'Kitchen', ctx.newGroupId);
	assert.ok(group.ok);
	await applyAll(opened.store, group.value.changes);
	for (const [title, body, groupName] of [['Soup', 'SECRET-BODY-1', 'Kitchen'], ['Bread', 'SECRET-BODY-2', 'Kitchen'], ['Call mum', 'SECRET-BODY-3', undefined]] as const) {
		const added = await addNote(opened.store, { title, body, group: groupName, tags: [] }, ctx);
		assert.ok(added.ok, JSON.stringify(added));
	}
	assert.equal(files.files.size, 3);
	assert.deepEqual(data.keys('notes'), [], 'the database store is not touched');

	const block = await groupCountsBlock(opened.store, { chart: false, labels: { group: 'Group', notes: 'Notes', ungrouped: 'Ungrouped', title: 'Notes by group' } });
	const json = block.replace(/^```afe:afe\/table\n/, '').replace(/\n```$/, '');
	assert.ok(block.startsWith('```afe:afe/table\n'));
	assert.deepEqual(JSON.parse(json).rows, [{ group: 'Kitchen', notes: 2 }, { group: 'Ungrouped', notes: 1 }]);
	assert.ok(!block.includes('SECRET-BODY'));

	// A store that was never chosen is not invented: no granted folder, no files store.
	await writeSettings(data, { store: StoreKind.Files, root: 'gone' });
	const lost = await openActive({ data, roots: [], filesOf: () => files });
	assert.equal(lost.store.kind, StoreKind.Database);
	assert.equal(lost.fellBack, true);
});
