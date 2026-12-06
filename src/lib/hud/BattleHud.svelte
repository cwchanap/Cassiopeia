<script lang="ts">
	import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
	import type { BattleIntent, HudBattle, HudBattleStep } from '$lib/game/simulation/types';
	import { BATTLE_HANZI_LABELS } from './labels';
	import { battleLayout } from './layout';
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
		feedback?: string | null;
		onIntent: (intent: BattleIntent) => void;
		onPause: () => void;
		onPointerActivate?: () => void;
	} = $props();

	const hero = $derived(battle.fighters[battle.heroId]);
	const active = $derived(battle.activeId ? battle.fighters[battle.activeId] : undefined);
	const playable = $derived(frame ? battleLayout(frame.viewport).supported : true);
	const steps: { step: HudBattleStep; label: string }[] = [
		{ step: 'move', label: 'Move' },
		{ step: 'act', label: 'Act' },
		{ step: 'face', label: 'Face' }
	];
</script>

<section
	class="battle-hud"
	aria-label="Spar controls"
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
	{#if !playable}
		<div class="viewport-fallback" data-testid="battle-viewport-fallback" role="alert">
			<div class="paper-panel">
				<span class="eyebrow hanzi-small" aria-hidden="true">{BATTLE_HANZI_LABELS.spar} Spar</span>
				<strong>The spar needs more room</strong>
				<span>Resize the window to at least 960 × 640 to bring the board back.</span>
			</div>
		</div>
	{:else if battle.result}
		<BattleResultScroll {battle} {isPaused} {feedback} {onIntent} {onPause} {onPointerActivate} />
	{:else}
		<BattleTurnOrder {battle} />
		<aside class="objective paper-panel" data-testid="battle-objective">
			<span class="eyebrow hanzi-small" aria-hidden="true">{BATTLE_HANZI_LABELS.spar} Spar</span>
			<strong>{battle.objective}</strong>
			<span class="remaining" data-testid="battle-remaining"
				>{battle.remainingFoes} {battle.remainingFoes === 1 ? 'foe' : 'foes'} remaining</span
			>
		</aside>
		<BattleFighterPanel {battle} />
		<BattleForecast {battle} />
		<BattleWorldAnchors {battle} {frame} />
		<ol
			class="steps ink-panel"
			data-testid="battle-steps"
			data-step={battle.step ?? ''}
			aria-label="Turn steps"
		>
			{#each steps as entry (entry.step)}
				<li
					class={{ active: battle.step === entry.step }}
					aria-current={battle.step === entry.step ? 'step' : undefined}
				>
					{entry.label}
				</li>
			{/each}
		</ol>
		<p class="battle-prompt" data-testid="battle-prompt" role="status">{battle.prompt}</p>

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
	.viewport-fallback {
		position: absolute;
		inset: 0;
		z-index: 4;
		display: grid;
		place-items: center;
		padding: 20px;
		pointer-events: auto;
		background: rgb(20 16 12 / 62%);
	}
	.viewport-fallback .paper-panel {
		display: grid;
		gap: 8px;
		width: min(380px, 100%);
		padding: 24px;
		color: var(--ink, #1b1815);
		text-align: center;
	}
	.viewport-fallback .eyebrow {
		color: var(--cinnabar);
		font-size: 11px;
		line-height: 1;
	}
	.viewport-fallback strong {
		font: 600 24px/1.15 var(--font-latin);
	}
	.viewport-fallback span:last-child {
		color: var(--ink-soft);
		font-size: 12px;
		line-height: 1.6;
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
