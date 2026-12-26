<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { Message } from '$lib/i18n/message';
	import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
	import type { BattleIntent, HudBattle, HudBattleStep } from '$lib/game/simulation/types';
	import BattleActionBar from './BattleActionBar.svelte';
	import BattleFighterPanel from './BattleFighterPanel.svelte';
	import BattleForecast from './BattleForecast.svelte';
	import BattleResultScroll from './BattleResultScroll.svelte';
	import BattleTurnOrder from './BattleTurnOrder.svelte';
	import BattleWorldAnchors from './BattleWorldAnchors.svelte';

	let {
		battle,
		frame = null,
		isPaused,
		feedback = null,
		onIntent,
		onPause,
		onPointerActivate
	}: {
		battle: HudBattle;
		frame?: WuxiaProjectionFrame | null;
		isPaused: boolean;
		/** Rejection feedback rendered in the result flow rather than over the page. */
		feedback?: Message | null;
		onIntent: (intent: BattleIntent) => void;
		onPause: () => void;
		onPointerActivate?: () => void;
	} = $props();

	const hero = $derived(battle.fighters[battle.heroId]);
	const active = $derived(battle.activeId ? battle.fighters[battle.activeId] : undefined);
	const steps: { step: HudBattleStep; label: string }[] = [
		{ step: 'move', label: 'Move' },
		{ step: 'act', label: 'Act' },
		{ step: 'face', label: 'Face' }
	];
</script>

<section
	class="battle-hud"
	aria-label={t('Battle controls')}
	data-testid="battle-hud"
	data-phase={battle.phase}
	data-active={battle.activeId}
	data-selection-mode={battle.selection.mode}
	data-aim={battle.selection.aim ? `${battle.selection.aim.x},${battle.selection.aim.z}` : ''}
	data-hero-cell={hero ? `${hero.cell.x},${hero.cell.z}` : ''}
	data-active-cell={active ? `${active.cell.x},${active.cell.z}` : ''}
	data-cursor={`${battle.selection.cursor.x},${battle.selection.cursor.z}`}
	data-facing={battle.selection.facing}
	data-move-cost={battle.moveCost ?? ''}
	data-step={battle.step ?? ''}
	data-paused={isPaused}
>
	{#if battle.result}
		<BattleResultScroll {battle} {isPaused} {feedback} {onIntent} {onPause} {onPointerActivate} />
	{:else}
		<BattleTurnOrder {battle} />
		<aside class="objective paper-panel" data-testid="battle-objective">
			<span class="eyebrow hanzi-small">
				<span class="en-only" aria-hidden="true">{battle.hanzi}</span>
				{t(battle.name)}
			</span>
			<strong>{t(battle.objective)}</strong>
			<span class="remaining" data-testid="battle-remaining"
				>{t(battle.remainingFoes === 1 ? '{count} foe remaining' : '{count} foes remaining', {
					count: battle.remainingFoes
				})}</span
			>
		</aside>
		<BattleFighterPanel {battle} />
		<BattleForecast {battle} />
		<BattleWorldAnchors {battle} {frame} />
		<ol
			class="steps ink-panel"
			data-testid="battle-steps"
			data-step={battle.step ?? ''}
			aria-label={t('Turn steps')}
		>
			{#each steps as entry (entry.step)}
				<li
					class={{ active: battle.step === entry.step }}
					aria-current={battle.step === entry.step ? 'step' : undefined}
				>
					{t(entry.label)}
				</li>
			{/each}
		</ol>
		<p class="battle-prompt" data-testid="battle-prompt" role="status">{t(battle.prompt)}</p>

		<BattleActionBar {battle} {isPaused} {onIntent} {onPause} {onPointerActivate} />
	{/if}
</section>

<style>
	.battle-hud {
		position: absolute;
		inset: 0;
		pointer-events: none;
		color: #f5ead5;
	}
	.objective {
		position: absolute;
		z-index: 1;
		top: max(var(--battle-panel-inset, 10px), env(safe-area-inset-top));
		right: max(var(--battle-panel-inset, 10px), env(safe-area-inset-right));
		display: grid;
		gap: 2px;
		width: min(
			var(--battle-objective-width, 264px),
			calc(100% - 2 * var(--battle-panel-inset, 10px))
		);
		padding: 10px 14px;
		/* Paper surface: the battle root's cream is for ink panels only. */
		color: var(--ink, #1b1815);
	}
	.objective .eyebrow {
		color: var(--cinnabar);
		font-size: 11px;
		line-height: 1;
	}
	.objective strong {
		font: 600 18px/1.15 var(--font-latin);
	}
	.remaining {
		color: var(--ink-soft);
		font-size: 10px;
	}
	.steps {
		position: absolute;
		z-index: 1;
		bottom: var(--battle-tracker-bottom, 196px);
		left: 50%;
		display: flex;
		align-items: center;
		gap: 4px;
		height: var(--battle-tracker-height, 44px);
		margin: 0;
		padding: 6px 14px;
		transform: translateX(-50%);
		list-style: none;
	}
	.steps li {
		padding: 4px 10px;
		border-radius: 999px;
		color: color-mix(in srgb, var(--paper) 55%, transparent);
		font-size: 11px;
		letter-spacing: 0.04em;
	}
	.steps li.active {
		background: color-mix(in srgb, var(--gold) 22%, transparent);
		color: var(--gold);
		box-shadow: inset 0 0 0 1px var(--gold);
	}
	.battle-prompt {
		position: absolute;
		z-index: 2;
		/* Clear the reserved page feedback slot (up to two lines) and the lower panels. */
		bottom: calc(var(--battle-panel-inset, 10px) + 76px);
		left: var(--battle-feedback-centre, 50%);
		width: var(--battle-feedback-width, 0px);
		max-width: calc(100% - 2 * var(--battle-panel-inset, 10px));
		margin: 0;
		transform: translateX(-50%);
		color: var(--paper);
		font-size: 11px;
		line-height: 1.35;
		text-align: center;
		text-shadow: 0 1px 4px rgb(0 0 0 / 70%);
	}
	@media (max-width: 959px) {
		.battle-prompt {
			bottom: calc(var(--battle-tracker-bottom, 140px) + var(--battle-tracker-height, 36px) + 4px);
			left: 50%;
			width: calc(100% - 2 * var(--battle-panel-inset, 10px));
		}
	}
</style>
