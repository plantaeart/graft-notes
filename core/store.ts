// The two ports the stores sit on, the store contract and the changes a store applies. No AFE import: `afe.data` and
// a granted folder (`afe.files` bound to one grant) fit these shapes.
import type { Group, Note, Snapshot } from './note.ts';

export type DataRow = { key: string; value: unknown };
export type DataPage = { rows: DataRow[]; cursor: string | null };
/** `afe.data`, as the stores use it. */
export interface Data {
	list(collection: string, options?: { limit?: number; cursor?: string }): Promise<DataPage>;
	get(collection: string, key: string): Promise<DataRow | null>;
	put(collection: string, key: string, value: unknown): Promise<void>;
	delete(collection: string, key: string): Promise<void>;
}

export const COLLECTION = { Notes: 'notes', Groups: 'groups', Tags: 'tags', Settings: 'settings' } as const;

export type FileEntry = { name: string; kind: 'file' | 'folder' };
/** One granted folder; paths are relative to it, with `/`. */
export interface Files {
	list(path: string): Promise<FileEntry[]>;
	read(path: string): Promise<string>;
	write(path: string, text: string): Promise<void>;
	remove(path: string): Promise<void>;
}

export const StoreKind = { Database: 'database', Files: 'files' } as const;
export type StoreKind = (typeof StoreKind)[keyof typeof StoreKind];

/** A note, group or tag a store could not use: shown to the user, never fatal (S-NOTES-002 R7). */
export type Problem = { path: string; reason: 'frontmatter' | 'id' | 'duplicate' | 'unreadable' | 'invalid'; detail?: string };
export type Loaded = { snapshot: Snapshot; problems: Problem[] };

export type Change =
	| { op: 'put-note'; note: Note }
	| { op: 'delete-note'; id: string }
	| { op: 'put-group'; group: Group }
	| { op: 'delete-group'; id: string }
	| { op: 'put-tag'; name: string }
	| { op: 'delete-tag'; name: string };

export interface NotesStore {
	readonly kind: StoreKind;
	load(): Promise<Loaded>;
	/** One write. A store never splits a change over several calls the caller cannot undo. */
	apply(change: Change): Promise<void>;
}

export async function applyAll(store: NotesStore, changes: readonly Change[]): Promise<void> {
	for (const change of changes) await store.apply(change);
}

/** Every row of a collection, page after page. */
export async function listAll(data: Data, collection: string): Promise<DataRow[]> {
	const rows: DataRow[] = [];
	let cursor: string | undefined;
	do {
		const page = await data.list(collection, cursor ? { cursor } : {});
		rows.push(...page.rows);
		cursor = page.cursor ?? undefined;
	} while (cursor);
	return rows;
}
