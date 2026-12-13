// The database store: notes in collection `notes`, groups in `groups`, tags in `tags` of the Graft's own data (S-NOTES-002 R2).
import { normalizeSnapshot } from './library.ts';
import { parseNote, type Note } from './note.ts';
import { applyRegistry, loadRegistry } from './registry.ts';
import { COLLECTION, StoreKind, listAll, type Change, type Data, type Loaded, type NotesStore, type Problem } from './store.ts';

export class DatabaseStore implements NotesStore {
	readonly kind = StoreKind.Database;
	private readonly data: Data;
	constructor(data: Data) {
		this.data = data;
	}

	async load(): Promise<Loaded> {
		const registry = await loadRegistry(this.data);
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
		if (await applyRegistry(this.data, change)) return;
		if (change.op === 'put-note') {
			const parsed = parseNote(change.note);
			if (!parsed.ok) throw new Error(`invalid note: ${parsed.errors.join(', ')}`);
			await this.data.put(COLLECTION.Notes, parsed.value.id, parsed.value);
		} else if (change.op === 'delete-note') await this.data.delete(COLLECTION.Notes, change.id);
	}
}
