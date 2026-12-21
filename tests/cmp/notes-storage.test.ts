import { render, screen, waitFor, within } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import NotesPage from '../../ui/components/notes-page.svelte';
import { fakeAfe } from './fake-afe.ts';
import { button, dialog, note, noteList, seed, select, titles, user } from './helpers.ts';

const VAULT = [{ id: 'r1', label: 'Vault', mode: 'read-write' as const }];
const optionsOf = (s: HTMLSelectElement) => within(s).getAllByRole('option').map((o) => o.textContent);

test('T-NOTES-CMP-003 the place switcher exists only with a read-write folder, and a folder that cannot be read shows its notes read-only with the cause', async () => {
	// No folder, or a read-only one: the private place only, so no switcher.
	for (const roots of [[], [{ id: 'r0', label: 'Read only', mode: 'read' as const }]]) {
		const none = fakeAfe({ roots });
		const view = render(NotesPage, { afe: none.afe });
		await screen.findByText('No notes yet. Write your first one with “New note”.');
		expect(screen.queryByRole('combobox', { name: 'Place' })).toBeNull();
		view.unmount();
	}

	const fake = fakeAfe({ roots: VAULT });
	await seed(fake, { notes: [note('a', { title: 'Alpha' }), note('v1', { title: 'Vault note', place: 'r1' })] });
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toEqual(['Alpha']));
	expect(optionsOf(select('Place'))).toEqual(['Private', 'Vault']);

	// The folder is there: its notes list and the page works.
	await u.selectOptions(select('Place'), 'r1');
	await waitFor(() => expect(titles()).toEqual(['Vault note']));
	expect(button('New note').hasAttribute('disabled')).toBe(false);

	// The folder goes offline: the copy shows, read-only, with the cause, and nothing can be written.
	fake.folder.setHook((op) => {
		if (op === 'list') throw new Error('computer offline');
	});
	await u.selectOptions(select('Place'), 'own');
	await waitFor(() => expect(titles()).toEqual(['Alpha']));
	await u.selectOptions(select('Place'), 'r1');
	await screen.findByText('This folder cannot be read now (computer offline). Your notes of this place show as a read-only copy.');
	expect(titles()).toEqual(['Vault note']);
	expect(button('New note').hasAttribute('disabled')).toBe(true);
	await u.click(noteList().getByRole('button', { name: /Vault note/ }));
	expect(button('Save').hasAttribute('disabled')).toBe(true);
	expect(button('Delete').hasAttribute('disabled')).toBe(true);
});

test('T-NOTES-CMP-005 a delete goes to the trash, a note is restored, and only a permanent delete asks first', async () => {
	const fake = fakeAfe();
	await seed(fake, { notes: [note('a', { title: 'Alpha' }), note('b', { title: 'Beta', updatedAt: '2026-02-01T00:00:00.000Z' })] });
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toEqual(['Beta', 'Alpha']));
	expect(fake.own.files.size).toBe(2);

	await u.click(noteList().getByRole('button', { name: /Alpha/ }));
	await u.click(button('Delete'));
	await waitFor(() => expect(titles()).toEqual(['Beta']));
	expect([...fake.own.files.keys()].sort()).toEqual(['notes/beta-b.md', 'trash/alpha-a.md']);

	// The trash lists it; Restore brings it back.
	await u.click(button('Trash (1)'));
	const trash = within(screen.getByRole('list', { name: 'Trash' }));
	expect(trash.getByText('Alpha')).toBeTruthy();
	await u.click(trash.getByRole('button', { name: 'Restore' }));
	await waitFor(() => expect(screen.getByText('The trash is empty.')).toBeTruthy());
	await u.click(button('Back to notes'));
	await waitFor(() => expect(titles().sort()).toEqual(['Alpha', 'Beta']));

	// Trash both, then Empty trash: the question comes first, Cancel changes nothing, the confirmation removes rows and files.
	for (const name of [/Alpha/, /Beta/]) {
		await u.click(noteList().getByRole('button', { name }));
		await u.click(button('Delete'));
	}
	await u.click(button('Trash (2)'));
	await u.click(button('Empty trash'));
	await u.click(within(dialog('Delete permanently?')).getByRole('button', { name: 'Cancel' }));
	expect(fake.data.keys('notes')).toHaveLength(2);
	await u.click(button('Empty trash'));
	expect(within(dialog('Delete permanently?')).getByText('2 notes will be removed for good, with their files. This cannot be undone.')).toBeTruthy();
	await u.click(within(dialog('Delete permanently?')).getByRole('button', { name: 'Delete permanently' }));
	await waitFor(() => expect(fake.data.keys('notes')).toHaveLength(0));
	expect(fake.own.files.size).toBe(0);
});

test('T-NOTES-CMP-006 a note is copied and moved to another place, and Rebuild copies writes the copies that are missing', async () => {
	const fake = fakeAfe({ roots: VAULT });
	await seed(fake, { notes: [note('a', { title: 'Alpha' }), note('b', { title: 'Beta', updatedAt: '2026-02-01T00:00:00.000Z' })] });
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toEqual(['Beta', 'Alpha']));

	await u.click(noteList().getByRole('button', { name: /Alpha/ }));
	await u.click(button('More'));
	await u.click(screen.getByRole('menuitem', { name: /^Copy to/ }));
	await waitFor(() => expect(fake.toasts).toContain('Note copied'));
	expect([...fake.folder.files.keys()].filter((f) => f.startsWith('alpha-'))).toHaveLength(1);
	expect(titles().sort()).toEqual(['Alpha', 'Beta'], 'the original stays');

	await u.click(button('More'));
	await u.click(screen.getByRole('menuitem', { name: /^Move to/ }));
	await waitFor(() => expect(titles()).toEqual(['Beta']));
	expect(fake.own.files.has('notes/alpha-a.md')).toBe(false);
	expect([...fake.folder.files.keys()].filter((f) => f.startsWith('alpha-'))).toHaveLength(2);
	await u.selectOptions(select('Place'), 'r1');
	await waitFor(() => expect(titles()).toEqual(['Alpha', 'Alpha']));

	// A copy the page could not write is counted, and Rebuild copies writes it.
	await u.selectOptions(select('Place'), 'own');
	await waitFor(() => expect(titles()).toEqual(['Beta']));
	fake.own.files.clear();
	await fake.data.put('notes', 'b', { ...(await fake.data.get('notes', 'b'))!.value as object, mirroredAt: null });
	await u.click(button('Rebuild copies'));
	await waitFor(() => expect(fake.toasts).toContain('1 copies written'));
	expect([...fake.own.files.keys()]).toEqual(['notes/beta-b.md']);
	expect(screen.queryByText(/Markdown copies are missing/)).toBeNull();
});
