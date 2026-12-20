// The notes of every place behind one store (S-NOTES-002). The database holds every note; the private place also keeps a
// Markdown copy of each (never read back), and a granted folder is read as files, which win over the rows (D2).
import { FolderKind, FolderNotes } from './folder.ts';
import { normalizeSnapshot } from './library.ts';
import { PRIVATE_PLACE, groupIdOf, needsMirror, newId, parseNote, type Group, type Note } from './note.ts';
import { applyRegistry, loadRegistry } from './registry.ts';
import { COLLECTION, listAll, type Change, type Data, type Files, type Loaded, type NotesStore, type Problem } from './store.ts';

export type PlacesOptions = {
	now?: () => string;
	/** Called with the cause when a Markdown copy could not be written: the save itself still went through (R3). */
	warn?: (cause: string) => void;
};
export type Sync = { problems: Problem[]; /** The cause when the folder cannot be read: nothing was changed (R6). */ unreadable?: string };
export type CatchUp = { written: number; failed: number };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class Places implements NotesStore {
	private readonly data: Data;
	private readonly filesOf: (place: string) => Files;
	private readonly now: () => string;
	private readonly warn: (cause: string) => void;
	private readonly folders = new Map<string, FolderNotes>();
	private groups: Map<string, Group> | null = null;

	constructor(data: Data, filesOf: (place: string) => Files, options: PlacesOptions = {}) {
		this.data = data;
		this.filesOf = filesOf;
		this.now = options.now ?? (() => new Date().toISOString());
		this.warn = options.warn ?? (() => {});
	}

	private folder(place: string): FolderNotes {
		let found = this.folders.get(place);
		if (!found) {
			found = new FolderNotes(this.filesOf(place), place === PRIVATE_PLACE ? FolderKind.Private : FolderKind.Granted);
			this.folders.set(place, found);
		}
		return found;
	}

	private async groupMap(): Promise<Map<string, Group>> {
		if (!this.groups) this.groups = new Map((await loadRegistry(this.data)).groups.map((g) => [g.id, g]));
		return this.groups;
	}

	/** Every note of every place, trashed ones too: the page and the agent filter by `place` and `trashedAt`. */
	async load(): Promise<Loaded> {
		const registry = await loadRegistry(this.data);
		this.groups = new Map(registry.groups.map((g) => [g.id, g]));
		const problems: Problem[] = registry.problems;
		const notes: Note[] = [];
		for (const { key, value } of await listAll(this.data, COLLECTION.Notes)) {
			const parsed = parseNote(value);
			if (parsed.ok && parsed.value.id === key) notes.push(parsed.value);
			else problems.push({ path: `${COLLECTION.Notes}/${key}`, reason: parsed.ok ? 'id' : 'invalid', detail: parsed.ok ? undefined : parsed.errors.join(', ') });
		}
		return { snapshot: normalizeSnapshot({ notes, groups: registry.groups, tags: registry.tags }), problems };
	}

	async apply(change: Change): Promise<void> {
		if (change.op === 'put-group') (await this.groupMap()).set(change.group.id, change.group);
		if (change.op === 'delete-group') (await this.groupMap()).delete(change.id);
		if (await applyRegistry(this.data, change)) return;
		if (change.op === 'put-note') {
			const parsed = parseNote(change.note);
			if (!parsed.ok) throw new Error(`invalid note: ${parsed.errors.join(', ')}`);
			await this.put(parsed.value);
		} else if (change.op === 'delete-note') await this.erase(change.id);
	}

	private async groupNameOf(note: Note): Promise<string | null> {
		return note.groupId ? ((await this.groupMap()).get(note.groupId)?.name ?? null) : null;
	}

	/** Private: the row always lands, its copy is best effort. Granted: the file first, then the row (R3, R5). */
	private async put(note: Note): Promise<void> {
		const group = await this.groupNameOf(note);
		const folder = this.folder(note.place);
		if (note.place !== PRIVATE_PLACE) {
			await folder.write(note, group);
			return this.data.put(COLLECTION.Notes, note.id, { ...note, mirroredAt: null });
		}
		let row = note;
		try {
			await folder.write(note, group);
			row = { ...note, mirroredAt: this.now() };
		} catch (err) {
			this.warn(message(err));
		}
		await this.data.put(COLLECTION.Notes, note.id, row);
	}

	private async erase(id: string): Promise<void> {
		const row = await this.data.get(COLLECTION.Notes, id);
		const parsed = row ? parseNote(row.value) : null;
		const place = parsed?.ok ? parsed.value.place : PRIVATE_PLACE;
		try {
			await this.folder(place).remove(id);
		} catch (err) {
			if (place !== PRIVATE_PLACE) throw err;
			this.warn(message(err));
		}
		await this.data.delete(COLLECTION.Notes, id);
	}

	/** A granted place: the rows of the place are made to match its files, files that are gone included (R5, R6). */
	async syncPlace(place: string): Promise<Sync> {
		const read = await this.folder(place).read();
		if (read.unreadable) return { problems: [], unreadable: read.unreadable };
		const registry = await loadRegistry(this.data);
		const groups = new Map(registry.groups.map((g) => [g.name.toLowerCase(), g]));
		const tags = new Set(registry.tags);
		this.groups = new Map(registry.groups.map((g) => [g.id, g]));
		const rows = new Map<string, Note>();
		for (const { value } of await listAll(this.data, COLLECTION.Notes)) {
			const parsed = parseNote(value);
			if (parsed.ok) rows.set(parsed.value.id, parsed.value);
		}
		const problems = [...read.problems];
		const seen = new Set<string>();
		for (const file of read.found) {
			const there = rows.get(file.note.id);
			if (there && there.place !== place) {
				problems.push({ path: file.path, reason: 'duplicate', detail: file.note.id });
				continue;
			}
			seen.add(file.note.id);
			let groupId: string | null = null;
			if (file.group) {
				let group = groups.get(file.group.toLowerCase());
				if (!group) {
					group = { id: groupIdOf(file.group), name: file.group };
					groups.set(file.group.toLowerCase(), group);
					this.groups.set(group.id, group);
					await this.data.put(COLLECTION.Groups, group.id, group);
				}
				groupId = group.id;
			}
			const next = parseNote({ ...file.note, groupId, place, trashedAt: file.trashed ? (there?.trashedAt ?? file.note.updatedAt) : null, mirroredAt: null });
			if (!next.ok) {
				problems.push({ path: file.path, reason: 'invalid', detail: next.errors.join(', ') });
				continue;
			}
			for (const tag of next.value.tags) {
				if (tags.has(tag)) continue;
				tags.add(tag);
				await applyRegistry(this.data, { op: 'put-tag', name: tag });
			}
			if (JSON.stringify(there) !== JSON.stringify(next.value)) await this.data.put(COLLECTION.Notes, next.value.id, next.value);
		}
		for (const row of rows.values()) if (row.place === place && !seen.has(row.id)) await this.data.delete(COLLECTION.Notes, row.id);
		return { problems };
	}

	/** The private notes whose Markdown copy is missing or older than the note (R4). */
	async missing(): Promise<number> {
		return (await this.load()).snapshot.notes.filter((n) => n.place === PRIVATE_PLACE && needsMirror(n)).length;
	}

	/** Writes the copies that are missing, or every copy with `rebuild` (R4). A failure is counted, never thrown. */
	async catchUp(options: { rebuild?: boolean } = {}): Promise<CatchUp> {
		const { snapshot } = await this.load();
		const folder = this.folder(PRIVATE_PLACE);
		const out: CatchUp = { written: 0, failed: 0 };
		let cause = '';
		for (const note of snapshot.notes) {
			if (note.place !== PRIVATE_PLACE || !(options.rebuild || needsMirror(note))) continue;
			try {
				await folder.write(note, await this.groupNameOf(note));
				await this.data.put(COLLECTION.Notes, note.id, { ...note, mirroredAt: this.now() });
				out.written++;
			} catch (err) {
				out.failed++;
				cause = message(err);
			}
		}
		if (cause) this.warn(cause);
		return out;
	}

	/** A copy with a new id in `dest`; the source is untouched (R8). */
	async copyTo(note: Note, dest: string, id: string = newId('n')): Promise<Note> {
		const copy: Note = { ...note, id, place: dest, trashedAt: null, mirroredAt: null };
		await this.put(copy);
		return copy;
	}

	/** The same note in `dest`; the source is removed only after the destination wrote (R8, I1). */
	async moveTo(note: Note, dest: string): Promise<void> {
		if (note.place === dest) return;
		await this.put({ ...note, place: dest, trashedAt: null, mirroredAt: null });
		try {
			await this.folder(note.place).remove(note.id);
		} catch (err) {
			this.warn(message(err));
		}
	}
}
