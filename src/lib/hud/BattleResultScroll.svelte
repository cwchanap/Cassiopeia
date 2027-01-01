<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { Message } from '$lib/i18n/message';
	import { formatReward } from '$lib/game/simulation/items';
	import type { BattleIntent, HudBattle } from '$lib/game/simulation/types';
	import type { Attachment } from 'svelte/attachments';
	import {
		BATTLE_HANZI_LABELS,
		HUD_HANZI_LABELS,
		ITEM_ART,
		atlasBackgroundPosition
	} from './labels';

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
		feedback?: Message | null;
		onIntent: (intent: BattleIntent) => void;
		onPause: () => void;
		onPointerActivate?: () => void;
	} = $props();

	const result = $derived(battle.result!);

	// The scroll removes the focused battle control; restore scene focus when the modal unmounts.
	const manageResultFocus: Attachment<HTMLElement> = (node) => {
		const focusables = () =>
			Array.from(node.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));

		function focusInside(backwards = false): void {
			const elements = focusables();
			const target = backwards ? elements.at(-1) : elements[0];
			(target ?? node).focus();
		}

		function onKeydown(event: KeyboardEvent): void {
			// Esc pauses the page and disables the focused button; move focus to the dialog first.
			if (event.key === 'Escape') {
				if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) node.focus();
				return;
			}
			if (event.key === 'Tab') {
				const elements = focusables();
				const index = elements.indexOf(document.activeElement as HTMLButtonElement);
				if (index === -1) {
					event.preventDefault();
					focusInside(event.shiftKey);
				} else if (!event.shiftKey && index === elements.length - 1) {
					event.preventDefault();
					elements[0].focus();
				} else if (event.shiftKey && index === 0) {
					event.preventDefault();
					elements[elements.length - 1].focus();
				}
				return;
			}

			// A held key from the final attack, or a browser/OS shortcut, must not dismiss the
			// result; a fresh unmodified press is required.
			if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
				if (event.repeat && event.key === 'Enter' && event.target instanceof HTMLButtonElement) {
					event.preventDefault();
				}
				return;
			}

			// Native buttons own Enter/Space; only the dialog itself routes the shortcuts.
			const retry = node.querySelector<HTMLButtonElement>('[data-testid="battle-retry"]');
			const back = node.querySelector<HTMLButtonElement>('[data-testid="battle-return"]');
			if ((event.key === 'r' || event.key === 'R') && retry && !retry.disabled) {
				event.preventDefault();
				event.stopPropagation();
				onIntent({ type: 'retry' });
			} else if (event.key === 'Enter' && event.target === node && back && !back.disabled) {
				event.preventDefault();
				event.stopPropagation();
				onIntent({ type: 'return' });
			}
		}

		function onFocusIn(event: FocusEvent): void {
			if (event.target instanceof Node && !node.contains(event.target)) focusInside();
		}

		function onDocumentKeydown(event: KeyboardEvent): void {
			if (event.key !== 'Tab' || node.contains(document.activeElement)) return;
			event.preventDefault();
			focusInside(event.shiftKey);
		}

		const scrim = node.parentElement;
		function onScrimPointerDown(event: PointerEvent): void {
			// Clicking the dim board must not blur the modal onto the scene behind it.
			if (event.target === scrim) event.preventDefault();
		}

		node.addEventListener('keydown', onKeydown);
		document.addEventListener('focusin', onFocusIn, true);
		document.addEventListener('keydown', onDocumentKeydown, true);
		scrim?.addEventListener('pointerdown', onScrimPointerDown);
		node.focus();

		return () => {
			node.removeEventListener('keydown', onKeydown);
			document.removeEventListener('focusin', onFocusIn, true);
			document.removeEventListener('keydown', onDocumentKeydown, true);
			scrim?.removeEventListener('pointerdown', onScrimPointerDown);
			queueMicrotask(() => onPointerActivate?.());
		};
	};

	function send(intent: BattleIntent): void {
		onIntent(intent);
	}
