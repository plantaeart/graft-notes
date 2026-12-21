import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { groupCountsBlock, tagCountsBlock } from '../../core/agent.ts';
import { Places } from '../../core/places.ts';
import type { Data } from '../../core/store.ts';
import { GRAFT_ID, VAULT_DIR } from './env.ts';
import { AUTH, dataRows, login, openNotes, privateFiles, reset, vaultFiles } from './helpers.ts';

test.afterEach(async ({ request }) => {
	await reset(request);
	for (const f of Object.keys(vaultFiles())) rmSync(join(VAULT_DIR, f), { force: true });
});

const pick = async (page: Page, select: string, option: string) => {
	await page.getByRole('combobox', { name: select, exact: true }).click();
	await page.getByRole('option', { name: option, exact: true }).click();
};
const list = (page: Page) => page.getByRole('region', { name: 'Note list', exact: true });
const row = (page: Page, title: string) => list(page).getByRole('button', { name: new RegExp(title) });

async function createNote(page: Page, title: string, body: string, tags: string[] = []) {
	await page.getByRole('button', { name: 'New note', exact: true }).first().click();
	await page.getByRole('textbox', { name: 'Title' }).fill(title);
	await page.getByRole('textbox', { name: 'Note', exact: true }).fill(body);
	for (const tag of tags) {
		await page.getByRole('textbox', { name: 'New tag' }).fill(tag);
		await page.getByRole('textbox', { name: 'New tag' }).press('Enter');
	}
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(row(page, title)).toBeVisible();
}

test('T-NOTES-E2E-001 a tagged note survives a reload, is found by search, goes to the trash at once, and is removed for good only after confirmation', async ({ page, request }) => {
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

	// Delete goes to the trash with no question: the list is empty, the row stays, and the trash has it.
	await row(page, 'Heron sighting').click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(list(page).getByRole('listitem')).toHaveCount(0);
	expect(await dataRows(request, 'notes')).toHaveLength(2);
	await page.getByRole('button', { name: 'Trash (1)' }).click();
	const ask = page.getByRole('dialog', { name: 'Delete permanently?' });
	await page.getByRole('button', { name: 'Delete permanently', exact: true }).click();
	await ask.getByRole('button', { name: 'Cancel' }).click();
	expect(await dataRows(request, 'notes')).toHaveLength(2);
	await page.getByRole('button', { name: 'Delete permanently', exact: true }).click();
	await ask.getByRole('button', { name: 'Delete permanently', exact: true }).click();
	await expect.poll(async () => (await dataRows(request, 'notes')).length).toBe(1);
	await page.getByRole('button', { name: 'Back to notes' }).click();
	await page.getByRole('searchbox', { name: 'Search notes' }).fill('');
	await expect(row(page, 'Tax papers')).toBeVisible();
});

test('T-NOTES-E2E-002 a saved note has its Markdown copy in the private folder, Files… of the Graft shows it, a delete moves the file to trash, and a permanent delete removes it', async ({ page, request }) => {
	await login(page);
	await openNotes(page);
	await createNote(page, 'Café menu', '# Starters\n\n* soup `daily`', ['food']);

	const copy = () => Object.entries(privateFiles());
	await expect.poll(() => copy().map(([name]) => name)).toEqual([expect.stringMatching(/^notes\/cafe-menu-n[a-z0-9]+\.md$/)]);
	expect(copy()[0][1]).toContain('title: "Café menu"');
	expect(copy()[0][1]).toContain('# Starters\n\n* soup `daily`');

	// The user finds it from the Graft's page.
	const nav = page.getByRole('navigation', { name: 'Chats' });
	await nav.getByRole('button', { name: 'Modules', exact: true }).click();
	await nav.getByRole('dialog', { name: 'Modules', exact: true }).getByRole('button', { name: 'Grafts', exact: true }).click();
	await page.getByRole('group', { name: /graft-notes/ }).getByRole('button', { name: /^Actions for/ }).click();
	await page.getByRole('menuitem', { name: 'Files…' }).click();
	await expect(page.getByRole('dialog', { name: /^Files of/ }).getByText('notes', { exact: true })).toBeVisible();
	await page.keyboard.press('Escape');

	// Edited: the copy follows; deleted: it moves to trash/; deleted for good: it is gone with its row.
	await openNotes(page);
	await row(page, 'Café menu').click();
	await page.getByRole('textbox', { name: 'Note', exact: true }).fill('# Starters\n\n* soup `daily`\n* bread');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect.poll(() => copy()[0]?.[1]).toContain('* bread');
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect.poll(() => copy().map(([name]) => name.split('/')[0])).toEqual(['trash']);
	await page.getByRole('button', { name: 'Trash (1)' }).click();
	await page.getByRole('button', { name: 'Delete permanently', exact: true }).click();
	await page.getByRole('dialog', { name: 'Delete permanently?' }).getByRole('button', { name: 'Delete permanently', exact: true }).click();
	await expect.poll(() => copy()).toEqual([]);
	expect(await dataRows(request, 'notes')).toHaveLength(0);
});

