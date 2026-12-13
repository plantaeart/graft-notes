<script lang="ts">
	// AFE's DraftAgentButton, as a Graft uses it: one button that asks AFE to open the popup on its targets. The real one
	// carries the whole popup (a chat, a mascot), which jsdom cannot load.
	import BaseButton from '@afe-lib/components/base/form/BaseButton.svelte';
	let {
		afe,
		targets,
		focus
	}: { afe: { draft: (targets: unknown[], focus?: string) => void }; targets?: unknown[]; focus?: string } = $props();
</script>

<BaseButton variant="secondary" size="sm" onclick={() => afe.draft(targets ?? [], focus)}>Draft agent</BaseButton>
