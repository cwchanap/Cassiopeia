<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { HudBattle } from '$lib/game/simulation/types';
	import {
		BATTLE_HANZI_LABELS,
		BATTLE_PORTRAITS,
		atlasBackgroundPosition,
		battleFallbackHanzi
	} from './labels';

	let { battle }: { battle: HudBattle } = $props();

	const hero = $derived(battle.fighters[battle.heroId]);
	const fighter = $derived(
		(battle.activeId ? battle.fighters[battle.activeId] : undefined) ?? hero
	);
	const portrait = $derived(BATTLE_PORTRAITS[fighter.id]);
	const fallback = $derived(battleFallbackHanzi(fighter.id, fighter.side));
	const healthPercent = $derived(
		fighter.maxHealth > 0
			? Math.max(0, Math.min(100, (fighter.health / fighter.maxHealth) * 100))
			: 0
	);
	const qiPercent = $derived(
		fighter.maxQi > 0 ? Math.max(0, Math.min(100, (fighter.qi / fighter.maxQi) * 100)) : 0
	);
</script>

<section
	class="fighter-panel paper-panel"
	data-testid="battle-fighter-panel"
	data-fighter={fighter.id}
	data-side={fighter.side}
	aria-label={t('{name} status', { name: fighter.name })}
>
	<div
		class={['portrait-frame', { 'fallback-frame': portrait === undefined }]}
		data-testid="battle-portrait"
		data-portrait-index={portrait?.index ?? ''}
	>
		{#if portrait !== undefined}
			<span
				class="portrait"
				aria-hidden="true"
				data-atlas={portrait.atlas}
				style:background-position={atlasBackgroundPosition(portrait.index)}
			></span>
		{:else}
			<span class="fallback hanzi" aria-hidden="true">{t(fallback)}</span>
		{/if}
	</div>

	<div class="sheet">
		<span class="eyebrow">
			{t(fighter.side === 'squad' ? 'Active disciple' : 'Opponent')} · {t('Facing {facing}', {
				facing: fighter.facing
			})}{fighter.guarding ? ` · ${t('Guarding')}` : ''}
		</span>
		<strong class="name">{t(fighter.name)}</strong>
		<p class="arts">
			<span class="hanzi-small en-only" aria-hidden="true">{BATTLE_HANZI_LABELS.arts}</span>
			{t(fighter.externalArtName)}
			<span class="sep" aria-hidden="true">·</span>
			<span class="hanzi-small en-only" aria-hidden="true">{BATTLE_HANZI_LABELS.qi}</span>
			{t(fighter.internalArtName)}
		</p>

		<div class="resource health">
			<span class="resource-label hanzi-small" aria-hidden="true"
				>{t(BATTLE_HANZI_LABELS.health)}</span
			>
			<div class="brush-bar" aria-hidden="true">
				<span class="fill health-fill" style:width={`${healthPercent}%`}></span>
			</div>
			<span class="sr-only">{t('Health')}</span>
			<strong class="value" data-testid="battle-active-health"
				>{fighter.health}/{fighter.maxHealth}</strong
			>
		</div>
		<div class="resource qi">
			<span class="resource-label hanzi-small" aria-hidden="true">{t(BATTLE_HANZI_LABELS.qi)}</span>
			<div class="brush-bar" aria-hidden="true">
				<span class="fill qi-fill" style:width={`${qiPercent}%`}></span>
			</div>
			<span class="sr-only">{t('Qi')}</span>
			<strong class="value" data-testid="battle-active-qi">{fighter.qi}/{fighter.maxQi}</strong>
		</div>

		<dl class="stats" data-testid="battle-active-stats">
			<div>
				<dt>{t('Power')}</dt>
				<dd>{fighter.power}</dd>
			</div>
			<div>
				<dt>{t('Agility')}</dt>
				<dd>{fighter.agility}</dd>
			</div>
			<div>
				<dt>{t('Move')}</dt>
				<dd>{fighter.moveBudget}</dd>
			</div>
		</dl>
	</div>
</section>

<style>
	.fighter-panel {
		position: absolute;
		z-index: 1;
		bottom: max(var(--battle-panel-inset, 10px), env(safe-area-inset-bottom));
		left: max(var(--battle-panel-inset, 10px), env(safe-area-inset-left));
		display: flex;
		gap: 12px;
		width: min(
			var(--battle-fighter-width, 388px),
			calc(100% - 2 * var(--battle-panel-inset, 10px))
		);
		height: var(--battle-fighter-height, 150px);
		padding: 12px;
		overflow: hidden;
		/* Paper surface: the battle root's cream is for ink panels only. */
		color: var(--ink, #1b1815);
	}
	.portrait-frame {
		position: relative;
		flex: 0 0 auto;
		width: min(92px, calc(var(--battle-fighter-height, 150px) * 0.62));
		height: min(92px, calc(var(--battle-fighter-height, 150px) * 0.62));
		margin-top: 4px;
		overflow: hidden;
		border: 3px solid var(--paper);
		outline: 1px solid var(--ink);
		outline-offset: 2px;
		border-radius: 50%;
		background: var(--paper-deep);
	}
	.portrait {
		display: block;
		width: 100%;
		height: 100%;
	}
	.fallback-frame {
		display: grid;
		place-items: center;
		border-color: var(--qi);
	}
	.fighter-panel[data-side='enemy'] .fallback-frame {
		border-color: var(--cinnabar);
	}
	.fallback {
		color: var(--paper);
		font-size: 40px;
		line-height: 1;
	}
	.sheet {
		display: grid;
		grid-template-rows: auto auto auto 1fr 1fr auto;
		align-content: start;
		gap: 2px;
		min-width: 0;
		flex: 1;
	}
	.eyebrow {
		color: var(--cinnabar);
		font-size: 8px;
		line-height: 1;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.name {
		font: 600 22px/1.1 var(--font-latin);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.arts {
		margin: 0;
		color: var(--ink-soft);
		font-size: 10px;
		line-height: 1.25;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.arts .hanzi-small {
		color: var(--cinnabar);
	}
	.sep {
		margin: 0 4px;
		color: color-mix(in srgb, var(--ink-soft) 55%, transparent);
	}
	.resource {
		display: grid;
		grid-template-columns: 30px minmax(30px, 1fr) 50px;
		align-items: center;
		gap: 5px;
		min-height: 0;
	}
	.resource-label {
		color: var(--ink-soft);
		font-size: 13px;
		line-height: 1;
		white-space: nowrap;
	}
	.resource .brush-bar {
		height: 9px;
		padding: 1px;
		overflow: hidden;
	}
	.fill {
		display: block;
		height: 100%;
		border-radius: inherit;
	}
	.health-fill {
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--health) 72%, var(--ink)),
			var(--health)
		);
	}
	.qi-fill {
		background: linear-gradient(90deg, color-mix(in srgb, var(--qi) 72%, var(--ink)), var(--qi));
	}
	.value {
		font-size: 11px;
		line-height: 1;
		font-weight: 400;
		font-variant-numeric: tabular-nums;
		text-align: right;
		white-space: nowrap;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.stats {
		display: flex;
		gap: 10px;
		margin: 0;
	}
	.stats div {
		display: flex;
		align-items: baseline;
		gap: 3px;
	}
	.stats dt {
		color: var(--ink-soft);
		font-size: 8px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	.stats dd {
		margin: 0;
		color: var(--cinnabar);
		font: 600 12px/1 var(--font-latin);
		font-variant-numeric: tabular-nums;
	}
</style>
