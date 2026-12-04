import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { battleLayout } from './layout';
import { createBattleHud, createHudHost } from './battleFixture';
import BattleFighterPanel from './BattleFighterPanel.svelte';
import './hud.css';

describe('BattleFighterPanel', () => {
	it('shows the active hero resources, stats, arts and portrait', async () => {
		const battle = createBattleHud();
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, { target: host, props: { battle } });
		try {
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			expect(panel.dataset.fighter).toBe('hero');
			expect(panel.dataset.side).toBe('squad');
			expect(host.querySelector('[data-testid="battle-active-health"]')?.textContent).toBe(
				'110/110'
			);
			expect(host.querySelector('[data-testid="battle-active-qi"]')?.textContent).toBe('100/100');
			expect(panel.textContent).toContain('Initiate');
			expect(panel.textContent).toContain('Sect Sword Form');
			expect(panel.textContent).toContain('Sect Breathing Method');
			expect(panel.textContent).toContain('Power');
			expect(panel.textContent).toContain('Agility');
			expect(panel.textContent).toContain('Range');
			expect(
				host.querySelector('[data-testid="battle-portrait"]')?.getAttribute('data-portrait-index')
			).toBe('0');
			expect(panel.querySelector('.health-fill')).not.toBeNull();
			expect(panel.querySelector('.qi-fill')).not.toBeNull();
			for (const selector of ['.name', '.value']) {
				expect(getComputedStyle(panel.querySelector(selector)!).color).toBe('rgb(27, 24, 21)');
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('follows the active fighter and falls back to a side-coloured hanzi medallion', async () => {
		const battle = createBattleHud();
		battle.activeId = 'lu';
		battle.activeName = 'Senior Brother Lu';
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, { target: host, props: { battle } });
		try {
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			expect(panel.dataset.fighter).toBe('lu');
			expect(panel.dataset.side).toBe('enemy');
			expect(host.querySelector('[data-testid="battle-active-health"]')?.textContent).toBe(
				'100/100'
			);
			expect(
				host.querySelector('[data-testid="battle-portrait"]')?.getAttribute('data-portrait-index')
			).toBe('2');

			const guest = {
				...battle.fighters.lu,
				id: 'visiting_adept',
				name: 'Visiting Adept',
				shortName: 'Visitor',
				side: 'enemy' as const
			};
			await view.rerender({
				battle: {
					...battle,
					activeId: 'visiting_adept',
					activeName: 'Visiting Adept',
					fighters: { ...battle.fighters, visiting_adept: guest }
				}
			});
			const portrait = host.querySelector<HTMLElement>('[data-testid="battle-portrait"]')!;
			expect(portrait.getAttribute('data-portrait-index')).toBe('');
			expect(portrait.textContent?.trim()).toBe('敌');
			expect(portrait.querySelector('.fallback')).not.toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		[960, 640],
		[1180, 720],
		[1600, 900]
	])('fits its lower-left band without clipping at %i x %i', async (width, height) => {
		const host = createHudHost(width, height);
		const view = render(BattleFighterPanel, {
			target: host,
			props: { battle: createBattleHud() }
		});
		try {
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			const rect = panel.getBoundingClientRect();
			const layout = battleLayout({ width, height });
			expect(rect.left).toBe(layout.panels.inset);
			expect(rect.bottom).toBe(height - layout.panels.inset);
			expect(rect.width).toBe(layout.panels.fighter.width);
			expect(rect.height).toBe(layout.panels.fighter.height);
			expect(panel.scrollHeight).toBeLessThanOrEqual(panel.clientHeight + 1);
			expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
			for (const value of panel.querySelectorAll<HTMLElement>('.value')) {
				expect(value.getBoundingClientRect().right).toBeLessThanOrEqual(rect.right + 0.5);
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
