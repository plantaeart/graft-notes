<script lang="ts">
	// The Notes page: list, search, editor, groups, tags, storage and the one Draft agent button.
	import {
		BaseAlert,
		BaseBadge,
		BaseButton,
		BaseDialog,
		BaseInput,
		BaseRadioGroup,
		BaseSelect,
		DraftAgentButton,
		type AfeContext
	} from '$afe';
	import { folderOf } from '../../core/afe-files.ts';
	import { openActive } from '../../core/agent.ts';
	import { DraftKind, draftTargets } from '../../core/draft.ts';
	import { FilesStore } from '../../core/files-store.ts';
	import { DatabaseStore } from '../../core/database-store.ts';
	import {
		GroupDelete,
		createGroup,
		deleteGroup,
		deleteTag,
		duplicateNote,
		mergeTag,
		removeNote,
		renameGroup,
		upsertNote,
		type Edit
	} from '../../core/library.ts';
	import { moveNotes, previewMove, type MovePreview } from '../../core/move.ts';
	import { newId, normalizeTag, saveNote, uniqueTags, type Note, type Snapshot } from '../../core/note.ts';
	import { SortKey, searchNotes } from '../../core/query.ts';
	import { writableRoots, writeSettings, type Root, type Settings } from '../../core/settings.ts';
	import { StoreKind, applyAll, type NotesStore, type Problem } from '../../core/store.ts';
	import NoteFields from './note-fields.svelte';

	let { afe }: { props?: Record<string, unknown>; afe: AfeContext } = $props();

	type Fields = { title: string; body: string; groupId: string | null; tags: string[] };
	type Form = Fields & { origin: Note | null; base: Fields };

	const ALL = 'all';
	const NONE = 'none';
	const empty = (): Snapshot => ({ notes: [], groups: [], tags: [] });
	const ids = () => ({ now: new Date().toISOString(), newId: () => newId('n'), newGroupId: () => newId('g') });
	const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

	let loading = $state(true);
	let failure = $state('');
	let store: NotesStore | undefined;
	let settings = $state<Settings>({ store: StoreKind.Database });
	let fellBack = $state(false);
	let roots = $state<Root[]>([]);
	let snapshot = $state<Snapshot>(empty());
	let problems = $state<Problem[]>([]);

	let query = $state('');
	let groupFilter = $state(ALL);
	let tagFilter = $state(ALL);
	let sort = $state<SortKey>(SortKey.Updated);

	let form = $state<Form | null>(null);
	let formErrors = $state<string[]>([]);
	let saving = $state(false);

	const sameFields = (a: Fields, b: Fields) =>
		a.title === b.title && a.body === b.body && a.groupId === b.groupId && a.tags.join('\n') === b.tags.join('\n');
	const dirty = $derived(form !== null && !sameFields(form, form.base));

	const shown = $derived(
		searchNotes(snapshot, {
			query,
			groupId: groupFilter === ALL ? undefined : groupFilter === NONE ? null : groupFilter,
			tag: tagFilter === ALL ? undefined : tagFilter,
			sort
		})
	);
	const groupName = (id: string | null) => (id ? (snapshot.groups.find((g) => g.id === id)?.name ?? '') : afe.t('notes.ungrouped'));
	const stamp = (iso: string) => new Date(iso).toLocaleString(afe.locale(), { dateStyle: 'medium', timeStyle: 'short' });

	async function open_() {
		const granted = await afe.files.roots();
		roots = granted;
		const active = await openActive({ data: afe.data, roots: granted, filesOf: (id) => folderOf(afe.files, id) });
		store = active.store;
		settings = active.settings;
		fellBack = active.fellBack;
		await refresh();
	}

	/** Reads the store again. The editor keeps its text: a refresh only replaces the list (R7). */
	async function refresh() {
		if (!store) return;
		try {
			const loaded = await store.load();
			snapshot = loaded.snapshot;
			problems = loaded.problems;
			failure = '';
		} catch (err) {
			failure = message(err);
		}
	}

	$effect(() => {
		open_()
			.catch((err) => (failure = message(err)))
			.finally(() => (loading = false));
		const again = () => {
			if (!saving) void refresh();
		};
		window.addEventListener('focus', again);
		const timer = setInterval(again, 30_000);
		return () => {
			window.removeEventListener('focus', again);
			clearInterval(timer);
		};
	});

	// Closing the tab or the page with unsaved text asks first.
	$effect(() => {
		if (!dirty) return;
		const ask = (e: BeforeUnloadEvent) => e.preventDefault();
		window.addEventListener('beforeunload', ask);
		return () => window.removeEventListener('beforeunload', ask);
	});

	/** Writes an edit to the store, then shows it. A failure shows its message and reads the store again: some writes may have happened. */
	async function commit(edit: Edit): Promise<boolean> {
		if (!store) return false;
		try {
			await applyAll(store, edit.changes);
			snapshot = edit.snapshot;
			return true;
		} catch (err) {
			afe.toast(message(err), { tone: 'danger' });
			await refresh();
			return false;
		}
	}

	const fieldsOf = (n: Note | null): Fields => ({ title: n?.title ?? '', body: n?.body ?? '', groupId: n?.groupId ?? null, tags: [...(n?.tags ?? [])] });
	function show(note: Note | null) {
		const base = fieldsOf(note);
		form = { ...structuredClone(base), origin: note, base };
		formErrors = [];
	}

	/** Runs `go` now, or after the user agreed to throw away the unsaved text. */
	let discarding = $state<(() => void) | null>(null);
	function leaving(go: () => void) {
		if (dirty) discarding = go;
		else go();
	}

	async function save() {
		if (!form) return;
		saving = true;
		try {
			const current = form;
			const existing = snapshot.notes.find((n) => n.id === current.origin?.id) ?? current.origin ?? undefined;
			const saved = saveNote(existing, current, ids());
			if (!saved.ok) {
				formErrors = saved.errors.map((code) => afe.t(`notes.error.${code}`));
				return;
			}
			if (await commit(upsertNote(snapshot, saved.value))) {
				const note = snapshot.notes.find((n) => n.id === saved.value.id) ?? saved.value;
				show(note);
				afe.toast(afe.t('notes.saved'), { tone: 'success' });
			}
		} finally {
			saving = false;
		}
	}

	async function duplicate() {
		const id = form?.origin?.id;
		if (!id) return;
		const copy = duplicateNote(snapshot, id, { ...ids(), suffix: afe.t('notes.copySuffix') });
		if (!copy.ok) return;
		if (await commit(copy.value)) show(copy.value.note);
	}

	let deleting = $state<Note | null>(null);
	async function confirmDelete() {
		const note = deleting;
		deleting = null;
		if (!note) return;
		if (await commit(removeNote(snapshot, note.id)) && form?.origin?.id === note.id) form = null;
	}

	// Groups
	let groupsOpen = $state(false);
	let newGroup = $state('');
	let groupPick = $state('');
	let groupRename = $state('');
	let groupError = $state('');
	let groupDeleting = $state<{ id: string; name: string; count: number; action: string } | null>(null);
	const groupOptions = $derived(snapshot.groups.map((g) => ({ value: g.id, label: g.name })));

	async function addGroup() {
		const made = createGroup(snapshot, newGroup, () => newId('g'));
		if (!made.ok) return void (groupError = afe.t(`notes.error.${made.errors[0]}`));
		groupError = '';
		if (await commit(made.value)) {
			newGroup = '';
			groupPick = made.value.group.id;
		}
	}
	async function renameSelectedGroup() {
		const done = renameGroup(snapshot, groupPick, groupRename);
		if (!done.ok) return void (groupError = afe.t(`notes.error.${done.errors[0]}`));
		groupError = '';
		if (await commit(done.value)) groupRename = '';
	}
	function askDeleteGroup() {
		const g = snapshot.groups.find((x) => x.id === groupPick);
		if (!g) return;
		const count = snapshot.notes.filter((n) => n.groupId === g.id).length;
		groupDeleting = { id: g.id, name: g.name, count, action: GroupDelete.Ungroup };
	}
	async function confirmDeleteGroup() {
		const pending = groupDeleting;
		groupDeleting = null;
		if (!pending) return;
		const dropped = pending.action === GroupDelete.DeleteNotes;
		if (await commit(deleteGroup(snapshot, pending.id, dropped ? GroupDelete.DeleteNotes : GroupDelete.Ungroup))) {
			if (groupFilter === pending.id) groupFilter = ALL;
			groupPick = '';
			if (form?.groupId === pending.id) form.groupId = form.base.groupId = null;
			if (dropped && form?.origin && !snapshot.notes.some((n) => n.id === form!.origin!.id)) form = null;
		}
	}

	// Tags
	let tagsOpen = $state(false);
	let tagPick = $state('');
	let tagRename = $state('');
	let tagMerge = $state('');
	const tagOptions = $derived(snapshot.tags.map((t) => ({ value: t, label: t })));
	const useCount = (tag: string) => snapshot.notes.filter((n) => n.tags.includes(tag)).length;

	/** The open note follows a tag that was renamed, merged or removed (`into` empty: removed). */
	function retag(from: string, into: string) {
		if (!form) return;
		const map = (tags: string[]) => uniqueTags(tags.flatMap((t) => (t === from ? (into ? [into] : []) : [t])));
		form.tags = map(form.tags);
		form.base.tags = map(form.base.tags);
	}
	async function mergeSelected(into: string) {
		const from = tagPick;
		const target = normalizeTag(into);
		if (!from || !target || target === from) return;
		if (await commit(mergeTag(snapshot, from, target))) {
			retag(from, target);
			if (tagFilter === from) tagFilter = target;
			tagPick = target;
			tagRename = '';
			tagMerge = '';
		}
	}
	async function removeSelectedTag() {
		const from = tagPick;
		if (from && (await commit(deleteTag(snapshot, from)))) {
			retag(from, '');
			if (tagFilter === from) tagFilter = ALL;
			tagPick = '';
		}
	}

	// Storage (S-NOTES-002)
	const storeOf = (kind: string, root?: string): NotesStore =>
		kind === StoreKind.Files && root ? new FilesStore(folderOf(afe.files, root), afe.data) : new DatabaseStore(afe.data);
	const writable = $derived(writableRoots(roots));
	let choice = $state<string>(StoreKind.Database);
	let rootChoice = $state('');
	$effect(() => {
		choice = settings.store;
		rootChoice = settings.root ?? '';
	});
	const storageOptions = $derived([
		{ value: StoreKind.Database, label: afe.t('notes.storage.database') },
		...(writable.length ? [{ value: StoreKind.Files, label: afe.t('notes.storage.files') }] : [])
	]);
	let moving = $state<{ settings: Settings; preview: MovePreview; error: string; busy: boolean } | null>(null);

	async function proposeMove(kind: string, root: string) {
		const target: Settings = kind === StoreKind.Files ? { store: StoreKind.Files, root: root || writable[0]?.id } : { store: StoreKind.Database };
		if (target.store === settings.store && target.root === settings.root) return;
		try {
			const there = (await storeOf(target.store, target.root).load()).snapshot;
			moving = { settings: target, preview: previewMove(snapshot, there), error: '', busy: false };
		} catch (err) {
			afe.toast(message(err), { tone: 'danger' });
			choice = settings.store;
		}
	}
	function cancelMove() {
		moving = null;
		choice = settings.store;
		rootChoice = settings.root ?? '';
	}
	async function confirmMove() {
		if (!moving) return;
		const target = moving.settings;
		moving.busy = true;
		const dest = storeOf(target.store, target.root);
		const done = await moveNotes({ snapshot, dest, activate: () => writeSettings(afe.data, target) });
		if (!moving) return;
		if (!done.ok) {
			moving.busy = false;
			moving.error = done.error;
			return;
		}
		moving = null;
		store = dest;
		settings = target;
		fellBack = false;
		await refresh();
		afe.toast(afe.t('notes.storage.moved'), { tone: 'success' });
	}

	const reasons = (code: string) => afe.t(`notes.problems.${code}`);

	const targets = $derived(
		draftTargets({
			snapshot: () => snapshot,
			commit: async (edit) => {
				if (!(await commit(edit))) throw new Error(afe.t('notes.draft.writeFailed'));
			},
			clock: () => ({ now: new Date().toISOString(), newGroupId: () => newId('g') }),
			labels: {
				[DraftKind.Note]: { label: afe.t('notes.draft.note.label'), description: afe.t('notes.draft.note.description') },
				[DraftKind.Group]: { label: afe.t('notes.draft.group.label'), description: afe.t('notes.draft.group.description') },
				[DraftKind.Tag]: { label: afe.t('notes.draft.tag.label'), description: afe.t('notes.draft.tag.description') }
			},
			explain: (code, detail) => afe.t(`notes.error.${code}`, { detail: detail ?? '' })
		})
	);
