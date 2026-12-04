<script lang="ts">
	import type { HudBattle } from '$lib/game/simulation/types';
	import {
		BATTLE_FIGHTER_FALLBACK_HANZI,
		BATTLE_HANZI_LABELS,
		BATTLE_PORTRAIT_INDEX,
		atlasBackgroundPosition
	} from './labels';

	let { battle }: { battle: HudBattle } = $props();
</script>

{#snippet token(id: string, small = false)}
	{@const fighter = battle.fighters[id]}
	{@const portrait = fighter ? BATTLE_PORTRAIT_INDEX[fighter.id] : undefined}
	<li
		class={['unit', { active: id === battle.activeId, acted: battle.actedIds.includes(id), small }]}
		data-fighter-id={id}
		data-side={fighter?.side}
		data-active={id === battle.activeId}
		data-acted={battle.actedIds.includes(id)}
		aria-current={id === battle.activeId ? 'true' : undefined}
	>
		<span class="medallion token-art">
			{#if portrait !== undefined}
				<span
					class="portrait"
					aria-hidden="true"
					style:background-position={atlasBackgroundPosition(portrait)}
				></span>
			{:else}
				<span class="fallback hanzi" aria-hidden="true"
					>{BATTLE_FIGHTER_FALLBACK_HANZI[id] ?? BATTLE_HANZI_LABELS.enemy}</span
				>
			{/if}
		</span>
		<span class="unit-name">{fighter?.shortName ?? id}</span>
	</li>
{/snippet}

<section class="turn-order ink-panel" data-testid="battle-turn-order" aria-label="Turn order">
	<span class="round" data-testid="battle-round">Round {battle.round}</span>
	<span class="turn-label">Turn <strong data-testid="battle-turn">{battle.activeName}</strong></span
	>
	<ol class="initiative" aria-label="This round">
		{#each battle.order as id (id)}
			{@render token(id)}
		{/each}
	</ol>
	{#if battle.nextRound.length > 0}
		<span class="divider" aria-hidden="true">›</span>
		<ol class="initiative next" data-testid="battle-next-round" aria-label="Next round">
			{#each battle.nextRound as id (id)}
				{@render token(id, true)}
			{/each}
		</ol>
	{/if}
</section>

<style>
	.turn-order {
		position: absolute;
		z-index: 1;
		top: max(22px, env(safe-area-inset-top));
		left: 50%;
		display: flex;
		align-items: center;
		gap: 10px;
		max-width: calc(100% - 2 * var(--battle-panel-inset, 10px));
		padding: 6px 14px;
		transform: translateX(-50%);
		font-size: 12px;
	}
	.round {
		color: var(--gold);
		font: 600 15px/1 var(--font-latin);
		white-space: nowrap;
	}
	.turn-label {
		padding-left: 10px;
		border-left: 1px solid rgb(236 226 204 / 25%);
		color: color-mix(in srgb, var(--paper) 70%, transparent);
		font-size: 10px;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}
	.turn-label strong {
		color: var(--paper);
		font-size: 12px;
		font-weight: 600;
	}
	.initiative {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.unit {
		display: grid;
		justify-items: center;
		gap: 2px;
		min-width: 46px;
	}
	.token-art {
		display: grid;
		place-items: center;
		width: 46px;
		height: 46px;
		overflow: hidden;
		transition:
			width 120ms ease,
			height 120ms ease;
	}
	.unit[data-side='squad'] .token-art {
		box-shadow:
			0 0 0 2px var(--qi),
			0 3px 10px rgb(0 0 0 / 45%);
	}
	.unit[data-side='enemy'] .token-art {
		box-shadow:
			0 0 0 2px var(--cinnabar),
			0 3px 10px rgb(0 0 0 / 45%);
	}
	.unit.active .token-art {
		width: 64px;
		height: 64px;
		box-shadow:
			0 0 0 3px var(--gold),
			0 0 16px color-mix(in srgb, var(--gold) 55%, transparent);
	}
	.portrait {
		width: 100%;
		height: 100%;
		background-image: url('/images/wuxia/ink-portraits.png');
		background-size: 400% 200%;
		background-repeat: no-repeat;
	}
	.fallback {
		color: var(--paper);
		font-size: 24px;
		line-height: 1;
	}
	.unit.active .fallback {
		font-size: 32px;
	}
	.unit-name {
		color: color-mix(in srgb, var(--paper) 68%, transparent);
		font-size: 9px;
		line-height: 1.1;
		white-space: nowrap;
	}
	.unit.active .unit-name {
		color: var(--gold);
	}
	.unit.acted:not(.active) {
		opacity: 0.42;
	}
	.divider {
		color: color-mix(in srgb, var(--paper) 40%, transparent);
		font-size: 22px;
		line-height: 1;
	}
	.next .token-art {
		width: 32px;
		height: 32px;
		box-shadow: none;
	}
	.next .fallback {
		font-size: 17px;
	}
	.next .unit {
		min-width: 32px;
	}
	.next .unit-name {
		display: none;
	}
</style>
