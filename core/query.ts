import type { Note, Snapshot } from './note.ts';
import { normalizeTag } from './note.ts';

export const SortKey = { Updated: 'updated', Created: 'created', Title: 'title' } as const;
export type SortKey = (typeof SortKey)[keyof typeof SortKey];

export type Query = {
	query?: string;
	/** A group id; `null` is Ungrouped; omitted is every group. */
	groupId?: string | null;
	tag?: string;
	sort?: SortKey;
};

const cmp = <T extends string | number>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0);

/** The notes to list: filtered by group and tag, matching every word of the search anywhere, sorted (R6). */
export function searchNotes(snap: Snapshot, q: Query): Note[] {
	const groups = new Map(snap.groups.map((g) => [g.id, g.name]));
	const words = (q.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
	const tag = q.tag === undefined ? undefined : normalizeTag(q.tag);
	const found = snap.notes.filter((n) => {
		if (q.groupId !== undefined && n.groupId !== q.groupId) return false;
		if (tag !== undefined && !n.tags.includes(tag)) return false;
		const haystack = [n.title, n.body, n.groupId ? groups.get(n.groupId) ?? '' : '', ...n.tags].join('\n').toLowerCase();
		return words.every((w) => haystack.includes(w));
	});
	const sort = q.sort ?? SortKey.Updated;
	// Titles run A to Z, times newest first; the id breaks ties so the order never wobbles.
	const order = (a: Note, b: Note) =>
		sort === SortKey.Title
			? cmp(a.title.toLowerCase(), b.title.toLowerCase())
			: sort === SortKey.Created
				? cmp(Date.parse(b.createdAt), Date.parse(a.createdAt))
				: cmp(Date.parse(b.updatedAt), Date.parse(a.updatedAt));
	return found.sort((a, b) => order(a, b) || cmp(a.id, b.id));
}
