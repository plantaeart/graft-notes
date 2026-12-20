// What the Notes page hands to Draft agent (S-NOTES-003 R2, R4): three kinds, each with a JSON Schema for one change, and
// `save`/`remove` that run only after the user's Approve. Nothing here writes until one of them is called (I1).
import { GroupDelete, addTag, createGroup, deleteGroup, deleteTag, mergeTag, renameGroup, trashNote, upsertNote, type Edit } from './library.ts';
import { ID_PATTERN, NOTE_LIMITS, PRIVATE_PLACE, normalizeTag, saveNote, type Note, type Snapshot } from './note.ts';

export const DraftKind = { Note: 'note', Group: 'group', Tag: 'tag' } as const;
export type DraftKind = (typeof DraftKind)[keyof typeof DraftKind];

export const noteSchema = {
	type: 'object',
	properties: {
		title: { type: 'string', maxLength: NOTE_LIMITS.TITLE_MAX, description: 'Blank: the first line of the body is used.' },
		body: { type: 'string', description: 'Markdown.' },
		group: { type: ['string', 'null'], description: 'Name of the group; null is Ungrouped. A new name makes the group.' },
		tags: { type: 'array', items: { type: 'string', maxLength: NOTE_LIMITS.TAG_MAX }, maxItems: NOTE_LIMITS.TAGS_MAX, uniqueItems: true }
	},
	additionalProperties: false
} as const;
export const groupSchema = {
	type: 'object',
	properties: { name: { type: 'string', minLength: 1, maxLength: NOTE_LIMITS.GROUP_NAME_MAX } },
	required: ['name'],
	additionalProperties: false
} as const;
export const tagSchema = {
	type: 'object',
	properties: { name: { type: 'string', minLength: 1, maxLength: NOTE_LIMITS.TAG_MAX, description: 'Lower case; a new name renames the tag.' } },
	required: ['name'],
	additionalProperties: false
} as const;

/** What AFE's `DraftTarget` is, without importing AFE. */
export type DraftTargetShape = {
	kind: string;
	label: string;
	description: string;
	schema: Record<string, unknown>;
	items: { name: string; value: unknown; readOnly?: boolean }[];
	save: (name: string, value: unknown, op: string) => Promise<void>;
	remove: (name: string) => Promise<void>;
};

