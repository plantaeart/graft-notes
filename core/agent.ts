// What the agent's skills do, with the module's own rules: the same active store, the same note model, and blocks that
// carry counts or titles, never bodies unless asked (S-NOTES-003 R1, R3).
import { createGroup, upsertNote } from './library.ts';
import { PRIVATE_PLACE, newId, saveNote, type Note, type Result } from './note.ts';
import { Places, type PlacesOptions } from './places.ts';
import { placesOf, readPlace, resolvePlace, type Place, type Root } from './settings.ts';
import { applyAll, type Data, type Files, type NotesStore } from './store.ts';

export type Env = { data: Data; roots: readonly Root[]; filesOf: (rootId: string) => Files; privateLabel: string } & PlacesOptions;

/** The places the user may use, the one the page shows (the chosen one, or the private place when its folder is no longer granted) and the store. */
export async function openPlaces(env: Env): Promise<{ store: Places; places: Place[]; place: string; fellBack: boolean }> {
	const places = placesOf(env.roots, env.privateLabel);
	const { place, fellBack } = resolvePlace(await readPlace(env.data), places);
	return { store: new Places(env.data, env.filesOf, env), places, place, fellBack };
}

export type Ctx = { now: string; newId: () => string; newGroupId?: () => string; place?: string };

const live = (notes: readonly Note[], place?: string) => notes.filter((n) => !n.trashedAt && (place === undefined || n.place === place));

/** The notes that are not in the trash, of one place or of all. */
export async function listNotes(store: NotesStore, place?: string): Promise<Note[]> {
	return live((await store.load()).snapshot.notes, place);
}

/** Creates a note in `ctx.place` (the private place by default); `group` is a group name, made when it does not exist yet. */
export async function addNote(
	store: NotesStore,
	input: { title: string; body: string; group?: string; tags: readonly string[] },
	ctx: Ctx
): Promise<Result<Note>> {
	let { snapshot } = await store.load();
	let groupId: string | null = null;
	if (input.group?.trim()) {
		const existing = snapshot.groups.find((g) => g.name.toLowerCase() === input.group!.trim().toLowerCase());
		if (existing) groupId = existing.id;
		else {
			const made = createGroup(snapshot, input.group, ctx.newGroupId ?? (() => newId('g')));
			if (!made.ok) return made;
			await applyAll(store, made.value.changes);
			({ snapshot } = made.value);
			groupId = made.value.group.id;
		}
	}
	const saved = saveNote(undefined, { title: input.title, body: input.body, groupId, tags: input.tags }, { ...ctx, place: ctx.place ?? PRIVATE_PLACE });
	if (!saved.ok) return saved;
	await applyAll(store, upsertNote(snapshot, saved.value).changes);
	return saved;
}

export type BlockLabels = { title: string; group: string; tag: string; notes: string; ungrouped: string; updated: string; noteTitle: string };

export const BLOCK_ROWS_MAX = 100;

/** An AFE block as the agent writes it in a reply: ```afe:afe/<module> + JSON. */
const fence = (module: 'table' | 'chart', data: unknown) => `\`\`\`afe:afe/${module}\n${JSON.stringify(data)}\n\`\`\``;

function counts(entries: { name: string; count: number }[], opts: { chart: boolean; title: string; key: string; label: string; notes: string }): string {
	const rows = entries.slice(0, BLOCK_ROWS_MAX);
	if (opts.chart)
		return fence('chart', { type: 'bar', title: opts.title, series: [{ name: opts.notes, values: rows.map((r) => ({ label: r.name, value: r.count })) }] });
	return fence('table', {
		title: opts.title,
		columns: [{ key: opts.key, label: opts.label }, { key: 'notes', label: opts.notes, align: 'right' }],
		rows: rows.map((r) => ({ [opts.key]: r.name, notes: r.count }))
	});
}

type CountOptions = { chart: boolean; place?: string; labels: Pick<BlockLabels, 'title' | 'group' | 'notes' | 'ungrouped'> };

/** Notes per group, Ungrouped last when it has notes. */
export async function groupCountsBlock(store: NotesStore, opts: CountOptions): Promise<string> {
	const { snapshot } = await store.load();
	const notes = live(snapshot.notes, opts.place);
	const entries = snapshot.groups.map((g) => ({ name: g.name, count: notes.filter((n) => n.groupId === g.id).length }));
	const loose = notes.filter((n) => n.groupId === null).length;
	if (loose) entries.push({ name: opts.labels.ungrouped, count: loose });
	return counts(entries, { chart: opts.chart, title: opts.labels.title, key: 'group', label: opts.labels.group, notes: opts.labels.notes });
}

/** Notes per tag, most used first. */
export async function tagCountsBlock(store: NotesStore, opts: { chart: boolean; place?: string; labels: Pick<BlockLabels, 'title' | 'tag' | 'notes'> }): Promise<string> {
	const { snapshot } = await store.load();
	const notes = live(snapshot.notes, opts.place);
	const entries = snapshot.tags.map((t) => ({ name: t, count: notes.filter((n) => n.tags.includes(t)).length })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
	return counts(entries, { chart: opts.chart, title: opts.labels.title, key: 'tag', label: opts.labels.tag, notes: opts.labels.notes });
}

/** The most recently updated notes: title and time only. */
export async function recentBlock(store: NotesStore, opts: { limit: number; place?: string; labels: Pick<BlockLabels, 'title' | 'noteTitle' | 'updated'> }): Promise<string> {
	const { snapshot } = await store.load();
	const recent = live(snapshot.notes, opts.place).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id)).slice(0, Math.min(opts.limit, BLOCK_ROWS_MAX));
	return fence('table', {
		title: opts.labels.title,
		columns: [{ key: 'title', label: opts.labels.noteTitle }, { key: 'updated', label: opts.labels.updated }],
		rows: recent.map((n) => ({ title: n.title, updated: n.updatedAt }))
	});
}
