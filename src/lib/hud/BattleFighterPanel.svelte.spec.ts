import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { battleLayout } from './layout';
import { createBattleHud, createHudHost, createSquadBattleHud } from './battleFixture';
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
			expect(panel.textContent).toContain('Active disciple');
			expect(host.querySelector('[data-testid="battle-active-health"]')?.textContent).toBe(
				'110/110'
			);
			expect(host.querySelector('[data-testid="battle-active-qi"]')?.textContent).toBe('100/100');
			expect(panel.querySelector('.resource.health .sr-only')?.textContent).toBe('Health');
			expect(panel.querySelector('.resource.qi .sr-only')?.textContent).toBe('Qi');
			expect(panel.textContent).toContain('Initiate');
			expect(panel.textContent).toContain('Sect Sword Form');
			expect(panel.textContent).toContain('Sect Breathing Method');
			expect(panel.textContent).toContain('Power');
			expect(panel.textContent).toContain('Agility');
			expect(panel.textContent).toContain('Move');
			expect(panel.querySelector('.stats')?.textContent).not.toContain('Range');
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

			const ally = { ...guest, id: 'sworn_friend', side: 'squad' as const };
			await view.rerender({
				battle: {
					...battle,
					activeId: 'sworn_friend',
					activeName: 'Sworn Friend',
					fighters: { ...battle.fighters, sworn_friend: ally }
				}
			});
			expect(portrait.textContent?.trim()).toBe('初');
			expect(portrait.textContent?.trim()).not.toBe('敌');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('draws a companion from the battle portrait sheet', async () => {
		const battle = createBattleHud();
		const mei = { ...battle.fighters.hero, id: 'mei', name: 'Junior Sister Mei', shortName: 'Mei' };
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, {
			target: host,
			props: {
				battle: {
					...battle,
					activeId: 'mei',
					activeName: 'Junior Sister Mei',
					fighters: { ...battle.fighters, mei }
				}
			}
		});
		try {
			const frame = host.querySelector<HTMLElement>('[data-testid="battle-portrait"]')!;
			expect(frame.getAttribute('data-portrait-index')).toBe('0');
			const portrait = frame.querySelector<HTMLElement>('.portrait');
			expect(portrait?.dataset.atlas).toBe('battle');
			expect(getComputedStyle(portrait!).backgroundImage).toContain('ink-portraits-battle.png');
			expect(frame.querySelector('.fallback')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders empty strings for missing display fields instead of leaking undefined', async () => {
		const battle = createBattleHud();
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, { target: host, props: { battle } });
		try {
			await view.rerender({
				battle: {
					...battle,
					fighters: {
						...battle.fighters,
						hero: {
							...battle.fighters.hero,
							facing: undefined as unknown as typeof battle.fighters.hero.facing,
							externalArtName: undefined as unknown as string,
							internalArtName: undefined as unknown as string,
							health: undefined as unknown as number,
							qi: undefined as unknown as number
						}
					}
				}
			});
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			expect(panel.textContent).not.toContain('undefined');
			expect(panel.textContent).toContain('/110');
			expect(panel.textContent).toContain('/100');
			await view.rerender({
				battle: {
					...battle,
					fighters: {
						...battle.fighters,
						hero: {
							...battle.fighters.hero,
							health: undefined as unknown as number,
							maxHealth: undefined as unknown as number,
							qi: undefined as unknown as number,
							maxQi: undefined as unknown as number
						}
					}
				}
			});
			expect(panel.textContent).not.toContain('undefined');
			expect(panel.textContent).toContain('/');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps health and qi rows legible at the narrow supported size', async () => {
		const host = createHudHost(960, 640);
		const view = render(BattleFighterPanel, {
			target: host,
			props: { battle: createBattleHud() }
		});
		try {
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			const health = panel.querySelector<HTMLElement>('.resource.health')!;
			const qi = panel.querySelector<HTMLElement>('.resource.qi')!;
			for (const selector of ['.resource-label', '.brush-bar', '.value']) {
				const first = health.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
				const second = qi.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
				expect(first.bottom).toBeLessThanOrEqual(second.top + 0.5);
			}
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

	it('falls back to the hero when no fighter is active', async () => {
		const battle = { ...createBattleHud(), activeId: '' };
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, { target: host, props: { battle } });
		try {
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			expect(panel.dataset.fighter).toBe('hero');
			expect(host.querySelector('[data-testid="battle-active-health"]')?.textContent).toBe(
				'110/110'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('falls back to the hero when the active fighter is unknown', async () => {
		const battle = { ...createBattleHud(), activeId: 'ghost', activeName: 'Complete' };
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, { target: host, props: { battle } });
		try {
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			expect(panel.dataset.fighter).toBe('hero');
			expect(panel.dataset.side).toBe('squad');
			expect(host.querySelector('[data-testid="battle-active-health"]')?.textContent).toBe(
				'110/110'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('announces guarding and clamps empty bars at zero maximum', async () => {
		const battle = createBattleHud();
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, {
			target: host,
			props: {
				battle: {
					...battle,
					activeId: 'lu',
					activeName: 'Senior Brother Lu',
					fighters: {
						...battle.fighters,
						lu: { ...battle.fighters.lu, guarding: true, maxHealth: 0, maxQi: 0, health: 0, qi: 0 }
					}
				}
			}
		});
		try {
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			expect(panel.textContent).toContain('Opponent');
			expect(panel.textContent).toContain('Guarding');
			expect(host.querySelector('[data-testid="battle-active-health"]')?.textContent).toBe('0/0');
			expect(host.querySelector('[data-testid="battle-active-qi"]')?.textContent).toBe('0/0');
			expect(panel.querySelector('.health-fill')).not.toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('updates resources, arts and stats when the shown fighter changes', async () => {
		const battle = createBattleHud();
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, { target: host, props: { battle } });
		try {
			await view.rerender({
				battle: {
					...battle,
					fighters: {
						...battle.fighters,
						hero: {
							...battle.fighters.hero,
							health: 24,
							qi: 45,
							externalArtName: 'Retaliating Sword Form',
							internalArtName: 'Deep Breathing Method'
						}
					}
				}
			});
			expect(host.querySelector('[data-testid="battle-active-health"]')?.textContent).toBe(
				'24/110'
			);
			expect(host.querySelector('[data-testid="battle-active-qi"]')?.textContent).toBe('45/100');
			expect(host.textContent).toContain('Retaliating Sword Form');
			expect(host.textContent).toContain('Deep Breathing Method');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('labels every actual side and actor without hero assumptions', async () => {
		const battle = createSquadBattleHud();
		const host = createHudHost(1180, 720);
		const view = render(BattleFighterPanel, {
			target: host,
			props: {
				battle: {
					...battle,
					activeId: 'practice_palm_2',
					activeName: 'Palm 2',
					activeIsSquad: false
				}
			}
		});
		try {
			const panel = host.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!;
			expect(panel.dataset.fighter).toBe('practice_palm_2');
			expect(panel.dataset.side).toBe('enemy');
			expect(panel.textContent).toContain('Opponent');
			expect(panel.textContent).not.toContain('Sparring senior');
			expect(panel.textContent).toContain('Palm 2');
			expect(panel.textContent).toContain('Stone Palm');
			expect(host.querySelector('[data-testid="battle-active-health"]')?.textContent).toBe('75/75');

			await view.rerender({
				battle: {
					...battle,
					activeId: 'mei',
					activeName: 'Junior Sister Mei',
					activeIsSquad: true
				}
			});
			expect(panel.dataset.fighter).toBe('mei');
			expect(panel.dataset.side).toBe('squad');
			expect(panel.textContent).toContain('Active disciple');
			expect(panel.textContent).toContain('Junior Sister Mei');
			expect(panel.textContent).toContain('Willow Darts');
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