export type DraftArgs = {
	/** The library as it is now (read at each save, so one approval sees what the one before wrote). */
	snapshot: () => Snapshot;
	/** The place the page shows: the notes offered and created are its own (S-NOTES-002 R1). Default: the private place. */
	place?: string;
	/** Writes the edit to the active store and shows it. */
	commit: (edit: Edit) => Promise<void>;
	clock: () => { now: string; newGroupId: () => string };
	labels: Record<DraftKind, { label: string; description: string }>;
	/** The user-language text of a refusal. */
	explain: (code: string, detail?: string) => string;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function only(value: unknown, keys: readonly string[], explain: DraftArgs['explain']): Record<string, unknown> {
	if (!isObject(value)) throw new Error(explain('notAnObject'));
	const extra = Object.keys(value).find((k) => !keys.includes(k));
	if (extra) throw new Error(explain('unknownField', extra));
	return value;
}

const NAMES_MAX = 100;

/** The names a proposal should reuse, most used first (then A to Z), at most `NAMES_MAX`, as a sentence for the agent (S-NOTES-003 R6). */
function reuseHint(what: 'groups' | 'tags', names: readonly string[], use: (name: string) => number): string {
	const top = [...names].sort((a, b) => use(b) - use(a) || a.localeCompare(b)).slice(0, NAMES_MAX);
	return top.length ? ` Existing ${what} (reuse them first): ${top.join(', ')}.` : '';
}

export function draftTargets(args: DraftArgs): DraftTargetShape[] {
	const { snapshot, commit, explain } = args;
	const groupName = (snap: Snapshot, id: string | null) => (id ? (snap.groups.find((g) => g.id === id)?.name ?? null) : null);
	const run = async (result: { ok: true; value: Edit } | { ok: false; errors: string[] }) => {
		if (!result.ok) throw new Error(explain(result.errors[0]));
		await commit(result.value);
	};

	async function saveNoteItem(name: string, raw: unknown) {
		const value = only(raw, ['title', 'body', 'group', 'tags'], explain);
		if (!ID_PATTERN.test(name)) throw new Error(explain('badId', name));
		if (value.title !== undefined && typeof value.title !== 'string') throw new Error(explain('badField', 'title'));
		if (value.body !== undefined && typeof value.body !== 'string') throw new Error(explain('badField', 'body'));
		if (value.group !== undefined && value.group !== null && typeof value.group !== 'string') throw new Error(explain('badField', 'group'));
		if (value.tags !== undefined && (!Array.isArray(value.tags) || value.tags.some((t) => typeof t !== 'string'))) throw new Error(explain('badField', 'tags'));
		const { now, newGroupId } = args.clock();
		let snap = snapshot();
		const existing: Note | undefined = snap.notes.find((n) => n.id === name);
		let groupId = existing?.groupId ?? null;
		if (value.group === null) groupId = null;
		else if (typeof value.group === 'string') {
			const wanted = value.group.trim().toLowerCase();
			const found = snap.groups.find((g) => g.name.toLowerCase() === wanted);
			if (found) groupId = found.id;
			else {
				const made = createGroup(snap, value.group, newGroupId);
				if (!made.ok) throw new Error(explain(made.errors[0]));
				await commit(made.value);
				snap = made.value.snapshot;
				groupId = made.value.group.id;
			}
		}
		const saved = saveNote(
			existing,
			{
				title: (value.title as string | undefined) ?? existing?.title ?? '',
				body: (value.body as string | undefined) ?? existing?.body ?? '',
				groupId,
				tags: (value.tags as string[] | undefined) ?? existing?.tags ?? []
			},
			{ now, newId: () => name, place: args.place ?? PRIVATE_PLACE }
		);
		if (!saved.ok) throw new Error(explain(saved.errors[0]));
		await commit(upsertNote(snap, saved.value));
	}

	async function saveGroupItem(name: string, raw: unknown) {
		const value = only(raw, ['name'], explain);
		if (typeof value.name !== 'string') throw new Error(explain('badField', 'name'));
		const snap = snapshot();
		const existing = snap.groups.find((g) => g.id === name);
		if (existing) {
			return run(renameGroup(snap, name, value.name));
		}
		if (!ID_PATTERN.test(name)) throw new Error(explain('badId', name));
		await run(createGroup(snap, value.name, () => name));
	}

	async function saveTagItem(name: string, raw: unknown) {
		const value = only(raw, ['name'], explain);
		if (typeof value.name !== 'string') throw new Error(explain('badField', 'name'));
		const snap = snapshot();
		const from = normalizeTag(name);
		if (snap.tags.includes(from)) return commit(mergeTag(snap, from, value.name));
		await run(addTag(snap, value.name));
	}

	const live = snapshot().notes.filter((n) => !n.trashedAt);
	const groupsHint = reuseHint('groups', snapshot().groups.map((g) => g.name), (name) => live.filter((n) => groupName(snapshot(), n.groupId) === name).length);
	const tagsHint = reuseHint('tags', snapshot().tags, (tag) => live.filter((n) => n.tags.includes(tag)).length);
	return [
		{
			kind: DraftKind.Note,
			...args.labels.note,
			description: `${args.labels.note.description}${groupsHint}${tagsHint}`,
			schema: noteSchema,
			items: snapshot()
				.notes.filter((n) => n.place === (args.place ?? PRIVATE_PLACE) && !n.trashedAt)
				.map((n) => ({ name: n.id, value: { title: n.title, body: n.body, group: groupName(snapshot(), n.groupId), tags: n.tags } })),
			save: (name, value) => saveNoteItem(name, value),
			// A removal goes to the trash: the user can restore it.
			remove: (name) => commit(trashNote(snapshot(), name, args.clock().now))
		},
		{
			kind: DraftKind.Group,
			...args.labels.group,
			description: `${args.labels.group.description}${groupsHint}`,
			schema: groupSchema,
			items: snapshot().groups.map((g) => ({ name: g.id, value: { name: g.name } })),
			save: (name, value) => saveGroupItem(name, value),
			// Notes of a removed group go to Ungrouped: a proposal never deletes notes through their group.
			remove: (name) => commit(deleteGroup(snapshot(), name, GroupDelete.Ungroup))
		},
		{
			kind: DraftKind.Tag,
			...args.labels.tag,
			description: `${args.labels.tag.description}${tagsHint}`,
			schema: tagSchema,
			items: snapshot().tags.map((t) => ({ name: t, value: { name: t } })),
			save: (name, value) => saveTagItem(name, value),
			remove: (name) => commit(deleteTag(snapshot(), name))
		}
	];
}
