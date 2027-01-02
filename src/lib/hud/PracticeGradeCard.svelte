<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { BattleIntent, HudPracticeGrade } from '$lib/game/simulation/types';
	import StatChip from './StatChip.svelte';
	import StatIcon from './StatIcon.svelte';

	let {
		practice,
		isPaused,
		onChange
	}: {
		practice: HudPracticeGrade;
		isPaused: boolean;
		/**
		 * An arrow moves one grade; a dot names its own, so a double click never goes past it and a
		 * locked one is refused with what opens it.
		 */
		onChange: (intent: BattleIntent) => void;
	} = $props();

	const openGrades = $derived(practice.dots.filter(({ status }) => status !== 'locked').length);

	function dotLabel({ grade, status }: HudPracticeGrade['dots'][number]): string {
		if (status === 'won') return t('Grade {grade}, won', { grade });
		if (status === 'open') return t('Grade {grade}, open', { grade });
		return t('Grade {grade}, locked', { grade });
	}
</script>

{#snippet reward(amount: number, label: string, bright: boolean, testid: string)}
	<span class={['reward', { dim: !bright }]} data-testid={testid} data-bright={bright}>
		<span class="seal"><StatIcon name="cultivation" /></span>
		<span class="sr-only">{t('Cultivation')}</span>
		<strong>{amount}</strong>
		<span>{label}</span>
	</span>
{/snippet}

{#snippet arrow(by: -1 | 1, label: string, key: string, testid: string, enabled: boolean)}
	<button
		type="button"
		class="arrow"
		data-testid={testid}
		aria-label={label}
		aria-keyshortcuts={key}
		title={`${label} (${key})`}
		disabled={isPaused || !enabled}
		onclick={() => onChange({ type: 'stepGrade', by })}
	>
		<svg viewBox="0 0 12 12" aria-hidden="true">
			<path d={by < 0 ? 'M9 1.5v9L2 6Z' : 'M3 1.5v9L10 6Z'} fill="currentColor" />
		</svg>
	</button>
{/snippet}

<section
	class="practice-grade paper-panel"
	data-testid="practice-grade"
	data-grade={practice.grade}
	aria-label={t('Practice grade')}
>
	<div class="body">
		<span class="eyebrow">{t('Grade')} · {practice.grade} / {practice.dots.length}</span>
		<div class="steps">
			{@render arrow(-1, t('Easier grade'), '[', 'practice-grade-previous', practice.grade > 1)}
			<ol class="grade-dots">
				{#each practice.dots as dot (dot.grade)}
					{@const picked = dot.grade === practice.grade}
					<li>
						<button
							type="button"
							class={['grade-dot', dot.status, { picked }]}
							data-testid={`practice-grade-${dot.grade}`}
							data-status={dot.status}
							aria-label={dotLabel(dot)}
							aria-current={picked ? 'true' : undefined}
							title={dotLabel(dot)}
							aria-disabled={dot.status === 'locked'}
							disabled={isPaused || picked}
							onclick={() => onChange({ type: 'pickGrade', grade: dot.grade })}
						>
							{#if dot.status === 'locked'}<StatIcon name="lock" />{:else}{dot.grade}{/if}
							{#if dot.status === 'won'}<span class="tick"><StatIcon name="check" /></span>{/if}
						</button>
					</li>
				{/each}
			</ol>
			{@render arrow(1, t('Harder grade'), ']', 'practice-grade-next', practice.grade < openGrades)}
		</div>
		<div class="strength">
			<span class="chip" data-testid="practice-grade-health">
				<StatChip stat="maxHealth" value={`×${practice.healthPercent / 100}`} />
			</span>
			<span class="chip" data-testid="practice-grade-power">
				<StatChip stat="power" value={`+${practice.power}`} />
			</span>
			<span
				class="chip"
				data-testid="practice-grade-stage"
				title={t('Opponent arts: {stage}', { stage: practice.stage.name })}
			>
				<span class="stage" aria-hidden="true"
					><span class="stage-level">{practice.stage.level}</span>{t(practice.stage.name)}</span
				>
				<span class="sr-only">{t('Opponent arts: {stage}', { stage: practice.stage.name })}</span>
			</span>
		</div>
		<div class="rewards">
			{@render reward(
				practice.firstWin,
				t('first win'),
				!practice.firstWinClaimed,
				'practice-first-win'
			)}
			{@render reward(
				practice.repeatWin,
				t('again'),
				practice.firstWinClaimed,
				'practice-repeat-win'
			)}
		</div>
	</div>
</section>

<style>
	.practice-grade {
		container-type: inline-size;
		color: var(--ink);
		font-family: var(--font-latin);
		pointer-events: auto;
	}
	.body {
		--dot: 32px;
		display: grid;
		padding: 10px 14px 12px;
	}
	.eyebrow {
		color: var(--cinnabar);
		font-size: 11px;
		font-weight: 600;
		line-height: 1.2;
	}
	.steps {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
	}
	.arrow {
		display: grid;
		flex: 0 0 auto;
		place-items: center;
		width: 24px;
		height: 30px;
		padding: 0;
		border: 1px solid color-mix(in srgb, var(--wood) 35%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 30%);
		color: var(--ink);
		cursor: pointer;
	}
	.arrow svg {
		width: 11px;
		height: 11px;
	}
	.arrow:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.grade-dots {
		position: relative;
		display: flex;
		flex: 1 1 auto;
		justify-content: space-between;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.grade-dots::before {
		content: '';
		position: absolute;
		inset: calc(var(--dot) / 2 - 1px) calc(var(--dot) / 2) auto;
		height: 2px;
		background: color-mix(in srgb, var(--wood) 24%, transparent);
	}
	.grade-dot {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--dot);
		height: var(--dot);
		padding: 0;
		border: 1.5px solid color-mix(in srgb, var(--wood) 45%, transparent);
		border-radius: 50%;
		background: var(--paper);
		color: var(--ink-soft);
		font: 700 calc(var(--dot) * 0.53) / 1 var(--font-latin);
		cursor: pointer;
	}
	.grade-dot:is(:disabled, .locked) {
		cursor: default;
	}
	.grade-dot.won {
		border-color: var(--open);
		background: var(--open);
		color: var(--paper);
	}
	.grade-dot.locked {
		border-style: dashed;
		background: var(--paper-deep);
		color: color-mix(in srgb, var(--wood) 50%, transparent);
		font-size: calc(var(--dot) * 0.38);
	}
	.grade-dot.picked {
		box-shadow:
			0 0 0 3px var(--paper),
			0 0 0 5px var(--cinnabar);
	}
	:is(.arrow, .grade-dot):not(:disabled, .locked):hover {
		border-color: var(--cinnabar);
	}
	:is(.arrow, .grade-dot):focus-visible {
		outline: 2px solid var(--cinnabar);
		outline-offset: 2px;
	}
	.tick {
		position: absolute;
		right: -5px;
		bottom: -4px;
		display: grid;
		place-items: center;
		width: 15px;
		height: 15px;
		border-radius: 50%;
		background: var(--paper);
		color: var(--open);
		font-size: 9px;
	}
	.strength {
		display: flex;
		gap: 6px;
		margin-top: 11px;
		font-size: 16px;
	}
	.chip {
		display: flex;
		align-items: center;
		padding: 3px 9px;
		border: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 25%);
		line-height: 1.2;
	}
	.stage {
		display: flex;
		align-items: center;
		gap: 5px;
		color: var(--open);
		font-weight: 600;
		white-space: nowrap;
	}
	.stage-level {
		display: grid;
		place-items: center;
		min-width: 1.15em;
		height: 1.15em;
		border-radius: 1em;
		background: var(--open);
		color: var(--paper);
		font-size: 0.8em;
		line-height: 1;
		font-variant-numeric: lining-nums;
	}
	.rewards {
		display: flex;
		align-items: center;
		gap: 16px;
		margin-top: 9px;
		padding-top: 8px;
		border-top: 1px solid color-mix(in srgb, var(--wood) 20%, transparent);
		font-size: 15px;
		line-height: 1.2;
	}
	.reward {
		display: flex;
		align-items: center;
		gap: 5px;
		white-space: nowrap;
	}
	.reward.dim {
		opacity: 0.6;
	}
	.reward strong {
		font-size: 19px;
		font-weight: 700;
		line-height: 1;
	}
	.seal {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--ink);
		color: var(--gold);
		font-size: 14px;
		line-height: 1;
	}

	/* The Chinese and Japanese faces draw larger than the Latin one at the same size. */
	.practice-grade:is(:global(:lang(zh)), :global(:lang(ja))) :is(.stage, .rewards) {
		font-size: 14px;
	}

	/* The narrow tier keeps every part of the card, one size smaller. */
	@container (max-width: 250px) {
		.body {
			--dot: 24px;
			padding: 6px 9px 7px;
		}
		.eyebrow {
			font-size: 9px;
		}
		.steps {
			gap: 7px;
			margin-top: 6px;
		}
		.arrow {
			width: 18px;
			height: 24px;
		}
		.strength {
			gap: 4px;
			margin-top: 8px;
			font-size: 12px;
		}
		.chip {
			padding: 1px 6px;
		}
		.rewards {
			gap: 10px;
			margin-top: 6px;
			padding-top: 5px;
			font-size: 11px;
		}
		.reward strong {
			font-size: 14px;
		}
		.seal {
			width: 17px;
			height: 17px;
			font-size: 11px;
		}
		.practice-grade:is(:global(:lang(zh)), :global(:lang(ja))) :is(.stage, .rewards) {
			font-size: 11px;
		}
	}
</style>
