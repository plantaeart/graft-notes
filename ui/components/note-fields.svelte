<script lang="ts">
	// The fields of one note, shared by the Notes page and the New note Quick tool (S-NOTES-004 R3, R6, R7).
	import { BaseBadge, BaseButton, BaseInput, BaseMultiSelect, BaseSelect, BaseTextarea, type AfeContext } from '$afe';
	import { defaultGroupName } from '../../core/groups.ts';
	import { groupNameError } from '../../core/library.ts';
	import { normalizeTag, uniqueTags, type Group } from '../../core/note.ts';

	type Fields = { title: string; body: string; groupId: string | null; tags: string[] };
	type Props = {
		afe: AfeContext;
		value: Fields;
		groups: Group[];
		/** Every saved tag. */
		tags: string[];
		/** Makes a group (checked here first): its id, or `null` when it could not be made. */
		creategroup: (name: string) => Promise<string | null>;
	};
	let { afe, value = $bindable(), groups, tags, creategroup }: Props = $props();

	const NEW_GROUP = '__new__';
	let tagText = $state('');
	let adding = $state(false);
	let newName = $state('');
	let busy = $state(false);
	const groupValue = $derived(adding ? NEW_GROUP : (value.groupId ?? ''));
	const nameError = $derived(groupNameError(groups, newName));
	const tagOptions = $derived([...new Set([...tags, ...value.tags])].sort().map((t) => ({ value: t, label: t })));

	function pickGroup(v: string) {
		adding = v === NEW_GROUP;
		if (adding) newName = defaultGroupName(groups, afe.t('notes.groups.defaultName'));
		else value.groupId = v || null;
	}

	async function createGroup() {
		if (nameError || busy) return;
		busy = true;
		try {
			const id = await creategroup(newName.trim());
			if (id) {
				value.groupId = id;
				adding = false;
			}
		} finally {
			busy = false;
		}
	}

	function addTag() {
		const tag = normalizeTag(tagText);
		if (tag) value.tags = uniqueTags([...value.tags, tag]);
		tagText = '';
	}
</script>

<div class="fields">
	<BaseInput label={afe.t('notes.editor.title')} bind:value={value.title} placeholder={afe.t('notes.editor.titleHint')} />
	<BaseTextarea
		aria-label={afe.t('notes.editor.body')}
		bind:value={value.body}
		placeholder={afe.t('notes.editor.body')}
		rows={8}
		maxRows={24}
		bordered
	/>
	<BaseSelect
		label={afe.t('notes.editor.group')}
		value={groupValue}
		options={[
			{ value: '', label: afe.t('notes.ungrouped') },
			...groups.map((g) => ({ value: g.id, label: g.name })),
			{ value: NEW_GROUP, label: afe.t('notes.groups.newLine') }
		]}
		onchange={pickGroup}
	/>
	{#if adding}
		<div class="newgroup" role="group" aria-label={afe.t('notes.groups.newName')}>
			<BaseInput
				label={afe.t('notes.groups.nameLabel')}
				bind:value={newName}
				aria-invalid={nameError ? true : undefined}
				onkeydown={(e: KeyboardEvent) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						void createGroup();
					}
				}}
			/>
			<BaseButton variant="primary" disabled={!!nameError} loading={busy} onclick={createGroup}>{afe.t('notes.groups.createShort')}</BaseButton>
			<BaseButton variant="secondary" onclick={() => (adding = false)}>{afe.t('notes.cancel')}</BaseButton>
			{#if nameError}<p class="error" role="alert">{afe.t(`notes.error.${nameError}`)}</p>{/if}
		</div>
	{/if}
	<div class="tags">
		<BaseMultiSelect
			label={afe.t('notes.editor.tags')}
			options={tagOptions}
			value={value.tags}
			placeholder={afe.t('notes.editor.tagsPlaceholder')}
			onchange={(v: string[]) => (value.tags = uniqueTags(v))}
		/>
		<div class="add">
			<BaseInput
				label={afe.t('notes.editor.newTag')}
				bind:value={tagText}
				placeholder={afe.t('notes.editor.tagHint')}
				onkeydown={(e: KeyboardEvent) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						addTag();
					}
				}}
			/>
			<BaseButton variant="secondary" disabled={!normalizeTag(tagText)} onclick={addTag}>{afe.t('notes.editor.addTag')}</BaseButton>
		</div>
		{#if value.tags.length}
			<ul class="chips" aria-label={afe.t('notes.editor.tagList')}>
				{#each value.tags as tag (tag)}
					<li>
						<BaseBadge tone="accent">{tag}</BaseBadge>
						<BaseButton
							variant="ghost"
							size="sm"
							icon="x"
							label={afe.t('notes.editor.removeTag', { tag })}
							tooltip={false}
							onclick={() => (value.tags = value.tags.filter((t) => t !== tag))}
						/>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<style>
	.fields,
	.tags {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.add,
	.newgroup {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 0.5rem;
	}
	.newgroup .error {
		flex-basis: 100%;
	}
	.add :global(.field),
	.newgroup :global(.field) {
		flex: 1;
	}
	.error {
		color: var(--afe-danger);
		font-size: 0.875em;
		margin: 0;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.chips li {
		display: inline-flex;
		align-items: center;
	}
</style>
