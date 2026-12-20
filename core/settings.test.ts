import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placesOf, resolvePlace, type Root } from './settings.ts';

const own: Root = { id: 'own', label: 'Files of this Graft', mode: 'read-write' };
const vault: Root = { id: 'g1', label: 'Vault', mode: 'read-write' };
const readOnly: Root = { id: 'g2', label: 'Docs', mode: 'read' };
const project: Root = { id: 'chat', label: 'Project', mode: 'read' };

test('T-NOTES-UNIT-010 the private place is always first, a read-write folder is a place after it, and a read-only folder or the chat project never is', () => {
	assert.deepEqual(placesOf([own, readOnly, vault, project], 'Private').map((p) => p.id), ['own', 'g1']);
	assert.deepEqual(placesOf([], 'Private'), [{ id: 'own', label: 'Private' }]);
	// The chosen place stays chosen; one whose folder is gone falls back to the private place.
	const places = placesOf([own, vault], 'Private');
	assert.deepEqual(resolvePlace('g1', places), { place: 'g1', fellBack: false });
	assert.deepEqual(resolvePlace('g9', places), { place: 'own', fellBack: true });
});
