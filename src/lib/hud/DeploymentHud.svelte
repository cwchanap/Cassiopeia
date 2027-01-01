<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { Message } from '$lib/i18n/message';
	import {
		BATTLE_HEAD_ANCHOR_HEIGHT,
		projectWorldToScreen,
		type WuxiaCameraPoint,
		type WuxiaScreenPoint
	} from '$lib/game/render/camera';
	import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
	import type {
		BattleIntent,
		HudDeployment,
		HudDeploymentCard,
		HudDeploymentEnemy
	} from '$lib/game/simulation/types';
	import {
		BATTLE_PORTRAITS,
		DEPLOYMENT_HANZI_LABELS,
		atlasBackgroundPosition,
		battleFallbackHanzi
	} from './labels';
	import PracticeGradeCard from './PracticeGradeCard.svelte';

	let {
		deployment,
		frame = null,
		isPaused,
		feedback = null,
		onIntent,
		onSceneFocus
	}: {
		deployment: HudDeployment;
		/** The renderer's last frame; opponents' starting-health bars are projected from it. */
		frame?: WuxiaProjectionFrame | null;
		isPaused: boolean;
		/** Rejection feedback replaces the prompt in the same slot so the two never overlap. */
		feedback?: Message | null;
		onIntent: (intent: BattleIntent) => void;
		/** Focus the board host so arrows/WASD/Enter reach the placement cursor. */
		onSceneFocus: () => void;
	} = $props();

	type OpponentGroup = {
		key: string;
		name: string;
		archetype: HudDeploymentEnemy['archetype'];
		count: number;
		externalArtName: string;
		internalArtName: string;
	};

	// Opponents share an authored name, archetype and arts; group those fixed rows for reading.
	const opponents = $derived.by(() => {
		const groups: OpponentGroup[] = [];
		for (const enemy of deployment.enemies) {
			const key = `${enemy.name}|${enemy.archetype}|${enemy.externalArtId}|${enemy.internalArtId}`;
			const group = groups.find((entry) => entry.key === key);
			if (group) {
				group.count += 1;
			} else {
				groups.push({
					key,
					name: enemy.name,
					archetype: enemy.archetype,
					count: 1,
					externalArtName: enemy.externalArtName,
					internalArtName: enemy.internalArtName
				});
			}
		}
		return groups;
	});

	type EnemyBar = { enemy: HudDeploymentEnemy; screen: WuxiaScreenPoint; offsetY: number };
	type EnemyBarBox = { left: number; right: number; top: number; bottom: number };

	// The rendered bar is a 42 px track under an 8 px label; leave two horizontal clearance
	// pixels and stagger with a two-pixel vertical gap so adjacent rows never read as one bar.
	const ENEMY_BAR_COLLISION_WIDTH = 44;
	const ENEMY_BAR_HEIGHT = 13;
	const ENEMY_BAR_VERTICAL_GAP = 2;

	function enemyBarBox(bar: EnemyBar): EnemyBarBox {
		const bottom = bar.screen.y + bar.offsetY;
		return {
			left: bar.screen.x - ENEMY_BAR_COLLISION_WIDTH / 2,
			right: bar.screen.x + ENEMY_BAR_COLLISION_WIDTH / 2,
			top: bottom - ENEMY_BAR_HEIGHT,
			bottom
		};
	}

	function enemyBarBoxesOverlap(a: EnemyBarBox, b: EnemyBarBox): boolean {
		return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
	}

	function staggerEnemyBars(bars: EnemyBar[]): EnemyBar[] {
		const ordered = bars
			.map((bar, index) => ({ bar, index }))
			.sort((a, b) => a.bar.screen.y - b.bar.screen.y || a.bar.screen.x - b.bar.screen.x);
		const placed: EnemyBar[] = [];
		const offsets = new Array<number>(bars.length).fill(0);
		for (const { bar, index } of ordered) {
			let offsetY = 0;
			for (;;) {
				const candidate = { ...bar, offsetY };
				const collision = placed.find((other) =>
					enemyBarBoxesOverlap(enemyBarBox(candidate), enemyBarBox(other))
				);
				if (!collision) {
					placed.push(candidate);
					offsets[index] = offsetY;
					break;
				}
				offsetY =
					collision.screen.y +
					collision.offsetY -
					ENEMY_BAR_HEIGHT -
					ENEMY_BAR_VERTICAL_GAP -
					bar.screen.y;
			}
		}
		return bars.map((bar, index) => ({ ...bar, offsetY: offsets[index] }));
	}

	// Fixed opponents only exist as authored start cells before Begin; the bar is their full
	// starting health projected from the same frame the renderer used, not a combat resource.
	const enemyBars = $derived.by(() => {
		if (!frame) return [];
		const bars: EnemyBar[] = [];
		for (const enemy of deployment.enemies) {
			const world: WuxiaCameraPoint = {
				x: enemy.position.x,
				y: BATTLE_HEAD_ANCHOR_HEIGHT,
				z: enemy.position.z
			};
			const screen = projectWorldToScreen(world, frame.pose, frame.viewport);
			if (
				!screen.inView ||
				screen.x < 0 ||
				screen.y < 0 ||
				screen.x > frame.viewport.width ||
				screen.y > frame.viewport.height
			) {
				continue;
			}
			bars.push({ enemy, screen, offsetY: 0 });
		}
		return staggerEnemyBars(bars);
	});

	function cardState(card: HudDeploymentCard): string {
		if (card.selected) return 'Placing';
		if (card.discipleId === 'hero') return 'Always fights';
		return card.placed ? 'Placed' : 'Reserve';
	}

	function archetypeLabel(archetype: HudDeploymentEnemy['archetype']): string {
		return archetype === 'aggressor'
			? 'Aggressor'
			: archetype === 'marksman'
				? 'Marksman'
				: 'Guardian';
	}

	function select(card: HudDeploymentCard): void {
		onIntent({ type: 'selectDisciple', discipleId: card.discipleId });
		// Keyboard Tab activation must hand arrows/WASD/Enter to the board just like a click.
		onSceneFocus();
	}

	function changeGrade(intent: BattleIntent): void {
		onIntent(intent);
		onSceneFocus();
	}
