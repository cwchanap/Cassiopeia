<script lang="ts">
	import { formatReward } from '$lib/game/simulation/items';
	import type { BattleIntent, HudBattle, HudBattleStep } from '$lib/game/simulation/types';
	import BattleActionBar from './BattleActionBar.svelte';
	import BattleFighterPanel from './BattleFighterPanel.svelte';
	import BattleForecast from './BattleForecast.svelte';
	import BattleTurnOrder from './BattleTurnOrder.svelte';

	let {
		battle,
		isPaused,
		feedback = null,
		onIntent,
		onPause,
		onPointerActivate
	}: {
		battle: HudBattle;
		isPaused: boolean;
		/** Rejection feedback rendered in the result flow rather than over the page. */
		feedback?: string | null;
		onIntent: (intent: BattleIntent) => void;
		onPause: () => void;
		onPointerActivate?: () => void;
	} = $props();

	const hero = $derived(battle.fighters[battle.heroId]);
	const rival = $derived(
		Object.values(battle.fighters).find((fighter) => fighter.id !== battle.heroId) ?? hero
	);
	const rewardText = $derived(battle.result ? formatReward(battle.result.reward) : null);
	const steps: { step: HudBattleStep; label: string }[] = [
		{ step: 'move', label: 'Move' },
		{ step: 'act', label: 'Act' },
		{ step: 'face', label: 'Face' }
	];

	function send(event: MouseEvent, intent: BattleIntent): void {
		onIntent(intent);
		if (event.detail > 0) onPointerActivate?.();
	}
</script>

<section
	class="battle-hud"
	aria-label="Spar controls"
	data-testid="battle-hud"
	data-phase={battle.phase}
	data-active={battle.activeId}
	data-selection-mode={battle.selection.mode}
	data-aim={battle.selection.aim ? `${battle.selection.aim.x},${battle.selection.aim.z}` : ''}
	data-hero-cell={`${hero.cell.x},${hero.cell.z}`}
	data-cursor={`${battle.selection.cursor.x},${battle.selection.cursor.z}`}
	data-facing={battle.selection.facing}
	data-move-cost={battle.moveCost ?? ''}
	data-step={battle.step ?? ''}
	data-paused={isPaused}
>
	{#if battle.result}
		<div class="result-scrim">
			<div
				class="result paper-panel"
				data-testid="battle-result"
				data-outcome={battle.result.outcome}
				role="dialog"
				aria-modal="true"
				aria-label={battle.result.outcome === 'victory' ? 'Spar victory' : 'Spar defeat'}
			>
				<span class="result-seal hanzi" aria-hidden="true"
					>{battle.result.outcome === 'victory' ? '胜' : '切磋'}</span
				>
				<strong class="result-title"
					>{battle.result.outcome === 'victory' ? 'Victory' : 'Defeat'}</strong
				>
				<span class="result-rounds">{battle.result.rounds} rounds</span>
				{#if rewardText}
					<span class="result-reward" data-testid="battle-result-reward">{rewardText}</span>
				{/if}
				{#if battle.result.questAdvanced}
					<span class="result-quest" data-testid="battle-result-quest">Objective complete</span>
				{/if}
				{#if feedback}
					<p class="result-feedback" data-testid="battle-result-feedback">{feedback}</p>
				{/if}
				<div class="result-actions">
					<button
						type="button"
						data-testid="battle-retry"
						disabled={isPaused}
						onclick={(event) => send(event, { type: 'retry' })}
						>{battle.result.outcome === 'victory' ? 'Spar again (R)' : 'Retry (R)'}</button
					>
					<button
						type="button"
						data-testid="battle-return"
						disabled={isPaused}
						onclick={(event) => send(event, { type: 'return' })}>Return (Enter)</button
					>
				</div>
			</div>
		</div>
	{:else}
		<BattleTurnOrder {battle} />
		<aside class="objective paper-panel" data-testid="battle-objective">
			<span class="eyebrow hanzi-small" aria-hidden="true">切磋 Spar</span>
			<strong>{battle.objective}</strong>
			<span class="remaining" data-testid="battle-remaining"
				>{battle.remainingFoes} {battle.remainingFoes === 1 ? 'foe' : 'foes'} remaining</span
			>
		</aside>
		<BattleFighterPanel {battle} />
		<BattleForecast {battle} />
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

		<div class="status temp-status">
			<span
				>Lu: HP <span data-testid="battle-rival-health">{rival.health}/{rival.maxHealth}</span>
				Qi <span data-testid="battle-rival-qi">{rival.qi}/{rival.maxQi}</span></span
			>
			<span>Phase: {battle.phase}</span>
		</div>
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
		width: min(264px, calc(100% - 2 * var(--battle-panel-inset, 10px)));
		padding: 10px 14px;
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
		bottom: calc(var(--battle-panel-inset, 10px) + 44px);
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
	.temp-status {
		position: absolute;
		top: 96px;
		left: max(var(--battle-panel-inset, 10px), env(safe-area-inset-left));
		display: flex;
		gap: 10px;
		align-items: center;
		padding: 8px 12px;
		background: #1b1815ed;
		color: var(--paper);
		font-size: 11px;
		pointer-events: none;
	}
	.result-scrim {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: rgb(27 24 21 / 62%);
		pointer-events: auto;
	}
	.result {
		display: grid;
		justify-items: center;
		gap: 6px;
		width: min(560px, calc(100% - 24px));
		max-height: calc(100% - 24px);
		padding: 26px 32px;
		overflow: auto;
		text-align: center;
	}
	.result-seal {
		color: var(--cinnabar);
		font-size: 40px;
		line-height: 1;
	}
	.result-title {
		font: 600 34px/1.1 var(--font-latin);
	}
	.result-rounds,
	.result-quest {
		color: var(--ink-soft);
		font-size: 11px;
	}
	.result-reward {
		padding: 6px 14px;
		border: 1px solid color-mix(in srgb, var(--wood) 45%, transparent);
		border-radius: 3px;
		background: color-mix(in srgb, var(--gold) 20%, transparent);
		font-size: 13px;
	}
	.result-feedback {
		max-width: 100%;
		margin: 4px 0 0;
		color: var(--cinnabar);
		font-size: 12px;
		line-height: 1.35;
	}
	.result-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
		margin-top: 6px;
	}
	button {
		padding: 7px 12px;
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		border-radius: 3px;
		background: color-mix(in srgb, var(--paper-deep) 40%, transparent);
		color: var(--ink);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	button:disabled {
		color: var(--ink-soft);
		cursor: default;
	}
	button:focus-visible {
		outline: 2px solid var(--cinnabar);
		outline-offset: 4px;
	}
	@media (max-width: 700px) {
		.objective {
			display: none;
		}
		.temp-status {
			font-size: 12px;
		}
		.result {
			padding: 18px;
		}
	}
</style>
