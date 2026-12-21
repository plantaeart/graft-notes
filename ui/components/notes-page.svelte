<script lang="ts">
	// The Notes page: list, search, editor, groups, tags, storage and the one Draft agent button.
	import {
		BaseAlert,
		BaseBadge,
		BaseButton,
		BaseDialog,
		BaseInput,
		BaseRadioGroup,
		BaseActionMenuButton,
		BaseSelect,
		DraftAgentButton,
		ModalColumn,
		ModalColumns,
		ModalRow,
		ModalRows,
		type AfeContext
	} from '$afe';
	import { folderOf } from '../../core/afe-files.ts';
	import { openPlaces } from '../../core/agent.ts';
	import { DraftKind, draftTargets } from '../../core/draft.ts';
	import { groupRows } from '../../core/groups.ts';
	import {
		GroupDelete,
		createGroup,
		deleteGroup,
		deleteTag,
		duplicateNote,
		mergeTag,
		removeNote,
		renameGroup,
		restoreNote,
		trashNote,
		upsertNote,
		type Edit
	} from '../../core/library.ts';
	import { PRIVATE_PLACE, needsMirror, newId, normalizeTag, saveNote, uniqueTags, type Note, type Snapshot } from '../../core/note.ts';
	import type { Places } from '../../core/places.ts';
	import { SortKey, searchNotes } from '../../core/query.ts';
	import { writePlace, writePlaces, type Place } from '../../core/settings.ts';
	import { applyAll, type Problem } from '../../core/store.ts';
	import GroupsDialog from './groups-dialog.svelte';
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
	let store: Places | undefined;
	let places = $state<Place[]>([]);
	let place = $state(PRIVATE_PLACE);
	let fellBack = $state(false);
	/** The cause when the folder of this place cannot be read: its notes show as a read-only copy (R6). */
	let unreadable = $state('');
	let snapshot = $state<Snapshot>(empty());
	let problems = $state<Problem[]>([]);
	let placeProblems = $state<Problem[]>([]);
	let trashOpen = $state(false);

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

	const here = $derived(snapshot.notes.filter((n) => n.place === place));
	const live = $derived(here.filter((n) => !n.trashedAt));
	const trashed = $derived(here.filter((n) => n.trashedAt).sort((a, b) => Date.parse(b.trashedAt!) - Date.parse(a.trashedAt!)));
	const missing = $derived(place === PRIVATE_PLACE ? here.filter(needsMirror).length : 0);
	const readOnly = $derived(unreadable !== '');
	const shown = $derived(
		searchNotes({ ...snapshot, notes: live }, {
			query,
			groupId: groupFilter === ALL ? undefined : groupFilter === NONE ? null : groupFilter,
			tag: tagFilter === ALL ? undefined : tagFilter,
			sort
		})
	);
	const rows = $derived(groupRows(snapshot, shown, afe.t('notes.ungrouped')));
	const groupOptions = $derived(snapshot.groups.map((g) => ({ value: g.id, label: g.name })));
	const groupName = (id: string | null) => (id ? (snapshot.groups.find((g) => g.id === id)?.name ?? '') : afe.t('notes.ungrouped'));
	const stamp = (iso: string) => new Date(iso).toLocaleString(afe.locale(), { dateStyle: 'medium', timeStyle: 'short' });

	async function open_() {
		const opened = await openPlaces({
			data: afe.data,
			roots: await afe.files.roots(),
			filesOf: (id) => folderOf(afe.files, id),
			privateLabel: afe.t('notes.place.private'),
			warn: (cause) => afe.toast(afe.t('notes.mirror.failed', { error: cause }), { tone: 'warning' })
		});
		store = opened.store;
		places = opened.places;
		place = opened.place;
		fellBack = opened.fellBack;
		await writePlaces(afe.data, opened.places);
		await refresh();
	}

	/** The database as it is now; the editor keeps its text: a refresh only replaces the list (R7). */
	async function reload() {
		if (!store) return;
		const loaded = await store.load();
		snapshot = loaded.snapshot;
		problems = loaded.problems;
	}

	/** Brings the place up to date, then shows it: the copies of the private place are caught up, a granted folder is read (S-NOTES-002 R4, R5). */
	async function refresh() {
		if (!store) return;
		try {
			if (place === PRIVATE_PLACE) {
				unreadable = '';
				placeProblems = [];
				await store.catchUp();
			} else {
				const synced = await store.syncPlace(place);
				unreadable = synced.unreadable ?? '';
				placeProblems = synced.problems;
			}
			await reload();
			failure = '';
		} catch (err) {
			failure = message(err);
		}
	}

	$effect(() => {
		open_()
			.catch((err) => (failure = message(err)))
			.finally(() => {
				loading = false;
				if (!form) show(null);
			});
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
			await reload();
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

	/** Delete moves a note to the trash of its place: no question, the user can restore it (R7). */
	async function trash() {
		const id = form?.origin?.id;
		if (!id) return;
		if (await commit(trashNote(snapshot, id, new Date().toISOString()))) {
			show(null);
			afe.toast(afe.t('notes.trash.moved'), { tone: 'success' });
		}
	}

	async function restore(id: string) {
		await commit(restoreNote(snapshot, id));
	}

	/** Removing for good is the one step that asks (R7, I1). */
	let purging = $state<Note[] | null>(null);
	async function confirmPurge() {
		const notes = purging;
		purging = null;
		if (!notes?.length) return;
		let snap = snapshot;
		const changes: Edit['changes'] = [];
		for (const n of notes) {
			const edit = removeNote(snap, n.id);
			snap = edit.snapshot;
			changes.push(...edit.changes);
		}
		if (await commit({ snapshot: snap, changes }) && form?.origin && notes.some((n) => n.id === form!.origin!.id)) show(null);
	}

	// Groups
	let groupsOpen = $state(false);
	let focusNewGroup = $state(false);
	let groupDeleting = $state<{ id: string; name: string; count: number; action: string } | null>(null);
	const liveCount = (id: string) => snapshot.notes.filter((n) => n.groupId === id && !n.trashedAt).length;

	/** The group `name` (checked by the callers), then a toast: its id, or `null` when the write failed. */
	async function makeGroup(name: string): Promise<string | null> {
		const made = createGroup(snapshot, name, () => newId('g'));
		if (!made.ok) {
			afe.toast(afe.t(`notes.error.${made.errors[0]}`), { tone: 'danger' });
			return null;
		}
		if (!(await commit(made.value))) return null;
		afe.toast(afe.t('notes.groups.created'), { tone: 'success' });
		return made.value.group.id;
	}
	/** A rename: the reason it was refused, or `null`. */
	async function renameGroupTo(id: string, name: string): Promise<string | null> {
		const done = renameGroup(snapshot, id, name);
		if (!done.ok) return done.errors[0];
		await commit(done.value);
		return null;
	}
	function askDeleteGroup(id: string) {
		const g = snapshot.groups.find((x) => x.id === id);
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
			if (form?.groupId === pending.id) form.groupId = form.base.groupId = null;
			if (dropped && form?.origin && !snapshot.notes.some((n) => n.id === form!.origin!.id)) show(null);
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

	// Places (S-NOTES-002)
	const otherPlaces = $derived(places.filter((p) => p.id !== place).map((p) => ({ value: p.id, label: p.label })));
	let placeChoice = $state(PRIVATE_PLACE);
	// The select follows the place; a change the user cancels (Keep editing) puts it back.
	$effect(() => {
		if (discarding === null) placeChoice = place;
	});
	let target = $state('');
	$effect(() => {
		if (!otherPlaces.some((o) => o.value === target)) target = otherPlaces[0]?.value ?? '';
	});

	function choose(next: string) {
		if (next === place) return;
		leaving(async () => {
			show(null);
			trashOpen = false;
			place = next;
			groupFilter = tagFilter = ALL;
			await writePlace(afe.data, next);
			await refresh();
		});
	}

	/** The "More" menu of the open note: copy or move it to each other place (S-NOTES-004 R12). */
	const moreItems = $derived(
		otherPlaces.flatMap((p) => [
			{ value: `copy:${p.value}`, name: afe.t('notes.transfer.copyTo', { place: p.label }), icon: 'copy' as const, disabled: dirty },
			{ value: `move:${p.value}`, name: afe.t('notes.transfer.moveTo', { place: p.label }), icon: 'arrow-right' as const, disabled: dirty || readOnly }
		])
	);
	function more(value: string) {
		const [kind, id] = value.split(':', 2);
		target = id;
		void transfer(kind === 'move' ? 'move' : 'copy');
	}

	async function transfer(kind: 'copy' | 'move') {
		const note = snapshot.notes.find((n) => n.id === form?.origin?.id);
		if (!store || !note || !target) return;
		try {
			if (kind === 'copy') await store.copyTo(note, target);
			else {
				await store.moveTo(note, target);
				show(null);
			}
			await reload();
			afe.toast(afe.t(kind === 'copy' ? 'notes.transfer.copied' : 'notes.transfer.moved'), { tone: 'success' });
		} catch (err) {
			afe.toast(message(err), { tone: 'danger' });
			await reload();
		}
	}

	async function rebuild() {
		if (!store) return;
		const done = await store.catchUp({ rebuild: true });
		await reload();
		afe.toast(afe.t('notes.mirror.rebuilt', { count: done.written }), { tone: done.failed ? 'warning' : 'success' });
	}

	const reasons = (code: string) => afe.t(`notes.problems.${code}`);
	const allProblems = $derived([...problems, ...placeProblems]);

	const targets = $derived(
		draftTargets({
			place,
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
		<div class="storage" role="group" aria-label={afe.t('notes.place.label')}>
			{#if places.length > 1}
				<BaseSelect label={afe.t('notes.place.label')} options={places.map((p) => ({ value: p.id, label: p.label }))} bind:value={placeChoice} onchange={choose} />
			{/if}
			<BaseButton variant="secondary" icon="trash-2" onclick={() => (trashOpen = !trashOpen)}>
				{trashOpen ? afe.t('notes.trash.back') : afe.t('notes.trash.show', { count: trashed.length })}
			</BaseButton>
			{#if place === PRIVATE_PLACE}
				{#if missing}<span class="hint">{afe.t('notes.mirror.missing', { count: missing })}</span>{/if}
				<BaseButton variant="secondary" onclick={rebuild}>{afe.t('notes.mirror.rebuild')}</BaseButton>
			{/if}
		</div>
		<div class="actions">
			<DraftAgentButton {afe} {targets} size="md" focus={DraftKind.Note} />
			<BaseButton variant="secondary" icon="plus" disabled={readOnly} onclick={() => ((focusNewGroup = true), (groupsOpen = true))}>{afe.t('notes.groups.newName')}</BaseButton>
			<BaseButton variant="primary" icon="file-text" disabled={readOnly || trashOpen} onclick={() => leaving(() => show(null))}>{afe.t('notes.new')}</BaseButton>
		</div>
	</header>

	{#if failure}<BaseAlert tone="danger">{failure}</BaseAlert>{/if}
	{#if fellBack}<BaseAlert tone="warning">{afe.t('notes.place.fellBack')}</BaseAlert>{/if}
	{#if readOnly}<BaseAlert tone="warning">{afe.t('notes.place.unreadable', { cause: unreadable })}</BaseAlert>{/if}
	{#if allProblems.length}
		<BaseAlert tone="warning" title={afe.t('notes.problems.title', { count: allProblems.length })}>
			<ul class="problems">
				{#each allProblems as problem (problem.path)}
					<li><code>{problem.path}</code>: {reasons(problem.reason)}</li>
				{/each}
			</ul>
		</BaseAlert>
	{/if}

	<div class="boxed">
		<ModalColumns>
			<ModalColumn title={afe.t('notes.columns.notes')} label={afe.t('notes.columns.notesLabel')}>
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
					<BaseButton variant="secondary" onclick={() => ((focusNewGroup = false), (groupsOpen = true))}>{afe.t('notes.groups.manage')}</BaseButton>
					<BaseButton variant="secondary" onclick={() => (tagsOpen = true)}>{afe.t('notes.tags.manage')}</BaseButton>
				</div>

				{#if trashOpen}
					{#if !trashed.length}
						<p class="hint">{afe.t('notes.trash.empty')}</p>
					{:else}
						<BaseButton variant="danger" disabled={readOnly} onclick={() => (purging = [...trashed])}>{afe.t('notes.trash.emptyAll')}</BaseButton>
					{/if}
					<ul class="plain" aria-label={afe.t('notes.trash.list')}>
						{#each trashed as note (note.id)}
							<li class="trashed">
								<span class="row">
									<strong>{note.title}</strong>
									<span class="meta">{stamp(note.trashedAt!)}</span>
								</span>
								<span class="buttons">
									<BaseButton variant="secondary" disabled={readOnly} onclick={() => restore(note.id)}>{afe.t('notes.trash.restore')}</BaseButton>
									<BaseButton variant="danger" disabled={readOnly} onclick={() => (purging = [note])}>{afe.t('notes.trash.deleteForever')}</BaseButton>
								</span>
							</li>
						{/each}
					</ul>
				{:else}
					{#if loading}
						<p class="hint">{afe.t('notes.loading')}</p>
					{:else if !shown.length}
						<p class="hint">{live.length ? afe.t('notes.emptyFiltered') : afe.t('notes.empty')}</p>
					{/if}
					<ModalRows>
						{#each rows as row (row.id ?? 'none')}
							<ModalRow title={`${row.name} (${row.notes.length})`}>
								<ul class="plain" aria-label={row.name}>
									{#each row.notes as note (note.id)}
										<li>
											<button class="row" class:current={form?.origin?.id === note.id} aria-current={form?.origin?.id === note.id} onclick={() => leaving(() => show(note))}>
												<strong>{note.title}</strong>
												<span class="meta">{stamp(note.updatedAt)}{#if note.tags.length} · {note.tags.join(', ')}{/if}</span>
											</button>
										</li>
									{/each}
								</ul>
							</ModalRow>
						{/each}
					</ModalRows>
				{/if}
			</ModalColumn>

			<ModalColumn title={afe.t('notes.columns.note')} label={afe.t('notes.columns.noteLabel')} grow={1.4}>
				{#if form}
					<div class="noteform">
					<h3>{form.origin ? afe.t('notes.editor.edit') : afe.t('notes.editor.create')}</h3>
					{#if formErrors.length}
						<BaseAlert tone="danger">{#each formErrors as error (error)}<p>{error}</p>{/each}</BaseAlert>
					{/if}
					<NoteFields {afe} bind:value={form} groups={snapshot.groups} tags={snapshot.tags} creategroup={makeGroup} stretch />
					{#if dirty}<BaseBadge tone="warning">{afe.t('notes.editor.unsaved')}</BaseBadge>{/if}
					</div>
				{/if}
				{#snippet actions()}
					{#if form}
						<div class="buttons">
							<BaseButton variant="primary" loading={saving} disabled={readOnly} onclick={save}>{afe.t('notes.save')}</BaseButton>
							<BaseButton variant="secondary" disabled={!form.origin || dirty || readOnly} onclick={duplicate}>{afe.t('notes.duplicate')}</BaseButton>
							<BaseButton variant="danger" disabled={!form.origin || readOnly} onclick={trash}>{afe.t('notes.delete')}</BaseButton>
							{#if form.origin && otherPlaces.length}
								<BaseActionMenuButton
									size="md"
									label={afe.t('notes.transfer.more')}
									menuLabel={afe.t('notes.transfer.moreMenu')}
									items={moreItems}
									onselect={more}
								/>
							{/if}
							<BaseButton variant="ghost" onclick={() => leaving(() => (show(null)))}>{afe.t('notes.close')}</BaseButton>
						</div>
					{/if}
				{/snippet}
			</ModalColumn>
		</ModalColumns>
	</div>
</div>

<BaseDialog open={purging !== null} title={afe.t('notes.trash.purgeTitle')} onclose={() => (purging = null)}>
	{#if purging}<p>{afe.t('notes.trash.purgeBody', { count: purging.length })}</p>{/if}
	{#snippet actions()}
		<BaseButton variant="secondary" onclick={() => (purging = null)}>{afe.t('notes.cancel')}</BaseButton>
		<BaseButton variant="danger" onclick={confirmPurge}>{afe.t('notes.trash.deleteForever')}</BaseButton>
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

<GroupsDialog
	{afe}
	bind:open={groupsOpen}
	groups={snapshot.groups}
	count={liveCount}
	focusNew={focusNewGroup}
	oncreate={async (name) => (await makeGroup(name)) !== null}
	onrename={renameGroupTo}
	ondelete={askDeleteGroup}
/>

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

<style>
	.notes {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		height: 100%;
		/* A window too short for the header and the columns scrolls here, never as a whole page. */
		overflow-y: auto;
		color: var(--afe-fg);
	}
	.top {
		display: flex;
		align-items: end;
		justify-content: space-between;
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
	.trashed {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--afe-border);
		border-radius: var(--afe-radius);
		background: var(--afe-surface);
	}
	.trashed .row {
		border: 0;
		padding: 0;
		width: auto;
	}
	.storage,
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: end;
	}
	/* The form takes the column's height (its text area the rest); too short a column scrolls, with room under the last field (R13). */
	.noteform {
		display: flex;
		flex: 1 0 auto;
		flex-direction: column;
		gap: 0.6rem;
		padding-bottom: 0.5rem;
	}
	.boxed {
		display: flex;
		flex: 1;
		min-height: 22rem;
	}
	.plain,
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
</style>
