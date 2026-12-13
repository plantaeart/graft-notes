import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { groupCountsBlock, tagCountsBlock } from '../../core/agent.ts';
import { DatabaseStore } from '../../core/database-store.ts';
import type { Data } from '../../core/store.ts';
import { GRAFT_ID, VAULT_DIR } from './env.ts';
import { AUTH, dataRows, login, openNotes, reset, vaultFiles } from './helpers.ts';

test.afterEach(async ({ request }) => reset(request));

const pick = async (page: Page, select: string, option: string) => {
	await page.getByRole('combobox', { name: select, exact: true }).click();
	await page.getByRole('option', { name: option, exact: true }).click();
};
const list = (page: Page) => page.getByRole('list', { name: 'Notes', exact: true });
const row = (page: Page, title: string) => list(page).getByRole('button', { name: new RegExp(title) });

async function createNote(page: Page, title: string, body: string, tags: string[] = []) {
	await page.getByRole('button', { name: 'New note', exact: true }).first().click();
	await page.getByRole('textbox', { name: 'Title' }).fill(title);
	await page.getByRole('textbox', { name: 'Note', exact: true }).fill(body);
	for (const tag of tags) {
		await page.getByRole('textbox', { name: 'Tags' }).fill(tag);
		await page.getByRole('textbox', { name: 'Tags' }).press('Enter');
	}
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(row(page, title)).toBeVisible();
}

test('T-NOTES-E2E-001 a tagged note survives a reload, is found by search, and is deleted only after confirmation', async ({ page, request }) => {
	await login(page);
	await openNotes(page);
	await createNote(page, 'Heron sighting', 'Saw a grey heron at the pond', ['Birds', 'Spring']);
	await createNote(page, 'Tax papers', 'Find the 2025 forms');
	expect((await dataRows(request, 'notes')).map((r) => r.value.title).sort()).toEqual(['Heron sighting', 'Tax papers']);

	await page.reload();
	await openNotes(page);
	await expect(row(page, 'Heron sighting')).toContainText('birds, spring');

	// Search (case-insensitive, in the body) and the tag filter narrow the list.
	await page.getByRole('searchbox', { name: 'Search notes' }).fill('GREY HERON');
	await expect(list(page).getByRole('listitem')).toHaveCount(1);
	await page.getByRole('searchbox', { name: 'Search notes' }).fill('');
	await pick(page, 'Filter by tag', 'birds');
	await expect(list(page).getByRole('listitem')).toHaveCount(1);
	await pick(page, 'Filter by tag', 'All');
	await page.getByRole('searchbox', { name: 'Search notes' }).fill('heron');

	// Delete: the note stays while the confirmation is open or cancelled, and goes once confirmed.
	await row(page, 'Heron sighting').click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	const ask = page.getByRole('dialog', { name: 'Delete this note?' });
	await ask.getByRole('button', { name: 'Cancel' }).click();
	await expect(row(page, 'Heron sighting')).toBeVisible();
	expect(await dataRows(request, 'notes')).toHaveLength(2);
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await ask.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(list(page).getByRole('listitem')).toHaveCount(0);
	await expect.poll(async () => (await dataRows(request, 'notes')).length).toBe(1);
	await page.getByRole('searchbox', { name: 'Search notes' }).fill('');
	await expect(row(page, 'Tax papers')).toBeVisible();
});

const stored = (request: Parameters<typeof dataRows>[0]) => dataRows(request, 'settings');

test('T-NOTES-E2E-002 a note written in the database moves to files, survives a reload, is edited in files mode, and the agent sees the active store', async ({ page, request }) => {
	await login(page);
	await openNotes(page);
	await createNote(page, 'Café menu', '# Starters\n\n* soup `daily`', ['food']);

	// The vault is granted read-write, so the files option is offered. The preview comes first and writes nothing.
	await page.getByRole('combobox', { name: 'Storage', exact: true }).click();
	await expect(page.getByRole('option')).toHaveText(['My notes in AFE', 'Markdown files in a folder']);
	await page.getByRole('option', { name: 'Markdown files in a folder' }).click();
	const preview = page.getByRole('dialog', { name: /Move your notes to/ });
	await expect(preview).toContainText('1 notes, 0 groups and 1 tags will be copied.');
	expect(Object.keys(vaultFiles())).toEqual([]);
	await preview.getByRole('button', { name: 'Move notes' }).click();
	await expect(preview).toBeHidden();
	const files = vaultFiles();
	expect(Object.keys(files)).toHaveLength(1);
	const [name] = Object.keys(files);
	expect(name).toMatch(/^cafe-menu-n[a-z0-9]+\.md$/);
	expect(files[name]).toContain('title: "Café menu"');
	expect(files[name]).toContain('# Starters\n\n* soup `daily`');

	// The agent's tools read the same rows: the active store is the files one.
	expect((await stored(request)).map((r) => r.value)).toEqual([expect.objectContaining({ store: 'files' })]);

	await page.reload();
	await openNotes(page);
	await expect(page.getByRole('combobox', { name: 'Storage', exact: true })).toContainText('Markdown files in a folder');
	await expect(row(page, 'Café menu')).toBeVisible();

	// Edited in files mode: the file changes, no database note is made.
	await row(page, 'Café menu').click();
	await page.getByRole('textbox', { name: 'Note', exact: true }).fill('# Starters\n\n* soup `daily`\n* bread');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect.poll(() => readFileSync(join(VAULT_DIR, name), 'utf8')).toContain('* bread');
	expect(await dataRows(request, 'notes')).toHaveLength(1);
	expect(readFileSync(join(VAULT_DIR, name), 'utf8')).toContain('title: "Café menu"');
});

