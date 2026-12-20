import { render, screen, waitFor, within } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import NotesPage from '../../ui/components/notes-page.svelte';
import { fakeAfe } from './fake-afe.ts';
import { button, dialog, groupRows, note, noteList, seed, titles, user } from './helpers.ts';

test('T-NOTES-CMP-002 a group is created, renamed and deleted, and a tag merged, with the list and the open note showing each result', async () => {
	const fake = fakeAfe();
	await seed(fake, {
		groups: [{ id: 'g1', name: 'Work' }],
		tags: ['work', 'misc'],
		notes: [
			note('a', { title: 'Plan', groupId: 'g1', tags: ['work'] }),
			note('b', { title: 'Report', groupId: 'g1', tags: ['work', 'misc'] }),
			note('c', { title: 'Loose', tags: ['misc'] })
		]
	});
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(3));
	const rowOf = (title: string) => noteList().getByRole('button', { name: new RegExp(title) });

	// Open a note: its editor shows its group and tag.
	await u.click(rowOf('Plan'));
	const editorGroup = () => screen.getAllByRole('combobox', { name: 'Group' })[0] as HTMLSelectElement;
	expect(editorGroup().value).toBe('g1');
	expect(within(screen.getByRole('list', { name: 'Tags of this note' })).getByText('work')).toBeTruthy();

	// Create a group (the dialog closes), then rename the one the open note is in: the rows and the editor follow.
	await u.click(button('Manage groups'));
	await u.type(within(dialog('Manage groups')).getByRole('textbox', { name: 'New group' }), 'Home');
	await u.click(within(dialog('Manage groups')).getByRole('button', { name: 'Create group' }));
	await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Manage groups' })).toBeNull());
	expect(fake.data.keys('groups')).toHaveLength(2);
	await u.click(button('Manage groups'));
	const groups = dialog('Manage groups');
	await u.click(within(groups).getByRole('button', { name: 'Rename group: Work' }));
	const rename = within(groups).getByRole('textbox', { name: 'Rename group' });
	await u.clear(rename);
	await u.type(rename, 'Job{Enter}');
	await waitFor(() => expect(groupRows()).toContain('Job (2)'));
	expect(editorGroup().textContent).toContain('Job');
	expect(fake.data.keys('groups')).toHaveLength(2);

	// Delete it with its notes moved to Ungrouped: nothing is deleted before the choice is confirmed.
	await u.click(within(groups).getByRole('button', { name: 'Delete group Job' }));
	const ask = dialog('Delete the group “Job”?');
	expect(within(ask).getByText('This group has 2 notes. Choose what happens to them.')).toBeTruthy();
	await u.click(within(ask).getByRole('button', { name: 'Cancel' }));
	expect(fake.data.keys('groups')).toHaveLength(2);
	await u.click(within(groups).getByRole('button', { name: 'Delete group Job' }));
	await u.click(within(dialog('Delete the group “Job”?')).getByRole('button', { name: 'Delete group' }));
	await waitFor(() => expect(fake.data.keys('groups')).toHaveLength(1));
	expect(titles()).toHaveLength(3);
	await waitFor(() => expect(groupRows()).toEqual(['Ungrouped (3)']));
	expect(editorGroup().value).toBe('');

	// Merge a tag: every note, and the open one, shows the new tag once.
	await u.click(within(groups).getByRole('button', { name: 'Close' }));
	await u.click(button('Manage tags'));
	const tags = dialog('Manage tags');
	await u.selectOptions(within(tags).getByRole('combobox', { name: 'Tag' }), 'work');
	await u.selectOptions(within(tags).getByRole('combobox', { name: 'Merge into' }), 'misc');
	await u.click(within(tags).getByRole('button', { name: 'Merge tag' }));
	await waitFor(() => expect(rowOf('Report').textContent).toContain('misc'));
	expect(rowOf('Report').textContent).not.toContain('work');
	expect(rowOf('Plan').textContent).toMatch(/· misc$/);
	const open = within(screen.getByRole('list', { name: 'Tags of this note' }));
	expect(open.getAllByRole('listitem')).toHaveLength(1);
	expect(open.getByText('misc')).toBeTruthy();
	expect(fake.data.keys('notes')).toHaveLength(3);
});
