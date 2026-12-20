// In-memory stand-ins for the two ports of the notes core (`Data`, `Files`), for unit and component tests.
import type { Data, DataPage, Files, FileEntry } from '../../core/store.ts';

/** What a JSON store does to a value: it keeps the JSON, not the object (a Svelte proxy included). */
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

type Hook = (op: string, target: string) => void;

/** `afe.data` in memory: collections of JSON rows in key order. `onWrite` runs before every put/delete (throw to fail it). */
export class MemoryData implements Data {
	readonly collections = new Map<string, Map<string, unknown>>();
	writes: string[] = [];
	private onWrite: Hook;
	constructor(onWrite: Hook = () => {}) {
		this.onWrite = onWrite;
	}
	setHook(hook: Hook) {
		this.onWrite = hook;
	}
	/** A collection exists once a row was written to it: reading never makes one. */
	private rows(collection: string, create = false) {
		let rows = this.collections.get(collection);
		if (!rows) {
			rows = new Map();
			if (create) this.collections.set(collection, rows);
		}
		return rows;
	}
	async list(collection: string, options: { limit?: number; cursor?: string } = {}): Promise<DataPage> {
		const keys = [...this.rows(collection).keys()].sort();
		const from = options.cursor ? keys.findIndex((k) => k > options.cursor!) : 0;
		const page = from < 0 ? [] : keys.slice(from, from + (options.limit ?? 3));
		const last = page.at(-1);
		const more = last !== undefined && keys.some((k) => k > last);
		return {
			rows: page.map((key) => ({ key, value: json(this.rows(collection).get(key)) })),
			cursor: more ? last! : null
		};
	}
	async get(collection: string, key: string) {
		const rows = this.rows(collection);
		return rows.has(key) ? { key, value: json(rows.get(key)) } : null;
	}
	async put(collection: string, key: string, value: unknown) {
		this.onWrite('put', `${collection}/${key}`);
		this.writes.push(`put ${collection}/${key}`);
		this.rows(collection, true).set(key, json(value));
	}
	async delete(collection: string, key: string) {
		this.onWrite('delete', `${collection}/${key}`);
		this.writes.push(`delete ${collection}/${key}`);
		this.rows(collection).delete(key);
	}
	keys(collection: string): string[] {
		return [...this.rows(collection).keys()].sort();
	}
}

/** A folder in memory: files by relative path; a removed file is gone (like a real folder). The hook runs before every list, read, write and remove. */
export class MemoryFiles implements Files {
	readonly files = new Map<string, string>();
	writes: string[] = [];
	removed: string[] = [];
	private onWrite: Hook;
	constructor(onWrite: Hook = () => {}) {
		this.onWrite = onWrite;
	}
	setHook(hook: Hook) {
		this.onWrite = hook;
	}
	async list(path: string): Promise<FileEntry[]> {
		this.onWrite('list', path);
		const prefix = path ? `${path}/` : '';
		const seen = new Map<string, FileEntry>();
		for (const file of this.files.keys()) {
			if (!file.startsWith(prefix)) continue;
			const [name, ...rest] = file.slice(prefix.length).split('/');
			seen.set(name, { name, kind: rest.length ? 'folder' : 'file' });
		}
		return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
	}
	async read(path: string) {
		this.onWrite('read', path);
		const text = this.files.get(path);
		if (text === undefined) throw new Error(`no file ${path}`);
		return text;
	}
	async write(path: string, text: string) {
		this.onWrite('write', path);
		this.writes.push(path);
		this.files.set(path, text);
	}
	async remove(path: string) {
		this.onWrite('remove', path);
		this.removed.push(path);
		this.files.delete(path);
	}
	/** Moves a file inside the folder, as the user would. */
	move(from: string, to: string) {
		this.files.set(to, this.files.get(from)!);
		this.files.delete(from);
	}
}

/** Counts calls: ids `n1`, `n2`, … and a clock the test sets. */
export function counter(prefix = 'n') {
	let n = 0;
	return () => `${prefix}${++n}`;
}
