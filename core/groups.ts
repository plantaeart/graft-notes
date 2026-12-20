// The list of notes as one row per group (S-NOTES-004 R2) and the name a new group starts with (R6).
import type { Group, Note, Snapshot } from './note.ts';

export type GroupRow = { /** `null` is Ungrouped. */ id: string | null; name: string; notes: Note[] };

/** Groups A to Z that have a note in `notes`, Ungrouped last when it has one; the notes keep the order they came in. */
export function groupRows(snap: Snapshot, notes: readonly Note[], ungrouped: string): GroupRow[] {
	const known = new Set(snap.groups.map((g) => g.id));
	const byGroup = new Map<string | null, Note[]>();
	for (const n of notes) {
		const id = n.groupId && known.has(n.groupId) ? n.groupId : null;
		byGroup.set(id, [...(byGroup.get(id) ?? []), n]);
	}
	const rows = [...snap.groups]
		.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id))
		.filter((g) => byGroup.has(g.id))
		.map((g): GroupRow => ({ id: g.id, name: g.name, notes: byGroup.get(g.id)! }));
	const loose = byGroup.get(null);
	return loose ? [...rows, { id: null, name: ungrouped, notes: loose }] : rows;
}

/** `base`, then `base 2`, `base 3`… the first name no group has (whatever the case). */
export function defaultGroupName(groups: readonly Group[], base: string): string {
	const taken = new Set(groups.map((g) => g.name.trim().toLowerCase()));
	let name = base;
	for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
	return name;
}