test('T-NOTES-E2E-004 a note file in a granted folder is listed, an edit rewrites that file, and a note copied to the private place is in it', async ({ page, request }) => {
	const file = join(VAULT_DIR, 'ideas.md');
	writeFileSync(
		file,
		'---\nid: "nvault1"\ntitle: "Vault idea"\ngroup: "Projects"\ntags: ["idea"]\ncreatedAt: "2026-01-01T00:00:00.000Z"\nupdatedAt: "2026-01-01T00:00:00.000Z"\n---\n\nfirst words'
	);
	await login(page);
	await openNotes(page);
	await pick(page, 'Place', 'Vault');
	await expect(row(page, 'Vault idea')).toBeVisible();
	await expect(page.getByRole('region', { name: 'Projects (1)' })).toContainText('Vault idea');

	// An edit goes to the file, where the user put it.
	await row(page, 'Vault idea').click();
	await page.getByRole('textbox', { name: 'Note', exact: true }).fill('first words and more');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect.poll(() => readFileSync(file, 'utf8')).toContain('first words and more');
	expect(Object.keys(vaultFiles())).toEqual(['ideas.md']);

	// Copied to Private: a note with a new id in the private place.
	await page.getByRole('button', { name: 'More', exact: true }).click();
	await page.getByRole('menuitem', { name: 'Copy to Private' }).click();
	await pick(page, 'Place', 'Private');
	await expect(row(page, 'Vault idea')).toBeVisible();
	await expect.poll(() => Object.keys(privateFiles())).toEqual([expect.stringMatching(/^notes\/vault-idea-n[a-z0-9]+\.md$/)]);
	const places = (await dataRows(request, 'notes')).map((r) => r.value.place);
	expect(places).toHaveLength(2);
	expect(places).toContain('own');
});

test('T-NOTES-E2E-005 a group made in Manage groups and one made in the note form are rows with their notes, a row folds, the text area has a border, and all of it survives a reload', async ({ page }) => {
	await login(page);
	await openNotes(page);

	await page.getByRole('button', { name: 'Manage groups', exact: true }).click();
	const manage = page.getByRole('dialog', { name: 'Manage groups' });
	await manage.getByRole('textbox', { name: 'New group' }).fill('Work');
	await manage.getByRole('button', { name: 'Create group' }).click();
	await expect(manage).toBeHidden();
	await expect(page.getByText('Group created')).toBeVisible();
	await createNote(page, 'Plan', 'the plan', []);
	await pick(page, 'Group', 'Work');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('region', { name: 'Work (1)' })).toBeVisible();

	// A second group, made while writing the second note.
	await page.getByRole('button', { name: 'New note', exact: true }).first().click();
	await page.getByRole('textbox', { name: 'Title' }).fill('Garden');
	await pick(page, 'Group', '+ New group');
	const row = page.getByRole('group', { name: 'New group', exact: true });
	await row.getByRole('textbox', { name: 'Group name' }).fill('Home');
	await row.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(row).toBeHidden();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('region', { name: 'Home (1)' })).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Note', exact: true })).toHaveCSS('border-top-width', '1px');

	// A row folds to a bar that opens it again.
	await page.getByRole('button', { name: 'Fold Home (1)' }).click();
	await expect(page.getByRole('button', { name: 'Open Home (1)' })).toHaveAttribute('aria-expanded', 'false');

	await page.reload();
	await openNotes(page);
	await expect(page.getByRole('region', { name: 'Work (1)' })).toContainText('Plan');
	await expect(page.getByRole('region', { name: 'Home (1)' })).toContainText('Garden');
});

