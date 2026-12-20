import { render, screen, waitFor, within } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import NotesNew from '../../ui/components/notes-new.svelte';
import NotesPage from '../../ui/components/notes-page.svelte';
import { fakeAfe } from './fake-afe.ts';
import { button, dialog, note, seed, titles, user } from './helpers.ts';

const SECOND = '2026-01-02T00:00:00.000Z';

test('T-NOTES-CMP-004 Draft agent writes nothing until Approve and only what Approve applies; the Quick tool saves through the same validator', async () => {
	const fake = fakeAfe();
	await seed(fake, { groups: [{ id: 'g1', name: 'Work' }], notes: [note('keep', { title: 'Keep me' }), note('drop', { title: 'Drop me', updatedAt: SECOND }), note('grouped', { title: 'Grouped', groupId: 'g1' })] });
	const u = user();
	render(NotesPage, { afe: fake.afe });
	await waitFor(() => expect(titles()).toHaveLength(3));
	const writes = () => fake.data.writes.length;
	const before = writes();

	// One button, three kinds; opening it, and a proposal nobody approves, write nothing.
	expect(screen.getAllByRole('button', { name: 'Draft agent' })).toHaveLength(1);
	await u.click(button('Draft agent'));
	expect(fake.drafts).toHaveLength(1);
	const [{ targets, focus }] = fake.drafts;
	expect(targets.map((t) => t.kind)).toEqual(['note', 'group', 'tag']);
	expect(focus).toBe('note');
	for (const target of targets) {
		expect(target.schema).toMatchObject({ type: 'object', additionalProperties: false });
		expect(target.items.every((i) => !i.readOnly)).toBe(true);
	}
	expect(targets[0].items.map((i) => i.name).sort()).toEqual(['drop', 'grouped', 'keep']);
	expect(writes()).toBe(before);

	// Approve applies the ticked rows: a create, an update and a delete. The removal that stayed unticked is never called.
	const [notes, groups] = targets;
	await notes.save('plan', { title: 'Plan', body: 'ship it', group: 'Work', tags: ['Urgent'] }, 'create');
	await notes.save('keep', { tags: ['done'] }, 'update');
	await notes.remove('drop');
	await waitFor(() => expect(titles().sort()).toEqual(['Grouped', 'Keep me', 'Plan']));
	// The removal went to the trash: the row stays, trashed.
	expect(fake.data.keys('notes')).toEqual(['drop', 'grouped', 'keep', 'plan']);
	expect((await fake.data.get('notes', 'drop'))!.value).toMatchObject({ trashedAt: expect.any(String) });
	const plan = (await fake.data.get('notes', 'plan'))!.value as { groupId: string; tags: string[] };
	expect(plan).toMatchObject({ groupId: 'g1', tags: ['urgent'] });
	expect(((await fake.data.get('notes', 'keep'))!.value as { tags: string[] }).tags).toEqual(['done']);
	// A group removed through Draft agent keeps its notes.
	await groups.remove('g1');
	await waitFor(() => expect(fake.data.keys('groups')).toEqual([]));
	// The removal went to the trash: the row stays, trashed.
	expect(fake.data.keys('notes')).toEqual(['drop', 'grouped', 'keep', 'plan']);
	expect((await fake.data.get('notes', 'drop'))!.value).toMatchObject({ trashedAt: expect.any(String) });
	// A change that breaks the rules is refused and writes nothing.
	const count = writes();
	await expect(notes.save('bad', { title: 'x'.repeat(201) }, 'create')).rejects.toThrow('The title is too long.');
	expect(writes()).toBe(count);
});

test('the New note Quick tool refuses what the page refuses and saves through the active store', async () => {
	const fake = fakeAfe();
	const u = user();
	render(NotesNew, { afe: fake.afe });
	await u.click(button('New note'));
	const form = dialog('New note');
	await u.type(within(form).getByRole('textbox', { name: 'Title' }), 'x'.repeat(201));
	await u.click(within(form).getByRole('button', { name: 'Save' }));
	expect(await within(form).findByText('The title is too long.')).toBeTruthy();
	expect(fake.data.keys('notes')).toEqual([]);

	await u.clear(within(form).getByRole('textbox', { name: 'Title' }));
	await u.type(within(form).getByRole('textbox', { name: 'Title' }), 'Call the dentist');
	await u.type(within(form).getByRole('textbox', { name: 'New tag' }), 'Health{Enter}');
	await u.click(within(form).getByRole('button', { name: 'Save' }));
	await waitFor(() => expect(fake.toasts).toContain('Note saved'));
	const [key] = fake.data.keys('notes');
	expect((await fake.data.get('notes', key))!.value).toMatchObject({ title: 'Call the dentist', tags: ['health'] });
});
