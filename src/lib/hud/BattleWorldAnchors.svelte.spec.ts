import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import {
	BATTLE_HEAD_ANCHOR_HEIGHT,
	computeWuxiaCameraPose,
	projectWorldToScreen
} from '$lib/game/render/camera';
import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
import { sectTrainingYardCellCentre } from '$lib/game/simulation/battle';
import type { HudBattle } from '$lib/game/simulation/types';
import { battleLayout, getBattleInsets } from './layout';
import { createBattleHud, createBattleHudWithForecast, createHudHost } from './battleFixture';
import BattleWorldAnchors from './BattleWorldAnchors.svelte';
import './hud.css';

function frameFor(battle: HudBattle, width: number, height: number): WuxiaProjectionFrame {
	const viewport = { width, height };
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: { x: 0, z: 0 },
			active: battle.fighters[battle.heroId].position,
			width: 12,
			depth: 12,
			insets: getBattleInsets(viewport)
		}
	});
	return { pose, viewport };
}

function headScreen(battle: HudBattle, frame: WuxiaProjectionFrame, id: string) {
	const fighter = battle.fighters[id];
	return projectWorldToScreen(
		{ ...fighter.position, y: BATTLE_HEAD_ANCHOR_HEIGHT },
		frame.pose,
		frame.viewport
	);
}

