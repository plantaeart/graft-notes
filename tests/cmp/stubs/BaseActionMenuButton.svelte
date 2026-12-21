<script lang="ts">
	// jsdom cannot open AFE's popover menu: a button that lists the actions in place stands in for it.
	type Item = { value: string; name: string; disabled?: boolean };
	let { label, items, onselect }: { label: string; menuLabel?: string; items: Item[]; onselect: (value: string) => void } = $props();
	let open = $state(false);
</script>

<button type="button" aria-label={label} aria-expanded={open} onclick={() => (open = !open)}>{label}</button>
{#if open}
	<ul role="menu">
		{#each items as item (item.value)}
			<li role="none">
				<button
					type="button"
					role="menuitem"
					disabled={item.disabled}
					onclick={() => {
						open = false;
						onselect(item.value);
					}}>{item.name}</button
				>
			</li>
		{/each}
	</ul>
{/if}
