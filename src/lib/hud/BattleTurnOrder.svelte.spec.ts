import { page, userEvent } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createInputController } from '$lib/game/input/createInputController';
import { battleLayout } from './layout';
import { createBattleHud, createHudHost, createSquadBattleHud } from './battleFixture';
import BattleTurnOrder from './BattleTurnOrder.svelte';
import './hud.css';

describe('BattleTurnOrder', () => {
	it('shows the round, active turn, side rings, acted dimming and next-round preview', async () => {
		const battle = createBattleHud();
		battle.round = 2;
		battle.activeId = 'lu';
		battle.activeName = 'Senior Brother Lu';
		battle.actedIds = ['hero'];
		battle.nextRound = ['lu', 'hero'];

		const host = createHudHost(1180, 720);
		const view = render(BattleTurnOrder, { target: host, props: { battle } });
		try {
			expect(host.querySelector('[data-testid="battle-round"]')?.textContent).toBe('Round 2');
			expect(host.querySelector('[data-testid="battle-turn"]')?.textContent).toBe(
				'Senior Brother Lu'
			);
			const current = host.querySelector<HTMLElement>('.initiative:not(.next)')!;
			const units = current.querySelectorAll<HTMLElement>('[data-fighter-id]');
			expect(units).toHaveLength(2);
			const [hero, lu] = units;
			expect(hero.dataset.side).toBe('squad');
			expect(lu.dataset.side).toBe('enemy');
			expect(hero.dataset.acted).toBe('true');
			expect(hero.classList.contains('acted')).toBe(true);
			expect(lu.dataset.active).toBe('true');
			expect(lu.getAttribute('aria-current')).toBe('true');
			expect(lu.classList.contains('active')).toBe(true);
			expect(getComputedStyle(lu.querySelector('.token-art')!).boxShadow).toContain(
				'rgb(233, 196, 106)'
			);
			const next = host.querySelector('[data-testid="battle-next-round"]')!;
			const nextUnits = next.querySelectorAll<HTMLElement>('[data-fighter-id]');
			expect(nextUnits).toHaveLength(2);
			for (const unit of nextUnits) {
				expect(unit.dataset.active).toBe('false');
				expect(unit.dataset.acted).toBe('false');
				expect(unit.hasAttribute('aria-current')).toBe(false);
				expect(unit.classList.contains('active')).toBe(false);
				expect(unit.classList.contains('acted')).toBe(false);
				const name = unit.querySelector<HTMLElement>('.unit-name')!;
				expect(name.textContent?.trim()).not.toBe('');
				expect(getComputedStyle(name).display).not.toBe('none');
				expect(getComputedStyle(name).position).toBe('absolute');
			}

			await view.rerender({
				battle: { ...battle, activeId: 'hero', activeName: 'You', actedIds: [] }
			});
			const nextHero = current.querySelector<HTMLElement>('[data-fighter-id="hero"]')!;
			expect(nextHero.dataset.active).toBe('true');
			expect(nextHero.classList.contains('acted')).toBe(false);
			expect(lu.classList.contains('active')).toBe(false);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		[960, 640],
		[1180, 720],
		[1600, 900]
	])('stays inside the top band at %i x %i', async (width, height) => {
		const host = createHudHost(width, height);
		const view = render(BattleTurnOrder, {
			target: host,
			props: { battle: createBattleHud() }
		});
		try {
			const strip = host.querySelector<HTMLElement>('[data-testid="battle-turn-order"]')!;
			const rect = strip.getBoundingClientRect();
			const { insets } = battleLayout({ width, height });
			expect(rect.top).toBeGreaterThanOrEqual(0);
			expect(rect.left).toBeGreaterThanOrEqual(0);
			expect(rect.right).toBeLessThanOrEqual(width);
			expect(rect.bottom).toBeLessThanOrEqual(insets.top);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('draws squad companions and practice enemies from the battle portrait sheet', async () => {
		const battle = createSquadBattleHud();
		const host = createHudHost(1180, 720);
		const view = render(BattleTurnOrder, { target: host, props: { battle } });
		try {
			const current = host.querySelector<HTMLElement>('.initiative:not(.next)')!;
			for (const id of ['mei', 'practice_senior']) {
				const portrait = current.querySelector<HTMLElement>(
					`[data-fighter-id="${id}"] .token-art .portrait`
				)!;
				expect(portrait, id).not.toBeNull();
				expect(portrait.dataset.atlas, id).toBe('battle');
				expect(getComputedStyle(portrait).backgroundImage, id).toContain(
					'ink-portraits-battle.png'
				);
			}
			// The hero and Lu stay on the village sheet.
			const hero = current.querySelector<HTMLElement>(
				'[data-fighter-id="hero"] .token-art .portrait'
			)!;
			expect(hero.dataset.atlas).toBe('village');
			expect(getComputedStyle(hero).backgroundImage).toContain('ink-portraits.png');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('falls back to a plain figure on the side colour for an unknown fighter', async () => {
		const battle = { ...createBattleHud(), order: ['hero', 'stray_blade'], nextRound: [] };
		const host = createHudHost(1180, 720);
		const view = render(BattleTurnOrder, { target: host, props: { battle } });
		try {
			const unit = host.querySelector<HTMLElement>('[data-fighter-id="stray_blade"]')!;
			expect(unit.dataset.side).toBeUndefined();
			expect(unit.dataset.active).toBe('false');
			expect(unit.querySelector('.token-art .portrait')).toBeNull();
			expect(unit.querySelector('.token-art .fallback [data-icon="figure"]')).not.toBeNull();
			expect(unit.querySelector('.unit-name')?.textContent?.trim()).toBe('stray_blade');

			const base = createBattleHud();
			const ally = { ...base.fighters.hero, id: 'sworn_friend', side: 'squad' as const };
			await view.rerender({
				battle: {
					...base,
					order: ['hero', 'sworn_friend'],
					nextRound: [],
					fighters: { ...base.fighters, sworn_friend: ally }
				}
			});
			const allyUnit = host.querySelector<HTMLElement>('[data-fighter-id="sworn_friend"]')!;
			expect(allyUnit.dataset.side).toBe('squad');
			expect(allyUnit.querySelector('.token-art .fallback [data-icon="figure"]')).not.toBeNull();
			expect(host.querySelector('[data-testid="battle-next-round"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('updates the round when the next round starts', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleTurnOrder, { target: host, props: { battle: createBattleHud() } });
		try {
			expect(host.querySelector('[data-testid="battle-round"]')?.textContent).toBe('Round 1');
			await view.rerender({ battle: { ...createBattleHud(), round: 2, order: ['lu', 'hero'] } });
			expect(host.querySelector('[data-testid="battle-round"]')?.textContent).toBe('Round 2');
			await view.rerender({
				battle: { ...createBattleHud(), round: undefined as unknown as number }
			});
			expect(host.querySelector('[data-testid="battle-round"]')?.textContent).toContain('Round');
			expect(host.querySelector('[data-testid="battle-round"]')?.textContent).not.toContain(
				'undefined'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('uses a compact ten-fighter lane with a capped wide preview and none on compact', async () => {
		const battle = createSquadBattleHud();
		expect(battle.order).toHaveLength(10);
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1600, 900);

		const wideHost = createHudHost(1600, 900);
		const wide = render(BattleTurnOrder, { target: wideHost, props: { battle } });
		try {
			const strip = wideHost.querySelector<HTMLElement>('[data-testid="battle-turn-order"]')!;
			expect(strip.dataset.squad).toBe('true');
			expect(strip.querySelectorAll('.initiative.current [data-fighter-id]')).toHaveLength(10);
			const next = wideHost.querySelector<HTMLElement>('[data-testid="battle-next-round"]')!;
			expect(next.querySelectorAll('[data-fighter-id]')).toHaveLength(3);
			expect(getComputedStyle(next).display).not.toBe('none');
			for (const unit of strip.querySelectorAll<HTMLElement>(
				'.initiative.current [data-fighter-id]'
			)) {
				expect(
					unit.querySelector<HTMLElement>('.token-art')!.getBoundingClientRect().width
				).toBeLessThanOrEqual(36);
			}
		} finally {
			await wide.unmount();
			wideHost.remove();
		}

		await page.viewport(1180, 720);
		const compactHost = createHudHost(1180, 720);
		const compact = render(BattleTurnOrder, { target: compactHost, props: { battle } });
		try {
			const next = compactHost.querySelector<HTMLElement>('[data-testid="battle-next-round"]')!;
			expect(getComputedStyle(next).display).toBe('none');
			expect(getComputedStyle(compactHost.querySelector('.turn-order .divider')!).display).toBe(
				'none'
			);
		} finally {
			await compact.unmount();
			compactHost.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('keeps the squad initiative list semantic inside its scroll region', async () => {
		const host = createHudHost(960, 640);
		const view = render(BattleTurnOrder, {
			target: host,
			props: { battle: createSquadBattleHud() }
		});
		try {
			const region = host.querySelector<HTMLElement>('[role="region"][aria-label="This round"]');
			const list = host.querySelector<HTMLElement>('.initiative.current');
			expect(region).not.toBeNull();
			expect(list).not.toBeNull();
			expect(list!.getAttribute('role')).toBeNull();
			expect(list!.parentElement).toBe(region);
			expect(list!.querySelectorAll('li[data-fighter-id]')).toHaveLength(10);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('is a pointer-interactive, keyboard-focusable scroll region at the supported floor', async () => {
		const host = createHudHost(960, 640);
		const view = render(BattleTurnOrder, {
			target: host,
			props: { battle: createSquadBattleHud() }
		});
		try {
			const lane = host.querySelector<HTMLElement>('.initiative-scroll')!;
			expect(lane.getAttribute('role')).toBe('region');
			expect(lane.getAttribute('aria-label')).toBe('This round');
			expect(lane.tabIndex).toBe(0);
			// The battle root disables pointer events; the clipped lane must still own them.
			expect(getComputedStyle(lane).pointerEvents).toBe('auto');
			lane.focus();
			expect(document.activeElement).toBe(lane);
			// Solo keeps its existing focus order: no extra tab stop on the two-fighter strip.
			await view.rerender({ battle: createBattleHud() });
			const solo = host.querySelector<HTMLElement>('.initiative-scroll')!;
			expect(solo.hasAttribute('role')).toBe(false);
			expect(solo.hasAttribute('tabindex')).toBe(false);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('scrolls by keyboard and keeps a manual scroll across snapshots of the same actor', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(960, 640);
		const squad = createSquadBattleHud();
		const lastId = squad.order.at(-1)!;
		const withActive = (id: string) => ({
			...squad,
			activeId: id,
			activeName: squad.fighters[id].name
		});
		// A narrow host forces the overflow a clipped inactive token needs to be inspected.
		const host = createHudHost(600, 640);
		const scene = document.createElement('div');
		scene.tabIndex = 0;
		host.append(scene);
		const input = createInputController(scene);
		input.setBattleActive(true);
		const view = render(BattleTurnOrder, {
			target: host,
			props: { battle: withActive(lastId) }
		});
		try {
			const settle = () => new Promise((resolve) => requestAnimationFrame(resolve));
			const lane = host.querySelector<HTMLElement>('.initiative-scroll')!;
			await settle();
			expect(lane.scrollLeft).toBeGreaterThan(0);

			// Inspecting an earlier token must survive the next snapshot of the same actor.
			lane.scrollLeft = 0;
			await view.rerender({ battle: withActive(lastId) });
			await settle();
			expect(lane.scrollLeft).toBe(0);

			// The input controller leaves the focused overflow region to native arrow scrolling
			// instead of consuming the key as a board cursor step.
			lane.focus();
			await userEvent.keyboard('{ArrowRight}');
			const scrolled = () =>
				new Promise<number>((resolve) => {
					let frames = 0;
					const tick = () => {
						frames += 1;
						if (frames > 20 || lane.scrollLeft > 0) resolve(lane.scrollLeft);
						else requestAnimationFrame(tick);
					};
					requestAnimationFrame(tick);
				});
			expect(await scrolled()).toBeGreaterThan(0);
			expect(input.getSnapshot().battleIntents).toEqual([]);
		} finally {
			input.dispose();
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('keeps the active token scrolled into view from last to first and back', async () => {
		const squad = createSquadBattleHud();
		const lastId = squad.order.at(-1)!;
		const firstId = squad.order[0];
		const withActive = (id: string) => ({
			...squad,
			activeId: id,
			activeName: squad.fighters[id].name
		});
		const host = createHudHost(600, 640);
		const view = render(BattleTurnOrder, { target: host, props: { battle: withActive(lastId) } });
		try {
			const settle = () => new Promise((resolve) => requestAnimationFrame(resolve));
			const visible = () => {
				const list = host.querySelector<HTMLElement>('.initiative-scroll')!;
				const active = list.querySelector<HTMLElement>('[data-active="true"]')!;
				const activeRect = active.getBoundingClientRect();
				const listRect = list.getBoundingClientRect();
				return {
					list,
					inside: activeRect.left >= listRect.left - 1 && activeRect.right <= listRect.right + 1
				};
			};

			await settle();
			let state = visible();
			expect(getComputedStyle(state.list).overflowX).toBe('auto');
			expect(state.list.scrollWidth).toBeGreaterThan(state.list.clientWidth);
			expect(state.inside).toBe(true);
			expect(state.list.scrollLeft).toBeGreaterThan(0);

			// Advancing back to the first token must not leave it clipped by the previous scroll.
			await view.rerender({ battle: withActive(firstId) });
			await settle();
			state = visible();
			expect(state.inside).toBe(true);
			expect(state.list.scrollLeft).toBe(0);

			await view.rerender({ battle: withActive(lastId) });
			await settle();
			state = visible();
			expect(state.inside).toBe(true);
			expect(state.list.scrollLeft).toBeGreaterThan(0);
			expect(
				host
					.querySelector<HTMLElement>('[data-testid="battle-turn-order"]')!
					.getBoundingClientRect().right
			).toBeLessThanOrEqual(600);
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
