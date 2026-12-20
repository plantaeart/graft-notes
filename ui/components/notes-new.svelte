<script lang="ts">
	// Quick tool: a small form that saves a note through the active store, with the same rules as the Notes page.
	import { BaseAlert, BaseButton, BaseDialog, type AfeContext } from '$afe';
	import { folderOf } from '../../core/afe-files.ts';
	import { openPlaces } from '../../core/agent.ts';
	import { createGroup, upsertNote } from '../../core/library.ts';
	import { newId, saveNote, type Group } from '../../core/note.ts';
	import type { Places } from '../../core/places.ts';
	import { applyAll } from '../../core/store.ts';
	import NoteFields from './note-fields.svelte';

	let { afe }: { props?: Record<string, unknown>; afe: AfeContext } = $props();

	const blank = () => ({ title: '', body: '', groupId: null as string | null, tags: [] as string[] });
	let open = $state(false);
	let busy = $state(false);
	let fields = $state(blank());
	let groups = $state<Group[]>([]);
	let tags = $state<string[]>([]);
	let errors = $state<string[]>([]);
	let store: Places | undefined;
	let place = '';

	async function show() {
		fields = blank();
		errors = [];
		open = true;
		try {
			const opened = await openPlaces({
				data: afe.data,
				roots: await afe.files.roots(),
				filesOf: (id) => folderOf(afe.files, id),
				privateLabel: afe.t('notes.place.private'),
				warn: (cause) => afe.toast(afe.t('notes.mirror.failed', { error: cause }), { tone: 'warning' })
			});
			store = opened.store;
			place = opened.place;
			({ groups, tags } = (await store.load()).snapshot);
		} catch (err) {
			errors = [err instanceof Error ? err.message : String(err)];
		}
	}

	/** The group made in the form (S-NOTES-004 R6): written at once, then chosen for the note. */
	async function makeGroup(name: string): Promise<string | null> {
		if (!store) return null;
		try {
			const { snapshot } = await store.load();
			const made = createGroup(snapshot, name, () => newId('g'));
			if (!made.ok) {
				errors = made.errors.map((code) => afe.t(`notes.error.${code}`));
				return null;
			}
			await applyAll(store, made.value.changes);
			groups = made.value.snapshot.groups;
			afe.toast(afe.t('notes.groups.created'), { tone: 'success' });
			return made.value.group.id;
		} catch (err) {
			errors = [err instanceof Error ? err.message : String(err)];
			return null;
		}
	}

	async function save() {
		if (!store) return;
		busy = true;
		try {
			const { snapshot } = await store.load();
			const saved = saveNote(undefined, fields, { now: new Date().toISOString(), newId: () => newId('n'), place });
			if (!saved.ok) {
				errors = saved.errors.map((code) => afe.t(`notes.error.${code}`));
				return;
			}
			await applyAll(store, upsertNote(snapshot, saved.value).changes);
			afe.toast(afe.t('notes.saved'), { tone: 'success' });
			open = false;
		} catch (err) {
			errors = [err instanceof Error ? err.message : String(err)];
		} finally {
			busy = false;
		}
	}
</script>

<BaseButton variant="secondary" icon="file-text" onclick={show}>{afe.t('notes.new')}</BaseButton>

<BaseDialog bind:open title={afe.t('notes.new')}>
	{#if errors.length}
		<BaseAlert tone="danger">
			{#each errors as error (error)}<p>{error}</p>{/each}
		</BaseAlert>
	{/if}
	<NoteFields {afe} bind:value={fields} {groups} {tags} creategroup={makeGroup} />
	{#snippet actions()}
		<BaseButton variant="secondary" onclick={() => (open = false)}>{afe.t('notes.cancel')}</BaseButton>
		<BaseButton variant="primary" loading={busy} onclick={save}>{afe.t('notes.save')}</BaseButton>
	{/snippet}
</BaseDialog>
