import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { GRAFT_ID, TOKEN, VAULT_DIR } from './env.ts';

export const AUTH = { authorization: `Bearer ${TOKEN}` };

export async function login(page: Page) {
	await page.goto(`/?token=${TOKEN}`);
	await expect(page.getByRole('heading', { name: 'Got a crazy idea?' })).toBeVisible();
}

/** The Notes page, from the Modules popup of the side panel. */
export async function openNotes(page: Page) {
	const nav = page.getByRole('navigation', { name: 'Chats' });
	await nav.getByRole('button', { name: 'Modules', exact: true }).click();
	await nav.getByRole('dialog', { name: 'Modules', exact: true }).getByRole('button', { name: 'Notes', exact: true }).click();
	await expect(page.getByRole('region', { name: 'Notes', exact: true })).toBeVisible();
}

/** The Graft's own rows, as `afe.data` and the agent's `graft_data_*` tools see them (the same HTTP rows). */
const rows = (collection: string) => `/api/graft-data/${GRAFT_ID}/notes/${collection}`;

export async function dataRows(request: APIRequestContext, collection: string): Promise<{ key: string; value: Record<string, unknown> }[]> {
	const res = await request.get(rows(collection), { headers: AUTH });
	expect(res.ok()).toBe(true);
	return ((await res.json()) as { rows: { key: string; value: Record<string, unknown> }[] }).rows;
}

export async function removeRow(request: APIRequestContext, collection: string, key: string) {
	await request.delete(`${rows(collection)}/${key}`, { headers: AUTH });
}

/** Every Markdown file of the vault, by relative name. */
export const vaultFiles = (): Record<string, string> =>
	Object.fromEntries(readdirSync(VAULT_DIR, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.md')).map((f) => [f, readFileSync(join(VAULT_DIR, f), 'utf8')]));

/** Back to the defaults: database store, no note. Tests own their data, and the store choice must not leak. */
export async function reset(request: APIRequestContext) {
	for (const collection of ['notes', 'groups', 'tags', 'settings'])
		for (const { key } of await dataRows(request, collection)) await removeRow(request, collection, key);
}
