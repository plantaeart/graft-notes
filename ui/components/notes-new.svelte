<script lang="ts">
	// Quick tool: a small form that saves a note through the active store, with the same rules as the Notes page.
	import { BaseAlert, BaseButton, BaseDialog, type AfeContext } from '$afe';
	import { folderOf } from '../../core/afe-files.ts';
	import { openActive } from '../../core/agent.ts';
	import { upsertNote } from '../../core/library.ts';
	import { newId, saveNote, type Group } from '../../core/note.ts';
	import { applyAll, type NotesStore } from '../../core/store.ts';
	import NoteFields from './note-fields.svelte';

	let { afe }: { props?: Record<string, unknown>; afe: AfeContext } = $props();

	const blank = () => ({ title: '', body: '', groupId: null as string | null, tags: [] as string[] });
	let open = $state(false);
	let busy = $state(false);
	let fields = $state(blank());
	let groups = $state<Group[]>([]);
	let errors = $state<string[]>([]);
	let store: NotesStore | undefined;

	async function show() {
		fields = blank();
		errors = [];
		open = true;
		try {
			const active = await openActive({ data: afe.data, roots: await afe.files.roots(), filesOf: (id) => folderOf(afe.files, id) });
			store = active.store;
			groups = (await store.load()).snapshot.groups;
		} catch (err) {
			errors = [err instanceof Error ? err.message : String(err)];
		}
	}

	async function save() {
		if (!store) return;
		busy = true;
		try {
			const { snapshot } = await store.load();
			const saved = saveNote(undefined, fields, { now: new Date().toISOString(), newId: () => newId('n') });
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
	<NoteFields {afe} bind:value={fields} {groups} />
	{#snippet actions()}
		<BaseButton variant="secondary" onclick={() => (open = false)}>{afe.t('notes.cancel')}</BaseButton>
		<BaseButton variant="primary" loading={busy} onclick={save}>{afe.t('notes.save')}</BaseButton>
	{/snippet}
</BaseDialog>