test('T-NOTES-E2E-003 the Quick tool saves a note, a Draft agent proposal needs approval, and a counts block matches the saved notes', async ({ page, request }) => {
	await login(page);
	// The New note Quick tool, from the home screen.
	await page.getByRole('region', { name: 'Quick tools' }).getByRole('button', { name: 'New note' }).click();
	const form = page.getByRole('dialog', { name: 'New note' });
	await form.getByRole('textbox', { name: 'Title' }).fill('Quick idea');
	await form.getByRole('textbox', { name: 'Tags' }).fill('Ideas');
	await form.getByRole('textbox', { name: 'Tags' }).press('Enter');
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(form).toBeHidden();
	await expect.poll(async () => (await dataRows(request, 'notes')).map((r) => r.value.title)).toEqual(['Quick idea']);

	await openNotes(page);
	await expect(row(page, 'Quick idea')).toBeVisible();

	// Draft agent: one button; a proposal, and a closed dialog, change nothing until Approve.
	await page.getByRole('button', { name: 'Draft agent' }).click();
	const dialog = page.getByRole('dialog', { name: 'Draft agent' });
	const kinds = dialog.getByRole('combobox', { name: 'Can create, change and delete' });
	await expect(kinds).toContainText('Notes');
	await kinds.click();
	await page.getByRole('button', { name: 'Clear', exact: true }).click();
	await page.getByRole('option', { name: 'Notes', exact: true }).click();
	await page.keyboard.press('Escape');
	await dialog.getByRole('textbox', { name: 'Your message' }).fill('draft now');
	await dialog.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(dialog.getByText('e2e-drafted-item', { exact: true }).first()).toBeVisible();
	expect(await dataRows(request, 'notes')).toHaveLength(1);
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(dialog).toBeHidden();
	expect(await dataRows(request, 'notes')).toHaveLength(1);

	// The same proposal, still there: Approve applies the ticked row.
	await page.getByRole('button', { name: 'Draft agent' }).click();
	await expect(dialog.getByText('e2e-drafted-item', { exact: true }).first()).toBeVisible();
	await dialog.getByRole('button', { name: 'Approve' }).click();
	await expect(dialog).toBeHidden();
	await expect(row(page, 'Drafted with the agent')).toBeVisible();
	await expect.poll(async () => (await dataRows(request, 'notes')).length).toBe(2);

	// A chat reply with the counts block the notes-visualize skill writes: it matches what is saved.
	const data = await httpData(request);
	const store = new DatabaseStore(data);
	const labels = { title: 'Notes by tag', tag: 'Tag', notes: 'Notes' };
	const block = await tagCountsBlock(store, { chart: false, labels });
	expect(await groupCountsBlock(store, { chart: false, labels: { title: 'Notes by group', group: 'Group', notes: 'Notes', ungrouped: 'Ungrouped' } })).toContain('Ungrouped');
	await page.getByRole('navigation', { name: 'Chats' }).getByRole('button', { name: 'New chat', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Message' });
	await box.fill(`Counts:\n${block}`);
	await box.press('Enter');
	const table = page.getByRole('table').filter({ hasText: 'Notes by tag' });
	await expect(table).toBeVisible();
	await expect(table.getByRole('row', { name: /ideas\s+1/ })).toBeVisible();
	await expect(table).not.toContainText('Quick idea');
});


/** `Data` over the HTTP rows of the Graft: what the agent's graft_data_* tools reach. */
async function httpData(request: APIRequestContext): Promise<Data> {
	const url = (c: string, k = '') => `/api/graft-data/${GRAFT_ID}/notes/${c}${k ? `/${k}` : ''}`;
	return {
		async list(collection, options = {}) {
			const q = options.cursor ? `?cursor=${encodeURIComponent(options.cursor)}` : '';
			return (await request.get(url(collection) + q, { headers: AUTH })).json();
		},
		async get(collection, key) {
			const res = await request.get(url(collection, key), { headers: AUTH });
			return res.ok() ? res.json() : null;
		},
		async put(collection, key, value) {
			await request.put(url(collection, key), { headers: AUTH, data: { value } });
		},
		async delete(collection, key) {
			await request.delete(url(collection, key), { headers: AUTH });
		}
	};
}
