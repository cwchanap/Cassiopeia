import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { battleLayout } from './layout';
import { createBattleHud, createHudHost } from './battleFixture';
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

	it('falls back to a side-coloured hanzi medallion for an unknown fighter', async () => {
		const battle = { ...createBattleHud(), order: ['hero', 'stray_blade'], nextRound: [] };
		const host = createHudHost(1180, 720);
		const view = render(BattleTurnOrder, { target: host, props: { battle } });
		try {
			const unit = host.querySelector<HTMLElement>('[data-fighter-id="stray_blade"]')!;
			expect(unit.dataset.side).toBeUndefined();
			expect(unit.dataset.active).toBe('false');
			expect(unit.querySelector('.token-art .portrait')).toBeNull();
			expect(unit.querySelector('.token-art .fallback')?.textContent?.trim()).toBe('敌');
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
			expect(allyUnit.querySelector('.token-art .fallback')?.textContent?.trim()).toBe('初');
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
});
