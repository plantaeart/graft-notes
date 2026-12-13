<script lang="ts">
	// The fields of one note, shared by the Notes page and the New note Quick tool.
	import { BaseBadge, BaseButton, BaseInput, BaseSelect, BaseTextarea, type AfeContext } from '$afe';
	import { normalizeTag, uniqueTags, type Group } from '../../core/note.ts';

	type Fields = { title: string; body: string; groupId: string | null; tags: string[] };
	let { afe, value = $bindable(), groups }: { afe: AfeContext; value: Fields; groups: Group[] } = $props();

	let tagText = $state('');
	let groupValue = $derived(value.groupId ?? '');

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
	/>
	<BaseSelect
		label={afe.t('notes.editor.group')}
		value={groupValue}
		options={[{ value: '', label: afe.t('notes.ungrouped') }, ...groups.map((g) => ({ value: g.id, label: g.name }))]}
		onchange={(v) => (value.groupId = v || null)}
	/>
	<div class="tags">
		<div class="add">
			<BaseInput
				label={afe.t('notes.editor.tags')}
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
	.add {
		display: flex;
		align-items: end;
		gap: 0.5rem;
	}
	.add :global(.field) {
		flex: 1;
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
