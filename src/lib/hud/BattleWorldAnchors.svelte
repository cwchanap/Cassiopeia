<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import {
		BATTLE_HEAD_ANCHOR_HEIGHT,
		projectWorldToScreen,
		type WuxiaCameraPoint,
		type WuxiaScreenPoint
	} from '$lib/game/render/camera';
	import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
	import type { HudBattle, HudBattleCellTag, HudBattleFighter } from '$lib/game/simulation/types';
	import { battleLayout } from './layout';
	import { BATTLE_HANZI_LABELS } from './labels';

	let { battle, frame }: { battle: HudBattle; frame: WuxiaProjectionFrame | null } = $props();

	type PlateEntry = { fighter: HudBattleFighter; screen: WuxiaScreenPoint };

	const layout = $derived(frame ? battleLayout(frame.viewport, 'combat') : null);

	function project(point: { x: number; z: number }, height: number): WuxiaScreenPoint | null {
		if (!frame) return null;
		const world: WuxiaCameraPoint = { x: point.x, y: height, z: point.z };
		const screen = projectWorldToScreen(world, frame.pose, frame.viewport);
		if (
			!screen.inView ||
			screen.x < 0 ||
			screen.y < 0 ||
			screen.x > frame.viewport.width ||
			screen.y > frame.viewport.height
		) {
			return null;
		}
		return screen;
	}

	const plates = $derived(
		battle.result
			? []
			: Object.values(battle.fighters)
					// Only living fighters carry a plate; zero and malformed negatives are fallen.
					.filter((fighter) => fighter.health > 0)
					.map((fighter) => ({
						fighter,
						screen: project(fighter.position, BATTLE_HEAD_ANCHOR_HEIGHT)
					}))
					.filter(
						(entry): entry is { fighter: HudBattleFighter; screen: WuxiaScreenPoint } =>
							entry.screen !== null
					)
	);
	// Ten actual fighters get a dense layout; the two-fighter solo presentation keeps its own.
	const squad = $derived(Object.keys(battle.fighters).length > 2);
	const aimedIds = $derived(new Set(battle.forecast?.targetIds ?? []));
	const plateMetrics = $derived.by(() => {
		const metrics: Record<string, { detailed: boolean; width: number; height: number }> = {};
		for (const fighter of Object.values(battle.fighters)) {
			const detailed = fighter.id === battle.activeId || aimedIds.has(fighter.id);
			metrics[fighter.id] = {
				detailed,
				width: detailed ? 132 : 108,
				height: detailed ? 46 : 26
			};
		}
		return metrics;
	});
	// Adjacent fighters would stack their plates; move each plate to its outer side and compact
	// it when the projected heads are close. This is the plate's own layout, not HUD avoidance.
	const anchors = $derived.by(() => {
		const sides: Record<string, 'left' | 'right'> = {};
		if (squad) return sides;
		for (let index = 0; index < plates.length; index += 1) {
			for (let other = index + 1; other < plates.length; other += 1) {
				const first = plates[index];
				const second = plates[other];
				if (!headsClose(first, second)) continue;
				const [left, right] = first.screen.x <= second.screen.x ? [first, second] : [second, first];
				sides[left.fighter.id] = 'left';
				sides[right.fighter.id] = 'right';
			}
		}
		return sides;
	});
	const cellTag = $derived<{ tag: HudBattleCellTag; screen: WuxiaScreenPoint } | null>(
		!battle.result && battle.cellTag
			? (() => {
					const screen = project(battle.cellTag.world, 0.035);
					return screen ? { tag: battle.cellTag, screen } : null;
				})()
			: null
	);
	// The tag paints above plates by design, so its rectangle is reserved before any plate is
	// placed; the 96 x 20 estimate is generous against the real tag (~77 x 17 px) and the -5 px
	// gap matches the tag's own translate offset.
	const cellTagRect = $derived.by<{
		left: number;
		right: number;
		top: number;
		bottom: number;
	} | null>(() => {
		if (!cellTag) return null;
		const width = 96;
		const height = 20;
		const bottom = cellTag.screen.y - 5;
		return {
			left: cellTag.screen.x - width / 2,
			right: cellTag.screen.x + width / 2,
			top: bottom - height,
			bottom
		};
	});
	// Ten actual fighters keep every plate at its own projected head when it fits. A colliding
	// plate is compacted first, then steps to a nearby free slot; only a displaced plate draws a
	// link back to its fighter so shared names cannot be confused.
	const squadPlates = $derived.by(() => {
		const layouts: Record<
			string,
			{
				left: number;
				top: number;
				detailed: boolean;
				link: { left: number; top: number; length: number; angle: number } | null;
			}
		> = {};
		if (!squad || !layout) return layouts;
		type PlateSize = { width: number; height: number; detailed: boolean };
		type PlateRect = { left: number; right: number; top: number; bottom: number };
		type Attempt = { size: PlateSize; strategy: 'head' | 'local' | 'free' };
		const clear = layout.clear;
		// The reserved tag rect participates as a placed box, so every strategy avoids it too.
		const placed: PlateRect[] = cellTagRect ? [cellTagRect] : [];
		const heads = plates.map((entry) => ({ id: entry.fighter.id, screen: entry.screen }));
		// Keep every other fighter's head uncovered so a displaced plate's link endpoint stays
		// visible above the board instead of disappearing under a nearby plate.
		const clearOfHeads = (rect: PlateRect, fighterId: string) =>
			heads.every(
				(head) =>
					head.id === fighterId ||
					head.screen.x < rect.left - 2 ||
					head.screen.x > rect.right + 2 ||
					head.screen.y < rect.top - 2 ||
					head.screen.y > rect.bottom + 2
			);
		const free = (rect: PlateRect, fighterId: string) =>
			rect.left >= clear.left &&
			rect.right <= clear.right &&
			rect.top >= clear.top &&
			rect.bottom <= clear.bottom &&
			!placed.some((other) => intersects(rect, other)) &&
			clearOfHeads(rect, fighterId);
		const headRect = (screen: WuxiaScreenPoint, size: PlateSize): PlateRect => {
			const left = Math.min(
				Math.max(screen.x - size.width / 2, clear.left),
				clear.right - size.width
			);
			const bottom = Math.min(Math.max(screen.y, clear.top + size.height), clear.bottom);
			return { left, right: left + size.width, top: bottom - size.height, bottom };
		};
		const localRect = (base: PlateRect, size: PlateSize, fighterId: string): PlateRect | null => {
			for (let ring = 1; ring < 12; ring += 1) {
				const up = ring * (size.height + 6);
				const side = ring * (size.width + 6);
				for (const [dx, dy] of [
					[0, -up],
					[0, up],
					[-side, 0],
					[side, 0],
					[-side, -up],
					[side, -up],
					[-side, up],
					[side, up]
				]) {
					const rect = {
						left: base.left + dx,
						right: base.right + dx,
						top: base.top + dy,
						bottom: base.bottom + dy
					};
					if (free(rect, fighterId)) return rect;
				}
			}
			return null;
		};
		// Free space beyond the local rings: every placement edge is a candidate column/bottom.
		const freeRect = (
			screen: WuxiaScreenPoint,
			size: PlateSize,
			fighterId: string
		): PlateRect | null => {
			const xs = [clear.left, clear.right - size.width];
			const bottoms = [clear.top + size.height, clear.bottom];
			for (const box of placed) {
				xs.push(box.right + 2, box.left - size.width - 2);
				bottoms.push(box.bottom + size.height + 2, box.top - 2);
			}
			let best: PlateRect | null = null;
			let bestScore = Number.POSITIVE_INFINITY;
			for (const bottom of bottoms) {
				for (const left of xs) {
					const rect = {
						left,
						right: left + size.width,
						top: bottom - size.height,
						bottom
					};
					if (!free(rect, fighterId)) continue;
					const score = (left + size.width / 2 - screen.x) ** 2 + (bottom - screen.y) ** 2;
					if (score < bestScore) {
						best = rect;
						bestScore = score;
					}
				}
			}
			return best;
		};
		const attempts = (size: PlateSize): Attempt[] => {
			const slim = { width: 108, height: 26, detailed: false };
			// Compact before displacing: preferred head, slim head, preferred local, slim local,
			// preferred free space, slim free space.
			return size.detailed
				? [
						{ size, strategy: 'head' },
						{ size: slim, strategy: 'head' },
						{ size, strategy: 'local' },
						{ size: slim, strategy: 'local' },
						{ size, strategy: 'free' },
						{ size: slim, strategy: 'free' }
					]
				: [
						{ size: slim, strategy: 'head' },
						{ size: slim, strategy: 'local' },
						{ size: slim, strategy: 'free' }
					];
		};
		const priority = (fighter: HudBattleFighter) =>
			fighter.id === battle.activeId ? 0 : aimedIds.has(fighter.id) ? 1 : 2;
		const ordered = [...plates].sort(
			(left, right) =>
				priority(left.fighter) - priority(right.fighter) ||
				left.screen.y - right.screen.y ||
				left.screen.x - right.screen.x
		);
		for (const { fighter, screen } of ordered) {
			const preferred = plateMetrics[fighter.id];
			let chosen: { rect: PlateRect; size: PlateSize } | null = null;
			for (const attempt of attempts(preferred)) {
				const base = headRect(screen, attempt.size);
				const rect =
					attempt.strategy === 'head'
						? free(base, fighter.id)
							? base
							: null
						: attempt.strategy === 'local'
							? localRect(base, attempt.size, fighter.id)
							: freeRect(screen, attempt.size, fighter.id);
				if (rect) {
					chosen = { rect, size: attempt.size };
					break;
				}
			}
			chosen ??= { rect: headRect(screen, preferred), size: preferred };
			placed.push(chosen.rect);
			const centerX = chosen.rect.left + chosen.size.width / 2;
			const dx = screen.x - centerX;
			const dy = screen.y - chosen.rect.bottom;
			const length = Math.hypot(dx, dy);
			const displaced =
				Math.abs(centerX - screen.x) > 0.5 || Math.abs(chosen.rect.bottom - screen.y) > 0.5;
			layouts[fighter.id] = {
				left: centerX,
				top: chosen.rect.bottom,
				detailed: chosen.size.detailed,
				link:
					displaced && length > 2
						? {
								left: centerX,
								top: chosen.rect.bottom,
								length,
								angle: (Math.atan2(dy, dx) * 180) / Math.PI
							}
						: null
			};
		}
		return layouts;
	});
	const flanks = $derived.by(() => {
		const seals: Record<string, { glyph: string; label: string }> = {};
		for (const hit of battle.forecast?.hits ?? []) {
			if (hit.facingPercent >= 150) {
				seals[hit.targetId] = { glyph: BATTLE_HANZI_LABELS.rear, label: 'Rear strike' };
			} else if (hit.facingPercent >= 125) {
				seals[hit.targetId] = { glyph: BATTLE_HANZI_LABELS.side, label: 'Side strike' };
			}
		}
		return seals;
	});
	// The "start" tag belongs to the acting fighter's origin, not to the hero identity.
	const actorCell = $derived(battle.activeId ? battle.fighters[battle.activeId]?.cell : undefined);
	// Movement playback clears the cost and disables movement while the old selection remains.
	const movementPreview = $derived(
		battle.moveEnabled && (battle.selection.mode === 'move' || battle.selection.mode === 'idle')
	);

	function intersects(
		first: { left: number; right: number; top: number; bottom: number },
		second: { left: number; right: number; top: number; bottom: number }
	): boolean {
		return (
			first.left < second.right &&
			second.left < first.right &&
			first.top < second.bottom &&
			second.top < first.bottom
		);
	}

	function headsClose(first: PlateEntry, second: PlateEntry): boolean {
		return (
			Math.abs(first.screen.x - second.screen.x) < 140 &&
			Math.abs(first.screen.y - second.screen.y) < 90
		);
	}

	function plateSpan(fighter: HudBattleFighter): { left: number; right: number } {
		const anchor = anchors[fighter.id];
		const width = anchor ? 132 : 168;
		const flank = flanks[fighter.id] ? 18 : 0;
		if (anchor === 'left') return { left: -width - 8 - flank, right: -8 };
		if (anchor === 'right') return { left: 8, right: width + 8 + flank };
		return { left: -width / 2, right: width / 2 + flank };
	}

	function forecastShift(fighter: HudBattleFighter, screen: WuxiaScreenPoint): number {
		if (!frame || !layout) return 0;
		const forecastLeft = frame.viewport.width - layout.panels.inset - layout.panels.forecast.width;
		const forecastBottom =
			frame.viewport.height - layout.panels.inset - layout.panels.actions.height - 8;
		const plateTop = screen.y - 60;
		if (screen.y <= layout.clear.top || plateTop >= forecastBottom) return 0;
		return Math.max(0, screen.x + plateSpan(fighter).right - (forecastLeft - 6));
	}

	// Adjacent plates keep their separation when the forecast lane pushes the outer plate inward.
	const plateLefts = $derived.by(() => {
		const positions: Record<string, number> = {};
		if (!frame || !layout) return positions;
		const shifts: Record<string, number> = {};
		for (const { fighter, screen } of plates) {
			shifts[fighter.id] = forecastShift(fighter, screen);
		}
		for (let index = 0; index < plates.length; index += 1) {
			for (let other = index + 1; other < plates.length; other += 1) {
				const first = plates[index];
				const second = plates[other];
				if (!headsClose(first, second)) continue;
				const [left, right] = first.screen.x <= second.screen.x ? [first, second] : [second, first];
				const maxShiftDifference =
					right.screen.x -
					left.screen.x +
					plateSpan(right.fighter).left -
					plateSpan(left.fighter).right -
					4;
				const rightShift = shifts[right.fighter.id] ?? 0;
				const leftShift = shifts[left.fighter.id] ?? 0;
				shifts[left.fighter.id] = Math.max(leftShift, rightShift - maxShiftDifference);
			}
		}
		for (const { fighter, screen } of plates) {
			positions[fighter.id] = Math.max(0, screen.x - (shifts[fighter.id] ?? 0));
		}
		return positions;
	});

	function costLabel(tag: HudBattleCellTag): string {
		if (tag.cost !== null) return `${tag.cost}/${tag.budget}`;
		return actorCell && tag.cell.x === actorCell.x && tag.cell.z === actorCell.z
			? t('Start')
			: t('Blocked');
	}

	function terrainLabel(tag: HudBattleCellTag): string {
		return t(tag.terrain.charAt(0).toUpperCase() + tag.terrain.slice(1));
	}