</script>

<div class="result-scrim" data-testid="battle-result-overlay">
	<div
		class="result paper-panel"
		data-testid="battle-result"
		data-outcome={result.outcome}
		role="dialog"
		aria-modal="true"
		aria-label={t(result.outcome === 'victory' ? 'Battle victory' : 'Battle defeat')}
		tabindex="-1"
		{@attach manageResultFocus}
	>
		{#if result.outcome === 'victory'}
			<!-- Deliberate deferred parity gap: 败 is not in the licensed subset, so no seal. -->
			<span class="result-seal hanzi" aria-hidden="true">{t(BATTLE_HANZI_LABELS.victory)}</span>
		{/if}
		<strong class="result-title">{t(result.outcome === 'victory' ? 'Victory' : 'Defeat')}</strong>
		{#if result.practiceGrade}
			<span class="result-grade" data-testid="battle-result-grade"
				>{t('Grade {grade}', { grade: result.practiceGrade })}</span
			>
		{/if}
		<span class="result-rounds"
			>{t(result.rounds === 1 ? '{count} round' : '{count} rounds', { count: result.rounds })}</span
		>

		{#if result.cultivation}
			<div class="result-reward" data-testid="battle-result-cultivation">
				<span class="reward-art" aria-hidden="true"
					><span class="item-medallion">{t(HUD_HANZI_LABELS.cultivationSeal)}</span></span
				>
				<span class="reward-copy">{t('Cultivation +{amount}', { amount: result.cultivation })}</span
				>
			</div>
		{/if}
		{#each result.rewards as reward, index (index)}
			{@const rewardArt = ITEM_ART[reward.itemId]}
			<div class="result-reward" data-testid="battle-result-reward">
				<span class="reward-art" aria-hidden="true"
					>{#if rewardArt.kind === 'atlas'}<span
							class="item-art"
							data-atlas={rewardArt.atlas}
							style:background-position={atlasBackgroundPosition(rewardArt.index)}
						></span>{:else}<span class="item-medallion">{t(rewardArt.hanzi)}</span>{/if}</span
				>
				<span class="reward-copy">
					<span class="reward-heading">
						<span>{t(formatReward(reward)!)}</span>
						{#if reward.kind === 'manual' && reward.isNewArt}
							<span class="reward-new" data-testid="battle-result-new-art">{t('New art')}</span>
						{/if}
					</span>
					{#if reward.kind === 'manual'}
						<span class="reward-description">{t(reward.description)}</span>
					{/if}
				</span>
			</div>
		{/each}
		{#if result.questAdvanced}
			<span class="result-quest" data-testid="battle-result-quest">
				{t('Objective complete')}
				{#if result.joinedName}
					<span class="result-join" data-testid="battle-result-join"
						>· {t('{name} joined the squad', { name: result.joinedName })}</span
					>
				{/if}
			</span>
		{/if}
		{#if feedback}
			<p class="result-feedback" data-testid="battle-result-feedback" role="status">
				{t(feedback)}
			</p>
		{/if}

		{#if isPaused}
			<span class="result-paused" data-testid="battle-result-paused">{t('Paused')}</span>
		{/if}

		<div class="result-actions">
			<button
				type="button"
				class="primary"
				data-testid="battle-return"
				disabled={isPaused}
				onclick={() => send({ type: 'return' })}>{t('Return (Enter)')}</button
			>
			<button
				type="button"
				data-testid="battle-retry"
				disabled={isPaused}
				onclick={() => send({ type: 'retry' })}
				>{t('{label} (R)', {
					label: result.outcome === 'victory' ? battle.replayLabel : battle.retryLabel
				})}</button
			>
			<button
				type="button"
				class="pause"
				data-testid="battle-pause"
				aria-label={t(isPaused ? 'Resume (Esc)' : 'Pause (Esc)')}
				onclick={() => onPause()}
				><kbd>Esc</kbd><span>{t(isPaused ? 'Resume' : 'Pause')}</span></button
			>
		</div>
	</div>
</div>

<style>
	.result-scrim {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 14px;
		background: rgb(27 24 21 / 62%);
		pointer-events: auto;
	}
	.result {
		display: grid;
		justify-items: center;
		gap: 7px;
		width: min(640px, 100%);
		max-height: 100%;
		padding: clamp(16px, 3vw, 32px) clamp(16px, 3.4vw, 36px);
		overflow: auto;
		/* Paper surface: the battle root's cream is for ink panels only. */
		color: var(--ink, #1b1815);
		text-align: center;
	}
	.result-seal {
		color: var(--cinnabar);
		font-size: clamp(30px, 3.6vw, 44px);
		line-height: 1;
	}
	.result-title {
		font: 600 clamp(28px, 4vw, 40px) / 1.05 var(--font-latin);
	}
	.result-grade {
		color: var(--cinnabar);
		font: 600 15px/1.2 var(--font-latin);
	}
	.result-rounds {
		color: var(--ink-soft);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}
	.result-reward {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 6px 14px 6px 8px;
		border: 1px solid color-mix(in srgb, var(--wood) 45%, transparent);
		border-radius: 3px;
		background: color-mix(in srgb, var(--gold) 22%, transparent);
		color: var(--ink);
		font: 600 14px/1.2 var(--font-latin);
	}
	.reward-art {
		display: block;
		width: 38px;
		flex: none;
		height: 38px;
		overflow: hidden;
		border: 1px solid color-mix(in srgb, var(--wood) 40%, transparent);
		border-radius: 50%;
		background: var(--paper-deep);
		font-size: 22px;
	}
	.reward-copy {
		display: grid;
		gap: 2px;
		text-align: left;
	}
	.reward-heading {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.reward-new {
		padding: 1px 5px;
		border-radius: 999px;
		background: var(--cinnabar);
		color: var(--paper);
		font: 600 9px/1.4 var(--font-latin);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.reward-description {
		color: var(--ink-soft);
		font-size: 11px;
		font-weight: 400;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.item-art {
		display: block;
		width: 100%;
		height: 100%;
	}
	.result-quest {
		color: var(--cinnabar);
		font: 600 12px/1.3 var(--font-latin);
		letter-spacing: 0.04em;
	}
	.result-join {
		color: var(--ink-soft);
	}
	.result-feedback {
		max-width: 100%;
		margin: 4px 0 0;
		padding-top: 5px;
		border-top: 1px solid color-mix(in srgb, var(--wood) 25%, transparent);
		color: var(--cinnabar);
		font-size: 12px;
		line-height: 1.35;
	}
	.result-paused {
		color: var(--cinnabar);
		font: 600 11px/1.3 var(--font-latin);
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.result-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
		margin-top: 7px;
	}
	button {
		padding: 8px 14px;
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		border-radius: 3px;
		background: color-mix(in srgb, var(--paper-deep) 42%, transparent);
		color: var(--ink);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	button:not(:disabled):hover {
		background: color-mix(in srgb, var(--paper-deep) 78%, transparent);
	}
	.result-actions .primary {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--paper);
	}
	.result-actions .primary:not(:disabled):hover {
		background: color-mix(in srgb, var(--ink) 84%, var(--wood));
	}
	.result-actions .primary:disabled {
		border-color: color-mix(in srgb, var(--wood) 40%, transparent);
		background: color-mix(in srgb, var(--paper-deep) 42%, transparent);
		color: var(--ink-soft);
	}
	.result-actions .pause {
		display: inline-flex;
		gap: 6px;
		align-items: baseline;
		font-family: var(--font-latin);
		font-size: 11px;
	}
	.pause kbd {
		font-family: inherit;
	}
	button:disabled {
		color: var(--ink-soft);
		cursor: default;
	}
	button:focus-visible {
		outline: 2px solid var(--cinnabar);
		outline-offset: 4px;
	}
</style>
