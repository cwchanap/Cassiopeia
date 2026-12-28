<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import { msg, type Message } from '$lib/i18n/message';
	import type { HudBattle } from '$lib/game/simulation/types';
	import { BATTLE_HANZI_LABELS } from './labels';

	type ForecastHit = NonNullable<HudBattle['forecast']>['hits'][number];

	let { battle }: { battle: HudBattle } = $props();

	const forecast = $derived(battle.forecast);
	const move = $derived(
		forecast ? battle.moves.find((entry) => entry.moveId === forecast.moveId) : undefined
	);
	const qiReturned = $derived(forecast?.hits.reduce((sum, hit) => sum + hit.qiReturned, 0) ?? 0);
	// A companion can fall to a counter while the battle continues; only a terminal outcome ends it.
	const outcomeText = $derived.by(() => {
		if (!forecast) return null;
		if (forecast.actorDefeated) {
			if (forecast.outcome !== 'ongoing') return t('The counter ends the battle');
			const actor = battle.fighters[forecast.actorId];
			return t('{name} falls to the counter · the battle continues', {
				name: actor?.shortName ?? 'The fighter'
			});
		}
		return forecast.outcome !== 'ongoing' ? t('This attack ends the battle') : null;
	});

	function facingLabel(percent: number): string {
		if (percent >= 150) return 'Rear +50%';
		if (percent >= 125) return 'Side +25%';
		return 'Front';
	}

	function targetName(hit: ForecastHit): string {
		return battle.fighters[hit.targetId]?.name ?? hit.targetId;
	}

	function modifiers(hit: ForecastHit): Message[] {
		const labels: Message[] = [facingLabel(hit.facingPercent)];
		if (hit.masteryPercent !== 100)
			labels.push(msg('Mastery +{percent}%', { percent: hit.masteryPercent - 100 }));
		if (hit.guardPercent !== 100)
			labels.push(msg('Guard {percent}%', { percent: hit.guardPercent }));
		if (hit.coverPercent !== 100)
			labels.push(msg('Cover {percent}%', { percent: hit.coverPercent }));
		if (hit.passivePercent !== 100)
			labels.push(msg('Passive {percent}%', { percent: hit.passivePercent }));
		if (hit.attackPercent !== 100)
			labels.push(msg('Attack {percent}%', { percent: hit.attackPercent }));
		return labels;
	}
</script>

