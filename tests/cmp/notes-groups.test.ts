import { render, screen, waitFor, within } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import NotesNew from '../../ui/components/notes-new.svelte';
import NotesPage from '../../ui/components/notes-page.svelte';
import { fakeAfe } from './fake-afe.ts';
import { button, dialog, field, groupRows, note, noteList, seed, select, titles, user } from './helpers.ts';

const GROUPS = [{ id: 'g1', name: 'Work' }, { id: 'g2', name: 'Home' }];
const library = () => ({
	groups: GROUPS,
	notes: [
		note('a', { title: 'Plan', groupId: 'g1' }),
		note('b', { title: 'Report', groupId: 'g1', updatedAt: '2026-02-01T00:00:00.000Z' }),
		note('c', { title: 'Garden', groupId: 'g2' }),
		note('d', { title: 'Loose' })
	]
});

test('T-NOTES-CMP-007 the page has two titled columns, the notes are foldable rows per group, a search leaves out the rows with no match, and the note text area has a border', async () => {
	const fake = fakeAfe();
	await seed(fake, library());
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(4));
	expect(screen.getByRole('heading', { name: 'Notes', level: 3 })).toBeTruthy();
	expect(screen.getByRole('heading', { name: 'Note', level: 3 })).toBeTruthy();
	expect(screen.getByRole('region', { name: 'Note list' })).toBeTruthy();
	expect(screen.getByRole('region', { name: 'Note editor' })).toBeTruthy();
	expect(groupRows()).toEqual(['Home (1)', 'Work (2)', 'Ungrouped (1)']);
	expect(titles()).toEqual(['Garden', 'Report', 'Plan', 'Loose']);

	// A row folds to a bar and opens again.
	await u.click(button('Fold Home (1)'));
	expect(button('Open Home (1)').getAttribute('aria-expanded')).toBe('false');
	await u.click(button('Open Home (1)'));
	expect(button('Fold Home (1)').getAttribute('aria-expanded')).toBe('true');

	// A search keeps the rows that still have a note, with their new counts; a group filter shows that row only.
	await u.type(screen.getByRole('searchbox', { name: 'Search notes' }), 'report');
	await waitFor(() => expect(groupRows()).toEqual(['Work (1)']));
	await u.clear(screen.getByRole('searchbox', { name: 'Search notes' }));
	await waitFor(() => expect(groupRows()).toHaveLength(3));
	await u.selectOptions(select('Filter by group'), 'g2');
	await waitFor(() => expect(groupRows()).toEqual(['Home (1)']));
	await u.selectOptions(select('Filter by group'), 'all');

	await u.click(noteList().getByRole('button', { name: /Garden/ }));
	expect(screen.getByRole('textbox', { name: 'Note' }).classList.contains('bordered')).toBe(true);
});

