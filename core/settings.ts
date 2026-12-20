// The places Notes can keep a note in, and which one the page is showing (S-NOTES-002 R1). The choice is a row of the
// Graft's own data; it holds a root id and never a folder path (I2).
import { PRIVATE_PLACE } from './note.ts';
import { COLLECTION, type Data } from './store.ts';

export type Root = { id: string; label: string; mode: 'read-write' | 'read' };
export type Place = { id: string; label: string };

const KEY = 'place';
/** The Dev chat's project: read-only, never a place. */
const CHAT_ROOT = 'chat';

/** The private place first, then one place per folder the user granted with read and write. */
export function placesOf(roots: readonly Root[], privateLabel: string): Place[] {
	const granted = roots.filter((r) => r.mode === 'read-write' && r.id !== PRIVATE_PLACE && r.id !== CHAT_ROOT);
	return [{ id: PRIVATE_PLACE, label: privateLabel }, ...granted.map((r) => ({ id: r.id, label: r.label }))];
}

export async function readPlace(data: Data): Promise<string> {
	const row = await data.get(COLLECTION.Settings, KEY);
	const place = (row?.value as { place?: unknown } | null | undefined)?.place;
	return typeof place === 'string' && place ? place : PRIVATE_PLACE;
}

export const writePlace = (data: Data, place: string): Promise<void> => data.put(COLLECTION.Settings, KEY, { place });

/** The place to show: the chosen one, or the private place when that folder is no longer granted. */
export function resolvePlace(chosen: string, places: readonly Place[]): { place: string; fellBack: boolean } {
	return places.some((p) => p.id === chosen) ? { place: chosen, fellBack: false } : { place: PRIVATE_PLACE, fellBack: true };
}

/** The places and their names, kept so the agent (which cannot call `afe.files`) can ask the user where a note goes (S-NOTES-003 R1). */
export async function writePlaces(data: Data, places: readonly Place[]): Promise<void> {
	const row = await data.get(COLLECTION.Settings, 'places');
	if (JSON.stringify((row?.value as { places?: unknown } | null | undefined)?.places) === JSON.stringify(places)) return;
	await data.put(COLLECTION.Settings, 'places', { places });
}
