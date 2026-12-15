// Which store is active, and which stores may be offered (S-NOTES-002 R1). The choice is a row of the Graft's own data;
// it holds a grant id and never a folder path (I2).
import { COLLECTION, StoreKind, type Data } from './store.ts';

export type Settings = { store: StoreKind; /** The granted folder (its id) of the files store. */ root?: string };
export type Root = { id: string; label: string; mode: 'read' | 'read-write' };

const KEY = 'active';

export const DEFAULT_SETTINGS: Settings = { store: StoreKind.Database };

export async function readSettings(data: Data): Promise<Settings> {
	const row = await data.get(COLLECTION.Settings, KEY);
	const v = row?.value as { store?: unknown; root?: unknown } | null | undefined;
	if (v?.store === StoreKind.Files && typeof v.root === 'string' && v.root) return { store: StoreKind.Files, root: v.root };
	return DEFAULT_SETTINGS;
}

export const writeSettings = (data: Data, settings: Settings): Promise<void> => data.put(COLLECTION.Settings, KEY, settings);

/** AFE's private folder of this Graft: always there, so a folder the user granted comes before it. */
const OWN = 'own';

/** The folders Notes may write in, the user's own first; `files` is offered only when there is one. */
export const writableRoots = (roots: readonly Root[]): Root[] =>
	roots.filter((r) => r.mode === 'read-write').sort((a, b) => Number(a.id === OWN) - Number(b.id === OWN));

/** The store to use: the chosen one, or the database when the chosen folder is no longer granted read-write. */
export function resolveSettings(settings: Settings, roots: readonly Root[]): { settings: Settings; fellBack: boolean } {
	if (settings.store === StoreKind.Files && !writableRoots(roots).some((r) => r.id === settings.root)) return { settings: DEFAULT_SETTINGS, fellBack: true };
	return { settings, fellBack: false };
}
