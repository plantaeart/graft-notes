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
	for (const name of library.tags ?? []) await store.apply({ op: 'put-tag', name });
	for (const n of library.notes) {
		const edit = upsertNote(snap, n);
		for (const change of edit.changes) await store.apply(change);
		snap = edit.snapshot;
	}
}

/** The Notes column: the filter bar and the list, one foldable row per group. */
export const noteList = () => within(screen.getByRole('region', { name: 'Note list' }));
export const titles = () => noteList().queryAllByRole('listitem').map((li) => li.querySelector('strong')?.textContent);
/** The titles of the group rows, as they read: `Work (2)`. */
export const groupRows = () =>
	screen.queryAllByRole('region').map((r) => r.getAttribute('aria-label') ?? '').filter((name) => /\(\d+\)$/.test(name));
export const button = (name: string | RegExp) => screen.getByRole('button', { name });
export const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
export const select = (name: string) => screen.getByRole('combobox', { name }) as HTMLSelectElement;
export const dialog = (name: string) => screen.getByRole('dialog', { name });
