// A note as a Markdown file: YAML front matter (`id`, `title`, `group`, `tags`, `createdAt`, `updatedAt`), a blank line,
// then the body exactly as written (S-NOTES-002 R3). Written as JSON scalars, which are YAML; read leniently so a file
// edited by hand (plain or single-quoted values, `- item` lists) still opens.
import { ID_PATTERN, PRIVATE_PLACE, uniqueTags, type Note, type Result } from './note.ts';

export const serializeNote = (note: Note, groupName: string | null): string =>
	[
		'---',
		`id: ${JSON.stringify(note.id)}`,
		`title: ${JSON.stringify(note.title)}`,
		`group: ${groupName === null ? 'null' : JSON.stringify(groupName)}`,
		`tags: ${JSON.stringify(note.tags)}`,
		`createdAt: ${JSON.stringify(note.createdAt)}`,
		`updatedAt: ${JSON.stringify(note.updatedAt)}`,
		'---',
		'',
		note.body
	].join('\n');

export type FileNote = { note: Note; group: string | null };

const KEY = /^([A-Za-z][\w-]*):[ \t]*(.*)$/;

function scalar(raw: string): unknown {
	const v = raw.trim();
	if (v === '' || v === 'null' || v === '~') return null;
	if (v.startsWith('"')) return JSON.parse(v);
	if (v.startsWith("'") && v.endsWith("'") && v.length > 1) return v.slice(1, -1).replaceAll("''", "'");
	if (v.startsWith('[')) {
		if (!v.endsWith(']')) throw new SyntaxError('unclosed list');
		try {
			return JSON.parse(v);
		} catch {
			const inner = v.slice(1, -1).trim();
			return inner ? inner.split(',').map(scalar) : [];
		}
	}
	return v;
}

/** The front matter as a record: `key: value` lines, a list as `- item` lines under its key. */
function header(lines: string[]): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	let list: unknown[] | undefined;
	for (const line of lines) {
		if (!line.trim()) continue;
		const item = /^\s+-[ \t]+(.*)$|^-[ \t]+(.*)$/.exec(line);
		if (item && list) {
			list.push(scalar(item[1] ?? item[2]));
			continue;
		}
		const m = KEY.exec(line);
		if (!m) throw new SyntaxError(`not a key: ${line}`);
		list = undefined;
		if (m[2] === '') out[m[1]] = list = [];
		else out[m[1]] = scalar(m[2]);
	}
	return out;
}

/** The reasons are `frontmatter` (not readable as front matter), `id` (missing or not a valid id) or the invalid field. */
export function parseNoteFile(text: string): Result<FileNote> {
	const lines = text.replace(/^\uFEFF/, '').split('\n');
	if (lines[0]?.trimEnd() !== '---') return { ok: false, errors: ['frontmatter'] };
	const end = lines.findIndex((l, i) => i > 0 && l.trimEnd() === '---');
	if (end < 0) return { ok: false, errors: ['frontmatter'] };
	let raw: Record<string, unknown>;
	try {
		raw = header(lines.slice(1, end).map((l) => l.trimEnd()));
	} catch {
		return { ok: false, errors: ['frontmatter'] };
	}
	if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) return { ok: false, errors: ['id'] };
	const rest = lines.slice(end + 1).join('\n');
	const body = rest.startsWith('\n') ? rest.slice(1) : rest;
	const tags = raw.tags === null || raw.tags === undefined ? [] : raw.tags;
	const errors: string[] = [];
	if (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string')) errors.push('tags');
	if (raw.title !== undefined && raw.title !== null && typeof raw.title !== 'string') errors.push('title');
	if (raw.group !== undefined && raw.group !== null && typeof raw.group !== 'string') errors.push('group');
	for (const key of ['createdAt', 'updatedAt'])
		if (typeof raw[key] !== 'string' || Number.isNaN(Date.parse(raw[key]))) errors.push(key);
	if (errors.length) return { ok: false, errors };
	const group = typeof raw.group === 'string' && raw.group.trim() ? raw.group.trim() : null;
	return {
		ok: true,
		value: {
			note: {
				id: raw.id,
				title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : firstLine(body),
				body,
				createdAt: raw.createdAt as string,
				updatedAt: raw.updatedAt as string,
				groupId: null,
				tags: uniqueTags(tags as string[]),
				place: PRIVATE_PLACE,
				trashedAt: null,
				mirroredAt: null
			},
			group
		}
	};
}

import { titleOf } from './note.ts';
const firstLine = (body: string) => titleOf('', body);
