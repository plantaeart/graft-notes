import { render, screen, waitFor, within } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import NotesPage from '../../ui/components/notes-page.svelte';
import { DatabaseStore } from '../../core/database-store.ts';
import { fakeAfe } from './fake-afe.ts';
import { button, dialog, field, note, noteList, seed, select, titles, user } from './helpers.ts';

const ROOTS = [{ id: 'r1', label: 'Vault', mode: 'read-write' as const }];

test('T-NOTES-CMP-001 creating, editing, duplicating and deleting a note changes the list only once confirmed', async () => {
	const fake = fakeAfe();
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await screen.findByText('No notes yet. Write your first one with “New note”.');

	await u.click(button('New note'));
	await u.type(field('Title'), 'Shopping list');
	await u.type(screen.getByRole('textbox', { name: 'Note' }), 'milk and eggs');
	await u.click(button('Save'));
	await waitFor(() => expect(titles()).toEqual(['Shopping list']));
	expect(fake.data.keys('notes')).toHaveLength(1);

	// Edit: same note, new title.
	await u.clear(field('Title'));
	await u.type(field('Title'), 'Groceries');
	await u.click(button('Save'));
	await waitFor(() => expect(titles()).toEqual(['Groceries']));
	expect(fake.data.keys('notes')).toHaveLength(1);

	// Duplicate: a second note with its own id.
	await u.click(button('Duplicate'));
	await waitFor(() => expect(titles().sort()).toEqual(['Groceries', 'Groceries (copy)']));
	expect(fake.data.keys('notes')).toHaveLength(2);

	// Delete asks first; nothing changes until it is confirmed.
	await u.click(button('Delete'));
	const ask = dialog('Delete this note?');
	expect(within(ask).getByText('“Groceries (copy)” will be deleted.')).toBeTruthy();
	expect(titles()).toHaveLength(2);
	await u.click(within(ask).getByRole('button', { name: 'Cancel' }));
	expect(titles()).toHaveLength(2);
	expect(fake.data.keys('notes')).toHaveLength(2);
	await u.click(button('Delete'));
	await u.click(within(dialog('Delete this note?')).getByRole('button', { name: 'Delete' }));
	await waitFor(() => expect(titles()).toEqual(['Groceries']));
	expect(fake.data.keys('notes')).toHaveLength(1);
});

test('unsaved text survives a filter change, a background refresh and a store change, and leaving the note asks first', async () => {
	const fake = fakeAfe({ roots: ROOTS });
	await seed(fake, { notes: [note('a', { title: 'Alpha' }), note('b', { title: 'Beta', updatedAt: '2026-02-01T00:00:00.000Z' })] });
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toEqual(['Beta', 'Alpha']));

	await u.click(noteList().getByRole('button', { name: /Alpha/ }));
	const body = screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement;
	await u.type(body, 'draft words');
	const unsaved = () => expect(screen.getByRole('textbox', { name: 'Note' })).toHaveProperty('value', 'draft words');

	// A filter or a search narrows the list, not the editor.
	await u.type(screen.getByRole('searchbox', { name: 'Search notes' }), 'beta');
	await waitFor(() => expect(titles()).toEqual(['Beta']));
	await u.selectOptions(select('Sort by'), 'title');
	unsaved();
	await u.clear(screen.getByRole('searchbox', { name: 'Search notes' }));

	// A note added elsewhere (the agent) shows up on the next refresh; the editor is left alone.
	await new DatabaseStore(fake.data).apply({ op: 'put-note', note: note('c', { title: 'Gamma' }) });
	window.dispatchEvent(new Event('focus'));
	await waitFor(() => expect(titles()).toContain('Gamma'));
	unsaved();

	// Changing the store keeps the text.
	await u.selectOptions(select('Storage'), 'files');
	await u.click(within(await screen.findByRole('dialog', { name: /Move your notes to/ })).getByRole('button', { name: 'Move notes' }));
	await waitFor(() => expect(fake.toasts, document.body.textContent ?? '').toContain('Notes moved'));
	unsaved();

	// The tab cannot close on unsaved text, and another note asks before it replaces it.
	const unload = new Event('beforeunload', { cancelable: true });
	window.dispatchEvent(unload);
	expect(unload.defaultPrevented).toBe(true);
	await u.click(noteList().getByRole('button', { name: /Gamma/ }));
	const ask = dialog('Discard your changes?');
	await u.click(within(ask).getByRole('button', { name: 'Keep editing' }));
	unsaved();
	await u.click(noteList().getByRole('button', { name: /Gamma/ }));
	await u.click(within(dialog('Discard your changes?')).getByRole('button', { name: 'Discard' }));
	await waitFor(() => expect(field('Title').value).toBe('Gamma'));
	const clean = new Event('beforeunload', { cancelable: true });
	window.dispatchEvent(clean);
	expect(clean.defaultPrevented).toBe(false);
});