test('T-NOTES-CMP-008 Manage groups lists each group, says why a name is refused while typing, closes with a toast when a group is created, and asks before a delete', async () => {
	const fake = fakeAfe();
	await seed(fake, library());
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(4));

	await u.click(button('Manage groups'));
	const groups = dialog('Manage groups');
	const name = () => within(groups).getByRole('textbox', { name: 'New group' });
	const create = () => within(groups).getByRole('button', { name: 'Create group' });
	expect(create().hasAttribute('disabled')).toBe(true);
	await u.type(name(), 'work');
	expect(within(groups).getByText('That name is already used.')).toBeTruthy();
	expect(create().hasAttribute('disabled')).toBe(true);
	await u.clear(name());
	await u.type(name(), 'Garden');
	expect(within(groups).queryByText('That name is already used.')).toBeNull();
	expect(create().hasAttribute('disabled')).toBe(false);
	await u.click(create());
	await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Manage groups' })).toBeNull());
	expect(fake.toasts).toContain('Group created');
	expect(fake.data.keys('groups')).toHaveLength(3);

	// One row per group with its note count; a rename to a taken name is refused with the reason.
	await u.click(button('Manage groups'));
	const again = dialog('Manage groups');
	expect(within(again).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
		expect.stringContaining('Garden'),
		expect.stringContaining('Home'),
		expect.stringContaining('Work')
	]);
	await u.click(within(again).getByRole('button', { name: 'Rename group: Home' }));
	const rename = within(again).getByRole('textbox', { name: 'Rename group' });
	await u.clear(rename);
	await u.type(rename, 'WORK{Enter}');
	expect(within(again).getByText('That name is already used.')).toBeTruthy();
	expect(((await fake.data.get('groups', 'g2'))!.value as { name: string }).name).toBe('Home');

	// Delete asks first, and says how many notes the group has.
	await u.click(within(again).getByRole('button', { name: 'Delete group Work' }));
	const ask = dialog('Delete the group “Work”?');
	expect(within(ask).getByText('This group has 2 notes. Choose what happens to them.')).toBeTruthy();
	await u.click(within(ask).getByRole('button', { name: 'Cancel' }));
	expect(fake.data.keys('groups')).toHaveLength(3);

	// The page's own New group button opens the dialog on the field.
	await u.click(within(again).getByRole('button', { name: 'Close' }));
	await u.click(button('New group'));
	expect(document.activeElement).toBe(within(dialog('Manage groups')).getByRole('textbox', { name: 'New group' }));
});

test('T-NOTES-CMP-009 + New group in a note form shows a row with a default name, Cancel writes nothing and brings back the choice, Create makes the group and selects it, on the page and in the Quick tool', async () => {
	const fake = fakeAfe();
	await seed(fake, { groups: [{ id: 'g1', name: 'New group' }], notes: [note('a', { title: 'Plan', groupId: 'g1' })] });
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(1));
	await u.click(button('New note'));
	const group = () => select('Group');
	expect(group().value).toBe('');

	await u.selectOptions(group(), '__new__');
	const row = () => screen.getByRole('group', { name: 'New group' });
	expect((within(row()).getByRole('textbox', { name: 'Group name' }) as HTMLInputElement).value).toBe('New group 2');
	await u.click(within(row()).getByRole('button', { name: 'Cancel' }));
	expect(screen.queryByRole('group', { name: 'New group' })).toBeNull();
	expect(group().value).toBe('');
	expect(fake.data.keys('groups')).toEqual(['g1']);

	await u.selectOptions(group(), '__new__');
	await u.clear(within(row()).getByRole('textbox', { name: 'Group name' }));
	await u.type(within(row()).getByRole('textbox', { name: 'Group name' }), 'new GROUP');
	expect(within(row()).getByText('That name is already used.')).toBeTruthy();
	expect(within(row()).getByRole('button', { name: 'Create' }).hasAttribute('disabled')).toBe(true);
	await u.clear(within(row()).getByRole('textbox', { name: 'Group name' }));
	await u.type(within(row()).getByRole('textbox', { name: 'Group name' }), 'Ideas');
	await u.click(within(row()).getByRole('button', { name: 'Create' }));
	await waitFor(() => expect(fake.data.keys('groups')).toHaveLength(2));
	expect(fake.toasts).toContain('Group created');
	await waitFor(() => expect(group().textContent).toContain('Ideas'));
	await u.type(field('Title'), 'Spark');
	await u.click(button('Save'));
	await waitFor(() => expect(groupRows()).toContain('Ideas (1)'));

	// The same line in the Quick tool, which saves in the group it just made.
	const quick = fakeAfe();
	render(NotesNew, { afe: quick.afe });
	await u.click(screen.getAllByRole('button', { name: 'New note' }).at(-1)!);
	const form = dialog('New note');
	await u.selectOptions(within(form).getByRole('combobox', { name: 'Group' }), '__new__');
	await u.click(within(within(form).getByRole('group', { name: 'New group' })).getByRole('button', { name: 'Create' }));
	await waitFor(() => expect(quick.data.keys('groups')).toHaveLength(1));
	await u.type(within(form).getByRole('textbox', { name: 'Title' }), 'Quick');
	await u.click(within(form).getByRole('button', { name: 'Save' }));
	await waitFor(() => expect(quick.data.keys('notes')).toHaveLength(1));
	const saved = (await quick.data.get('notes', quick.data.keys('notes')[0]))!.value as { groupId: string };
	expect(saved.groupId).toBe(quick.data.keys('groups')[0]);
});

