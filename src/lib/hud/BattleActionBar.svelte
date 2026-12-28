<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { BattleIntent, HudBattle, HudBattleMove } from '$lib/game/simulation/types';
	import { BATTLE_HANZI_LABELS, ITEM_ART, MOVE_ART, atlasBackgroundPosition } from './labels';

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

	const artName = $derived(
		(battle.activeId ? battle.fighters[battle.activeId]?.externalArtName : undefined) ??
			Object.values(battle.fighters).find((fighter) => fighter.side === 'squad')?.externalArtName ??
			''
	);
	// Escape cancels an optional selection before it pauses; advertise it only on the real target.
	const cancelShortcut = $derived(!isPaused && battle.cancelEnabled);
	const pauseShortcut = $derived(isPaused || !battle.cancelEnabled);

	function send(event: MouseEvent, intent: BattleIntent): void {
		onIntent(intent);
		if (event.detail > 0) onPointerActivate?.();
	}

	function slotKey(move: HudBattleMove): string {
		return move.slot === 'basic' ? 'J' : move.slot === 'technique' ? 'K' : 'L';
	}

	function targetingHint(move: HudBattleMove): string {
		const targeting = move.targeting;
		if (targeting.shape === 'single') return t('Range {range}', { range: targeting.range });
		if (targeting.shape === 'line') return t('Line {length}', { length: targeting.length });
		return t('Arc');
	}

	function moveLabel(move: HudBattleMove): string {
		return [
			t(move.name),
			slotKey(move),
			targetingHint(move),
			t('{amount} qi', { amount: move.qiCost }),
			...(move.reason ? [t(move.reason)] : [])
		].join(t(', '));
	}
</script>

<!-- The clipped controls must be keyboard-scrollable below supported sizes. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	class="action-bar"
	role="region"
	aria-label={t('Battle actions')}
	tabindex="0"
	data-testid="battle-controls"