</script>

<div class="notes">
	<header class="top">
		<div class="actions">
			<DraftAgentButton {afe} {targets} focus={DraftKind.Note} />
			<BaseButton variant="primary" icon="file-text" onclick={() => leaving(() => show(null))}>{afe.t('notes.new')}</BaseButton>
		</div>
	</header>

	{#if failure}<BaseAlert tone="danger">{failure}</BaseAlert>{/if}
	{#if fellBack}<BaseAlert tone="warning">{afe.t('notes.storage.fellBack')}</BaseAlert>{/if}
	{#if problems.length}
		<BaseAlert tone="warning" title={afe.t('notes.problems.title', { count: problems.length })}>
			<ul class="problems">
				{#each problems as problem (problem.path)}
					<li><code>{problem.path}</code>: {reasons(problem.reason)}</li>
				{/each}
			</ul>
		</BaseAlert>
	{/if}

	<div class="storage" role="group" aria-label={afe.t('notes.storage.label')}>
		<BaseSelect
			label={afe.t('notes.storage.label')}
			options={storageOptions}
			bind:value={choice}
			onchange={(v) => proposeMove(v, rootChoice)}
		/>
		{#if choice === StoreKind.Files && writable.length > 1}
			<BaseSelect
				label={afe.t('notes.storage.folder')}
				options={writable.map((r) => ({ value: r.id, label: r.label }))}
				bind:value={rootChoice}
				onchange={(v) => proposeMove(StoreKind.Files, v)}
			/>
		{/if}
		{#if !writable.length}<p class="hint">{afe.t('notes.storage.noFolder')}</p>{/if}
	</div>

	<div class="tools">
		<BaseInput type="search" label={afe.t('notes.search')} bind:value={query} />
		<BaseSelect
			label={afe.t('notes.filter.group')}
			bind:value={groupFilter}
			options={[{ value: ALL, label: afe.t('notes.filter.all') }, { value: NONE, label: afe.t('notes.ungrouped') }, ...groupOptions]}
		/>
		<BaseSelect
			label={afe.t('notes.filter.tag')}
			bind:value={tagFilter}
			options={[{ value: ALL, label: afe.t('notes.filter.all') }, ...tagOptions]}
		/>
		<BaseSelect
			label={afe.t('notes.sort.label')}
			bind:value={sort}
			options={[
				{ value: SortKey.Updated, label: afe.t('notes.sort.updated') },
				{ value: SortKey.Created, label: afe.t('notes.sort.created') },
				{ value: SortKey.Title, label: afe.t('notes.sort.title') }
			]}
		/>
		<BaseButton variant="secondary" onclick={() => (groupsOpen = true)}>{afe.t('notes.groups.manage')}</BaseButton>
		<BaseButton variant="secondary" onclick={() => (tagsOpen = true)}>{afe.t('notes.tags.manage')}</BaseButton>
	</div>

	<div class="cols">
		<div class="list">
			{#if loading}
				<p class="hint">{afe.t('notes.loading')}</p>
			{:else if !shown.length}
				<p class="hint">{snapshot.notes.length ? afe.t('notes.emptyFiltered') : afe.t('notes.empty')}</p>
			{/if}
			<ul aria-label={afe.t('notes.list')}>
				{#each shown as note (note.id)}
					<li>
						<button class="row" class:current={form?.origin?.id === note.id} aria-current={form?.origin?.id === note.id} onclick={() => leaving(() => show(note))}>
							<strong>{note.title}</strong>
							<span class="meta">
								{groupName(note.groupId)} · {stamp(note.updatedAt)}{#if note.tags.length} · {note.tags.join(', ')}{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>

		<div class="editor">
			{#if form}
				<h3>{form.origin ? afe.t('notes.editor.edit') : afe.t('notes.editor.create')}</h3>
				{#if formErrors.length}
					<BaseAlert tone="danger">{#each formErrors as error (error)}<p>{error}</p>{/each}</BaseAlert>
				{/if}
				<NoteFields {afe} bind:value={form} groups={snapshot.groups} />
				{#if dirty}<BaseBadge tone="warning">{afe.t('notes.editor.unsaved')}</BaseBadge>{/if}
				<div class="buttons">
					<BaseButton variant="primary" loading={saving} onclick={save}>{afe.t('notes.save')}</BaseButton>
					<BaseButton variant="secondary" disabled={!form.origin || dirty} onclick={duplicate}>{afe.t('notes.duplicate')}</BaseButton>
					<BaseButton variant="danger" disabled={!form.origin} onclick={() => (deleting = snapshot.notes.find((n) => n.id === form?.origin?.id) ?? form?.origin ?? null)}>
						{afe.t('notes.delete')}
					</BaseButton>
					<BaseButton variant="ghost" onclick={() => leaving(() => (form = null))}>{afe.t('notes.close')}</BaseButton>
				</div>
			{:else}
				<p class="hint">{afe.t('notes.editor.none')}</p>
			{/if}
		</div>
	</div>
</div>

<BaseDialog open={deleting !== null} title={afe.t('notes.deleteTitle')} onclose={() => (deleting = null)}>
	{#if deleting}<p>{afe.t('notes.deleteBody', { title: deleting.title })}</p>{/if}
	{#snippet actions()}
		<BaseButton variant="secondary" onclick={() => (deleting = null)}>{afe.t('notes.cancel')}</BaseButton>
		<BaseButton variant="danger" onclick={confirmDelete}>{afe.t('notes.delete')}</BaseButton>
	{/snippet}
</BaseDialog>

<BaseDialog open={discarding !== null} title={afe.t('notes.discardTitle')} onclose={() => (discarding = null)}>
	<p>{afe.t('notes.discardBody')}</p>
	{#snippet actions()}
		<BaseButton variant="secondary" onclick={() => (discarding = null)}>{afe.t('notes.keepEditing')}</BaseButton>
		<BaseButton
			variant="danger"
			onclick={() => {
				const go = discarding;
				discarding = null;
				go?.();
			}}>{afe.t('notes.discard')}</BaseButton
		>
	{/snippet}
</BaseDialog>

<BaseDialog bind:open={groupsOpen} title={afe.t('notes.groups.manage')}>
	{#if groupError}<BaseAlert tone="danger">{groupError}</BaseAlert>{/if}
	<div class="stack">
		<div class="inline">
			<BaseInput label={afe.t('notes.groups.newName')} bind:value={newGroup} />
			<BaseButton variant="primary" disabled={!newGroup.trim()} onclick={addGroup}>{afe.t('notes.groups.create')}</BaseButton>
		</div>
		<BaseSelect label={afe.t('notes.groups.pick')} options={groupOptions} bind:value={groupPick} />
		{#if groupPick}
			<div class="inline">
				<BaseInput label={afe.t('notes.groups.renameTo')} bind:value={groupRename} />
				<BaseButton variant="secondary" disabled={!groupRename.trim()} onclick={renameSelectedGroup}>{afe.t('notes.groups.rename')}</BaseButton>
			</div>
			<BaseButton variant="danger" onclick={askDeleteGroup}>{afe.t('notes.groups.delete')}</BaseButton>
		{/if}
	</div>
</BaseDialog>

<BaseDialog open={groupDeleting !== null} title={afe.t('notes.groups.deleteTitle', { name: groupDeleting?.name ?? '' })} onclose={() => (groupDeleting = null)}>
	{#if groupDeleting}
		{#if groupDeleting.count}
			<p>{afe.t('notes.groups.deleteChoose', { count: groupDeleting.count })}</p>
			<BaseRadioGroup
				label={afe.t('notes.groups.deleteChoice')}
				hideLabel
				bind:value={groupDeleting.action}
				options={[
					{ value: GroupDelete.Ungroup, label: afe.t('notes.groups.toUngrouped') },
					{ value: GroupDelete.DeleteNotes, label: afe.t('notes.groups.deleteNotes') }
				]}
			/>
		{:else}
			<p>{afe.t('notes.groups.deleteEmpty')}</p>
		{/if}
	{/if}
	{#snippet actions()}
		<BaseButton variant="secondary" onclick={() => (groupDeleting = null)}>{afe.t('notes.cancel')}</BaseButton>
		<BaseButton variant="danger" onclick={confirmDeleteGroup}>{afe.t('notes.groups.delete')}</BaseButton>
	{/snippet}
</BaseDialog>

<BaseDialog bind:open={tagsOpen} title={afe.t('notes.tags.manage')}>
	<div class="stack">
		<BaseSelect label={afe.t('notes.tags.pick')} options={tagOptions} bind:value={tagPick} />
		{#if tagPick}
			<p class="hint">{afe.t('notes.tags.uses', { count: useCount(tagPick) })}</p>
			<div class="inline">
				<BaseInput label={afe.t('notes.tags.renameTo')} bind:value={tagRename} />
				<BaseButton variant="secondary" disabled={!normalizeTag(tagRename)} onclick={() => mergeSelected(tagRename)}>{afe.t('notes.tags.rename')}</BaseButton>
			</div>
			<div class="inline">
				<BaseSelect label={afe.t('notes.tags.mergeInto')} options={tagOptions.filter((o) => o.value !== tagPick)} bind:value={tagMerge} />
				<BaseButton variant="secondary" disabled={!tagMerge} onclick={() => mergeSelected(tagMerge)}>{afe.t('notes.tags.merge')}</BaseButton>
			</div>
			<BaseButton variant="danger" onclick={removeSelectedTag}>{afe.t('notes.tags.delete')}</BaseButton>
		{/if}
	</div>
</BaseDialog>

<BaseDialog
	open={moving !== null}
	title={afe.t('notes.storage.moveTitle', { store: moving?.settings.store === StoreKind.Files ? afe.t('notes.storage.files') : afe.t('notes.storage.database') })}
	onclose={cancelMove}
>
	{#if moving}
		<p>{afe.t('notes.storage.preview', { notes: moving.preview.notes, groups: moving.preview.groups, tags: moving.preview.tags })}</p>
		{#if moving.preview.overwrites}<p>{afe.t('notes.storage.overwrites', { count: moving.preview.overwrites })}</p>{/if}
		<p class="hint">{afe.t('notes.storage.keepsOld')}</p>
		{#if moving.error}<BaseAlert tone="danger">{afe.t('notes.storage.failed', { error: moving.error })}</BaseAlert>{/if}
	{/if}
	{#snippet actions()}
		<BaseButton variant="secondary" onclick={cancelMove}>{afe.t('notes.cancel')}</BaseButton>
		<BaseButton variant="primary" loading={moving?.busy} onclick={confirmMove}>{afe.t('notes.storage.move')}</BaseButton>
	{/snippet}
</BaseDialog>

<style>
	.notes {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		color: var(--afe-fg);
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 1rem;
		flex-wrap: wrap;
	}
	h3 {
		margin: 0;
	}
	.actions,
	.buttons,
	.inline {
		display: flex;
		gap: 0.5rem;
		align-items: end;
		flex-wrap: wrap;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.storage,
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: end;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
		gap: 1.25rem;
		align-items: start;
	}
	@media (max-width: 800px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.list ul,
	.problems {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.row {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		width: 100%;
		text-align: left;
		padding: 0.625rem 0.75rem;
		border: 1px solid var(--afe-border);
		border-radius: var(--afe-radius);
		background: var(--afe-surface);
		color: inherit;
		cursor: pointer;
	}
	.row.current {
		border-color: var(--afe-accent);
	}
	.meta,
	.hint {
		color: var(--afe-muted);
		font-size: 0.875em;
		margin: 0;
	}
	.editor {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
