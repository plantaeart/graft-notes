// `$afe` for component tests. AFE's own components, rendered for real from the AFE checkout (`AFE_DIR`), except
// `BaseSelect` and `BaseMultiSelect` (popover lists, which jsdom cannot open) and `DraftAgentButton` (it carries the whole Draft popup): small stand-ins.
// Importing AFE's whole `afe.ts` would load its browser-only dependencies, which jsdom cannot.
export { default as BaseAlert } from '@afe-lib/components/base/feedback/BaseAlert.svelte';
export { default as BaseBadge } from '@afe-lib/components/base/feedback/BaseBadge.svelte';
export { default as BaseButton } from '@afe-lib/components/base/form/BaseButton.svelte';
export { default as BaseDialog } from '@afe-lib/components/base/overlay/BaseDialog.svelte';
export { default as BaseInput } from '@afe-lib/components/base/form/BaseInput.svelte';
export { default as BaseRadioGroup } from '@afe-lib/components/base/form/BaseRadioGroup.svelte';
export { default as BaseTextarea } from '@afe-lib/components/base/form/BaseTextarea.svelte';
export { default as BaseInlineEdit } from '@afe-lib/components/base/form/BaseInlineEdit.svelte';
export { default as ModalColumn } from '@afe-lib/components/base/layout/ModalColumn.svelte';
export { default as ModalColumns } from '@afe-lib/components/base/layout/ModalColumns.svelte';
export { default as ModalRow } from '@afe-lib/components/base/layout/ModalRow.svelte';
export { default as ModalRows } from '@afe-lib/components/base/layout/ModalRows.svelte';
export { default as BaseActionMenuButton } from './stubs/BaseActionMenuButton.svelte';
export { default as BaseMultiSelect } from './stubs/BaseMultiSelect.svelte';
export { default as BaseSelect } from './stubs/BaseSelect.svelte';
export { default as DraftAgentButton } from './stubs/DraftAgentButton.svelte';
export type { AfeContext, DraftTarget } from '@afe-lib/afe.ts';
