// Groups and tags are kept as rows of the Graft's own data in both stores: a group or tag with no note must survive
// (S-NOTES-002 I1), and a file's front matter can only name the ones a note uses.
import { COLLECTION, listAll, type Change, type Data, type Problem } from './store.ts';
import { ID_PATTERN, normalizeTag, tagKey, type Group } from './note.ts';

export async function loadRegistry(data: Data): Promise<{ groups: Group[]; tags: string[]; problems: Problem[] }> {
	const problems: Problem[] = [];
	const groups: Group[] = [];
	for (const { key, value } of await listAll(data, COLLECTION.Groups)) {
		const v = value as { id?: unknown; name?: unknown } | null;
		if (v && v.id === key && typeof v.id === 'string' && ID_PATTERN.test(v.id) && typeof v.name === 'string' && v.name.trim())
			groups.push({ id: v.id, name: v.name });
		else problems.push({ path: `${COLLECTION.Groups}/${key}`, reason: 'invalid' });
	}
	const tags: string[] = [];
	for (const { key, value } of await listAll(data, COLLECTION.Tags)) {
		const name = typeof (value as { name?: unknown } | null)?.name === 'string' ? normalizeTag((value as { name: string }).name) : '';
		if (name) tags.push(name);
		else problems.push({ path: `${COLLECTION.Tags}/${key}`, reason: 'invalid' });
	}
	return { groups, tags, problems };
}

/** Applies a group or tag change; false when the change is about a note. */
export async function applyRegistry(data: Data, change: Change): Promise<boolean> {
	switch (change.op) {
		case 'put-group':
			await data.put(COLLECTION.Groups, change.group.id, change.group);
			return true;
		case 'delete-group':
			await data.delete(COLLECTION.Groups, change.id);
			return true;
		case 'put-tag':
			await data.put(COLLECTION.Tags, tagKey(change.name), { name: change.name });
			return true;
		case 'delete-tag':
			await data.delete(COLLECTION.Tags, tagKey(change.name));
			return true;
		default:
			return false;
	}
}
