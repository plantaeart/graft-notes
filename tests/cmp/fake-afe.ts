// A fake `afe` context for component tests: data and one granted folder in memory, English texts from the real locale
// file (so a missing key fails a test), and spies for toast and draft.
import { MemoryData, MemoryFiles } from '../support/memory.ts';
import type { Root } from '../../core/settings.ts';
import type { DraftTargetShape } from '../../core/draft.ts';
import en from '../../ui/locales/en.json';

function text(key: string, values: Record<string, unknown> = {}): string {
	const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
	if (typeof found !== 'string') return key;
	return found.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}

export type FakeAfe = ReturnType<typeof fakeAfe>;

export function fakeAfe(options: { roots?: Root[] } = {}) {
	const data = new MemoryData();
	const folder = new MemoryFiles();
	let roots = options.roots ?? [];
	const toasts: string[] = [];
	const drafts: { targets: DraftTargetShape[]; focus?: string }[] = [];
	const afe = {
		send: () => {},
		fileUrl: (p: string) => p,
		outputs: async () => [],
		chatId: () => undefined,
		toast: (message: string) => void toasts.push(message),
		t: text,
		locale: () => 'en',
		mascot: () => ({ mode: 'disabled', character: '', reaction: null }),
		draft: (targets: DraftTargetShape[], focus?: string) => void drafts.push({ targets, focus }),
		data,
		files: {
			roots: async () => roots,
			list: async (_root: string, path: string) => folder.list(path),
			read: async (_root: string, path: string) => folder.read(path),
			write: async (_root: string, path: string, content: string) => folder.write(path, content)
		}
	};
	return { afe: afe as never, data, folder, toasts, drafts, grant: (next: Root[]) => void (roots = next) };
}