{#if forecast}
	<!-- The clipped card must be keyboard-scrollable when its rows overflow. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<aside
		class="forecast paper-panel"
		data-testid="battle-forecast"
		data-move-id={forecast.moveId}
		data-aim={`${forecast.aim.x},${forecast.aim.z}`}
		role="region"
		aria-label={t('Attack forecast')}
		tabindex="0"
	>
		<header>
			<span class="hanzi en-only" aria-hidden="true">{BATTLE_HANZI_LABELS.arts}</span>
			<strong>{t(move?.name ?? forecast.moveId)}</strong>
			<span class="eyebrow">{t('Forecast')}</span>
		</header>

		<div class="qi" data-testid="battle-forecast-qi">
			<span class="hanzi-small" aria-hidden="true">{t(BATTLE_HANZI_LABELS.qi)}</span>
			<span>{forecast.qiBefore} → {forecast.qiAfter}</span>
			<span class="qi-cost">{t('−{amount} qi', { amount: forecast.qiCost })}</span>
			{#if qiReturned > 0}
				<span class="qi-returned">{t('+{amount} qi back', { amount: qiReturned })}</span>
			{/if}
		</div>

		<ul class="hits" aria-label={t('Hits')}>
			{#each forecast.hits as hit, index (index)}
				<li class="row hit" data-testid="battle-forecast-hit" data-target-id={hit.targetId}>
					<div class="row-head">
						<strong>{t(targetName(hit))}</strong>
						<span class="damage">{t('−{amount} HP', { amount: hit.applied })}</span>
					</div>
					<div class="row-body">
						<span class="hp"
							>{t('{before} → {after} HP', {
								before: hit.healthBefore,
								after: hit.healthAfter
							})}</span
						>
						{#if hit.calculated !== hit.applied}
							<span class="calculated">{t('{amount} raw', { amount: hit.calculated })}</span>
						{/if}
						{#if hit.qiAfter !== hit.qiBefore && !hit.defeated}
							<span class="drain"
								>{t('Qi {before} → {after}', { before: hit.qiBefore, after: hit.qiAfter })}</span
							>
						{/if}
					</div>
					<div class="mods">
						{#each modifiers(hit) as modifier, index (index)}
							<span class={modifier === 'Front' ? 'mod front' : 'mod'}>{t(modifier)}</span>
						{/each}
					</div>
				</li>
			{/each}
		</ul>

		{#if forecast.counters.length > 0}
			<ul class="hits counters" aria-label={t('Counters')}>
				{#each forecast.counters as hit, index (index)}
					<li
						class="row counter"
						data-testid="battle-forecast-counter"
						data-target-id={hit.targetId}
					>
						<div class="row-head">
							<strong>{t('Counter · {name}', { name: targetName(hit) })}</strong>
							<span class="damage">{t('−{amount} HP', { amount: hit.applied })}</span>
						</div>
						<div class="row-body">
							<span class="hp"
								>{t('{before} → {after} HP', {
									before: hit.healthBefore,
									after: hit.healthAfter
								})}</span
							>
							{#if hit.defeated}<span class="defeated">{t('Defeated')}</span>{/if}
						</div>
						<div class="mods">
							{#each modifiers(hit) as modifier, index (index)}
								<span class={modifier === 'Front' ? 'mod front' : 'mod'}>{t(modifier)}</span>
							{/each}
						</div>
					</li>
				{/each}
			</ul>
		{/if}

		{#if outcomeText}
			<p class="outcome" data-testid="battle-forecast-outcome">{outcomeText}</p>
		{/if}
		<p class="hint">{t('Enter confirm · Esc back')}</p>
	</aside>
{/if}

<style>
	.forecast {
		position: absolute;
		z-index: 1;
		right: max(var(--battle-panel-inset, 10px), env(safe-area-inset-right));
		bottom: calc(var(--battle-panel-inset, 10px) + var(--battle-actions-height, 132px) + 8px);
		display: grid;
		gap: 6px;
		width: min(
			var(--battle-forecast-width, 318px),
			calc(100% - 2 * var(--battle-panel-inset, 10px))
		);
		max-height: calc(
			100% - var(--battle-clear-top, 174px) - var(--battle-panel-inset, 10px) -
				var(--battle-actions-height, 132px) - 8px
		);
		padding: 10px 12px;
		overflow: auto;
		pointer-events: auto;
		/* Paper surface: the battle root's cream is for ink panels only. */
		color: var(--ink, #1b1815);
		font-size: 11px;
	}
	header {
		display: flex;
		align-items: baseline;
		gap: 6px;
		padding-bottom: 5px;
		border-bottom: 1px solid color-mix(in srgb, var(--wood) 35%, transparent);
	}
	header .hanzi {
		color: var(--cinnabar);
		font-size: 15px;
		line-height: 1;
	}
	header strong {
		font: 600 16px/1.1 var(--font-latin);
	}
	.eyebrow {
		margin-left: auto;
		color: var(--ink-soft);
		font-size: 8px;
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}
	.qi {
		display: flex;
		align-items: baseline;
		gap: 5px;
		font-size: 10px;
	}
	.qi .hanzi-small {
		color: var(--qi);
	}
	.qi-cost {
		margin-left: auto;
		color: var(--cinnabar);
		font-variant-numeric: tabular-nums;
	}
	.hits {
		display: grid;
		gap: 5px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.row {
		display: grid;
		gap: 2px;
		padding: 5px 6px;
		border-left: 2px solid var(--cinnabar);
		background: color-mix(in srgb, var(--cinnabar) 8%, transparent);
	}
	.counter {
		border-left-color: var(--health);
		background: color-mix(in srgb, var(--health) 8%, transparent);
	}
	.row-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 6px;
	}
	.row-head strong {
		font: 600 12px/1.2 var(--font-latin);
	}
	.damage {
		color: var(--cinnabar);
		font: 600 14px/1 var(--font-latin);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.counter .damage {
		color: var(--health);
	}
	.row-body {
		display: flex;
		align-items: baseline;
		gap: 6px;
		color: var(--ink-soft);
		font-size: 10px;
		font-variant-numeric: tabular-nums;
	}
	.calculated {
		color: color-mix(in srgb, var(--ink-soft) 70%, transparent);
	}
	.drain {
		color: color-mix(in srgb, var(--qi) 62%, var(--ink));
		font-weight: 600;
	}
	.defeated {
		color: var(--cinnabar);
		font-weight: 600;
	}
	.mods {
		display: flex;
		flex-wrap: wrap;
		gap: 3px;
	}
	.mod {
		padding: 1px 4px;
		border: 1px solid color-mix(in srgb, var(--cinnabar) 45%, transparent);
		border-radius: 2px;
		color: var(--cinnabar);
		font-size: 8px;
		line-height: 1.25;
	}
	.mod.front {
		border-color: color-mix(in srgb, var(--ink-soft) 35%, transparent);
		color: var(--ink-soft);
	}
	.outcome {
		margin: 0;
		color: var(--cinnabar);
		font: 600 11px/1.3 var(--font-latin);
	}
	.hint {
		margin: 0;
		color: var(--ink-soft);
		font-size: 9px;
		text-align: right;
	}
</style>