test('T-NOTES-CMP-010 saved tags are picked from a list, and a typed tag that matches one checks it instead of making a second', async () => {
	const fake = fakeAfe();
	await seed(fake, { tags: ['idea', 'work'], notes: [note('a', { title: 'Plan', tags: ['work'] })] });
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(1));
	await u.click(button('New note'));

	const tags = within(screen.getByRole('group', { name: 'Tags' }));
	expect(tags.getAllByRole('checkbox').map((c) => c.parentElement?.textContent)).toEqual(['idea', 'work']);
	await u.click(tags.getByRole('checkbox', { name: 'idea' }));
	await u.type(field('New tag'), 'Work');
	await u.click(button('Add tag'));
	const chips = within(screen.getByRole('list', { name: 'Tags of this note' }));
	expect(chips.getAllByRole('listitem').map((li) => li.textContent?.trim())).toEqual(['idea', 'work']);
	expect((tags.getByRole('checkbox', { name: 'work' }) as HTMLInputElement).checked).toBe(true);

	// A brand new name is added to the note and to the saved tags.
	await u.type(field('New tag'), 'garden{Enter}');
	await u.type(field('Title'), 'Tagged');
	await u.click(button('Save'));
	await waitFor(() => expect(fake.data.keys('notes')).toHaveLength(2));
	const saved = fake.data.keys('notes').map((k) => (fake.data.collections.get('notes')!.get(k) as { title: string; tags: string[] }));
	expect(saved.find((n) => n.title === 'Tagged')?.tags).toEqual(['idea', 'work', 'garden']);
	expect(fake.data.keys('tags')).toHaveLength(3);
});

test('T-NOTES-CMP-011 with no note open the page shows the empty New note form, on load and after Close', async () => {
	const fake = fakeAfe();
	await seed(fake, library());
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(4));
	await waitFor(() => expect(screen.getByRole('heading', { name: 'New note', level: 3 })).toBeTruthy());
	expect(screen.queryByText(/Pick a note/)).toBeNull();
	await u.click(noteList().getByText('Plan'));
	expect(screen.getByRole('heading', { name: 'Edit note', level: 3 })).toBeTruthy();
	await u.click(button('Close'));
	expect(screen.getByRole('heading', { name: 'New note', level: 3 })).toBeTruthy();
	expect((field('Title') as HTMLInputElement).value).toBe('');
});

test('T-NOTES-CMP-012 Group and Tags share a row, a typed tag is added by Enter or by the Add tag icon, and the footer has no Copy to / Move to row', async () => {
	const fake = fakeAfe();
	await seed(fake, library());
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(4));
	await u.click(noteList().getByText('Plan'));
	const group = screen.getByRole('combobox', { name: 'Group' });
	const tags = screen.getByRole('group', { name: 'Tags' });
	expect(group.closest('.meta')).toBe(tags.closest('.meta'));
	expect(group.closest('.meta')).not.toBeNull();
	expect(screen.queryByRole('button', { name: 'Copy to' })).toBeNull();
	expect(screen.queryByRole('button', { name: 'More' })).toBeNull();

	await u.type(screen.getByRole('textbox', { name: 'New tag' }), 'alpha{Enter}');
	await u.type(screen.getByRole('textbox', { name: 'New tag' }), 'beta');
	await u.click(button('Add tag'));
	const chips = within(screen.getByRole('list', { name: 'Tags of this note' }));
	expect(chips.getAllByRole('listitem').map((li) => li.textContent?.trim())).toEqual(['alpha', 'beta']);
});
