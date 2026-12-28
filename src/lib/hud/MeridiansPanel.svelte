<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { DiscipleId, MeridianId, MeridianStat } from '$lib/game/simulation/battle';
	import type { HudArtsCard, HudArtsSheet } from '$lib/game/simulation/types';
	import { MERIDIAN_STAT_LABELS } from './labels';
	import MeridianFigure from './MeridianFigure.svelte';

	let {
		card,
		cultivation,
		onOpenPoint,
		onResetPoints
	}: {
		card: HudArtsCard;
		cultivation: number;
		onOpenPoint: (discipleId: DiscipleId, meridianId: MeridianId, point: number) => void;
		onResetPoints: (discipleId: DiscipleId) => void;
	} = $props();

	/** The player's choice; until there is one, the meridian this disciple would continue with. */
	let pickedId = $state<MeridianId | null>(null);
	/** Null follows the meridian's next point, so opening one moves on to the one after it. */
	let pickedPoint = $state<number | null>(null);
	let chartElement = $state<HTMLElement | null>(null);

	const meridian = $derived(
		card.meridians.find(({ id }) => id === pickedId) ??
			card.meridians.find(({ openCount, points }) => openCount > 0 && openCount < points.length) ??
			card.meridians.find(({ openCount }) => openCount === 0) ??
			card.meridians[0]
	);
	const lastPoint = $derived(meridian.points.length - 1);
	const selectedPoint = $derived(pickedPoint ?? Math.min(meridian.openCount, lastPoint));
	const point = $derived(meridian.points[selectedPoint]);
	/** The sheet after opening the selected point; only the next closed point can open. */
	const nextSheet = $derived(point.status === 'next' ? meridian.nextSheet : null);
	const canOpen = $derived(point.status === 'next' && cultivation >= point.cost);
	const completes = $derived(selectedPoint === lastPoint);

	const STATS: { key: MeridianStat | 'movement'; label: string }[] = [
		{ key: 'maxHealth', label: MERIDIAN_STAT_LABELS.maxHealth },
		{ key: 'maxQi', label: MERIDIAN_STAT_LABELS.maxQi },
		{ key: 'power', label: MERIDIAN_STAT_LABELS.power },
		{ key: 'agility', label: MERIDIAN_STAT_LABELS.agility },
		{ key: 'movement', label: 'Movement' }
	];

	const openLabel = $derived.by(() => {
		if (point.status === 'open') return t('Already open');
		if (point.status === 'locked') {
			return t('Open {point} first', { point: meridian.points[meridian.openCount].name });
		}
		return canOpen
			? t('Open point for {cost}', { cost: point.cost })
			: t('Needs {cost} cultivation', { cost: point.cost });
	});

	function select(meridianId: MeridianId, index: number): void {
		pickedId = meridianId;
		pickedPoint = index;
	}

	/**
	 * Both actions can turn their own button off, so focus moves to the point that the meridian
	 * continues with once the action is done.
	 */
	function continueAt(index: number): void {
		pickedId = meridian.id;
		pickedPoint = null;
		chartElement
			?.querySelector<HTMLButtonElement>(`[data-testid="meridian-point-${meridian.id}-${index}"]`)
			?.focus();
	}

	function openPoint(event: MouseEvent): void {
		// The button offers the next point right away; a double click must not buy that one too.
		if (event.detail > 1) return;
		onOpenPoint(card.discipleId, meridian.id, selectedPoint);
		continueAt(Math.min(selectedPoint + 1, lastPoint));
	}

	function resetPoints(): void {
		onResetPoints(card.discipleId);
		continueAt(0);
	}
</script>

