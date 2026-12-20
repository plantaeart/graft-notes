<script lang="ts">
	// Manage groups (S-NOTES-004 R4): one row per group, and a New group field that says why a name is refused while it is typed.
	import { BaseButton, BaseDialog, BaseInlineEdit, BaseInput, type AfeContext } from '$afe';
	import { groupNameError } from '../../core/library.ts';
	import type { Group } from '../../core/note.ts';

	type Props = {
		afe: AfeContext;
		open: boolean;
		groups: Group[];
		/** The notes of a group that are not in the trash. */
		count: (id: string) => number;
		/** Opens with the cursor in the New group field. */
		focusNew?: boolean;
		/** Makes the group; `true` when it was made. */
		oncreate: (name: string) => Promise<boolean>;
		/** The reason a rename was refused, or `null`. */
		onrename: (id: string, name: string) => Promise<string | null>;
		ondelete: (id: string) => void;
	};
	let { afe, open = $bindable(), groups, count, focusNew = false, oncreate, onrename, ondelete }: Props = $props();

	const FIELD = 'notes-new-group';
	let name = $state('');
	let busy = $state(false);
	let renameError = $state<{ id: string; code: string } | null>(null);
	const error = $derived(name.trim() ? groupNameError(groups, name) : null);
	const sorted = $derived([...groups].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })));

	$effect(() => {
		if (!open) return;
		name = '';
		renameError = null;
		if (focusNew) queueMicrotask(() => document.getElementById(FIELD)?.focus());
	});

	async function create() {
		if (error || !name.trim() || busy) return;
		busy = true;
		try {
			if (await oncreate(name.trim())) open = false;
		} finally {
			busy = false;
		}
	}

	async function rename(id: string, next: string) {
		const code = await onrename(id, next);
		renameError = code ? { id, code } : null;
	}
</script>

<BaseDialog bind:open title={afe.t('notes.groups.manage')}>
	<div class="stack">
		<form
			class="new"
			onsubmit={(e) => {
				e.preventDefault();
				void create();
			}}
		>
			<BaseInput id={FIELD} label={afe.t('notes.groups.newName')} bind:value={name} aria-invalid={error ? true : undefined} />
			<BaseButton type="submit" variant="primary" disabled={!name.trim() || !!error} loading={busy}>{afe.t('notes.groups.create')}</BaseButton>
		</form>
		{#if error}<p class="error" role="alert">{afe.t(`notes.error.${error}`)}</p>{/if}

		{#if sorted.length}
			<ul class="groups" aria-label={afe.t('notes.groups.list')}>
				{#each sorted as group (group.id)}
					<li>
						<div class="row">
							<BaseInlineEdit value={group.name} label={afe.t('notes.groups.rename')} onsave={(v: string) => rename(group.id, v)} />
							<span class="count">{afe.t('notes.groups.count', { count: count(group.id) })}</span>
							<BaseButton
								variant="ghost"
								size="sm"
								icon="trash-2"
								label={afe.t('notes.groups.deleteNamed', { name: group.name })}
								tooltip={false}
								onclick={() => ondelete(group.id)}
							/>
						</div>
						{#if renameError?.id === group.id}<p class="error" role="alert">{afe.t(`notes.error.${renameError.code}`)}</p>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="hint">{afe.t('notes.groups.none')}</p>
		{/if}
	</div>
</BaseDialog>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.new {
		display: flex;
		align-items: end;
		gap: 0.5rem;
	}
	.new :global(.field) {
		flex: 1;
	}
	.groups {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		max-height: 18rem;
		overflow-y: auto;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.25rem 0;
		border-bottom: 1px solid var(--afe-border);
	}
	.count,
	.hint {
		color: var(--afe-muted);
		font-size: 0.875em;
		margin: 0 auto 0 0;
	}
	.error {
		color: var(--afe-danger);
		font-size: 0.875em;
		margin: 0;
	}
</style>
