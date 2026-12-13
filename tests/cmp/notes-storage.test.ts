import { render, screen, waitFor, within } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import NotesPage from '../../ui/components/notes-page.svelte';
import { readSettings } from '../../core/settings.ts';
import { fakeAfe } from './fake-afe.ts';
import { dialog, note, seed, select, titles, user } from './helpers.ts';

const optionsOf = (s: HTMLSelectElement) => within(s).getAllByRole('option').map((o) => o.textContent);

test('T-NOTES-CMP-003 the files option exists only with a read-write folder, and a move preview keeps the old store until it is confirmed', async () => {
	// No folder, or a read-only one: only the database.
	for (const roots of [[], [{ id: 'r0', label: 'Read only', mode: 'read' as const }]]) {
		const none = fakeAfe({ roots });
		const view = render(NotesPage, { afe: none.afe });
		await waitFor(() => expect(optionsOf(select('Storage'))).toEqual(['My notes in AFE']));
		expect(screen.getByText(/give Notes a folder/)).toBeTruthy();
		view.unmount();
	}

	const fake = fakeAfe({ roots: [{ id: 'r1', label: 'Vault', mode: 'read-write' }] });
	await seed(fake, { groups: [{ id: 'g1', name: 'Work' }], tags: ['x'], notes: [note('a', { title: 'Alpha', groupId: 'g1', tags: ['x'] }), note('b', { title: 'Beta' })] });
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(2));
	expect(optionsOf(select('Storage'))).toEqual(['My notes in AFE', 'Markdown files in a folder']);

	// The preview shows the counts; nothing is written and the old selection stays while it is open or cancelled.
	await u.selectOptions(select('Storage'), 'files');
	const preview = dialog('Move your notes to: Markdown files in a folder');
	expect(within(preview).getByText('2 notes, 1 groups and 1 tags will be copied.')).toBeTruthy();
	expect(fake.folder.files.size).toBe(0);
	expect(await readSettings(fake.data)).toEqual({ store: 'database' });
	await u.click(within(preview).getByRole('button', { name: 'Cancel' }));
	await waitFor(() => expect(select('Storage').value).toBe('database'));
	expect(fake.folder.files.size).toBe(0);
	expect(await readSettings(fake.data)).toEqual({ store: 'database' });

	// Confirmed: the files are written and the folder becomes the active store; the database rows stay.
	await u.selectOptions(select('Storage'), 'files');
	await u.click(within(dialog('Move your notes to: Markdown files in a folder')).getByRole('button', { name: 'Move notes' }));
	await waitFor(() => expect(fake.toasts).toContain('Notes moved'));
	expect([...fake.folder.files.keys()].sort()).toEqual(['alpha-a.md', 'beta-b.md']);
	expect(fake.folder.files.get('alpha-a.md')).toContain('group: "Work"');
	expect(await readSettings(fake.data)).toEqual({ store: 'files', root: 'r1' });
	expect(fake.data.keys('notes')).toEqual(['a', 'b']);
	expect(titles()).toHaveLength(2);
});

test('a move that fails leaves the old store selected and shows why', async () => {
	const fake = fakeAfe({ roots: [{ id: 'r1', label: 'Vault', mode: 'read-write' }] });
	await seed(fake, { notes: [note('a', { title: 'Alpha' }), note('b', { title: 'Beta' })] });
	let calls = 0;
	fake.folder.setHook((op) => {
		if (op === 'write' && ++calls === 2) throw new Error('disk full');
	});
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(2));
	await u.selectOptions(select('Storage'), 'files');
	await u.click(within(dialog('Move your notes to: Markdown files in a folder')).getByRole('button', { name: 'Move notes' }));
	await screen.findByText('Nothing was changed: disk full');
	expect(await readSettings(fake.data)).toEqual({ store: 'database' });
	// The folder interface cannot delete: the one file that was written is emptied, which reads as no note.
	expect([...fake.folder.files.values()].filter(Boolean)).toEqual([]);
	await u.click(within(dialog('Move your notes to: Markdown files in a folder')).getByRole('button', { name: 'Cancel' }));
	await waitFor(() => expect(select('Storage').value).toBe('database'));
});