{#snippet change(key: keyof HudArtsSheet)}
	<span class="value">{card.sheet[key]}</span>
	{#if nextSheet && nextSheet[key] !== card.sheet[key]}
		<span class="after">→ {nextSheet[key]}</span>
	{/if}
{/snippet}

<section class="body" aria-labelledby="meridian-disciple">
	<header class="body-head">
		<h3 id="meridian-disciple" data-testid="meridian-disciple">{t(card.name)}</h3>
		<dl aria-label={t('Core stats')}>
			{#each STATS as { key, label } (key)}
				<div data-testid={`meridian-stat-${key}`}>
					<dt>{t(label)}</dt>
					<dd>{@render change(key)}</dd>
				</div>
			{/each}
		</dl>
	</header>
	<div class="chart" data-testid="meridian-chart" bind:this={chartElement}>
		{#each ['front', 'back'] as const as view (view)}
			<div class="chart-side">
				<span class="eyebrow">{t(view === 'front' ? 'Front view' : 'Back view')}</span>
				<MeridianFigure
					{view}
					meridians={card.meridians}
					selectedId={meridian.id}
					{selectedPoint}
					onSelect={select}
				/>
			</div>
		{/each}
	</div>
</section>

<section class="details" aria-label={t('Selected point')}>
	<article class="point-card" data-testid="meridian-point-card">
		<header>
			<span class="medallion point-medallion hanzi en-only" aria-hidden="true"
				>{t(point.hanzi)}</span
			>
			<div>
				<h4 data-testid="meridian-point-title">{t(point.name)}</h4>
				<p>
					{t('{meridian} meridian, point {point} of {count}', {
						meridian: meridian.name,
						point: selectedPoint + 1,
						count: meridian.points.length
					})}
				</p>
			</div>
		</header>
		<p class="change" data-testid="meridian-change">
			<span>{t(MERIDIAN_STAT_LABELS[meridian.stat])}</span>
			<span class="after"
				>{#if nextSheet}{card.sheet[meridian.stat]} → {nextSheet[
						meridian.stat
					]}{:else}+{point.bonus}{/if}</span
			>
		</p>
		{#if completes}
			<p class="completes">{t('Whole meridian: {effect}', { effect: meridian.description })}</p>
		{/if}
		<button
			type="button"
			class="open-point"
			data-testid="meridian-open"
			disabled={!canOpen}
			onclick={openPoint}>{openLabel}</button
		>
	</article>

	<span class="eyebrow">{t('Full meridian effects')}</span>
	<ul class="effects">
		{#each card.meridians as entry (entry.id)}
			{@const done = entry.openCount === entry.points.length}
			<li data-testid={`meridian-effect-${entry.id}`} data-done={done}>
				<span class="effect-hanzi hanzi en-only" aria-hidden="true">{t(entry.hanzi)}</span>
				<span class="effect-copy">
					<strong>{t(entry.name)}</strong>
					<span>{t(entry.description)}</span>
				</span>
				<span
					class="dots"
					role="img"
					aria-label={t('{open} of {total} points open', {
						open: entry.openCount,
						total: entry.points.length
					})}
				>
					{#each entry.points as { status }, index (index)}
						<span class={['dot', { open: status === 'open' }]}></span>
					{/each}
				</span>
			</li>
		{/each}
	</ul>

	<footer>
		<button
			type="button"
			class="reset"
			data-testid="meridian-reset"
			disabled={card.cultivationSpent === 0}
			onclick={resetPoints}>{t("Reset this disciple's points")}</button
		>
		<p>{t('Free. All the cultivation comes back.')}</p>
	</footer>
</section>

<style>
	.body,
	.details {
		min-width: 0;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}
	.body {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		gap: 8px;
	}
	.body-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 4px 16px;
	}
	h3,
	h4,
	p,
	dl,
	dd {
		margin: 0;
	}
	h3 {
		font: 600 22px/1.1 var(--font-latin);
	}
	dl {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 14px;
		font-size: 13px;
	}
	dl div {
		display: flex;
		gap: 5px;
	}
	dt {
		color: var(--ink-soft);
	}
	dd {
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.after {
		color: var(--open);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.eyebrow {
		color: var(--cinnabar);
		font-size: 10px;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}
	.chart {
		display: flex;
		flex-wrap: wrap;
		align-content: safe center;
		justify-content: space-evenly;
		min-height: 0;
		container-type: size;
	}
	.chart-side {
		display: grid;
		align-content: center;
		justify-items: center;
		gap: 6px;
		/* Half the column, or as wide as the height allows below the heading. Narrower than this the
		   labels collide, so the back view moves below the front and the column scrolls. */
		width: max(270px, min(50cqw, (100cqh - 20px) * 940 / 1230));
	}
	.details {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding-left: 14px;
		border-left: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
	}
	.point-card {
		display: grid;
		gap: 9px;
		padding: 12px;
		border: 1px solid color-mix(in srgb, var(--wood) 32%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 20%);
	}
	.point-card header {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.point-card h4 {
		font: 600 18px/1.15 var(--font-latin);
	}
	.point-card header p {
		margin-top: 2px;
		color: var(--ink-soft);
		font-size: 12px;
		line-height: 1.25;
	}
	.point-medallion {
		display: grid;
		flex: 0 0 auto;
		place-items: center;
		width: 54px;
		height: 54px;
		color: var(--gold);
		font-size: 21px;
		line-height: 1;
	}
	.change {
		display: flex;
		justify-content: space-between;
		padding-top: 9px;
		border-top: 1px solid color-mix(in srgb, var(--wood) 26%, transparent);
		font-size: 14px;
	}
	.completes {
		color: var(--ink-soft);
		font-size: 12px;
		line-height: 1.3;
	}
	.open-point,
	.reset {
		width: 100%;
		padding: 9px 12px;
		border-radius: 4px;
		font: 600 14px/1.2 var(--font-latin);
		cursor: pointer;
	}
	.open-point {
		border: 1px solid var(--cinnabar);
		background: var(--cinnabar);
		color: var(--paper);
	}
	.reset {
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		background: transparent;
		color: var(--ink);
	}
	.open-point:disabled {
		border-color: transparent;
		background: color-mix(in srgb, var(--ink) 14%, transparent);
		color: var(--ink-soft);
		cursor: default;
	}
	.reset:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.effects {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.effects li {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 0;
		border-top: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
	}
	.effect-hanzi {
		flex: 0 0 54px;
		color: var(--cinnabar);
		font-size: 18px;
		line-height: 1;
		white-space: nowrap;
	}
	.effect-copy {
		display: grid;
		flex: 1 1 auto;
		min-width: 0;
		color: var(--ink-soft);
		font-size: 12px;
		line-height: 1.25;
	}
	.effect-copy strong {
		color: var(--ink);
		font-size: 13px;
		font-weight: 600;
	}
	[data-done='true'] .effect-copy span {
		color: var(--open);
		font-weight: 600;
	}
	footer {
		display: grid;
		gap: 5px;
		margin-top: auto;
	}
	footer p {
		color: var(--ink-soft);
		font-size: 12px;
	}
	/* Stacked like the arts columns: the mount scrolls, and the figures take their own height. */
	@media (max-width: 900px) {
		.body,
		.details {
			overflow: visible;
		}
		.chart {
			gap: 14px;
			container-type: normal;
		}
		.chart-side {
			width: min(100%, 340px);
		}
		.details {
			padding-top: 10px;
			padding-left: 0;
			border-top: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
			border-left: 0;
		}
	}
</style>
