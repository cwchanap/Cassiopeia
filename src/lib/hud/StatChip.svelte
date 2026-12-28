<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import { STAT_CHIPS, type StatChipId } from './labels';
	import StatIcon from './StatIcon.svelte';

	/** An icon and a number; `note` is a small change beside it, green for "+10%", red for "-20". */
	let {
		stat,
		value,
		note = ''
	}: { stat: StatChipId; value?: number | string; note?: string } = $props();

	const { icon, name } = $derived(STAT_CHIPS[stat]);
</script>

<span class="stat-chip" data-stat={stat} title={t(name)}>
	<StatIcon name={icon} />
	<span class="sr-only">{t(name)}</span>
	{#if value !== undefined}<span class="stat-value">{value}</span>{/if}
	{#if note}<span class={['stat-note', { loss: note.startsWith('-') }]}>{note}</span>{/if}
</span>

<style>
	.stat-chip {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-family: var(--font-latin);
		font-weight: 600;
		line-height: 1.1;
		white-space: nowrap;
	}
	.stat-value {
		font-variant-numeric: tabular-nums;
	}
	.stat-note {
		color: var(--open);
		font-size: 0.75em;
	}
	.stat-note.loss {
		color: var(--cinnabar);
	}
</style>
