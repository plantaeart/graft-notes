// Edits of the whole library, pure: each takes a `Snapshot` and gives the next one with the `Change`s a store must apply.
// Every rule of S-NOTES-001 that is about data (ids, groups, tags) lives here, once, for the module and the agent.
import type { Change } from './store.ts';
import { ID_PATTERN, NOTE_LIMITS, normalizeTag, saveNote, uniqueTags, type Group, type Note, type Result, type Snapshot } from './note.ts';

export type Edit = { snapshot: Snapshot; changes: Change[] };

export const GroupDelete = { Ungroup: 'ungroup', DeleteNotes: 'delete-notes', Cancel: 'cancel' } as const;
export type GroupDelete = (typeof GroupDelete)[keyof typeof GroupDelete];

export const LibraryError = { Blank: 'blank', Exists: 'exists', Missing: 'missing', TooLong: 'tooLong', BadId: 'badId' } as const;
export type LibraryError = (typeof LibraryError)[keyof typeof LibraryError];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Fixes what a store can hold that the rules forbid: a note naming a group that is gone, a tag no list knows. */
export function normalizeSnapshot(snap: Snapshot): Snapshot {
	const known = new Set(snap.groups.map((g) => g.id));
	const notes = snap.notes.map((n) => (n.groupId && !known.has(n.groupId) ? { ...n, groupId: null } : n));
	const tags = [...new Set([...snap.tags.map(normalizeTag), ...notes.flatMap((n) => n.tags)].filter(Boolean))].sort();
	return { notes, groups: snap.groups, tags };
}

/** Adds or replaces a note (one note per id); the tags it uses are added to the tag list. */
export function upsertNote(snap: Snapshot, note: Note): Edit {
	const clean: Note = { ...note, tags: uniqueTags(note.tags), groupId: note.groupId && snap.groups.some((g) => g.id === note.groupId) ? note.groupId : null };
	const known = new Set(snap.tags);
	const fresh = clean.tags.filter((t) => !known.has(t));
	const exists = snap.notes.some((n) => n.id === clean.id);
	return {
		snapshot: {
			...snap,
			notes: exists ? snap.notes.map((n) => (n.id === clean.id ? clean : n)) : [...snap.notes, clean],
			tags: [...snap.tags, ...fresh].sort()
		},
		changes: [...fresh.map((name): Change => ({ op: 'put-tag', name })), { op: 'put-note', note: clean }]
	};
}

/** Moves a note to the trash of its place: a change the user can undo (S-NOTES-002 R7). */
export function trashNote(snap: Snapshot, id: string, now: string): Edit {
	const note = snap.notes.find((n) => n.id === id);
	if (!note || note.trashedAt) return { snapshot: snap, changes: [] };
	const next = { ...note, trashedAt: now };
	return { snapshot: { ...snap, notes: snap.notes.map((n) => (n.id === id ? next : n)) }, changes: [{ op: 'put-note', note: next }] };
}

export function restoreNote(snap: Snapshot, id: string): Edit {
	const note = snap.notes.find((n) => n.id === id);
	if (!note?.trashedAt) return { snapshot: snap, changes: [] };
	const next = { ...note, trashedAt: null };
	return { snapshot: { ...snap, notes: snap.notes.map((n) => (n.id === id ? next : n)) }, changes: [{ op: 'put-note', note: next }] };
}

/** Removes notes for good, the row and the file: the one step that asks first (S-NOTES-002 R7). */
export function removeNote(snap: Snapshot, id: string): Edit {
	if (!snap.notes.some((n) => n.id === id)) return { snapshot: snap, changes: [] };
	return { snapshot: { ...snap, notes: snap.notes.filter((n) => n.id !== id) }, changes: [{ op: 'delete-note', id }] };
}

/** A copy of a note with a new id, saved at once; the title gets `suffix`. */
export function duplicateNote(snap: Snapshot, id: string, ctx: { now: string; newId: () => string; suffix: string }): Result<Edit & { note: Note }> {
	const source = snap.notes.find((n) => n.id === id);
	if (!source) return { ok: false, errors: [LibraryError.Missing] };
	const copy = saveNote(undefined, { ...source, title: `${source.title}${ctx.suffix}` }, { ...ctx, place: source.place });
	if (!copy.ok) return copy;
	return { ok: true, value: { ...upsertNote(snap, copy.value), note: copy.value } };
}

/** Why a group name is refused: blank, over the limit, or the name of another group whatever the case; `null` when it is fine. */
export function groupNameError(groups: readonly Group[], name: string, ignoreId?: string): LibraryError | null {
	const trimmed = name.trim();
	if (!trimmed) return LibraryError.Blank;
	if (Array.from(trimmed).length > NOTE_LIMITS.GROUP_NAME_MAX) return LibraryError.TooLong;
	if (groups.some((g) => g.id !== ignoreId && same(g.name, trimmed))) return LibraryError.Exists;
	return null;
}

