<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { GameModeKind, HudQuickSlot, ItemId } from '$lib/game/simulation/types';
	import { BATTLE_HANZI_LABELS, HUD_HANZI_LABELS, atlasBackgroundPosition } from './labels';
	import type { IconArt } from './labels';

	let {
		mode,
		isPaused,
		dashCooldown,
		dashCooldownMax,
		quickSlots,
		itemArt,
		onToggleBag,
		onToggleArts
	}: {
		mode: GameModeKind;
		isPaused: boolean;
		dashCooldown: number;
		dashCooldownMax: number;
		quickSlots: HudQuickSlot[];
		itemArt: Record<ItemId, IconArt>;
		onToggleBag: () => void;
		onToggleArts: () => void;
	} = $props();

	function cooldownText(value: number): string {
		return value <= 0 ? t('Ready') : t('{seconds}s', { seconds: value.toFixed(1) });
	}

	function sweep(remaining: number, max: number): number {
		return max > 0 ? Math.min(1, Math.max(0, remaining / max)) : 0;
	}
</script>

{#snippet art(descriptor: IconArt)}
	{#if descriptor.kind === 'atlas'}
		<span
			class="item-art"
			aria-hidden="true"
			data-atlas={descriptor.atlas}
			style:background-position={atlasBackgroundPosition(descriptor.index)}
		></span>
	{:else}
		<span class="item-medallion" aria-hidden="true">{t(descriptor.hanzi)}</span>
	{/if}
{/snippet}

{#snippet medallion(
	label: string,
	hanzi: string,
	key: string,
	descriptor: IconArt,
	status: string,
	available: boolean,
	cooling: boolean,
	busy: boolean,
	arc: number
)}
	<div class={['technique', { unavailable: !available, cooling, busy }]}>
		<div class="medallion technique-art">
			{@render art(descriptor)}
			{#if arc > 0}<span class="medallion-sweep" style:--sweep={arc} aria-hidden="true"></span>{/if}
			<kbd>{key}</kbd>
		</div>
		<strong>{t(label)}</strong>
		<span class="hanzi-small technique-hanzi en-only" aria-hidden="true">{hanzi}</span>
		<small>{status}</small>
	</div>
{/snippet}

<div class="action-bar ink-panel">
	<section class="techniques" aria-label={t('Keyboard techniques')}>
		{@render medallion(
			'Qinggong',
			HUD_HANZI_LABELS.qinggong,
			'Space',
			{ kind: 'atlas', atlas: 'hud', index: 1 },
			isPaused ? t('Paused') : cooldownText(dashCooldown),
			!isPaused && mode !== 'dialogue',
			dashCooldown > 0,
			false,
			sweep(dashCooldown, dashCooldownMax)
		)}
		<button
			type="button"
			class="technique arts-button"
			data-testid="arts-toggle"
			aria-label={t('Open arts (U)')}
			aria-keyshortcuts="U"
			disabled={isPaused || mode === 'dialogue'}
			onclick={onToggleArts}
		>
			<span class="medallion technique-art"
				>{@render art({ kind: 'atlas', atlas: 'hud', index: 2 })}<kbd>U</kbd></span
			>
			<strong>{t('Arts')}</strong>
			<span class="hanzi-small technique-hanzi en-only" aria-hidden="true"
				>{BATTLE_HANZI_LABELS.arts}</span
			>
			<small>{t('Open')}</small>
		</button>
	</section>
	<section class="quick-slots" data-testid="quick-slots" aria-label={t('Quick slots')}>
		{#each quickSlots as slot (slot.slot)}
			<button
				type="button"
				class={{ empty: !slot.itemId }}
				disabled={!slot.usable}
				aria-label={slot.itemId
					? t('{item}, {count} remaining, slot {slot}', {
							item: slot.label,
							count: slot.count,
							slot: slot.slot
						})
					: t('{item}, slot {slot}', { item: slot.label, slot: slot.slot })}
				title={`${t(slot.label)} · ${slot.slot}`}
				data-testid={`quick-slot-${slot.slot}`}
			>
				<span class="medallion slot-art"
					>{#if slot.itemId}{@render art(itemArt[slot.itemId])}{:else}<span
							class="empty-mark"
							aria-hidden="true">◇</span
						>{/if}<kbd>{slot.slot}</kbd></span
				>
				<strong>{t(slot.label)}</strong>
				<small>{slot.itemId ? `x${slot.count}` : '—'}</small>
			</button>
		{/each}
		<button
			type="button"
			class="bag-button"
			data-testid="bag-toggle"
			aria-label={t('Open bag (I)')}
			aria-keyshortcuts="I B"
			disabled={isPaused || mode === 'dialogue'}
			onclick={onToggleBag}
		>
			<span class="medallion slot-art"
				>{@render art({ kind: 'atlas', atlas: 'hud', index: 6 })}<kbd>I</kbd></span
			><strong>{t('Bag')}</strong>
			<span class="hanzi-small technique-hanzi en-only" aria-hidden="true"
				>{HUD_HANZI_LABELS.bag}</span
			>
			<small>{t('Open')}</small>
		</button>
	</section>
</div>

<style>
	.action-bar.ink-panel {
		position: relative;
		display: flex;
		gap: 10px;
		padding: 8px 18px 7px;
		border: 0;
		border-radius: 0;
		background: none;
		box-shadow: none;
		isolation: isolate;
	}
	.action-bar::before {
		position: absolute;
		z-index: -1;
		inset: 18px 0 0;
		background: linear-gradient(105deg, rgb(27 24 21 / 95%), rgb(27 24 21 / 91%));
		clip-path: polygon(0 14%, 5% 0, 96% 3%, 100% 25%, 98% 55%, 100% 88%, 94% 100%, 6% 98%, 1% 82%);
		content: '';
	}
	.techniques {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
		/* Two controls share the same width as two of the four quick slots. */
		flex: 2;
		min-width: 0;
		padding-right: 10px;
		border-right: 1px solid rgb(236 226 204 / 25%);
	}
	.techniques .arts-button {
		/* The HUD layer ignores pointers; this interactive control must restore them. */
		pointer-events: auto;
		border: 0;
		padding: 0;
		background: transparent;
		box-shadow: none;
	}
	.techniques .arts-button:not(:disabled),
	.quick-slots button:not(:disabled) {
		cursor: pointer;
	}
	.techniques .arts-button:not(:disabled):hover .technique-art {
		border-color: var(--cinnabar);
		box-shadow: 0 0 12px color-mix(in srgb, var(--cinnabar) 40%, transparent);
	}
	.techniques .arts-button:disabled {
		opacity: 0.55;
	}
	.technique,
	.quick-slots button {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		min-width: 0;
		text-align: center;
	}
	.item-art {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 50%;
	}
	.technique-art .item-art {
		filter: invert(1) sepia(0.65) hue-rotate(105deg) saturate(0.8) brightness(0.9) contrast(1.15);
	}
	.slot-art .item-art {
		filter: invert(1) hue-rotate(180deg) saturate(0.9) brightness(0.9) contrast(1.08);
	}
	.technique-art,
	.slot-art {
		display: block;
		width: 44px;
		height: 44px;
		margin-bottom: 5px;
		font-size: 26px;
	}
	.technique-art kbd,
	.slot-art kbd {
		position: absolute;
		bottom: -6px;
		left: 50%;
		min-width: 17px;
		padding: 1px 3px;
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		border-radius: 2px;
		background: var(--paper);
		color: var(--ink);
		font: 600 10px/1 var(--font-latin);
		transform: translateX(-50%);
	}
	.slot-art kbd {
		top: -4px;
		bottom: auto;
		left: -4px;
		transform: none;
	}
	.technique > strong,
	.quick-slots button > strong {
		order: 2;
		max-width: 100%;
		overflow: hidden;
		color: var(--paper);
		font: 600 12px/1.2 var(--font-latin);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.technique-hanzi {
		order: 1;
		color: var(--cinnabar-bright);
		font-size: 12px;
		line-height: 1;
	}
	.technique > small,
	.quick-slots small {
		order: 3;
		color: color-mix(in srgb, var(--paper) 62%, transparent);
		font-size: 9px;
		line-height: 1.2;
		font-variant-numeric: tabular-nums;
	}
	.technique.unavailable .item-art {
		opacity: 0.72;
	}
	.technique.unavailable > strong {
		color: color-mix(in srgb, var(--paper) 55%, transparent);
	}
	.technique.cooling > small,
	.technique.busy > small {
		color: var(--cinnabar-bright);
	}
	.quick-slots {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
		flex: 4;
		min-width: 0;
		pointer-events: auto;
	}
	.quick-slots button {
		position: relative;
		min-height: 44px;
		border: 0;
		padding: 0;
		background: transparent;
		box-shadow: none;
	}
	.quick-slots button:not(:disabled):hover .slot-art {
		border-color: var(--cinnabar);
		box-shadow: 0 0 12px color-mix(in srgb, var(--cinnabar) 40%, transparent);
	}
	.quick-slots button:disabled {
		opacity: 0.55;
	}
	.quick-slots button:not(.bag-button, .empty) small {
		position: absolute;
		top: 30px;
		right: 1px;
		min-width: 17px;
		padding: 2px;
		border-radius: 50%;
		background: var(--cinnabar);
		color: var(--paper);
		font-size: 9px;
	}
	.quick-slots .empty small {
		visibility: hidden;
	}
	.empty-mark {
		display: grid;
		place-items: center;
		height: 100%;
		color: color-mix(in srgb, var(--paper) 45%, transparent);
		font-size: 26px;
	}
	.empty .slot-art {
		border-style: dashed;
	}
	@media (max-width: 720px) {
		.action-bar.ink-panel {
			gap: 6px;
			padding: 7px 10px 6px;
		}
		.techniques {
			gap: 4px;
			padding-right: 8px;
		}
		.quick-slots {
			gap: 4px;
		}
		.technique-art,
		.slot-art {
			width: min(100%, 42px);
			height: auto;
			aspect-ratio: 1;
		}
		.technique > strong,
		.quick-slots button > strong {
			font-size: 11px;
		}
		.technique > small,
		.quick-slots small {
			font-size: 10px;
		}
		.technique-art kbd,
		.slot-art kbd {
			font-size: 10px;
			padding: 1px 3px;
			min-width: 15px;
		}
	}
	@media (max-height: 540px) and (min-width: 600px) {
		.action-bar.ink-panel {
			padding: 6px 12px;
		}
		.technique-art,
		.slot-art {
			width: 40px;
			height: 40px;
		}
	}
</style>