test('T-NOTES-E2E-003 the Quick tool saves a note, a Draft agent proposal needs approval, and a counts block matches the saved notes', async ({ page, request }) => {
	await login(page);
	// The New note Quick tool, from the home screen.
	await page.getByRole('region', { name: 'Quick tools' }).getByRole('button', { name: 'New note' }).click();
	const form = page.getByRole('dialog', { name: 'New note' });
	await form.getByRole('textbox', { name: 'Title' }).fill('Quick idea');
	await form.getByRole('textbox', { name: 'New tag' }).fill('Ideas');
	await form.getByRole('textbox', { name: 'New tag' }).press('Enter');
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
	const store = new Places(data, () => {
		throw new Error('no folder is read here');
	});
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

test('T-NOTES-E2E-006 the page does not scroll as a whole: the note list scrolls inside its column', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await login(page);
	await openNotes(page);
	for (let i = 1; i <= 12; i++) await createNote(page, `Note ${String(i).padStart(2, '0')}`, `body ${i}`);
	const overflow = await page.evaluate(() => {
		const area = document.querySelector('.scroll') as HTMLElement;
		const column = document.querySelector('[aria-label="Note list"]') as HTMLElement;
		const scroller = [column, ...column.querySelectorAll('*')].find(
			(e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible'
		);
		return {
			area: area.scrollHeight - area.clientHeight,
			doc: document.documentElement.scrollHeight - innerHeight,
			listScrolls: !!scroller
		};
	});
	expect(overflow.area).toBeLessThanOrEqual(1);
	expect(overflow.doc).toBeLessThanOrEqual(1);
	expect(overflow.listScrolls).toBe(true);
});

test('T-NOTES-E2E-007 the New note form fits a 720px window without scrolling; a 520px one scrolls with the last field clear of the footer', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await login(page);
	await openNotes(page);
	const scrolls = () =>
		page.evaluate(() => {
			const region = document.querySelector('[aria-label="Note editor"]') as HTMLElement;
			const scroller = [...region.querySelectorAll('*')].find(
				(e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) && e.clientHeight > 100
			) as HTMLElement;
			return scroller.scrollHeight - scroller.clientHeight;
		});
	await expect(page.getByRole('textbox', { name: 'New tag' })).toBeVisible();
	expect(await scrolls()).toBeLessThanOrEqual(1);
	// The Add tag icon button is as tall as the field beside it.
	const heights = await Promise.all([
		page.getByRole('textbox', { name: 'New tag' }).boundingBox(),
		page.getByRole('button', { name: 'Add tag' }).boundingBox()
	]);
	expect(heights[1]!.height).toBeCloseTo(heights[0]!.height, 0);

	await page.setViewportSize({ width: 1280, height: 520 });
	await expect.poll(scrolls).toBeGreaterThan(1);
	const tag = page.getByRole('textbox', { name: 'New tag' });
	await tag.scrollIntoViewIfNeeded();
	const above = (await tag.boundingBox())!;
	const footer = (await page.getByRole('button', { name: 'Save', exact: true }).boundingBox())!;
	expect(above.y + above.height).toBeLessThanOrEqual(footer.y);
});
