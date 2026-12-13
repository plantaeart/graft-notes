// The files store: one UTF-8 Markdown file per note in one granted folder (S-NOTES-002 R3, R4, R7). A note is found by the
// `id` in its front matter wherever the user put the file inside the folder; a group is the name in the file.
import { fileNameOf } from './filenames.ts';
import { parseNoteFile, serializeNote } from './frontmatter.ts';
import { normalizeSnapshot } from './library.ts';
import { groupIdOf, parseNote, type Group, type Note } from './note.ts';
import { applyRegistry, loadRegistry } from './registry.ts';
import { StoreKind, type Change, type Files, type Data, type Loaded, type NotesStore, type Problem } from './store.ts';

const MAX_DEPTH = 8;
const READ_AT_ONCE = 8;

export class FilesStore implements NotesStore {
	readonly kind = StoreKind.Files;
	private loaded = false;
	/** Where each note lives now, the files that are not notes (never written over) and every name in use. */
	private paths = new Map<string, string>();
	private bad = new Set<string>();
	private used = new Set<string>();
	private groups = new Map<string, Group>();

	private readonly files: Files;
	/** The Graft's own data: groups and tags with no note are kept there. */
	private readonly data: Data;
	constructor(files: Files, data: Data) {
		this.files = files;
		this.data = data;
	}

	private async walk(dir: string, depth: number, out: string[], problems: Problem[]): Promise<void> {
		let entries;
		try {
			entries = await this.files.list(dir);
		} catch (err) {
			problems.push({ path: dir || '.', reason: 'unreadable', detail: String(err instanceof Error ? err.message : err) });
			return;
		}
		for (const e of entries) {
			const path = dir ? `${dir}/${e.name}` : e.name;
			if (e.kind === 'folder') {
				if (depth < MAX_DEPTH) await this.walk(path, depth + 1, out, problems);
			} else if (e.name.toLowerCase().endsWith('.md')) out.push(path);
		}
	}

	async load(): Promise<Loaded> {
		const registry = await loadRegistry(this.data);
		const problems: Problem[] = registry.problems;
		const found: string[] = [];
		await this.walk('', 0, found, problems);
		found.sort();

		this.paths = new Map();
		this.bad = new Set();
		this.used = new Set();
		const byName = new Map(registry.groups.map((g) => [g.name.toLowerCase(), g]));
		const groups = new Map(registry.groups.map((g) => [g.id, g]));
		const notes: Note[] = [];

		for (let i = 0; i < found.length; i += READ_AT_ONCE) {
			const batch = found.slice(i, i + READ_AT_ONCE);
			const texts = await Promise.all(batch.map((p) => this.files.read(p).catch((err: unknown) => err)));
			batch.forEach((path, j) => {
				const text = texts[j];
				if (typeof text !== 'string') {
					problems.push({ path, reason: 'unreadable', detail: String(text instanceof Error ? text.message : text) });
					this.bad.add(path);
					this.used.add(path);
					return;
				}
				// An empty file is a deleted note (the granted-folder interface cannot remove a file).
				if (!text.trim()) return;
				this.used.add(path);
				const parsed = parseNoteFile(text);
				if (!parsed.ok) {
					this.bad.add(path);
					problems.push({ path, reason: parsed.errors[0] === 'frontmatter' ? 'frontmatter' : parsed.errors[0] === 'id' ? 'id' : 'invalid', detail: parsed.errors.join(', ') });
					return;
				}
				const { note, group } = parsed.value;
				if (this.paths.has(note.id)) {
					this.bad.add(path);
					problems.push({ path, reason: 'duplicate', detail: note.id });
					return;
				}
				let known = group ? byName.get(group.toLowerCase()) : undefined;
				if (group && !known) {
					known = { id: groupIdOf(group), name: group };
					byName.set(group.toLowerCase(), known);
					groups.set(known.id, known);
				}
				this.paths.set(note.id, path);
				const checked = parseNote({ ...note, groupId: known?.id ?? null });
				if (checked.ok) notes.push(checked.value);
				else {
					this.paths.delete(note.id);
					this.bad.add(path);
					problems.push({ path, reason: 'invalid', detail: checked.errors.join(', ') });
				}
			});
		}
		this.groups = groups;
		this.loaded = true;
		return { snapshot: normalizeSnapshot({ notes, groups: [...groups.values()], tags: registry.tags }), problems };
	}

	private freePath(note: Note): string {
		const name = fileNameOf(note);
		let path = name;
		for (let n = 2; this.used.has(path); n++) path = name.replace(/\.md$/, `-${n}.md`);
		return path;
	}

	async apply(change: Change): Promise<void> {
		if (!this.loaded) await this.load();
		if (change.op === 'put-group') this.groups.set(change.group.id, change.group);
		if (change.op === 'delete-group') this.groups.delete(change.id);
		if (await applyRegistry(this.data, change)) return;
		if (change.op === 'put-note') {
			const parsed = parseNote(change.note);
			if (!parsed.ok) throw new Error(`invalid note: ${parsed.errors.join(', ')}`);
			const note = parsed.value;
			const path = this.paths.get(note.id) ?? this.freePath(note);
			// A new note never takes the name of a file that is already there, a corrupt one included (R7): `freePath`.
			await this.files.write(path, serializeNote(note, note.groupId ? (this.groups.get(note.groupId)?.name ?? null) : null));
			this.paths.set(note.id, path);
			this.used.add(path);
		} else if (change.op === 'delete-note') {
			const path = this.paths.get(change.id);
			if (!path) return;
			await this.files.remove(path);
			this.paths.delete(change.id);
			this.used.delete(path);
		}
	}
}