function checkName(snap: Snapshot, name: string, ignore?: string): Result<string> {
	const error = groupNameError(snap.groups, name, ignore);
	return error ? { ok: false, errors: [error] } : { ok: true, value: name.trim() };
}

export function createGroup(snap: Snapshot, name: string, newId: () => string): Result<Edit & { group: Group }> {
	const checked = checkName(snap, name);
	if (!checked.ok) return checked;
	const group: Group = { id: newId(), name: checked.value };
	if (!ID_PATTERN.test(group.id)) return { ok: false, errors: [LibraryError.BadId] };
	return { ok: true, value: { snapshot: { ...snap, groups: [...snap.groups, group] }, changes: [{ op: 'put-group', group }], group } };
}

/** Renames a group; the notes in it are written again so a store that names the group in each note (a file) follows. */
export function renameGroup(snap: Snapshot, id: string, name: string): Result<Edit> {
	const current = snap.groups.find((g) => g.id === id);
	if (!current) return { ok: false, errors: [LibraryError.Missing] };
	const checked = checkName(snap, name, id);
	if (!checked.ok) return checked;
	const group = { id, name: checked.value };
	const members = snap.notes.filter((n) => n.groupId === id);
	return {
		ok: true,
		value: {
			snapshot: { ...snap, groups: snap.groups.map((g) => (g.id === id ? group : g)) },
			changes: [{ op: 'put-group', group }, ...members.map((note): Change => ({ op: 'put-note', note }))]
		}
	};
}

/** Deletes a group. Its notes go to Ungrouped or to the trash with it, as chosen; `Cancel` changes nothing (R4). */
export function deleteGroup(snap: Snapshot, id: string, action: GroupDelete, now = new Date().toISOString()): Edit {
	if (action === GroupDelete.Cancel || !snap.groups.some((g) => g.id === id)) return { snapshot: snap, changes: [] };
	const members = snap.notes.filter((n) => n.groupId === id);
	const dropped = action === GroupDelete.DeleteNotes;
	const moved = members.map((n) => ({ ...n, groupId: null, trashedAt: dropped ? (n.trashedAt ?? now) : n.trashedAt }));
	const byId = new Map(moved.map((n) => [n.id, n]));
	return {
		snapshot: { ...snap, groups: snap.groups.filter((g) => g.id !== id), notes: snap.notes.map((n) => byId.get(n.id) ?? n) },
		changes: [...moved.map((note): Change => ({ op: 'put-note', note })), { op: 'delete-group', id }]
	};
}

/** Adds a tag to the list without a note. */
export function addTag(snap: Snapshot, raw: string): Result<Edit & { tag: string }> {
	const name = normalizeTag(raw);
	if (!name) return { ok: false, errors: [LibraryError.Blank] };
	if (Array.from(name).length > NOTE_LIMITS.TAG_MAX) return { ok: false, errors: [LibraryError.TooLong] };
	if (snap.tags.includes(name)) return { ok: false, errors: [LibraryError.Exists] };
	return { ok: true, value: { snapshot: { ...snap, tags: [...snap.tags, name].sort() }, changes: [{ op: 'put-tag', name }], tag: name } };
}

/** Replaces tag `from` by `into` on every note, without duplicates, whatever the case. Renaming is a merge into a name nobody uses. */
export function mergeTag(snap: Snapshot, from: string, into: string): Edit {
	const source = normalizeTag(from);
	const target = normalizeTag(into);
	if (!source || !target || source === target) return { snapshot: snap, changes: [] };
	const changed: Note[] = [];
	const notes = snap.notes.map((n) => {
		if (!n.tags.some((t) => normalizeTag(t) === source)) return n;
		const next = { ...n, tags: uniqueTags(n.tags.map((t) => (normalizeTag(t) === source ? target : t))) };
		changed.push(next);
		return next;
	});
	const tags = [...new Set([...snap.tags.filter((t) => t !== source), target])].sort();
	return {
		snapshot: { ...snap, notes, tags },
		changes: [{ op: 'put-tag', name: target }, ...changed.map((note): Change => ({ op: 'put-note', note })), { op: 'delete-tag', name: source }]
	};
}

/** Removes a tag from every note and from the list. */
export function deleteTag(snap: Snapshot, raw: string): Edit {
	const name = normalizeTag(raw);
	const changed: Note[] = [];
	const notes = snap.notes.map((n) => {
		if (!n.tags.includes(name)) return n;
		const next = { ...n, tags: n.tags.filter((t) => t !== name) };
		changed.push(next);
		return next;
	});
	return {
		snapshot: { ...snap, notes, tags: snap.tags.filter((t) => t !== name) },
		changes: [...changed.map((note): Change => ({ op: 'put-note', note })), { op: 'delete-tag', name }]
	};
}
