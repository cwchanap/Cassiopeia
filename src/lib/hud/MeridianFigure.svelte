<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { MeridianId } from '$lib/game/simulation/battle';
	import type { HudMeridian, HudMeridianPoint } from '$lib/game/simulation/types';
	import { MERIDIAN_BONUS_LABELS } from './labels';
	import {
		FIGURE_ART_LEFT,
		FIGURE_BOX,
		MERIDIAN_LAYOUT,
		type ChartPoint,
		type MeridianView
	} from './meridianChart';

	let {
		view,
		meridians,
		selectedId,
		selectedPoint,
		onSelect
	}: {
		view: MeridianView;
		meridians: HudMeridian[];
		selectedId: MeridianId;
		selectedPoint: number;
		onSelect: (meridianId: MeridianId, point: number) => void;
	} = $props();

	const shown = $derived(meridians.filter(({ id }) => MERIDIAN_LAYOUT[id].view === view));
	const artLeft = $derived(FIGURE_ART_LEFT[view]);

	function effect(meridian: HudMeridian, point: HudMeridianPoint): string {
		const bonus = t(MERIDIAN_BONUS_LABELS[meridian.stat], { amount: point.bonus });
		return point.status === 'open' ? t('Open, {effect}', { effect: bonus }) : bonus;
	}

	const percent = (value: number, whole: number) => `${(value / whole) * 100}%`;
	/** The figure is its own size container, so chart distances scale with it. */
	const chartUnits = (value: number) => `${(value / FIGURE_BOX.width) * 100}cqw`;

	function markStyle({ x, y }: ChartPoint): string {
		return `left: ${percent(artLeft + x, FIGURE_BOX.width)}; top: ${percent(y, FIGURE_BOX.height)}`;
	}

	function labelStyle({ x, y, labelX, labelY }: ChartPoint): string {
		const edge = artLeft + labelX;
		const top = `top: calc(50% + ${chartUnits(labelY - y)})`;
		// A long name wraps at the edge of the figure; the bonus below it stays on one line.
		return labelX > x
			? `left: calc(50% + ${chartUnits(labelX - x)}); ${top}; --name-room: ${chartUnits(FIGURE_BOX.width - edge)}`
			: `right: calc(50% + ${chartUnits(x - labelX)}); ${top}; --name-room: ${chartUnits(edge)}`;
	}
</script>

<div class="figure" data-view={view}>
	<svg viewBox={`0 0 ${FIGURE_BOX.width} ${FIGURE_BOX.height}`} aria-hidden="true">
		<image
			href={`/images/wuxia/meridians-${view}.png`}
			x={artLeft}
			width={FIGURE_BOX.artWidth}
			height={FIGURE_BOX.artHeight}
		/>
		<g transform={`translate(${artLeft} 0)`}>
			{#each shown as meridian (meridian.id)}
				{@const spots = MERIDIAN_LAYOUT[meridian.id].points}
				{#each spots as spot, index (index)}
					{@const next = spots[index + 1]}
					<line class="leader" x1={spot.x} y1={spot.y} x2={spot.labelX} y2={spot.labelY} />
					{#if next}
						<line
							class={['channel', { open: meridian.openCount > index + 1 }]}
							x1={spot.x}
							y1={spot.y}
							x2={next.x}
							y2={next.y}
						/>
					{/if}
				{/each}
			{/each}
		</g>
	</svg>
	{#each shown as meridian (meridian.id)}
		{@const layout = MERIDIAN_LAYOUT[meridian.id]}
		{#each meridian.points as point, index (index)}
			{@const selected = meridian.id === selectedId && index === selectedPoint}
			<button
				type="button"
				class={['point', layout.side, { selected }]}
				style={markStyle(layout.points[index])}
				data-testid={`meridian-point-${meridian.id}-${index}`}
				data-status={point.status}
				aria-pressed={selected}
				aria-label={[t(point.name), effect(meridian, point)].join(t(', '))}
				onclick={() => onSelect(meridian.id, index)}
			>
				<span class="point-label" style={labelStyle(layout.points[index])}>
					<span class="point-name">{t(point.name)}</span>
					<span class="point-effect">{effect(meridian, point)}</span>
				</span>
			</button>
		{/each}
	{/each}
</div>

<style>
	.figure {
		position: relative;
		width: 100%;
		aspect-ratio: 940 / 1230;
		container-type: inline-size;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	line {
		vector-effect: non-scaling-stroke;
	}
	.leader {
		stroke: color-mix(in srgb, var(--ink) 38%, transparent);
		stroke-width: 1px;
	}
	.channel {
		stroke: color-mix(in srgb, var(--ink) 55%, transparent);
		stroke-width: 2px;
		stroke-dasharray: 2 5;
	}
	.channel.open {
		stroke: var(--open);
		stroke-width: 3px;
		stroke-dasharray: none;
	}
	.point {
		--mark: clamp(15px, 5.6cqw, 22px);
		position: absolute;
		width: var(--mark);
		height: var(--mark);
		padding: 0;
		border: 1px solid color-mix(in srgb, var(--ink) 55%, transparent);
		border-radius: 50%;
		background: var(--paper-deep);
		color: var(--ink);
		transform: translate(-50%, -50%);
		cursor: pointer;
	}
	.point[data-status='next'] {
		border: 2px solid var(--cinnabar);
		background: radial-gradient(circle, var(--cinnabar) 24%, var(--paper) 30%);
	}
	.point[data-status='open'] {
		border: 2px solid var(--gold);
		background: radial-gradient(circle, var(--gold) 24%, var(--open) 30%);
	}
	.point.selected {
		box-shadow:
			0 0 0 3px var(--paper),
			0 0 0 5px var(--cinnabar);
	}
	.point-label {
		position: absolute;
		display: grid;
		gap: 1px;
		box-sizing: border-box;
		padding: 0 3px;
		transform: translateY(-50%);
		width: max-content;
		justify-items: start;
		text-align: left;
	}
	.left .point-label {
		justify-items: end;
		text-align: right;
	}
	.point-name {
		max-width: calc(var(--name-room) - 6px);
		font: 600 clamp(12px, 4.4cqw, 17px) / 1 var(--font-latin);
	}
	.point-effect {
		white-space: nowrap;
		color: var(--ink-soft);
		font: 500 clamp(9px, 3.2cqw, 12px) / 1.1 var(--font-latin);
	}
	.point[data-status='open'] .point-effect {
		color: var(--open);
		font-weight: 600;
	}
	.point[data-status='locked'] .point-label {
		opacity: 0.68;
	}
	.point:hover .point-name,
	.point.selected .point-name {
		color: var(--cinnabar);
	}
	.point.selected .point-label {
		opacity: 1;
	}
</style>