</script>

{#if frame && !battle.result}
	<div class="world-anchors" data-testid="battle-world-anchors">
		{#each plates as { fighter, screen } (fighter.id)}
			{@const plate = squadPlates[fighter.id]}
			{#if plate?.link}
				<span
					class="plate-link"
					data-testid={`battle-plate-link-${fighter.id}`}
					style:left={`${plate.link.left}px`}
					style:top={`${plate.link.top}px`}
					style:width={`${plate.link.length}px`}
					style:transform={`rotate(${plate.link.angle}deg)`}
					aria-hidden="true"
				></span>
				<span
					class="plate-link-end"
					data-testid={`battle-plate-link-end-${fighter.id}`}
					style:left={`${screen.x}px`}
					style:top={`${screen.y}px`}
					aria-hidden="true"
				></span>
			{/if}
		{/each}

		{#each plates as { fighter, screen } (fighter.id)}
			{@const flank = flanks[fighter.id]}
			{@const metrics = plateMetrics[fighter.id]}
			{@const plate = squadPlates[fighter.id]}
			{@const detailed = !squad || (plate?.detailed ?? metrics.detailed)}
			<div
				class={[
					'plate ink-panel',
					{
						active: fighter.id === battle.activeId,
						compact: anchors[fighter.id] !== undefined,
						'anchor-left': anchors[fighter.id] === 'left',
						'anchor-right': anchors[fighter.id] === 'right',
						'squad-detail': squad && detailed,
						'squad-slim': squad && !detailed
					}
				]}
				data-testid={`battle-plate-card-${fighter.id}`}
				data-fighter-id={fighter.id}
				data-side={fighter.side}
				style:left={`${squad ? (plate?.left ?? screen.x) : (plateLefts[fighter.id] ?? screen.x)}px`}
				style:top={`${squad ? (plate?.top ?? screen.y) : screen.y}px`}
			>
				{#if fighter.id === battle.activeId}
					<span class="active-marker" data-testid="battle-active-marker" aria-hidden="true">◆</span>
				{/if}
				{#if flank}
					<span
						class="flank-seal hanzi"
						data-testid={`battle-flank-${fighter.id}`}
						aria-label={t(flank.label)}>{t(flank.glyph)}</span
					>
				{/if}
				<div class="plate-head">
					<strong>{t(fighter.name)}</strong>
					{#if detailed}
						<span class="plate-meta"
							>{t(fighter.facing)}{#if fighter.guarding}<span
									class="meta-separator"
									aria-hidden="true">·</span
								>{t(BATTLE_HANZI_LABELS.guard)}{/if}
							{#if fighter.side === 'squad'}
								· <span class="hanzi-small" aria-hidden="true">{t(BATTLE_HANZI_LABELS.qi)}</span>
							{/if}
						</span>
					{/if}
				</div>
				<div class="health-row">
					<span class="bar brush-bar">
						<meter
							data-testid={`battle-plate-${fighter.id}`}
							aria-label={t('{name} health', { name: fighter.name })}
							min="0"
							max={fighter.maxHealth}
							value={fighter.health}
						></meter>
					</span>
					{#if detailed}
						<strong class="hp-value">{fighter.health}/{fighter.maxHealth}</strong>
					{/if}
				</div>
				{#if fighter.side === 'squad' || squad}
					<div class="qi-row" data-testid={`battle-plate-qi-${fighter.id}`}>
						<span class="bar brush-bar">
							<span
								class="qi-fill"
								style:width={`${fighter.maxQi > 0 ? (fighter.qi / fighter.maxQi) * 100 : 0}%`}
							></span>
						</span>
						{#if detailed}
							<span class="qi-value">{fighter.qi}/{fighter.maxQi}</span>
						{/if}
					</div>
				{/if}
			</div>
		{/each}

		{#if cellTag}
			<div
				class="cell-tag"
				data-testid="battle-cell-tag"
				data-cell={`${cellTag.tag.cell.x},${cellTag.tag.cell.z}`}
				data-terrain={cellTag.tag.terrain}
				data-cost={movementPreview ? (cellTag.tag.cost ?? '') : undefined}
				style:left={`${cellTag.screen.x}px`}
				style:top={`${cellTag.screen.y}px`}
				aria-hidden="true"
			>
				<strong>{terrainLabel(cellTag.tag)}</strong>
				{#if movementPreview}
					<span>{costLabel(cellTag.tag)}</span>
				{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	.world-anchors {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	/* A displaced plate keeps a visible thread to the fighter it belongs to. */
	.plate-link {
		position: absolute;
		z-index: 0;
		height: 1px;
		background: color-mix(in srgb, var(--paper) 55%, transparent);
		box-shadow: 0 0 4px rgb(0 0 0 / 55%);
		transform-origin: 0 0;
		pointer-events: none;
	}
	/* The endpoint sits above plates so a plate crossed by the thread cannot hide it. */
	.plate-link-end {
		position: absolute;
		z-index: 2;
		width: 7px;
		height: 7px;
		border: 1px solid rgb(0 0 0 / 60%);
		border-radius: 50%;
		background: var(--gold);
		box-shadow: 0 0 5px rgb(0 0 0 / 60%);
		transform: translate(-50%, -50%);
		pointer-events: none;
	}
	.plate {
		position: absolute;
		z-index: 1;
		display: grid;
		gap: 2px;
		min-width: 108px;
		max-width: 168px;
		padding: 3px 6px 4px;
		border: 0;
		border-radius: 4px;
		transform: translate(-50%, -100%);
		font-size: 9px;
		line-height: 1.2;
		box-shadow: 0 2px 7px rgb(0 0 0 / 45%);
	}
	.plate.active {
		box-shadow:
			0 0 0 1px var(--gold),
			0 2px 10px rgb(0 0 0 / 55%);
	}
	.plate.compact {
		min-width: 96px;
		max-width: 132px;
		padding: 2px 5px 3px;
	}
	/* Dense squads use fixed boxes so the in-simulation layout can resolve real overlaps. */
	.plate.squad-detail,
	.plate.squad-slim {
		min-width: 0;
		max-width: none;
	}
	.plate.squad-detail {
		width: 132px;
		height: 46px;
	}
	.plate.squad-slim {
		gap: 1px;
		width: 108px;
		height: 26px;
		padding: 2px 5px 3px;
	}
	.plate.squad-slim .plate-head strong {
		font-size: 9px;
	}
	.plate.squad-slim .bar,
	.plate.squad-slim .qi-row .bar {
		height: 4px;
	}
	.plate.anchor-left {
		transform: translate(calc(-100% - 8px), -100%);
	}
	.plate.anchor-right {
		transform: translate(8px, -100%);
	}
	.plate-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 5px;
	}
	.plate-head strong {
		font: 600 10px/1.15 var(--font-latin);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.plate-meta {
		color: color-mix(in srgb, var(--paper) 62%, transparent);
		font-size: 8px;
		white-space: nowrap;
	}
	.meta-separator {
		margin: 0 2px;
	}
	.plate-meta .hanzi-small {
		color: var(--qi);
	}
	.health-row,
	.qi-row {
		display: grid;
		grid-template-columns: minmax(40px, 1fr) auto;
		align-items: center;
		gap: 4px;
	}
	.bar {
		display: block;
		height: 6px;
		padding: 1px;
		overflow: hidden;
	}
	.qi-row .bar {
		height: 6px;
		padding: 0;
	}
	meter {
		appearance: none;
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
		border-radius: inherit;
		background: transparent;
	}
	meter::-webkit-meter-inner-element {
		display: block;
		height: 100%;
	}
	meter::-webkit-meter-bar {
		height: 100%;
		border: 0;
		border-radius: inherit;
		background: transparent;
	}
	meter::-webkit-meter-optimum-value {
		border-radius: inherit;
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--health) 70%, var(--ink)),
			var(--health)
		);
	}
	meter::-moz-meter-bar {
		border-radius: inherit;
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--health) 70%, var(--ink)),
			var(--health)
		);
	}
	.qi-fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, color-mix(in srgb, var(--qi) 70%, var(--ink)), var(--qi));
	}
	.hp-value,
	.qi-value {
		font-size: 8px;
		font-weight: 400;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.qi-row {
		color: color-mix(in srgb, var(--paper) 78%, transparent);
	}
	.qi-value {
		font-size: 8px;
	}
	.active-marker {
		position: absolute;
		top: -13px;
		left: 50%;
		color: var(--gold);
		font-size: 13px;
		line-height: 1;
		text-shadow: 0 0 6px rgb(0 0 0 / 70%);
		transform: translateX(-50%);
	}
	.flank-seal {
		position: absolute;
		top: -4px;
		right: -18px;
		padding: 1px 4px;
		border: 1px solid var(--cinnabar-bright);
		border-radius: 2px;
		background: var(--cinnabar);
		color: var(--paper);
		font-size: 10px;
		line-height: 1.2;
		transform: rotate(-4deg);
	}
	.plate.anchor-left .flank-seal {
		right: auto;
		left: -18px;
	}
	.cell-tag {
		position: absolute;
		/* The Start/cost tag must paint over a plate it overlaps, at the solo floor too. */
		z-index: 2;
		display: flex;
		align-items: baseline;
		gap: 4px;
		padding: 2px 6px;
		border: 1px solid rgb(236 226 204 / 35%);
		border-radius: 2px;
		background: rgb(27 24 21 / 82%);
		color: var(--paper);
		font-size: 9px;
		transform: translate(-50%, calc(-100% - 5px));
		white-space: nowrap;
	}
	.cell-tag strong {
		font-weight: 600;
	}
	.cell-tag span {
		color: var(--gold);
		font-variant-numeric: tabular-nums;
	}
</style>
