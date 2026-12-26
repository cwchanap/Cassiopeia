<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import type { Attachment } from 'svelte/attachments';
	import type { HudBattle } from '$lib/game/simulation/types';
	import { BATTLE_PORTRAITS, atlasBackgroundPosition, battleFallbackHanzi } from './labels';

	let { battle }: { battle: HudBattle } = $props();

	// Ten actual fighters get compact tokens in a bounded lane; the solo strip is unchanged.
	const squad = $derived(Object.keys(battle.fighters).length > 2);
	const preview = $derived(squad ? battle.nextRound.slice(0, 3) : battle.nextRound);

	// Keep the acting token visible while initiative advances inside the scrollable lane. The
	// reveal is keyed to the active fighter, so a snapshot refresh cannot undo a manual scroll.
	const revealActive: Attachment<HTMLElement> = (node) => {
		let revealedActiveId: string | null = null;
		$effect(() => {
			const activeId = battle.activeId;
			if (!activeId || activeId === revealedActiveId) return;
			revealedActiveId = activeId;
			const active = node.querySelector<HTMLElement>('[data-active="true"]');
			if (!active) return;
			// scrollLeft is list-relative; offsetLeft is relative to the positioned strip.
			const lane = node.getBoundingClientRect();
			const token = active.getBoundingClientRect();
			const left = token.left - lane.left + node.scrollLeft;
			const right = left + token.width;
			if (left < node.scrollLeft) {
				node.scrollLeft = left;
			} else if (right > node.scrollLeft + node.clientWidth) {
				node.scrollLeft = right - node.clientWidth;
			}
		});
	};
</script>

{#snippet token(id: string, small = false)}
	{@const fighter = battle.fighters[id]}
	{@const portrait = fighter ? BATTLE_PORTRAITS[fighter.id] : undefined}
	{@const active = !small && id === battle.activeId}
	{@const acted = !small && battle.actedIds.includes(id)}
	<li
		class={['unit', { active, acted, small }]}
		data-fighter-id={id}
		data-side={fighter?.side}
		data-active={active}
		data-acted={acted}
		aria-current={active ? 'true' : undefined}
		title={t(fighter?.name ?? id)}
	>
		<span class="medallion token-art">
			{#if portrait !== undefined}
				<span
					class="portrait"
					aria-hidden="true"
					data-atlas={portrait.atlas}
					style:background-position={atlasBackgroundPosition(portrait.index)}
				></span>
			{:else}
				<span class="fallback hanzi" aria-hidden="true"
					>{t(battleFallbackHanzi(id, fighter?.side))}</span
				>
			{/if}
		</span>
		<span class="unit-name" data-testid={active ? 'battle-turn' : undefined}
			>{t(active ? (battle.activeName ?? id) : (fighter?.shortName ?? id))}</span
		>
	</li>
{/snippet}

<section
	class={['turn-order ink-panel', { squad }]}
	data-testid="battle-turn-order"
	data-squad={squad}
	aria-label={t('Turn order')}
>
	<span class="round" data-testid="battle-round">{t('Round {round}', { round: battle.round })}</span
	>
	<!-- The clipped lane must be reachable and scrollable without a pointer, like the forecast. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="initiative-scroll"
		{@attach revealActive}
		role={squad ? 'region' : undefined}
		tabindex={squad ? 0 : undefined}
		aria-label={squad ? t('This round') : undefined}
	>
		<ol class="initiative current">
			{#each battle.order as id (id)}
				{@render token(id)}
			{/each}
		</ol>
	</div>
	{#if preview.length > 0}
		<span class="divider" aria-hidden="true">›</span>
		<ol class="initiative next" data-testid="battle-next-round" aria-label={t('Next round')}>
			{#each preview as id (id)}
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
	/* The lane stops at the objective reservation derived by battleLayout, not the viewport. */
	.turn-order.squad {
		left: var(--battle-panel-inset, 10px);
		right: calc(var(--battle-panel-inset, 10px) + var(--battle-objective-width, 264px) + 10px);
		max-width: none;
		gap: 6px;
		padding: 4px 10px;
		transform: none;
	}
	.round {
		color: var(--gold);
		font: 600 15px/1 var(--font-latin);
		white-space: nowrap;
	}
	.initiative {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* Only the current-round tokens scroll; the round label and wide preview stay fixed. */
	.turn-order.squad .initiative-scroll {
		flex: 1 1 auto;
		min-width: 0;
		overflow-x: auto;
		overflow-y: hidden;
		scrollbar-width: thin;
		/* The battle root disables pointer events; this lane owns them so it can be scrolled. */
		pointer-events: auto;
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
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
		border: 0;
	}
	/* Squads show compact medallions; names stay accessible through title and native text. */
	.turn-order.squad .unit {
		min-width: 30px;
		gap: 0;
	}
	.turn-order.squad .token-art {
		width: 30px;
		height: 30px;
	}
	.turn-order.squad .unit.active .token-art {
		width: 36px;
		height: 36px;
	}
	.turn-order.squad .fallback {
		font-size: 15px;
	}
	.turn-order.squad .unit.active .fallback {
		font-size: 18px;
	}
	.turn-order.squad .unit-name {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
		border: 0;
	}
	.turn-order.squad .initiative.next {
		flex: 0 0 auto;
		gap: 6px;
	}
	.turn-order.squad .initiative.next .token-art {
		width: 24px;
		height: 24px;
	}
	.turn-order.squad .initiative.next .unit {
		min-width: 24px;
	}
	/* Omitting the next-round preview on compact/narrow keeps the lane clear in one row. */
	@media (max-width: 1399.98px), (max-height: 799.98px) {
		.turn-order.squad .initiative.next,
		.turn-order.squad .divider {
			display: none;
		}
	}
</style>
