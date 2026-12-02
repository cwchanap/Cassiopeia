<script lang="ts">
	import type { BattleIntent, HudBattle } from '$lib/game/simulation/types';

	let {
		battle,
		isPaused,
		onIntent,
		onPause,
		onPointerActivate
	}: {
		battle: HudBattle;
		isPaused: boolean;
		onIntent: (intent: BattleIntent) => void;
		onPause: () => void;
		onPointerActivate?: () => void;
	} = $props();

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
	data-hero-cell={`${battle.hero.cell.x},${battle.hero.cell.z}`}
>
	<div class="status">
		<strong data-testid="battle-round">Round {battle.round}</strong>
		<span>Turn: <strong data-testid="battle-turn">{battle.activeName}</strong></span>
		<span>Phase: {battle.phase}</span>
		<span
			>You: HP <span data-testid="battle-hero-health"
				>{battle.hero.health}/{battle.hero.maxHealth}</span
			>
			Qi <span data-testid="battle-hero-qi">{battle.hero.qi}/{battle.hero.maxQi}</span></span
		>
		<span
			>Lu: HP <span data-testid="battle-rival-health"
				>{battle.rival.health}/{battle.rival.maxHealth}</span
			>
			Qi <span data-testid="battle-rival-qi">{battle.rival.qi}/{battle.rival.maxQi}</span></span
		>
		<button
			type="button"
			data-testid="battle-pause"
			onclick={(event) => {
				onPause();
				if (event.detail > 0) onPointerActivate?.();
			}}>{isPaused ? 'Resume' : 'Pause'}</button
		>
	</div>
	<!-- The clipped actions must be keyboard-scrollable. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="controls" role="region" aria-label="Battle actions" tabindex="0">
		{#if !battle.result}
			<p>
				Selection: {battle.selection.mode} · Facing: {battle.selection.facing} · Cursor: {battle
					.selection.cursor.x}, {battle.selection.cursor.z}
				{#if battle.moveCost !== null}
					· <span>Move cost: {battle.moveCost}</span>
				{:else if battle.forecast}
					· <span
						>Forecast: damage {battle.forecast.damage}, counter {battle.forecast.counter}, qi {battle
							.forecast.qiCost}, outcome {battle.forecast.outcome}</span
					>
				{/if}
				<span class="key-hint" data-testid="battle-key-hint"
					>W/↑N D/→E S/↓S A/←W{battle.selection.mode === 'facing'
						? ' · Face: click yard or keys'
						: ''}</span
				>
			</p>
			{#if battle.error}
				<p role="alert">{battle.error}</p>
				<div class="result">
					<button
						type="button"
						data-testid="battle-retry"
						disabled={isPaused}
						onclick={(event) => send(event, { type: 'retry' })}>Retry (R)</button
					>
					<button
						type="button"
						data-testid="battle-return"
						disabled={isPaused}
						onclick={(event) => send(event, { type: 'return' })}>Return (Enter)</button
					>
				</div>
			{/if}
			<div class="buttons">
				<button
					type="button"
					data-testid="battle-move"
					disabled={isPaused || !battle.moveEnabled}
					onclick={(event) => send(event, { type: 'moveMode' })}>Move (M)</button
				>
				{#each battle.moves as move (move.slot)}
					<button
						type="button"
						data-testid={`battle-move-${move.slot}`}
						disabled={isPaused || !move.enabled}
						title={move.reason ?? ''}
						onclick={(event) => send(event, { type: 'selectMove', slot: move.slot })}
						>{move.name} ({move.slot === 'basic' ? 'J' : move.slot === 'technique' ? 'K' : 'L'}, {move.qiCost}
						qi)</button
					>
				{/each}
				<button
					type="button"
					data-testid="battle-guard"
					disabled={isPaused || !battle.guardEnabled}
					onclick={(event) => send(event, { type: 'guard' })}>Guard (G)</button
				>
				<button
					type="button"
					data-testid="battle-gather"
					disabled={isPaused || !battle.gatherEnabled}
					onclick={(event) => send(event, { type: 'gatherQi' })}>Gather (Q)</button
				>
				<button
					type="button"
					data-testid="battle-face"
					disabled={isPaused || !battle.faceEnabled}
					onclick={(event) => send(event, { type: 'faceMode' })}>Face (E)</button
				>
				<button
					type="button"
					data-testid="battle-confirm"
					disabled={isPaused || !battle.confirmEnabled}
					onclick={(event) => send(event, { type: 'confirm' })}>Confirm (Enter)</button
				>
				<button
					type="button"
					data-testid="battle-cancel"
					disabled={isPaused || !battle.cancelEnabled}
					onclick={(event) => send(event, { type: 'cancel' })}>Cancel (Esc)</button
				>
				{#each battle.quickSlots as slot (slot.slot)}
					<button
						type="button"
						data-testid={`battle-quick-slot-${slot.slot}`}
						disabled={isPaused || !slot.usable}
						onclick={(event) => send(event, { type: 'useQuickSlot', slot: slot.slot })}
						>{slot.slot}: {slot.label} ×{slot.count}</button
					>
				{/each}
			</div>
		{:else}
			<div
				class="result"
				data-testid="battle-result"
				data-outcome={battle.result.outcome}
				role="status"
			>
				<strong>{battle.result.outcome === 'victory' ? 'Victory' : 'Defeat'}</strong>
				{#if battle.result.rewardText}<span>{battle.result.rewardText}</span>{/if}
				{#if battle.result.outcome === 'defeat'}
					<button
						type="button"
						data-testid="battle-retry"
						disabled={isPaused}
						onclick={(event) => send(event, { type: 'retry' })}>Retry (R)</button
					>
				{/if}
				<button
					type="button"
					data-testid="battle-return"
					disabled={isPaused}
					onclick={(event) => send(event, { type: 'return' })}>Return (Enter)</button
				>
			</div>
		{/if}
	</div>
</section>

<style>
	.battle-hud {
		position: absolute;
		inset: 0;
		pointer-events: none;
		color: #f5ead5;
	}
	.status,
	.controls {
		position: absolute;
		background: #1b1815ed;
		padding: 8px 12px;
		pointer-events: auto;
	}
	.status {
		top: 10px;
		left: max(338px, env(safe-area-inset-left));
		right: 10px;
		display: flex;
		gap: 12px;
		align-items: center;
		flex-wrap: wrap;
	}
	.controls {
		padding: 8px;
		bottom: 10px;
		left: 50%;
		transform: translateX(-50%);
		width: min(720px, calc(100% - 20px));
		box-sizing: border-box;
		max-height: 120px;
		overflow-y: auto;
	}
	p {
		margin: 0 0 3px;
	}
	.key-hint {
		font-size: 10px;
		white-space: nowrap;
		opacity: 0.82;
	}
	.buttons,
	.result {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px;
	}
	button {
		padding: 5px 8px;
		color: #1b1815;
		background: #ece2cc;
		border: 1px solid #7b6755;
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
	button:focus-visible {
		outline: 2px solid #efad6b;
		outline-offset: 2px;
	}
	.controls:focus-visible {
		outline: 2px solid #efad6b;
		outline-offset: 2px;
	}
	.result {
		margin-top: 5px;
		gap: 10px;
	}
	@media (max-width: 700px) {
		.status {
			top: 100px;
			left: 10px;
			font-size: 12px;
		}
		.controls {
			font-size: 12px;
		}
	}
</style>
