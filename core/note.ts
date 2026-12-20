// The note model: one `Note` value parsed here before either store sees it (S-NOTES-001 D1).

export const NOTE_LIMITS = {
	/** A blank title is the first non-empty body line, cut at this many characters (R3). */
	TITLE_AUTO_MAX: 80,
	TITLE_MAX: 200,
	/** Bytes: a database row holds at most 256 KiB of JSON, the rest is room for the other fields. */
	BODY_MAX_BYTES: 200_000,
	TAG_MAX: 40,
	TAGS_MAX: 30,
	GROUP_NAME_MAX: 80
} as const;

export const UNTITLED_TITLE = 'Untitled note';

/** The place every note starts in: AFE's private folder of this Graft, always there (S-NOTES-002 R1). */
export const PRIVATE_PLACE = 'own';

/** A note or group id: also a valid `afe.data` key and safe inside a file name. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export type Note = {
	id: string;
	title: string;
	body: string;
	createdAt: string;
	updatedAt: string;
	/** `null` is Ungrouped (S-NOTES-001 D2). */
	groupId: string | null;
	tags: string[];
	/** The place it belongs to: a root id, never a path (S-NOTES-002 R1, I2). */
	place: string;
	/** When it went to the trash; `null` is a live note (R7). */
	trashedAt: string | null;
	/** When its Markdown copy was last written (private place only): a note changed after that has no up-to-date copy (R4). */
	mirroredAt: string | null;
};
export type Group = { id: string; name: string };
/** Everything a store holds. `tags` lists every tag by name, used or not. */
export type Snapshot = { notes: Note[]; groups: Group[]; tags: string[] };

export type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** Reasons a note form is refused; the module shows each with its own text. */
export const NoteError = {
	TitleTooLong: 'titleTooLong',
	BodyTooLong: 'bodyTooLong',
	TagTooLong: 'tagTooLong',
	TooManyTags: 'tooManyTags'
} as const;

/** A tag is lower case, with spaces as `-`: `Work`, ` work ` and `#work` are one tag. */
export function normalizeTag(raw: string): string {
	return raw.trim().replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, '-');
}

export function uniqueTags(tags: readonly string[]): string[] {
	return [...new Set(tags.map(normalizeTag).filter(Boolean))];
}

/** The title a note is saved with (R3). */
export function titleOf(title: string, body: string): string {
	const own = title.trim();
	if (own) return own;
	const line = body.split('\n').map((l) => l.trim()).find(Boolean);
	return line ? Array.from(line).slice(0, NOTE_LIMITS.TITLE_AUTO_MAX).join('') : UNTITLED_TITLE;
}

const bytes = (text: string) => new TextEncoder().encode(text).length;

export type NoteInput = { title: string; body: string; groupId: string | null; tags: readonly string[] };

/** The one check the module's editor, its Quick tool and the agent's changes all go through. */
export function validateNoteInput(input: NoteInput): Result<NoteInput> {
	const errors: string[] = [];
	if (Array.from(input.title).length > NOTE_LIMITS.TITLE_MAX) errors.push(NoteError.TitleTooLong);
	if (bytes(input.body) > NOTE_LIMITS.BODY_MAX_BYTES) errors.push(NoteError.BodyTooLong);
	const tags = uniqueTags(input.tags);
	if (tags.some((t) => Array.from(t).length > NOTE_LIMITS.TAG_MAX)) errors.push(NoteError.TagTooLong);
	if (tags.length > NOTE_LIMITS.TAGS_MAX) errors.push(NoteError.TooManyTags);
	return errors.length ? { ok: false, errors } : { ok: true, value: { ...input, tags } };
}

/** Creates a note (no `existing`) or applies an edit to one: same id and creation time, new update time. */
export function saveNote(
	existing: Note | undefined,
	input: NoteInput,
	ctx: { now: string; newId: () => string; place?: string }
): Result<Note> {
	const checked = validateNoteInput(input);
	if (!checked.ok) return checked;
	const { body, groupId, tags } = checked.value;
	return {
		ok: true,
		value: {
			id: existing?.id ?? ctx.newId(),
			title: titleOf(input.title, body),
			body,
			createdAt: existing?.createdAt ?? ctx.now,
			updatedAt: ctx.now,
			groupId,
			tags: [...tags],
			place: existing?.place ?? ctx.place ?? PRIVATE_PLACE,
			trashedAt: existing?.trashedAt ?? null,
			mirroredAt: existing?.mirroredAt ?? null
		}
	};
}

const at = (iso: string | null) => (iso === null ? 0 : Date.parse(iso));

/** A private note whose Markdown copy is missing or older than the note or its trashing (R4). */
export const needsMirror = (n: Note): boolean => n.mirroredAt === null || at(n.mirroredAt) < Math.max(at(n.updatedAt), at(n.trashedAt));

const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** A stored or received note, checked; its tags are normalised and unique. */
export function parseNote(raw: unknown): Result<Note> {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: ['note'] };
	const r = raw as Record<string, unknown>;
	const errors: string[] = [];
	if (typeof r.id !== 'string' || !ID_PATTERN.test(r.id)) errors.push('id');
	if (typeof r.title !== 'string') errors.push('title');
	if (typeof r.body !== 'string') errors.push('body');
	if (!isTime(r.createdAt)) errors.push('createdAt');
	if (!isTime(r.updatedAt)) errors.push('updatedAt');
	if (r.groupId !== null && (typeof r.groupId !== 'string' || !ID_PATTERN.test(r.groupId))) errors.push('groupId');
	if (!Array.isArray(r.tags) || r.tags.some((t) => typeof t !== 'string')) errors.push('tags');
	const place = r.place ?? PRIVATE_PLACE;
	if (typeof place !== 'string' || !place || place.length > 100 || /[/\\]/.test(place)) errors.push('place');
	for (const key of ['trashedAt', 'mirroredAt'] as const) if (r[key] !== undefined && r[key] !== null && !isTime(r[key])) errors.push(key);
	if (errors.length) return { ok: false, errors };
	return {
		ok: true,
		value: {
			id: r.id as string,
			title: r.title as string,
			body: r.body as string,
			createdAt: r.createdAt as string,
			updatedAt: r.updatedAt as string,
			groupId: r.groupId as string | null,
			tags: uniqueTags(r.tags as string[]),
			place: place as string,
			trashedAt: (r.trashedAt as string | null | undefined) ?? null,
			mirroredAt: (r.mirroredAt as string | null | undefined) ?? null
		}
	};
}

/** A stable id for a group known only by its name (a file's front matter): the same name always gives the same id. */
export function groupIdOf(name: string): string {
	// cyrb53, enough to tell group names apart; not a security hash.
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (const ch of name.trim().toLowerCase()) {
		const c = ch.codePointAt(0)!;
		h1 = Math.imul(h1 ^ c, 2654435761);
		h2 = Math.imul(h2 ^ c, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return `g${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

/** A row key for a tag name (names may hold any character; keys may not). */
export function tagKey(name: string): string {
	return `t${groupIdOf(name).slice(1)}`;
}

/** A new id for a note or a group: `n`/`g` + the time + random letters, all `a-z0-9`. */
export function newId(prefix: 'n' | 'g', now = Date.now(), random = Math.random): string {
	return `${prefix}${now.toString(36)}${Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0')}`;
}
