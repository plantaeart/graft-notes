// Adapts `afe.files` (the folders the user granted) to the `Files` port of one folder.
import type { Root } from './settings.ts';
import type { FileEntry, Files } from './store.ts';

/** The part of `afe.files` Notes uses. */
export interface GrantedFiles {
	roots(): Promise<Root[]>;
	list(root: string, path: string): Promise<{ name: string; kind: string }[]>;
	read(root: string, path: string): Promise<string>;
	write(root: string, path: string, text: string): Promise<void>;
}

/**
 * One granted folder as `Files`. A granted folder can be listed, read and written but not deleted from, so a removed note is
 * written as an empty file; the files store reads an empty file as a deleted note (never as a problem).
 */
export function folderOf(files: GrantedFiles, root: string): Files {
	return {
		async list(path): Promise<FileEntry[]> {
			return (await files.list(root, path)).map((e) => ({ name: e.name, kind: e.kind === 'folder' ? 'folder' : 'file' }));
		},
		read: (path) => files.read(root, path),
		write: (path, text) => files.write(root, path, text),
		remove: (path) => files.write(root, path, '')
	};
}
