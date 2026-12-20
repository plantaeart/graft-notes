import { screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { Places } from '../../core/places.ts';
import { upsertNote } from '../../core/library.ts';
import { parseNote, type Note, type Snapshot } from '../../core/note.ts';
import type { FakeAfe } from './fake-afe.ts';

export const user = () => userEvent.setup();

export const T0 = '2026-01-01T00:00:00.000Z';

/** A note as a store holds it. */
export function note(id: string, over: Partial<Note> = {}): Note {
	const parsed = parseNote({ id, title: id, body: '', createdAt: T0, updatedAt: T0, groupId: null, tags: [], ...over });
	if (!parsed.ok) throw new Error(parsed.errors.join());
	return parsed.value;
}

/** Puts a library in the database (and its private copies) before the page opens. */
export async function seed(fake: FakeAfe, library: Partial<Snapshot> & { notes: Note[] }) {
	const store = new Places(fake.data, (root) => (root === 'own' ? fake.own : fake.folder));
	let snap: Snapshot = { notes: [], groups: library.groups ?? [], tags: library.tags ?? [] };
	for (const group of snap.groups) await store.apply({ op: 'put-group', group });
	for (const n of library.notes) {
		const edit = upsertNote(snap, n);
		for (const change of edit.changes) await store.apply(change);
		snap = edit.snapshot;
	}
}

export const noteList = () => within(screen.getByRole('list', { name: 'Notes' }));
export const titles = () => noteList().queryAllByRole('listitem').map((li) => li.querySelector('strong')?.textContent);
export const button = (name: string | RegExp) => screen.getByRole('button', { name });
export const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
export const select = (name: string) => screen.getByRole('combobox', { name }) as HTMLSelectElement;
export const dialog = (name: string) => screen.getByRole('dialog', { name });