function overlaps(a: DOMRect, b: DOMRect): boolean {
	return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

describe('BattleWorldAnchors', () => {
	it('shows both HP meters, squad qi, the active marker, flank seal and cell terrain', async () => {
		const battle = createBattleHudWithForecast();
		const frame = frameFor(battle, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const root = host.querySelector<HTMLElement>('[data-testid="battle-world-anchors"]')!;
			expect(root).not.toBeNull();
			expect(getComputedStyle(root).pointerEvents).toBe('none');
			const heroMeter = host.querySelector<HTMLMeterElement>('[data-testid="battle-plate-hero"]')!;
			const luMeter = host.querySelector<HTMLMeterElement>('[data-testid="battle-plate-lu"]')!;
			expect(heroMeter.getAttribute('aria-label')).toBe('Initiate health');
			expect(heroMeter.min).toBe(0);
			expect(heroMeter.max).toBe(110);
			expect(heroMeter.value).toBe(110);
			expect(luMeter.getAttribute('aria-label')).toBe('Senior Brother Lu health');
			expect(luMeter.max).toBe(100);
			expect(luMeter.value).toBe(100);
			expect(host.querySelector('[data-testid="battle-plate-qi-hero"]')).not.toBeNull();
			expect(host.querySelector('[data-testid="battle-plate-qi-lu"]')).toBeNull();
			const marker = host.querySelector<HTMLElement>('[data-testid="battle-active-marker"]')!;
			expect(marker.closest<HTMLElement>('[data-fighter-id]')?.dataset.fighterId).toBe('hero');
			const flank = host.querySelector<HTMLElement>('[data-testid="battle-flank-lu"]')!;
			const hit = battle.forecast!.hits.find((entry) => entry.targetId === 'lu')!;
			const flankGlyph = hit.facingPercent >= 150 ? '背' : '侧';
			const flankLabel = hit.facingPercent >= 150 ? 'Rear' : 'Side';
			expect(flank.textContent?.trim()).toBe(flankGlyph);
			expect(flank.getAttribute('aria-label')).toBe(`${flankLabel} strike`);
			expect(flank.classList.contains('hanzi')).toBe(true);
			expect(flank.closest<HTMLElement>('[data-fighter-id]')?.dataset.fighterId).toBe('lu');
			const cellTag = host.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]')!;
			expect(cellTag.dataset.cell).toBe(`${battle.cellTag.cell.x},${battle.cellTag.cell.z}`);
			expect(cellTag.dataset.terrain).toBe(battle.cellTag.terrain);
			// The accepted aim has no movement cost; the tag must not call it blocked.
			expect(cellTag.getAttribute('data-cost')).toBeNull();

			for (const id of ['hero', 'lu']) {
				const card = host.querySelector<HTMLElement>(`[data-testid="battle-plate-card-${id}"]`)!;
				const box = card.getBoundingClientRect();
				const screen = headScreen(battle, frame, id);
				expect(screen.inView).toBe(true);
				const anchored = card.classList.contains('anchor-left')
					? screen.x - 8 - box.width / 2
					: card.classList.contains('anchor-right')
						? screen.x + 8 + box.width / 2
						: screen.x;
				expect(Math.abs(box.left + box.width / 2 - anchored)).toBeLessThan(1);
				expect(Math.abs(box.bottom - screen.y)).toBeLessThan(1);
				expect(getComputedStyle(card).pointerEvents).toBe('none');
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows terrain only while aiming and movement costs only in movement previews', async () => {
		const aimed = createBattleHudWithForecast();
		expect(aimed.selection.mode).toBe('aim');
		expect(aimed.cellTag.cost).toBeNull();
		const aimedFrame = frameFor(aimed, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, {
			target: host,
			props: { battle: aimed, frame: aimedFrame }
		});
		try {
			let tag = host.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]')!;
			expect(tag.textContent).toContain('Ground');
			expect(tag.textContent).not.toContain('Blocked');
			expect(tag.textContent).not.toContain('Start');
			expect(tag.getAttribute('data-cost')).toBeNull();

			const idle = createBattleHud();
			expect(idle.selection.mode).toBe('idle');
			await view.rerender({ battle: idle, frame: frameFor(idle, 1180, 720) });
			tag = host.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]')!;
			expect(tag.textContent).toContain('Start');
			expect(tag.getAttribute('data-cost')).toBe('');

			const blocked = {
				...idle,
				selection: { ...idle.selection, mode: 'move' as const, cursor: { x: 5, z: 3 } },
				cellTag: { ...idle.cellTag, cell: { x: 5, z: 3 }, cost: null }
			};
			await view.rerender({ battle: blocked, frame: frameFor(idle, 1180, 720) });
			tag = host.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]')!;
			expect(tag.textContent).toContain('Blocked');
			expect(tag.getAttribute('data-cost')).toBe('');

			const priced = {
				...blocked,
				cellTag: { ...blocked.cellTag, cost: 3 }
			};
			await view.rerender({ battle: priced, frame: frameFor(idle, 1180, 720) });
			tag = host.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]')!;
			expect(tag.textContent).toContain('3/4');
			expect(tag.getAttribute('data-cost')).toBe('3');

			// Movement playback disables movement and clears cost while the old mode remains.
			const playback = { ...blocked, moveEnabled: false };
			await view.rerender({ battle: playback, frame: frameFor(idle, 1180, 720) });
			tag = host.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]')!;
			expect(tag.textContent).not.toContain('Blocked');
			expect(tag.textContent).not.toContain('Start');
			expect(tag.getAttribute('data-cost')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('has no flank seal without an aim forecast', async () => {
		const battle = createBattleHud();
		const frame = frameFor(battle, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			expect(host.querySelector('[data-testid="battle-flank-lu"]')).toBeNull();
			expect(host.querySelector('[data-testid="battle-flank-hero"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('hides anchors with no frame, a result, or an offscreen fighter', async () => {
		const battle = createBattleHud();
		const frame = frameFor(battle, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame: null } });
		try {
			expect(host.querySelector('[data-testid="battle-world-anchors"]')).toBeNull();
			await view.rerender({ battle, frame });
			expect(host.querySelector('[data-testid="battle-plate-hero"]')).not.toBeNull();
			const offscreen = {
				...battle,
				fighters: {
					...battle.fighters,
					lu: { ...battle.fighters.lu, position: { x: 1000, z: 1000 } }
				}
			};
			await view.rerender({ battle: offscreen, frame });
			expect(host.querySelector('[data-testid="battle-plate-hero"]')).not.toBeNull();
			expect(host.querySelector('[data-testid="battle-plate-lu"]')).toBeNull();
			await view.rerender({
				battle: {
					...battle,
					phase: 'result',
					result: { outcome: 'victory', reward: null, questAdvanced: false, rounds: 5 }
				},
				frame
			});
			expect(host.querySelector('[data-testid="battle-world-anchors"]')).toBeNull();
			expect(host.querySelector('[data-testid="battle-plate-hero"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		[960, 640],
		[1180, 720]
	])(
		'keeps the aimed fighter plate and flank seal out of the forecast lane at %i x %i',
		async (width, height) => {
			const battle = createBattleHudWithForecast();
			const frame = frameFor(battle, width, height);
			const host = createHudHost(width, height);
			const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
			try {
				const layout = battleLayout({ width, height });
				const luCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-lu"]')!;
				const luBox = luCard.getBoundingClientRect();
				const seal = host.querySelector<HTMLElement>('[data-testid="battle-flank-lu"]')!;
				const sealBox = seal.getBoundingClientRect();
				expect(luBox.right).toBeLessThanOrEqual(layout.clear.right);
				expect(sealBox.right).toBeLessThanOrEqual(layout.clear.right);
			} finally {
				await view.unmount();
				host.remove();
			}
		}
	);

	it('keeps adjacent aim plates disjoint at 1180 x 720 so the hero qi stays visible', async () => {
		const battle = createBattleHudWithForecast();
		const frame = frameFor(battle, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const heroCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-hero"]')!;
			const luCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-lu"]')!;
			const heroQi = host.querySelector<HTMLElement>('[data-testid="battle-plate-qi-hero"]')!;
			const cards = [heroCard, luCard].sort(
				(left, right) => left.getBoundingClientRect().left - right.getBoundingClientRect().left
			);
			for (const card of cards) {
				expect(card.classList.contains('compact')).toBe(true);
				expect(card.getBoundingClientRect().width).toBeLessThanOrEqual(132);
			}
			expect(cards[0].classList.contains('anchor-left')).toBe(true);
			expect(cards[1].classList.contains('anchor-right')).toBe(true);
			expect(overlaps(heroCard.getBoundingClientRect(), luCard.getBoundingClientRect())).toBe(
				false
			);
			const otherCard = cards[0] === heroCard ? luCard : heroCard;
			expect(overlaps(heroQi.getBoundingClientRect(), otherCard.getBoundingClientRect())).toBe(
				false
			);
			expect(heroQi.getBoundingClientRect().width).toBeGreaterThan(0);
			expect(heroQi.getBoundingClientRect().height).toBeGreaterThan(0);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('leaves a gap when adjacent fighter heads share the same screen X at 960', async () => {
		const battle = createBattleHud();
		battle.fighters.hero = {
			...battle.fighters.hero,
			cell: { x: 5, z: 3 },
			position: sectTrainingYardCellCentre({ x: 5, z: 3 })
		};
		battle.fighters.lu = {
			...battle.fighters.lu,
			cell: { x: 4, z: 2 },
			position: sectTrainingYardCellCentre({ x: 4, z: 2 })
		};
		const frame = frameFor(battle, 960, 640);
		expect(
			Math.abs(headScreen(battle, frame, 'hero').x - headScreen(battle, frame, 'lu').x)
		).toBeLessThan(1);
		const host = createHudHost(960, 640);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const heroCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-hero"]')!;
			const luCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-lu"]')!;
			const heroQi = host.querySelector<HTMLElement>('[data-testid="battle-plate-qi-hero"]')!;
			const cards = [heroCard, luCard].sort(
				(left, right) => left.getBoundingClientRect().left - right.getBoundingClientRect().left
			);
			expect(cards[0].classList.contains('anchor-left')).toBe(true);
			expect(cards[1].classList.contains('anchor-right')).toBe(true);
			expect(cards[0].getBoundingClientRect().right).toBeLessThanOrEqual(
				cards[1].getBoundingClientRect().left
			);
			expect(overlaps(heroCard.getBoundingClientRect(), luCard.getBoundingClientRect())).toBe(
				false
			);
			const otherCard = cards[0] === heroCard ? luCard : heroCard;
			expect(overlaps(heroQi.getBoundingClientRect(), otherCard.getBoundingClientRect())).toBe(
				false
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders a visible squad qi fill whose width follows qi', async () => {
		const battle = createBattleHud();
		const frame = frameFor(battle, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const heroQi = host.querySelector<HTMLElement>('[data-testid="battle-plate-qi-hero"]')!;
			const full = heroQi.querySelector<HTMLElement>('.qi-fill')!;
			expect(full.style.width).toBe('100%');
			expect(full.getBoundingClientRect().height).toBeGreaterThan(0);
			const fullWidth = full.getBoundingClientRect().width;
			expect(fullWidth).toBeGreaterThan(0);

			const half = {
				...battle,
				fighters: {
					...battle.fighters,
					hero: { ...battle.fighters.hero, qi: 50 }
				}
			};
			await view.rerender({ battle: half, frame });
			const halfFill = host.querySelector<HTMLElement>('.qi-fill')!;
			expect(halfFill.style.width).toBe('50%');
			const halfWidth = halfFill.getBoundingClientRect().width;
			expect(halfWidth).toBeGreaterThan(0);
			expect(halfWidth).toBeLessThan(fullWidth);
			expect(Math.abs(halfWidth - fullWidth / 2)).toBeLessThanOrEqual(3);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		[960, 640],
		[1180, 720],
		[1600, 900]
	])(
		'keeps real plate and cell bounds inside the clear field at %i x %i',
		async (width, height) => {
			const battle = createBattleHud();
			const frame = frameFor(battle, width, height);
			const host = createHudHost(width, height);
			const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
			try {
				const layout = battleLayout({ width, height });
				for (const id of ['hero', 'lu']) {
					const card = host.querySelector<HTMLElement>(`[data-testid="battle-plate-card-${id}"]`)!;
					const box = card.getBoundingClientRect();
					const markerTop = box.top - 13;
					expect(box.top).toBeGreaterThanOrEqual(layout.insets.top);
					expect(markerTop).toBeGreaterThanOrEqual(layout.insets.top - 1);
					expect(box.left).toBeGreaterThanOrEqual(layout.clear.left);
					expect(box.right).toBeLessThanOrEqual(layout.clear.right);
					expect(box.bottom).toBeLessThanOrEqual(layout.clear.bottom);
				}
				const cellTag = host
					.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]')!
					.getBoundingClientRect();
				expect(cellTag.top).toBeGreaterThanOrEqual(layout.insets.top);
				expect(cellTag.left).toBeGreaterThanOrEqual(layout.clear.left - 1);
				expect(cellTag.right).toBeLessThanOrEqual(layout.clear.right + 1);
				expect(cellTag.bottom).toBeLessThanOrEqual(layout.clear.bottom + 1);
			} finally {
				await view.unmount();
				host.remove();
			}
		}
	);
});