</script>

<section
	class="deployment-hud"
	aria-label={t('Squad deployment')}
	data-testid="deployment-hud"
	data-count={deployment.count}
	data-selected={deployment.selectedDiscipleId ?? ''}
	data-cursor={`${deployment.cursor.x},${deployment.cursor.z}`}
	data-paused={isPaused}
>
	<header class="banner ink-panel" data-testid="deployment-banner">
		<span class="banner-hanzi hanzi" aria-hidden="true"
			>{t(DEPLOYMENT_HANZI_LABELS.deployment)}</span
		>
		<div class="banner-copy">
			<strong>{t(deployment.name)}</strong>
			<span
				>{t('Deployment · Place up to {count} on jade cells', { count: deployment.maxCount })}</span
			>
		</div>
	</header>

	<div class="opposition">
		<aside
			class="opponents paper-panel"
			data-testid="deployment-opponents"
			aria-label={t('Opponents')}
		>
			<span class="eyebrow">{t('Opponents')} · {deployment.enemies.length}</span>
			<ul>
				{#each opponents as group (group.key)}
					<li data-testid="deployment-opponent-group">
						<span class="group-count">{group.count}×</span>
						<span class="group-copy">
							<strong>{t(group.name)}</strong>
							<span
								>{t(archetypeLabel(group.archetype))} · {t(group.externalArtName)} · {t(
									group.internalArtName
								)}</span
							>
						</span>
					</li>
				{/each}
			</ul>
		</aside>

		{#if deployment.practice}
			<PracticeGradeCard practice={deployment.practice} {isPaused} onChange={changeGrade} />
		{/if}
	</div>

	{#if enemyBars.length > 0}
		<div
			class="enemy-bars"
			data-testid="deployment-opponent-bars"
			role="group"
			aria-label={t('Opponent starting health')}
		>
			{#each enemyBars as bar (bar.enemy.id)}
				<span
					class="enemy-health"
					data-testid={`deployment-enemy-health-${bar.enemy.id}`}
					data-enemy-id={bar.enemy.id}
					data-health={bar.enemy.maxHealth}
					data-max-health={bar.enemy.maxHealth}
					role="meter"
					aria-valuemin={0}
					aria-valuemax={bar.enemy.maxHealth}
					aria-valuenow={bar.enemy.maxHealth}
					style:left={`${bar.screen.x}px`}
					style:top={`${bar.screen.y + bar.offsetY}px`}
					aria-label={t('{name} starting health {health} of {max}', {
						name: bar.enemy.name,
						health: bar.enemy.maxHealth,
						max: bar.enemy.maxHealth
					})}
				>
					<span class="enemy-short" aria-hidden="true">{t(bar.enemy.shortName)}</span>
					<span class="enemy-track" aria-hidden="true"><span class="enemy-fill"></span></span>
				</span>
			{/each}
		</div>
	{/if}

	<p
		class={['prompt', { rejected: feedback }]}
		data-testid="deployment-prompt"
		data-rejected={Boolean(feedback)}
		role={feedback ? 'alert' : 'status'}
	>
		{t(feedback ?? deployment.prompt)}
	</p>

	<footer class="tray ink-panel" data-testid="deployment-tray" aria-label={t('Squad roster')}>
		<ol class="roster">
			{#each deployment.roster as card (card.discipleId)}
				{@const portrait = BATTLE_PORTRAITS[card.discipleId]}
				{@const state = t(cardState(card))}
				<li
					class={['card', { selected: card.selected, placed: card.placed }]}
					data-testid={`deployment-card-${card.discipleId}`}
					data-disciple={card.discipleId}
					data-placed={card.placed}
					data-selected={card.selected}
					data-cell={card.cell ? `${card.cell.x},${card.cell.z}` : ''}
				>
					<button
						type="button"
						class="card-select"
						data-testid={`deployment-select-${card.discipleId}`}
						aria-label={[card.name, state, card.externalArtName, card.internalArtName]
							.map((part) => t(part))
							.join(t(', '))}
						aria-pressed={card.selected}
						disabled={isPaused || !card.canSelect}
						onclick={() => select(card)}
					>
						<span class="portrait-frame" aria-hidden="true">
							{#if portrait !== undefined}
								<span
									class="portrait"
									data-atlas={portrait.atlas}
									style:background-position={atlasBackgroundPosition(portrait.index)}
								></span>
							{:else}
								<span class="fallback hanzi"
									>{t(battleFallbackHanzi(card.discipleId, 'squad'))}</span
								>
							{/if}
						</span>
						<span class="card-copy">
							<strong>{t(card.name)}</strong>
							<span class="art">{t(card.externalArtName)}</span>
							<span class="art">{t(card.internalArtName)}</span>
						</span>
					</button>
					<div class="card-foot">
						<span class="state" data-testid={`deployment-state-${card.discipleId}`}>{state}</span>
						{#if card.discipleId !== 'hero'}
							<button
								type="button"
								class="reserve"
								data-testid={`deployment-reserve-${card.discipleId}`}
								aria-label={t('Reserve {name}', { name: card.name })}
								disabled={isPaused || !card.canReserve}
								onclick={() => onIntent({ type: 'reserveDisciple', discipleId: card.discipleId })}
								>{t('Reserve')}</button
							>
						{/if}
					</div>
				</li>
			{/each}
		</ol>

		<div class="actions">
			<span class="count" data-testid="deployment-count"
				><strong>{deployment.count}</strong> / {deployment.maxCount}
				<span>{t('fighters')}</span></span
			>
			<button
				type="button"
				class="begin"
				data-testid="deployment-begin"
				aria-label={t('Begin battle')}
				disabled={isPaused || !deployment.beginEnabled}
				onclick={() => onIntent({ type: 'beginBattle' })}>{t('Begin battle')}</button
			>
			<button
				type="button"
				data-testid="deployment-cancel"
				aria-label={t('Cancel placement')}
				disabled={isPaused || !deployment.cancelEnabled}
				onclick={() => onIntent({ type: 'cancel' })}>{t('Cancel')}</button
			>
			<button
				type="button"
				data-testid="deployment-return"
				aria-label={t('Return to the village')}
				disabled={isPaused}
				onclick={() => onIntent({ type: 'return' })}>{t('Return')}</button
			>
		</div>
	</footer>
</section>

<style>
	.deployment-hud {
		position: absolute;
		inset: 0;
		pointer-events: none;
		color: #f5ead5;
	}

	.banner {
		position: absolute;
		z-index: 1;
		top: var(--deployment-inset, 18px);
		left: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		box-sizing: border-box;
		width: min(
			var(--deployment-banner-width, 340px),
			calc(100% - 2 * var(--deployment-inset, 18px))
		);
		height: var(--deployment-banner-height, 58px);
		padding: 6px 14px;
		transform: translateX(-50%);
		overflow: hidden;
	}
	.banner-hanzi {
		color: var(--gold);
		font-size: 26px;
		line-height: 1;
		white-space: nowrap;
	}
	.banner-copy {
		display: grid;
		gap: 1px;
		min-width: 0;
	}
	.banner-copy strong {
		font: 600 16px/1.1 var(--font-latin);
		letter-spacing: 0.06em;
	}
	.banner-copy span {
		color: color-mix(in srgb, var(--paper) 65%, transparent);
		font-size: 9px;
		line-height: 1.2;
	}
	.banner-copy strong,
	.banner-copy span {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* The top right column: who the squad faces and, in Squad Practice, how strong they are. */
	.opposition {
		position: absolute;
		z-index: 1;
		top: var(--deployment-inset, 18px);
		right: var(--deployment-inset, 18px);
		display: grid;
		gap: var(--deployment-gap, 8px);
		width: min(
			var(--deployment-opponents-width, 288px),
			calc(100% - 2 * var(--deployment-inset, 18px))
		);
	}
	.opponents {
		box-sizing: border-box;
		height: var(--deployment-opponents-height, 132px);
		padding: 5px 10px;
		overflow: auto;
		color: var(--ink);
	}
	.opponents .eyebrow {
		color: var(--cinnabar);
		font-size: 9px;
		line-height: 1;
	}
	.opponents ul {
		display: grid;
		gap: 2px;
		margin: 4px 0 0;
		padding: 0;
		list-style: none;
	}
	.opponents li {
		display: flex;
		align-items: baseline;
		gap: 5px;
		min-width: 0;
	}
	.group-count {
		flex: 0 0 auto;
		color: var(--cinnabar);
		font: 600 11px/1.2 var(--font-latin);
	}
	.group-copy {
		display: grid;
		min-width: 0;
	}
	.group-copy strong {
		font: 600 10px/1.2 var(--font-latin);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.group-copy span {
		color: var(--ink-soft);
		font-size: 8px;
		line-height: 1.2;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.enemy-bars {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.enemy-health {
		position: absolute;
		display: grid;
		justify-items: center;
		gap: 1px;
		transform: translate(-50%, -100%);
	}
	.enemy-short {
		color: var(--paper);
		font-size: 8px;
		line-height: 1;
		white-space: nowrap;
		text-shadow: 0 1px 3px rgb(0 0 0 / 85%);
	}
	.enemy-track {
		display: block;
		width: 42px;
		height: 4px;
		overflow: hidden;
		border: 1px solid rgb(27 24 21 / 70%);
		border-radius: 2px;
		background: rgb(27 24 21 / 55%);
		box-shadow: 0 1px 3px rgb(0 0 0 / 45%);
	}
	.enemy-fill {
		display: block;
		width: 100%;
		height: 100%;
		background: var(--cinnabar);
	}

	.prompt {
		position: absolute;
		z-index: 1;
		bottom: calc(var(--deployment-tray-height, 212px) + var(--deployment-inset, 18px) + 6px);
		left: 50%;
		box-sizing: border-box;
		width: max-content;
		max-width: calc(100% - 2 * var(--deployment-inset, 18px));
		margin: 0;
		padding: 4px 10px;
		border: 1px solid rgb(236 226 204 / 26%);
		border-radius: 3px;
		transform: translateX(-50%);
		/* A backing keeps the placement instruction legible over the courtyard. */
		background: color-mix(in srgb, var(--ink) 84%, transparent);
		color: var(--paper);
		font-size: 10px;
		line-height: 1.3;
		text-align: center;
		text-shadow: 0 1px 4px rgb(0 0 0 / 60%);
	}
	.prompt.rejected {
		border-color: color-mix(in srgb, var(--cinnabar) 55%, transparent);
		background: color-mix(in srgb, var(--ink) 88%, transparent);
		color: var(--cinnabar-bright);
		text-shadow: none;
	}

	.tray {
		position: absolute;
		z-index: 2;
		bottom: var(--deployment-inset, 18px);
		left: var(--deployment-inset, 18px);
		display: flex;
		align-items: stretch;
		gap: var(--deployment-gap, 8px);
		box-sizing: border-box;
		width: var(--deployment-tray-width, calc(100% - 2 * var(--deployment-inset, 18px)));
		height: var(--deployment-tray-height, 196px);
		padding: 0;
		pointer-events: auto;
	}

	.roster {
		display: grid;
		grid-template-columns: repeat(
			var(--deployment-card-columns, 6),
			minmax(0, var(--deployment-card-width, 150px))
		);
		grid-auto-rows: var(--deployment-card-height, 96px);
		align-content: center;
		flex: 1 1 auto;
		gap: var(--deployment-gap, 8px);
		min-width: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.card {
		position: relative;
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		min-width: 0;
		overflow: hidden;
		border: 1px solid rgb(236 226 204 / 22%);
		border-radius: 3px 7px 3px 8px / 8px 3px 7px 3px;
		background: rgb(236 226 204 / 6%);
	}
	.card.selected {
		border-color: var(--gold);
		box-shadow:
			0 0 0 1px var(--gold),
			0 0 12px color-mix(in srgb, var(--gold) 45%, transparent);
	}
	/* The card clips its children, so the focus ring lives on the card instead of the button. */
	.card:focus-within {
		border-color: var(--gold);
		box-shadow:
			0 0 0 2px var(--gold),
			0 0 12px color-mix(in srgb, var(--gold) 45%, transparent);
	}
	.card.placed:not(.selected) {
		border-color: color-mix(in srgb, var(--qi) 55%, transparent);
	}
	.card-select {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 5px;
		min-width: 0;
		padding: 4px 5px 1px;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.card-select:not(:disabled):hover {
		background: rgb(236 226 204 / 8%);
	}
	.card-select:disabled {
		cursor: default;
	}
	.card-select:disabled .card-copy {
		opacity: 0.6;
	}
	.card-select:focus-visible,
	.reserve:focus-visible {
		/* Inset so the card's overflow clipping cannot cut the indicator off. */
		outline: 2px solid var(--gold);
		outline-offset: -3px;
	}
	.actions button:focus-visible {
		outline: 2px solid var(--gold);
		outline-offset: 1px;
	}
	.portrait-frame {
		display: grid;
		place-items: center;
		width: calc(var(--deployment-card-height, 96px) * 0.38);
		height: calc(var(--deployment-card-height, 96px) * 0.38);
		max-width: 42px;
		max-height: 42px;
		min-width: 24px;
		min-height: 24px;
		border-radius: 50%;
		overflow: hidden;
		background: radial-gradient(circle at 35% 30%, #2a241d, var(--ink) 72%);
		box-shadow: inset 0 0 0 1px rgb(236 226 204 / 35%);
	}
	.portrait {
		width: 100%;
		height: 100%;
	}
	.fallback {
		color: var(--paper);
		font-size: 18px;
		line-height: 1;
	}
	.card.selected .portrait-frame {
		box-shadow:
			inset 0 0 0 1px rgb(236 226 204 / 35%),
			0 0 0 2px var(--gold);
	}
	.card-copy {
		display: grid;
		min-width: 0;
	}
	.card-copy strong {
		font: 600 11px/1.15 var(--font-latin);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.card-copy .art {
		color: color-mix(in srgb, var(--paper) 78%, transparent);
		font-size: 9px;
		line-height: 1.2;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.card-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		min-width: 0;
		height: 17px;
		padding: 0 5px 3px;
	}
	.state {
		min-width: 0;
		overflow: hidden;
		color: color-mix(in srgb, var(--paper) 84%, transparent);
		font-size: 9px;
		line-height: 1;
		letter-spacing: 0.04em;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.card.selected .state {
		color: var(--gold);
	}
	.card.placed:not(.selected) .state {
		color: color-mix(in srgb, var(--qi) 80%, var(--paper));
	}
	.reserve {
		flex: 0 0 auto;
		padding: 1px 5px;
		border: 1px solid rgb(236 226 204 / 30%);
		border-radius: 2px;
		background: rgb(236 226 204 / 8%);
		color: var(--paper);
		font-size: 9px;
		line-height: 1.2;
		cursor: pointer;
	}
	.reserve:not(:disabled):hover {
		border-color: var(--gold);
		color: var(--gold);
	}
	.reserve:disabled {
		opacity: 0.35;
		cursor: default;
	}

	.actions {
		display: grid;
		grid-template-rows: repeat(4, auto);
		align-content: center;
		align-self: center;
		gap: 6px;
		min-height: calc(
			var(--deployment-card-rows, 1) * var(--deployment-card-height, 96px) +
				(var(--deployment-card-rows, 1) - 1) * var(--deployment-gap, 8px)
		);
		flex: 0 0 var(--deployment-begin-width, 190px);
		min-width: 0;
		padding: 6px 8px;
	}
	.count {
		color: color-mix(in srgb, var(--paper) 70%, transparent);
		font-size: 9px;
		line-height: 1.2;
		text-align: right;
		white-space: nowrap;
	}
	.count strong {
		color: var(--gold);
		font: 600 15px/1 var(--font-latin);
	}
	.count span {
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.actions button {
		min-width: 0;
		padding: 4px 8px;
		border: 1px solid rgb(236 226 204 / 30%);
		border-radius: 3px;
		background: rgb(236 226 204 / 8%);
		color: var(--paper);
		font: inherit;
		font-size: 10px;
		line-height: 1.2;
		cursor: pointer;
	}
	.actions .begin {
		border-color: color-mix(in srgb, var(--gold) 65%, transparent);
		background: color-mix(in srgb, var(--gold) 18%, transparent);
		color: var(--gold);
		font: 600 13px/1.2 var(--font-latin);
		padding: 7px 8px;
	}
	.actions button:not(:disabled):hover {
		border-color: var(--gold);
		background: color-mix(in srgb, var(--gold) 22%, transparent);
	}
	.actions button:disabled {
		opacity: 0.42;
		cursor: default;
	}
</style>
