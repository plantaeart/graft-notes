import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSettings, writableRoots, type Root } from './settings.ts';
import { StoreKind } from './store.ts';

const own: Root = { id: 'own', label: 'Files of this Graft', mode: 'read-write' };
const vault: Root = { id: 'g1', label: 'Vault', mode: 'read-write' };
const readOnly: Root = { id: 'g2', label: 'Docs', mode: 'read' };

test('T-NOTES-UNIT-010 a folder the user granted comes before AFE\'s own folder of the Graft, and a read-only one is never offered', () => {
	assert.deepEqual(writableRoots([own, readOnly, vault]), [vault, own]);
	assert.deepEqual(writableRoots([own]), [own]);
	assert.deepEqual(writableRoots([readOnly]), []);
	// The chosen folder stays chosen; one that is gone falls back to the database.
	assert.equal(resolveSettings({ store: StoreKind.Files, root: 'own' }, [own, vault]).fellBack, false);
	assert.equal(resolveSettings({ store: StoreKind.Files, root: 'g9' }, [own, vault]).fellBack, true);
});
