// Switching store: copy every note, group and tag, make the destination active only after every write succeeded, and on a
// failure undo exactly what this move wrote (S-NOTES-002 R5, I1). The source is never touched (D2).
import type { Snapshot } from './note.ts';
import type { Change, NotesStore } from './store.ts';

export type MovePreview = { notes: number; groups: number; tags: number; /** Notes of the destination that a copy replaces. */ overwrites: number };

export function previewMove(source: Snapshot, dest: Snapshot): MovePreview {
	const there = new Set(dest.notes.map((n) => n.id));
	return {
		notes: source.notes.length,
		groups: source.groups.length,
		tags: source.tags.length,
		overwrites: source.notes.filter((n) => there.has(n.id)).length
	};
}

export type MoveResult = { ok: true; written: number } | { ok: false; error: string; undone: number; /** Writes that could not be undone. */ stuck: string[] };

/** What puts a change back: the row as the destination had it, or its removal when it had none. */
function undoOf(change: Change, before: Snapshot): Change | undefined {
	switch (change.op) {
		case 'put-note': {
			const old = before.notes.find((n) => n.id === change.note.id);
			return old ? { op: 'put-note', note: old } : { op: 'delete-note', id: change.note.id };
		}
		case 'put-group': {
			const old = before.groups.find((g) => g.id === change.group.id);
			return old ? { op: 'put-group', group: old } : { op: 'delete-group', id: change.group.id };
		}
		case 'put-tag':
			return before.tags.includes(change.name) ? { op: 'put-tag', name: change.name } : { op: 'delete-tag', name: change.name };
		default:
			return undefined;
	}
}

export async function moveNotes(args: { snapshot: Snapshot; dest: NotesStore; activate: () => Promise<void> }): Promise<MoveResult> {
	const { snapshot, dest, activate } = args;
	const changes: Change[] = [
		...snapshot.groups.map((group): Change => ({ op: 'put-group', group })),
		...snapshot.tags.map((name): Change => ({ op: 'put-tag', name })),
		...snapshot.notes.map((note): Change => ({ op: 'put-note', note }))
	];
	const undo: Change[] = [];
	let written = 0;
	try {
		const { snapshot: before } = await dest.load();
		for (const change of changes) {
			// A failed write may have partly happened: undo it too.
			const back = undoOf(change, before);
			if (back) undo.push(back);
			await dest.apply(change);
			written++;
		}
		await activate();
		return { ok: true, written };
	} catch (err) {
		const stuck: string[] = [];
		let undone = 0;
		for (const change of undo.reverse()) {
			try {
				await dest.apply(change);
				undone++;
			} catch (undoErr) {
				stuck.push(`${change.op}: ${undoErr instanceof Error ? undoErr.message : String(undoErr)}`);
			}
		}
		return { ok: false, error: err instanceof Error ? err.message : String(err), undone, stuck };
	}
}
