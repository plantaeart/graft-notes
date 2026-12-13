import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryData } from '../tests/support/memory.ts';
import { addNote, listNotes } from './agent.ts';
import { DatabaseStore } from './database-store.ts';
import { upsertNote } from './library.ts';
import { saveNote } from './note.ts';

test('T-NOTES-UNIT-008 a note made by the module and one made by the agent are each visible to the other through the same collections', async () => {
	const data = new MemoryData();
	const moduleStore = new DatabaseStore(data);
	const agentStore = new DatabaseStore(data); // the agent's graft_data_* tools reach the same rows
	let n = 0;
	const ctx = { now: '2026-03-04T05:06:07.000Z', newId: () => `n${++n}` };

	const made = saveNote(undefined, { title: 'From the module', body: 'm', groupId: null, tags: ['Idea'] }, ctx);
	assert.ok(made.ok);
	const { snapshot } = await moduleStore.load();
	for (const change of upsertNote(snapshot, made.value).changes) await moduleStore.apply(change);

	const agent = await addNote(agentStore, { title: 'From the agent', body: 'a', tags: ['idea', 'agent'] }, ctx);
	assert.ok(agent.ok);

	const seenByModule = (await moduleStore.load()).snapshot;
	assert.deepEqual(seenByModule.notes.map((x) => x.title).sort(), ['From the agent', 'From the module']);
	assert.deepEqual(seenByModule.tags, ['agent', 'idea']);
	assert.deepEqual((await listNotes(agentStore)).map((x) => x.title).sort(), ['From the agent', 'From the module']);
	// Only this Graft's own collections, named by the spec.
	assert.deepEqual([...data.collections.keys()].sort(), ['notes', 'tags']);
	assert.deepEqual(data.keys('notes'), ['n1', 'n2']);
});
