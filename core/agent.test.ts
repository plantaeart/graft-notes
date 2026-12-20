import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryData, MemoryFiles } from '../tests/support/memory.ts';
import { addNote, groupCountsBlock, listNotes, openPlaces } from './agent.ts';
import { createGroup, trashNote } from './library.ts';
import { applyAll } from './store.ts';
import { COLLECTION } from './store.ts';

test('T-NOTES-UNIT-009 a trashed note keeps its row, the counts block leaves it out, and the block holds counts, not bodies', async () => {
	const data = new MemoryData();
	const priv = new MemoryFiles();
	const opened = await openPlaces({ data, roots: [], filesOf: () => priv, privateLabel: 'Private' });
	assert.equal(opened.place, 'own');
	assert.equal(opened.fellBack, false);

	let n = 0;
	const ctx = { now: '2026-03-04T05:06:07.000Z', newId: () => `n${++n}`, newGroupId: () => 'g1' };
	const { snapshot } = await opened.store.load();
	const group = createGroup(snapshot, 'Kitchen', ctx.newGroupId);
	assert.ok(group.ok);
	await applyAll(opened.store, group.value.changes);
	for (const [title, body, groupName] of [['Soup', 'SECRET-BODY-1', 'Kitchen'], ['Bread', 'SECRET-BODY-2', 'Kitchen'], ['Call mum', 'SECRET-BODY-3', undefined], ['Old', 'SECRET-BODY-4', 'Kitchen']] as const) {
		const added = await addNote(opened.store, { title, body, group: groupName, tags: [] }, ctx);
		assert.ok(added.ok, JSON.stringify(added));
	}
	// notes-manage trashes by setting `trashedAt`; the row stays.
	await applyAll(opened.store, trashNote((await opened.store.load()).snapshot, 'n4', ctx.now).changes);
	assert.deepEqual(data.keys(COLLECTION.Notes), ['n1', 'n2', 'n3', 'n4']);
	assert.deepEqual((await listNotes(opened.store)).map((x) => x.id), ['n1', 'n2', 'n3']);

	const block = await groupCountsBlock(opened.store, { chart: false, labels: { group: 'Group', notes: 'Notes', ungrouped: 'Ungrouped', title: 'Notes by group' } });
	const json = block.replace(/^```afe:afe\/table\n/, '').replace(/\n```$/, '');
	assert.ok(block.startsWith('```afe:afe/table\n'));
	assert.deepEqual(JSON.parse(json).rows, [{ group: 'Kitchen', notes: 2 }, { group: 'Ungrouped', notes: 1 }]);
	assert.ok(!block.includes('SECRET-BODY'));
});
