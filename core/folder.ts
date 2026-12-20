// One folder of notes. The private folder of the Graft holds a Markdown copy of its notes (`notes/`, and `trash/` for
// trashed ones); a granted folder holds the notes themselves, found by the `id` in their front matter wherever the user
// put them (`.trash/` for trashed ones). S-NOTES-002 R3, R5, R7, R9.
import { fileNameOf, safeId } from './filenames.ts';
import { parseNoteFile, serializeNote } from './frontmatter.ts';
import { type Note } from './note.ts';
import type { FileEntry, Files, Problem } from './store.ts';

export const FolderKind = { Private: 'private', Granted: 'granted' } as const;
export type FolderKind = (typeof FolderKind)[keyof typeof FolderKind];

const DIRS = {
	[FolderKind.Private]: { live: 'notes', trash: 'trash' },
	[FolderKind.Granted]: { live: '', trash: '.trash' }
} as const;
const MAX_DEPTH = 4;
const READ_AT_ONCE = 8;
const SKIP = new Set(['.git', 'node_modules']);

type Entry = { path: string; trashed: boolean };
export type Found = { note: Note; group: string | null; trashed: boolean; path: string };
/** `unreadable` is the cause when the folder itself cannot be read: the caller keeps what it has and writes nothing. */
export type FolderRead = { found: Found[]; problems: Problem[]; unreadable?: string };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export class FolderNotes {
	private readonly files: Files;
	private readonly kind: FolderKind;
	/** Where each note is now, and every path in use (a file that is not a note included: never written over). */
	private entries: Entry[] | null = null;
	private ids = new Map<string, Entry>();
	private used = new Set<string>();

	constructor(files: Files, kind: FolderKind) {
		this.files = files;
		this.kind = kind;
	}

	private async walk(dir: string, depth: number, out: string[], problems: Problem[]): Promise<void> {
		let listed: FileEntry[];
		try {
			listed = await this.files.list(dir);
		} catch (err) {
			if (!dir) throw err;
			problems.push({ path: dir, reason: 'unreadable', detail: message(err) });
			return;
		}
		for (const e of listed) {
			const path = join(dir, e.name);
			if (e.kind === 'folder') {
				if (depth < MAX_DEPTH && !SKIP.has(e.name)) await this.walk(path, depth + 1, out, problems);
			} else if (e.name.toLowerCase().endsWith('.md')) out.push(path);
		}
	}

	/** A granted folder: every Markdown file, parsed (R5). A file that is not a usable note is a problem and stays untouched. */
	async read(): Promise<FolderRead> {
		const problems: Problem[] = [];
		const paths: string[] = [];
		try {
			await this.walk('', 0, paths, problems);
		} catch (err) {
			return { found: [], problems: [], unreadable: message(err) };
		}
		paths.sort();
		const found: Found[] = [];
		const ids = new Map<string, Entry>();
		const trashDir = `${DIRS[this.kind].trash}/`;
		for (let i = 0; i < paths.length; i += READ_AT_ONCE) {
			const batch = paths.slice(i, i + READ_AT_ONCE);
			const texts = await Promise.all(batch.map((p) => this.files.read(p).catch((err: unknown) => err)));
			batch.forEach((path, j) => {
				const text = texts[j];
				if (typeof text !== 'string') return void problems.push({ path, reason: 'unreadable', detail: message(text) });
				const parsed = parseNoteFile(text);
				if (!parsed.ok) {
					const code = parsed.errors[0];
					return void problems.push({ path, reason: code === 'frontmatter' ? 'frontmatter' : code === 'id' ? 'id' : 'invalid', detail: parsed.errors.join(', ') });
				}
				const { note, group } = parsed.value;
				if (ids.has(note.id)) return void problems.push({ path, reason: 'duplicate', detail: note.id });
				const trashed = path.startsWith(trashDir);
				ids.set(note.id, { path, trashed });
				found.push({ note, group, trashed, path });
			});
		}
		this.ids = ids;
		this.used = new Set(paths);
		this.entries = [...ids.values()];
		return { found, problems };
	}

	/** The private folder: only the names are needed, to find a note's copy by its id. A folder never written is empty. */
	private async index(): Promise<void> {
		if (this.entries) return;
		if (this.kind === FolderKind.Granted) {
			const read = await this.read();
			if (read.unreadable) throw new Error(read.unreadable);
			return;
		}
		const entries: Entry[] = [];
		for (const [dir, trashed] of [[DIRS.private.live, false], [DIRS.private.trash, true]] as const) {
			let listed: FileEntry[] = [];
			try {
				listed = await this.files.list(dir);
			} catch {
				// not written yet
			}
			for (const e of listed) if (e.kind === 'file') entries.push({ path: join(dir, e.name), trashed });
		}
		this.entries = entries;
		this.used = new Set(entries.map((e) => e.path));
	}

	private find(id: string): Entry | undefined {
		if (this.kind === FolderKind.Granted) return this.ids.get(id);
		const tail = `-${safeId(id)}.md`;
		return this.entries?.find((e) => e.path.endsWith(tail));
	}

	private track(id: string, path: string, trashed: boolean) {
		const old = this.find(id);
		if (old) {
			this.entries = this.entries!.filter((e) => e !== old);
			this.used.delete(old.path);
		}
		const entry = { path, trashed };
		this.entries!.push(entry);
		this.ids.set(id, entry);
		this.used.add(path);
	}

	/** Writes the note's file and, when it moved (trashed, restored, retitled in the private folder), removes the old one. */
	async write(note: Note, groupName: string | null): Promise<void> {
		await this.index();
		const prev = this.find(note.id);
		const dir = DIRS[this.kind][note.trashedAt ? 'trash' : 'live'];
		// A granted file stays where the user put it and keeps its name; the private copy follows the title.
		const keep = this.kind === FolderKind.Granted && prev;
		let target = keep && !note.trashedAt && !prev.trashed ? prev.path : join(dir, keep ? baseName(prev.path) : fileNameOf(note));
		for (let n = 2; target !== prev?.path && this.used.has(target); n++) target = target.replace(/(-\d+)?\.md$/, `-${n}.md`);
		await this.files.write(target, serializeNote(note, groupName));
		this.track(note.id, target, Boolean(note.trashedAt));
		if (prev && prev.path !== target) await this.files.remove(prev.path);
	}

	async remove(id: string): Promise<void> {
		await this.index();
		const prev = this.find(id);
		if (!prev) return;
		await this.files.remove(prev.path);
		this.entries = this.entries!.filter((e) => e !== prev);
		this.ids.delete(id);
		this.used.delete(prev.path);
	}
}
