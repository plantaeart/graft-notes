// File names of the files store: `<slug>-<id>.md`, ASCII only, never a path (S-NOTES-002 R3).
import type { Note } from './note.ts';

const fold = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const SLUG_MAX = 50;

export function slugify(text: string): string {
	const slug = fold(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, SLUG_MAX).replace(/-+$/, '');
	return slug || 'note';
}

/** An id as a file-name part: only `a-z0-9_-`. A valid id is unchanged. */
export function safeId(id: string): string {
	return fold(id).replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+/, '').slice(0, 64) || 'x';
}

export const fileNameOf = (note: Pick<Note, 'title' | 'id'>): string => `${slugify(note.title)}-${safeId(note.id)}.md`;
