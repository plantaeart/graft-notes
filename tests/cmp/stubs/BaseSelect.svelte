<script lang="ts">
	type Option = { value: string; label: string };
	let {
		options,
		value = $bindable(''),
		label,
		onchange
	}: { options: Option[]; value?: string; label: string; onchange?: (value: string) => void } = $props();
</script>

<label>
	{label}
	<select bind:value onchange={() => onchange?.(value)}>
		{#each options as option (option.value)}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
</label>
