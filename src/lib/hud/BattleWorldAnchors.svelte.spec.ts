import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import {
	BATTLE_HEAD_ANCHOR_HEIGHT,
	computeWuxiaCameraPose,
	projectWorldToScreen
} from '$lib/game/render/camera';
import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
import {
	ENCOUNTERS,
	boardFrame,
	sectTrainingYardCellCentre,
	SECT_TRAINING_YARD_BOARD
} from '$lib/game/simulation/battle';
import type { HudBattle } from '$lib/game/simulation/types';
import { battleLayout, getBattleInsets } from './layout';
import {
	createBattleHud,
	createBattleHudWithForecast,
	createBanditBattleHud,
	createHudHost,
	createSquadBattleHud
} from './battleFixture';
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
			expect(heroMeter.value).toBe(40);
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

	it('paints the cost tag above the solo plates at the floor size', async () => {
		const idle = createBattleHud();
		const cell = { x: 1, z: 2 };
		const battle = {
			...idle,
			selection: { ...idle.selection, mode: 'move' as const, cursor: cell },
			cellTag: {
				...idle.cellTag,
				cell,
				world: sectTrainingYardCellCentre(cell, SECT_TRAINING_YARD_BOARD),
				cost: 2
			}
		};
		const frame = frameFor(idle, 960, 640);
		const host = createHudHost(960, 640);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const tag = host.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]')!;
			expect(tag.textContent).toContain('2/4');
			// A displaced or anchored plate can reach the tag's cell; the tag must stay on top.
			for (const card of host.querySelectorAll<HTMLElement>(
				'[data-testid^="battle-plate-card-"]'
			)) {
				expect(Number(getComputedStyle(tag).zIndex)).toBeGreaterThan(
					Number(getComputedStyle(card).zIndex)
				);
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
					result: { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 5 }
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
			position: sectTrainingYardCellCentre({ x: 5, z: 3 }, SECT_TRAINING_YARD_BOARD)
		};
		battle.fighters.lu = {
			...battle.fighters.lu,
			cell: { x: 4, z: 2 },
			position: sectTrainingYardCellCentre({ x: 4, z: 2 }, SECT_TRAINING_YARD_BOARD)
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

	it('keeps adjacent east-edge plates disjoint while clearing the forecast lane at 960 x 640', async () => {
		const battle = createBattleHudWithForecast();
		battle.fighters.hero = {
			...battle.fighters.hero,
			cell: { x: 6, z: 0 },
			position: sectTrainingYardCellCentre({ x: 6, z: 0 }, SECT_TRAINING_YARD_BOARD)
		};
		battle.fighters.lu = {
			...battle.fighters.lu,
			cell: { x: 7, z: 0 },
			position: sectTrainingYardCellCentre({ x: 7, z: 0 }, SECT_TRAINING_YARD_BOARD)
		};
		const frame = frameFor(battle, 960, 640);
		expect(
			Math.abs(headScreen(battle, frame, 'hero').x - headScreen(battle, frame, 'lu').x)
		).toBeLessThan(140);
		const host = createHudHost(960, 640);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const layout = battleLayout({ width: 960, height: 640 });
			const heroCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-hero"]')!;
			const luCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-lu"]')!;
			expect(heroCard.classList.contains('anchor-left')).toBe(true);
			expect(luCard.classList.contains('anchor-right')).toBe(true);
			expect(overlaps(heroCard.getBoundingClientRect(), luCard.getBoundingClientRect())).toBe(
				false
			);
			expect(luCard.getBoundingClientRect().right).toBeLessThanOrEqual(layout.clear.right);
			const seal = host.querySelector<HTMLElement>('[data-testid="battle-flank-lu"]')!;
			expect(seal.getBoundingClientRect().right).toBeLessThanOrEqual(layout.clear.right);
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

	it('marks a rear strike with the rear seal and leaves a front hit unmarked', async () => {
		const base = createBattleHudWithForecast();
		const hit = base.forecast!.hits.find((entry) => entry.targetId === 'lu')!;
		const rear = {
			...base,
			forecast: { ...base.forecast!, hits: [{ ...hit, facingPercent: 150 }] }
		};
		const frame = frameFor(rear, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle: rear, frame } });
		try {
			const seal = host.querySelector<HTMLElement>('[data-testid="battle-flank-lu"]')!;
			expect(seal.textContent?.trim()).toBe('背');
			expect(seal.getAttribute('aria-label')).toBe('Rear strike');
			await view.rerender({
				battle: {
					...rear,
					forecast: { ...rear.forecast!, hits: [{ ...hit, facingPercent: 100 }] }
				},
				frame
			});
			expect(host.querySelector('[data-testid="battle-flank-lu"]')).toBeNull();
			expect(host.querySelector('[data-testid="battle-flank-hero"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('hides the cell tag when its point leaves the viewport', async () => {
		const battle = createBattleHud();
		const frame = frameFor(battle, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			expect(host.querySelector('[data-testid="battle-plate-hero"]')).not.toBeNull();
			expect(host.querySelector('[data-testid="battle-cell-tag"]')).not.toBeNull();
			const tinyFrame = frameFor(battle, 10, 10);
			await view.rerender({ battle, frame: tinyFrame });
			expect(host.querySelector('[data-testid="battle-cell-tag"]')).toBeNull();
			await view.rerender({
				battle: {
					...battle,
					phase: 'result',
					result: { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 5 }
				},
				frame
			});
			expect(host.querySelector('[data-testid="battle-world-anchors"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('leaves far-apart plates unanchored', async () => {
		const base = createBattleHud();
		const corners = [
			{ x: 0, z: 0 },
			{ x: 7, z: 0 },
			{ x: 0, z: 7 },
			{ x: 7, z: 7 },
			{ x: 0, z: 3 },
			{ x: 7, z: 3 }
		];
		const probe = frameFor(base, 1600, 900);
		const screenOf = (cell: { x: number; z: number }) =>
			projectWorldToScreen(
				{
					...sectTrainingYardCellCentre(cell, SECT_TRAINING_YARD_BOARD),
					y: BATTLE_HEAD_ANCHOR_HEIGHT
				},
				probe.pose,
				probe.viewport
			);
		let pair: [{ x: number; z: number }, { x: number; z: number }] | null = null;
		for (const a of corners) {
			for (const b of corners) {
				if (Math.abs(screenOf(a).x - screenOf(b).x) >= 140) {
					pair = [a, b];
					break;
				}
			}
			if (pair) break;
		}
		expect(pair).not.toBeNull();
		const [heroCell, luCell] = pair!;
		const battle = {
			...base,
			fighters: {
				...base.fighters,
				hero: {
					...base.fighters.hero,
					position: sectTrainingYardCellCentre(heroCell, SECT_TRAINING_YARD_BOARD)
				},
				lu: {
					...base.fighters.lu,
					position: sectTrainingYardCellCentre(luCell, SECT_TRAINING_YARD_BOARD)
				}
			}
		};
		const frame = frameFor(battle, 1600, 900);
		const heroScreen = headScreen(battle, frame, 'hero');
		const luScreen = headScreen(battle, frame, 'lu');
		// Precondition: the pair stays horizontally separated, taking the
		// horizontal skip branch.
		expect(Math.abs(heroScreen.x - luScreen.x)).toBeGreaterThanOrEqual(140);
		const host = createHudHost(1600, 900);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			for (const id of ['hero', 'lu']) {
				const card = host.querySelector<HTMLElement>(`[data-testid="battle-plate-card-${id}"]`)!;
				expect(card.classList.contains('anchor-left')).toBe(false);
				expect(card.classList.contains('anchor-right')).toBe(false);
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('leaves diagonally separated plates unanchored without checking the near edge', async () => {
		const base = createBattleHud();
		const corners = [
			{ x: 0, z: 0 },
			{ x: 7, z: 0 },
			{ x: 0, z: 7 },
			{ x: 7, z: 7 },
			{ x: 0, z: 3 },
			{ x: 7, z: 3 }
		];
		const probe = frameFor(base, 1600, 900);
		const screenOf = (cell: { x: number; z: number }) =>
			projectWorldToScreen(
				{
					...sectTrainingYardCellCentre(cell, SECT_TRAINING_YARD_BOARD),
					y: BATTLE_HEAD_ANCHOR_HEIGHT
				},
				probe.pose,
				probe.viewport
			);
		let pair: [{ x: number; z: number }, { x: number; z: number }] | null = null;
		for (const a of corners) {
			for (const b of corners) {
				const dx = Math.abs(screenOf(a).x - screenOf(b).x);
				const dy = Math.abs(screenOf(a).y - screenOf(b).y);
				if (dx < 140 && dy >= 90) {
					pair = [a, b];
					break;
				}
			}
			if (pair) break;
		}
		expect(pair).not.toBeNull();
		const [heroCell, luCell] = pair!;
		const battle = {
			...base,
			fighters: {
				...base.fighters,
				hero: {
					...base.fighters.hero,
					position: sectTrainingYardCellCentre(heroCell, SECT_TRAINING_YARD_BOARD)
				},
				lu: {
					...base.fighters.lu,
					position: sectTrainingYardCellCentre(luCell, SECT_TRAINING_YARD_BOARD)
				}
			}
		};
		const frame = frameFor(battle, 1600, 900);
		const host = createHudHost(1600, 900);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			for (const id of ['hero', 'lu']) {
				const card = host.querySelector<HTMLElement>(`[data-testid="battle-plate-card-${id}"]`)!;
				expect(card.classList.contains('anchor-left')).toBe(false);
				expect(card.classList.contains('anchor-right')).toBe(false);
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('anchors the rightmost plate right when adjacent heads share screen space', async () => {
		const base = createBattleHudWithForecast();
		const swapped = {
			...base,
			fighters: {
				...base.fighters,
				hero: { ...base.fighters.hero, position: base.fighters.lu.position },
				lu: { ...base.fighters.lu, position: base.fighters.hero.position }
			}
		};
		const frame = frameFor(swapped, 1180, 720);
		const heroScreen = headScreen(swapped, frame, 'hero');
		const luScreen = headScreen(swapped, frame, 'lu');
		// The swapped positions put the hero plate to the right, exercising the
		// right-hand branch of the overlap split (not just the mirrored layout).
		expect(heroScreen.x).toBeGreaterThan(luScreen.x);
		expect(Math.abs(heroScreen.x - luScreen.x)).toBeLessThan(140);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle: swapped, frame } });
		try {
			const heroCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-hero"]')!;
			const luCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-lu"]')!;
			const [leftCard, rightCard] =
				heroScreen.x <= luScreen.x ? [heroCard, luCard] : [luCard, heroCard];
			expect(leftCard.classList.contains('anchor-left')).toBe(true);
			expect(rightCard.classList.contains('anchor-right')).toBe(true);
			expect(overlaps(heroCard.getBoundingClientRect(), luCard.getBoundingClientRect())).toBe(
				false
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows the guarding subtitle and refreshes plate values', async () => {
		const base = createBattleHudWithForecast();
		const battle: HudBattle = {
			...base,
			fighters: {
				...base.fighters,
				lu: { ...base.fighters.lu, guarding: true }
			}
		};
		const frame = frameFor(battle, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const luCard = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-lu"]')!;
			expect(luCard.querySelector('.plate-meta')?.textContent).toContain('守');
			const separator = luCard.querySelector('.plate-meta [aria-hidden="true"]');
			expect(separator?.textContent).toBe('·');
			await view.rerender({
				battle: {
					...battle,
					fighters: {
						...battle.fighters,
						hero: { ...battle.fighters.hero, health: 24, qi: 45, maxQi: 100, facing: 'S' }
					}
				},
				frame
			});
			expect(host.querySelector('.hp-value')?.textContent).toContain('24/110');
			expect(host.querySelector('.qi-value')?.textContent).toContain('45/100');
			await view.rerender({
				battle: {
					...battle,
					fighters: {
						...battle.fighters,
						hero: { ...battle.fighters.hero, qi: 0, maxQi: 0 }
					}
				},
				frame
			});
			expect(host.querySelector<HTMLElement>('.qi-fill')?.style.width).toBe('0%');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders empty plate values for missing fighter fields', async () => {
		const base = createBattleHudWithForecast();
		const battle = {
			...base,
			fighters: {
				...base.fighters,
				hero: {
					...base.fighters.hero,
					facing: undefined as unknown as typeof base.fighters.hero.facing,
					health: 1,
					maxHealth: undefined as unknown as number,
					qi: undefined as unknown as number,
					maxQi: undefined as unknown as number
				}
			}
		};
		const frame = frameFor(battle, 1180, 720);
		const host = createHudHost(1180, 720);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const card = host.querySelector<HTMLElement>('[data-testid="battle-plate-card-hero"]')!;
			expect(card.textContent).not.toContain('undefined');
			expect(card.querySelector('.hp-value')?.textContent).toContain('/');
			expect(card.querySelector('.qi-value')?.textContent).toContain('/');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('lays out ten dense starting-cell plates without overlaps and drops dead allies', async () => {
		const battle = createSquadBattleHud();
		const frame = frameFor(battle, 960, 640);
		const host = createHudHost(960, 640);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const cards = [...host.querySelectorAll<HTMLElement>('[data-testid^="battle-plate-card-"]')];
			expect(cards).toHaveLength(10);
			for (let index = 0; index < cards.length; index += 1) {
				for (let other = index + 1; other < cards.length; other += 1) {
					expect(
						overlaps(cards[index].getBoundingClientRect(), cards[other].getBoundingClientRect()),
						`${cards[index].dataset.fighterId} overlaps ${cards[other].dataset.fighterId}`
					).toBe(false);
				}
			}
			// A displaced plate keeps a visible link back to its own head; in this dense start at
			// least the second palm must be displaced because both palms share one name.
			for (const card of cards) {
				const id = card.dataset.fighterId!;
				const box = card.getBoundingClientRect();
				const screen = headScreen(battle, frame, id);
				const displaced =
					Math.abs(box.left + box.width / 2 - screen.x) > 1 || Math.abs(box.bottom - screen.y) > 1;
				const link = host.querySelector<HTMLElement>(`[data-testid="battle-plate-link-${id}"]`);
				expect(link !== null, `${id} link`).toBe(displaced);
				if (!link) continue;
				const left = parseFloat(link.style.left);
				const top = parseFloat(link.style.top);
				const length = parseFloat(link.style.width);
				const angle = parseFloat(link.style.transform.match(/rotate\(([-\d.]+)deg\)/)![1]);
				const radians = (angle * Math.PI) / 180;
				expect(Math.abs(left - (box.left + box.width / 2))).toBeLessThan(1);
				expect(Math.abs(top - box.bottom)).toBeLessThan(1);
				expect(
					Math.hypot(
						left + Math.cos(radians) * length - screen.x,
						top + Math.sin(radians) * length - screen.y
					)
				).toBeLessThan(2);
			}
			expect(host.querySelectorAll('[data-testid^="battle-plate-link-"]').length).toBeGreaterThan(
				0
			);
			expect(
				host.querySelector('[data-testid="battle-plate-link-practice_palm_2"]')
			).not.toBeNull();

			// Visibility, not just coordinates: no other plate may cover a fighter's head, and
			// every displaced endpoint paints above the plates (so a crossed thread still ends
			// in an identifiable dot at the fighter).
			const plateBoxes = cards.map((card) => ({
				id: card.dataset.fighterId!,
				box: card.getBoundingClientRect()
			}));
			for (const head of plateBoxes) {
				const screen = headScreen(battle, frame, head.id);
				for (const other of plateBoxes) {
					if (other.id === head.id) continue;
					const covered =
						screen.x >= other.box.left - 2 &&
						screen.x <= other.box.right + 2 &&
						screen.y >= other.box.top - 2 &&
						screen.y <= other.box.bottom + 2;
					expect(covered, `${other.id} covers ${head.id}'s head`).toBe(false);
				}
				const link = host.querySelector<HTMLElement>(
					`[data-testid="battle-plate-link-${head.id}"]`
				);
				if (!link) continue;
				const end = host.querySelector<HTMLElement>(
					`[data-testid="battle-plate-link-end-${head.id}"]`
				);
				expect(end).not.toBeNull();
				expect(Math.abs(parseFloat(end!.style.left) - screen.x)).toBeLessThan(1);
				expect(Math.abs(parseFloat(end!.style.top) - screen.y)).toBeLessThan(1);
				expect(Number(getComputedStyle(end!).zIndex)).toBeGreaterThan(
					Number(getComputedStyle(link).zIndex)
				);
				expect(Number(getComputedStyle(end!).zIndex)).toBeGreaterThan(
					Number(getComputedStyle(cards[0]).zIndex)
				);
			}

			const active = host.querySelector<HTMLElement>('[data-fighter-id="hero"]')!;
			expect(active.classList.contains('squad-detail')).toBe(true);
			expect(active.querySelector('.hp-value')).not.toBeNull();
			expect(active.querySelector('.qi-value')).not.toBeNull();
			const slim = host.querySelector<HTMLElement>('[data-fighter-id="practice_palm_1"]')!;
			expect(slim.classList.contains('squad-slim')).toBe(true);
			expect(slim.querySelector('.hp-value')).toBeNull();
			expect(slim.querySelector('meter')).not.toBeNull();
			// Squad-mode enemy plates carry the same qi bar as allies; solo Lu still does not.
			expect(host.querySelector('[data-testid="battle-plate-qi-practice_palm_1"]')).not.toBeNull();

			// The aimed target gets full detail even while another fighter acts.
			const forecast = createBattleHudWithForecast().forecast!;
			const aimed = {
				...battle,
				forecast: { ...forecast, actorId: 'hero', targetIds: ['practice_palm_2'] }
			};
			await view.rerender({ battle: aimed, frame });
			const target = host.querySelector<HTMLElement>('[data-fighter-id="practice_palm_2"]')!;
			expect(target.classList.contains('squad-detail')).toBe(true);
			expect(target.querySelector('.hp-value')).not.toBeNull();

			// A fallen ally keeps no plate; negative HP from a malformed fixture is not alive either.
			await view.rerender({
				battle: {
					...aimed,
					fighters: {
						...aimed.fighters,
						mei: { ...aimed.fighters.mei, health: -7, pose: 'defeated' },
						practice_palm_3: { ...aimed.fighters.practice_palm_3, health: 0, pose: 'defeated' }
					}
				},
				frame
			});
			expect(host.querySelector('[data-testid="battle-plate-card-mei"]')).toBeNull();
			expect(host.querySelector('[data-testid="battle-plate-card-practice_palm_3"]')).toBeNull();
			expect(host.querySelectorAll('[data-testid^="battle-plate-card-"]')).toHaveLength(8);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('anchors a spread squad formation at each fighter head', async () => {
		const base = createSquadBattleHud();
		const placed = (id: string, cell: { x: number; z: number }) => ({
			...base.fighters[id],
			cell,
			position: sectTrainingYardCellCentre(cell, SECT_TRAINING_YARD_BOARD)
		});
		const hero = placed('hero', { x: 0, z: 0 });
		const mei = placed('mei', { x: 3, z: 4 });
		const palm = placed('practice_palm_2', { x: 6, z: 7 });
		const battle = {
			...base,
			activeId: 'hero',
			activeName: 'You',
			order: ['hero', 'mei', 'practice_palm_2'],
			actedIds: [],
			nextRound: [],
			forecast: null,
			// The cursor rides with the relocated active fighter, as the live HUD shows Start on
			// the acting fighter's own cell; the stale fixture tag would sit under Mei's head.
			cellTag: {
				...base.cellTag,
				cell: { x: 0, z: 0 },
				world: sectTrainingYardCellCentre({ x: 0, z: 0 }, SECT_TRAINING_YARD_BOARD),
				terrain: 'ground' as const
			},
			fighters: { hero, mei, practice_palm_2: palm }
		};
		const frame = frameFor(battle, 1600, 900);
		const host = createHudHost(1600, 900);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			for (const id of ['hero', 'mei', 'practice_palm_2']) {
				const card = host.querySelector<HTMLElement>(`[data-testid="battle-plate-card-${id}"]`)!;
				const box = card.getBoundingClientRect();
				const screen = headScreen(battle, frame, id);
				expect(screen.inView).toBe(true);
				expect(Math.abs(box.left + box.width / 2 - screen.x)).toBeLessThan(1);
				expect(Math.abs(box.bottom - screen.y)).toBeLessThan(1);
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps the supported 752x528 grip formation free of plate overlaps', async () => {
		const battle = createSquadBattleHud({
			hero: { x: 2, z: 4 },
			lu: { x: 1, z: 2 },
			mei: { x: 1, z: 3 },
			shi: { x: 1, z: 4 },
			lan: { x: 2, z: 2 }
		});
		const viewport = { width: 752, height: 528 };
		const layout = battleLayout(viewport);
		expect(layout.supported).toBe(true);
		const frame = frameFor(battle, viewport.width, viewport.height);
		const host = createHudHost(viewport.width, viewport.height);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const cards = [...host.querySelectorAll<HTMLElement>('[data-testid^="battle-plate-card-"]')];
			expect(cards).toHaveLength(10);
			for (let index = 0; index < cards.length; index += 1) {
				const box = cards[index].getBoundingClientRect();
				expect(box.left).toBeGreaterThanOrEqual(layout.clear.left - 0.5);
				expect(box.right).toBeLessThanOrEqual(layout.clear.right + 0.5);
				expect(box.top).toBeGreaterThanOrEqual(layout.clear.top - 0.5);
				expect(box.bottom).toBeLessThanOrEqual(layout.clear.bottom + 0.5);
				for (let other = index + 1; other < cards.length; other += 1) {
					expect(
						overlaps(box, cards[other].getBoundingClientRect()),
						`${cards[index].dataset.fighterId} overlaps ${cards[other].dataset.fighterId}`
					).toBe(false);
				}
			}
			for (const card of cards) {
				const id = card.dataset.fighterId!;
				const box = card.getBoundingClientRect();
				const screen = headScreen(battle, frame, id);
				const displaced =
					Math.abs(box.left + box.width / 2 - screen.x) > 1 || Math.abs(box.bottom - screen.y) > 1;
				expect(
					host.querySelector(`[data-testid="battle-plate-link-${id}"]`) !== null,
					`${id} link`
				).toBe(displaced);
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps the grove opening cell tag off every fighter nameplate at 1180x720', async () => {
		// The actual grove opening: the bandits fixture on its authored starting cells, the cursor
		// on the active fighter's cell, framed by the grove board's own combat pose — the capture
		// viewport where the Start tag painted over Blade 1's name.
		const battle = createBanditBattleHud();
		const viewport = { width: 1180, height: 720 };
		const grove = boardFrame(ENCOUNTERS.bandits_at_the_gate.board);
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			viewport,
			battle: {
				centre: grove.centre,
				active: battle.fighters[battle.activeId].position,
				width: grove.width,
				depth: grove.depth,
				insets: getBattleInsets(viewport, 'combat')
			}
		});
		const frame = { pose, viewport };
		const host = createHudHost(viewport.width, viewport.height);
		const view = render(BattleWorldAnchors, { target: host, props: { battle, frame } });
		try {
			const tag = host.querySelector<HTMLElement>('[data-testid="battle-cell-tag"]');
			expect(tag).not.toBeNull();
			const tagBox = tag!.getBoundingClientRect();
			const cards = [...host.querySelectorAll<HTMLElement>('[data-testid^="battle-plate-card-"]')];
			expect(cards.length).toBeGreaterThan(1);
			for (const card of cards) {
				expect(
					overlaps(tagBox, card.getBoundingClientRect()),
					`cell tag overlaps ${card.dataset.fighterId}'s nameplate`
				).toBe(false);
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
