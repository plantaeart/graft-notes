<script lang="ts">
	// jsdom cannot open AFE's popover list: a group of checkboxes stands in for it, one per option.
	type Option = { value: string; label: string };
	let {
		options,
		value = $bindable([]),
		label,
		onchange
	}: { options: Option[]; value?: string[]; label: string; onchange?: (value: string[]) => void } = $props();
	const toggle = (v: string) => {
		value = value.includes(v) ? value.filter((x) => x !== v) : [...value, v];
		onchange?.(value);
	};
</script>

<div role="group" aria-label={label}>
	{#each options as option (option.value)}
		<label><input type="checkbox" checked={value.includes(option.value)} onchange={() => toggle(option.value)} />{option.label}</label>
	{/each}
</div>