>
	{#if battle.error}
		<div class="error" role="alert" data-testid="battle-error">
			<p>{battle.error}</p>
			<div class="error-actions">
				<button
					type="button"
					data-testid="battle-retry"
					disabled={isPaused}
					onclick={(event) => send(event, { type: 'retry' })}>{t('Retry (R)')}</button
				>
				<button
					type="button"
					data-testid="battle-return"
					disabled={isPaused}
					onclick={(event) => send(event, { type: 'return' })}>{t('Return (Enter)')}</button
				>
				<button
					type="button"
					data-testid="battle-pause"
					aria-label={t(isPaused ? 'Resume (Esc)' : 'Pause (Esc)')}
					onclick={(event) => {
						onPause();
						if (event.detail > 0) onPointerActivate?.();
					}}><kbd>Esc</kbd><span>{t(isPaused ? 'Resume' : 'Pause')}</span></button
				>
			</div>
		</div>
	{:else}
		<div class="top-row">
			<p class="arts-label">
				<span class="hanzi en-only" aria-hidden="true">{BATTLE_HANZI_LABELS.arts}</span>
				<span>{t(artName)}</span>
			</p>
			<div class="moves" role="group" aria-label={t('Art moves')}>
				{#each battle.moves as move (move.slot)}
					{@const selected = battle.selection.moveId === move.moveId}
					{@const moveArt = MOVE_ART[move.moveId]}
					<button
						type="button"
						class={['move', { selected }]}
						data-testid={`battle-move-${move.slot}`}
						data-selected={selected}
						data-reason={move.reason ?? ''}
						disabled={isPaused || !move.enabled}
						title={moveLabel(move)}
						aria-label={moveLabel(move)}
						aria-pressed={selected}
						onclick={(event) => send(event, { type: 'selectMove', slot: move.slot })}
					>
						<span class="move-circle medallion" aria-hidden="true">
							{#if moveArt?.kind === 'hanzi'}
								<span class="item-medallion">{t(moveArt.hanzi)}</span>
							{:else if moveArt}
								<span
									class="move-art"
									data-atlas={moveArt.atlas}
									style:background-position={atlasBackgroundPosition(moveArt.index)}
								></span>
							{/if}
							<span class="move-key">{slotKey(move)}</span>
							<span class="move-qi">{t('{amount} qi', { amount: move.qiCost })}</span>
						</span>
						<span class="move-name">{t(move.name)}</span>
						<span class="move-target">{targetingHint(move)}</span>
					</button>
				{/each}
			</div>

			<div class="item-group" role="group" aria-label={t('Item')}>
				<span class="group-label"
					><span class="hanzi en-only" aria-hidden="true">{BATTLE_HANZI_LABELS.medicine}</span>
					{t('Item')}</span
				>
				{#each battle.quickSlots as slot (slot.slot)}
					<button
						type="button"
						class={{ empty: !slot.pillId }}
						data-testid={`battle-quick-slot-${slot.slot}`}
						data-item={slot.pillId ?? ''}
						disabled={isPaused || !slot.usable}
						title={t('{item} ×{count}, slot {slot}', {
							item: slot.label,
							count: slot.count,
							slot: slot.slot
						})}
						aria-label={t('{item}, {count} remaining, slot {slot}', {
							item: slot.label,
							count: slot.count,
							slot: slot.slot
						})}
						onclick={(event) => send(event, { type: 'useQuickSlot', slot: slot.slot })}
					>
						<span class="quick-art medallion" aria-hidden="true">
							{#if slot.pillId !== null}
								{@const pillArt = ITEM_ART[slot.pillId]}
								{#if pillArt.kind === 'atlas'}
									<span
										class="item-art"
										data-atlas={pillArt.atlas}
										style:background-position={atlasBackgroundPosition(pillArt.index)}
									></span>
								{:else}
									<span class="item-medallion">{t(pillArt.hanzi)}</span>
								{/if}
							{:else}
								<span class="empty-mark">◇</span>
							{/if}
							<kbd>{slot.slot}</kbd>
						</span>
						<span class="quick-count">×{slot.count}</span>
					</button>
				{/each}
			</div>
		</div>

		<div class="action-row">
			<button
				type="button"
				data-testid="battle-move"
				aria-label={t('Move (M)')}
				disabled={isPaused || !battle.moveEnabled}
				onclick={(event) => send(event, { type: 'moveMode' })}
				><kbd>M</kbd><span>{t('Move')}</span></button
			>
			<button
				type="button"
				data-testid="battle-guard"
				aria-label={t('Guard (G)')}
				disabled={isPaused || !battle.guardEnabled}
				onclick={(event) => send(event, { type: 'guard' })}
				><kbd>G</kbd><span
					><span class="hanzi en-only" aria-hidden="true">{BATTLE_HANZI_LABELS.guard}</span>
					{t('Guard')}</span
				></button
			>
			<button
				type="button"
				data-testid="battle-gather"
				aria-label={t('Gather (Q)')}
				disabled={isPaused || !battle.gatherEnabled}
				onclick={(event) => send(event, { type: 'gatherQi' })}
				><kbd>Q</kbd><span
					><span class="hanzi en-only" aria-hidden="true">{BATTLE_HANZI_LABELS.gather}</span>
					{t('Gather')}</span
				></button
			>
			<button
				type="button"
				data-testid="battle-face"
				aria-label={t(battle.selection.mode === 'facing' ? 'End turn (Enter)' : 'Face (E)')}
				disabled={isPaused || !battle.faceEnabled}
				onclick={(event) =>
					send(event, {
						type: battle.selection.mode === 'facing' ? 'confirm' : 'faceMode'
					})}
			>
				{#if battle.selection.mode === 'facing'}<kbd>Enter</kbd><span>{t('End turn')}</span
					>{:else}<kbd>E</kbd><span>{t('Face')}</span>{/if}
			</button>
			<button
				type="button"
				data-testid="battle-confirm"
				aria-label={t('Confirm (Enter)')}
				disabled={isPaused || !battle.confirmEnabled}
				onclick={(event) => send(event, { type: 'confirm' })}
				><kbd>Enter</kbd><span>{t('Confirm')}</span></button
			>
			<button
				type="button"
				data-testid="battle-cancel"
				aria-label={t(cancelShortcut ? 'Back (Esc)' : 'Back')}
				disabled={isPaused || !battle.cancelEnabled}
				onclick={(event) => send(event, { type: 'cancel' })}
				>{#if cancelShortcut}<kbd>Esc</kbd>{/if}<span>{t('Back')}</span></button
			>
			<button
				type="button"
				class="pause"
				data-testid="battle-pause"
				aria-label={t(isPaused ? 'Resume (Esc)' : pauseShortcut ? 'Pause (Esc)' : 'Pause')}
				onclick={(event) => {
					onPause();
					if (event.detail > 0) onPointerActivate?.();
				}}
				>{#if pauseShortcut}<kbd>Esc</kbd>{/if}<span>{t(isPaused ? 'Resume' : 'Pause')}</span
				></button
			>
		</div>
	{/if}
</div>

<style>
	.action-bar {
		position: absolute;
		z-index: 2;
		bottom: max(var(--battle-panel-inset, 10px), env(safe-area-inset-bottom));
		right: max(var(--battle-panel-inset, 10px), env(safe-area-inset-right));
		display: grid;
		grid-template-rows: 1fr auto;
		gap: 2px;
		width: min(
			var(--battle-actions-width, 690px),
			calc(100% - 2 * var(--battle-panel-inset, 10px))
		);
		height: var(--battle-actions-height, 132px);
		padding: 3px 8px;
		border: 1px solid rgb(236 226 204 / 38%);
		border-radius: 14px 40px 12px 34px / 34px 12px 40px 14px;
		background: linear-gradient(
			118deg,
			rgb(27 24 21 / 94%),
			rgb(38 32 25 / 90%) 55%,
			rgb(27 24 21 / 93%)
		);
		box-shadow:
			0 6px 20px rgb(0 0 0 / 50%),
			inset 0 0 18px rgb(0 0 0 / 35%);
		color: var(--paper);
		box-sizing: border-box;
		overflow: auto;
		pointer-events: auto;
	}
	.top-row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: 0;
	}
	.arts-label {
		display: grid;
		gap: 1px;
		flex: 0 1 92px;
		min-width: 0;
		margin: 0;
		color: color-mix(in srgb, var(--paper) 65%, transparent);
		font-size: 9px;
		line-height: 1.15;
	}
	.arts-label .hanzi {
		color: var(--gold);
		font-size: 15px;
		line-height: 1;
	}
	.arts-label span:last-child {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.moves {
		display: flex;
		gap: 4px;
		flex: 0 0 auto;
	}
	button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
		min-width: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.42;
		cursor: default;
	}
	kbd {
		display: inline-block;
		min-width: 16px;
		padding: 1px 3px;
		border: 1px solid rgb(236 226 204 / 45%);
		border-radius: 2px;
		background: rgb(27 24 21 / 75%);
		color: var(--paper);
		font: 9px/1.2 var(--font-latin);
		text-align: center;
	}
	.move {
		display: grid;
		justify-items: center;
		gap: 1px;
		flex: 0 0 auto;
		border-radius: 50%;
	}
	.move-circle {
		position: relative;
		display: block;
		width: calc(var(--battle-actions-height, 132px) * 0.45);
		height: calc(var(--battle-actions-height, 132px) * 0.45);
		color: var(--paper);
		font-size: 26px;
	}
	.move-art {
		position: absolute;
		inset: 2px;
		border-radius: 50%;
		opacity: 0.88;
	}
	.move.selected .move-circle {
		box-shadow:
			0 0 0 3px var(--gold),
			0 0 14px color-mix(in srgb, var(--gold) 55%, transparent);
	}
	.move-key,
	.move-qi {
		position: absolute;
		left: 50%;
		z-index: 1;
		padding: 1px 4px;
		border-radius: 3px;
		background: var(--ink);
		transform: translateX(-50%);
	}
	.move-key {
		top: 3px;
		color: var(--gold);
		font: 600 14px/1 var(--font-latin);
	}
	.move-qi {
		bottom: 3px;
		font-size: 9px;
		line-height: 1;
		white-space: nowrap;
	}
	/* A hanzi must stay readable, so the key sits on the rim and the glyph clears the qi cost. */
	.move-circle .item-medallion {
		padding-bottom: 6px;
	}
	.item-medallion ~ .move-key {
		top: -2px;
		left: 0;
		transform: translateX(-20%);
	}
	.move-name {
		max-width: 76px;
		color: var(--paper);
		font-size: 9px;
		line-height: 1.1;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.move-target {
		color: color-mix(in srgb, var(--paper) 55%, transparent);
		font-size: 8px;
		line-height: 1.1;
		white-space: nowrap;
	}
	.item-group {
		display: flex;
		align-items: center;
		gap: 3px;
		margin-left: auto;
		padding-left: 8px;
		border-left: 1px solid rgb(236 226 204 / 22%);
	}
	.group-label {
		color: var(--cinnabar-bright);
		font-size: 8px;
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}
	.group-label .hanzi,
	.action-row .hanzi {
		margin-right: 1px;
		color: var(--gold);
		font-size: 11px;
	}
	.item-group button {
		position: relative;
		display: grid;
		justify-items: center;
		flex: 0 0 auto;
	}
	.quick-art {
		display: block;
		width: calc(var(--battle-actions-height, 132px) * 0.28);
		height: calc(var(--battle-actions-height, 132px) * 0.28);
		overflow: visible;
		font-size: 18px;
	}
	.item-art {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 50%;
		filter: invert(1) hue-rotate(180deg) saturate(0.9) brightness(0.9) contrast(1.08);
	}
	.empty-mark {
		display: grid;
		place-items: center;
		color: color-mix(in srgb, var(--paper) 45%, transparent);
		font-size: 18px;
		line-height: 1;
	}
	.quick-art kbd {
		position: absolute;
		top: -4px;
		left: 0;
	}
	.quick-count {
		position: absolute;
		right: 0;
		bottom: -3px;
		min-width: 16px;
		padding: 1px 3px;
		border-radius: 999px;
		background: var(--cinnabar);
		color: var(--paper);
		font-size: 8px;
		line-height: 1.2;
		text-align: center;
	}
	.item-group .empty .quick-count {
		visibility: hidden;
	}
	.action-row {
		display: flex;
		align-items: stretch;
		justify-content: space-between;
		gap: 3px;
		min-width: 0;
		min-height: 0;
	}
	.action-row button {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 22px;
		padding: 2px 4px;
		border: 1px solid rgb(236 226 204 / 22%);
		border-radius: 3px;
		background: rgb(236 226 204 / 7%);
	}
	.action-row button:not(:disabled):hover {
		border-color: var(--gold);
		background: color-mix(in srgb, var(--gold) 16%, transparent);
	}
	.action-row button:focus-visible,
	.move:focus-visible,
	.item-group button:focus-visible {
		outline: 2px solid var(--gold);
		outline-offset: 2px;
	}
	.action-row span {
		min-width: 0;
		overflow: hidden;
		font-size: 9px;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.action-row .pause {
		flex: 0 0 auto;
	}
	.error {
		display: grid;
		gap: 6px;
		align-content: center;
		height: 100%;
	}
	.error p {
		margin: 0;
		color: #f5ead5;
		font-size: 11px;
		line-height: 1.35;
	}
	.error-actions {
		display: flex;
		gap: 6px;
	}
	.error-actions button {
		padding: 4px 8px;
		border: 1px solid rgb(236 226 204 / 35%);
		border-radius: 3px;
		background: rgb(236 226 204 / 10%);
	}
</style>
