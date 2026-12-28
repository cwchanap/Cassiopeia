import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import {
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER
} from '$lib/game/simulation/battle';
import { createBattleSession } from '$lib/game/simulation/battleSession';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import { createInputController } from '$lib/game/input/createInputController';
import { battleLayout } from './layout';
import { createBattleHudWithForecast, createHudHost, createSquadBattleHud } from './battleFixture';
import BattleForecast from './BattleForecast.svelte';
import './hud.css';

function facingLabel(percent: number): string {
	if (percent >= 150) return 'Rear +50%';
	if (percent >= 125) return 'Side +25%';
	return 'Front';
}

describe('BattleForecast', () => {
	it('shows the engine forecast values, target HP, modifiers and counter outcome', async () => {
		const hud = createBattleHudWithForecast();
		const forecast = hud.forecast!;
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle: hud } });
		try {
			const card = host.querySelector<HTMLElement>('[data-testid="battle-forecast"]')!;
			expect(card.dataset.moveId).toBe('cloud_sweep');
			expect(card.dataset.aim).toBe(`${forecast.aim.x},${forecast.aim.z}`);
			expect(card.textContent).toContain('Cloud Sweep');
			expect(card.textContent).toContain(`${forecast.qiBefore} → ${forecast.qiAfter}`);
			expect(card.textContent).toContain(`−${forecast.qiCost} qi`);
			for (const selector of ['header strong', '.qi > span:nth-of-type(2)', '.row-head strong']) {
				expect(getComputedStyle(card.querySelector(selector)!).color).toBe('rgb(27, 24, 21)');
			}

			const hits = card.querySelectorAll<HTMLElement>('[data-testid="battle-forecast-hit"]');
			expect(hits).toHaveLength(forecast.hits.length);
			for (const [index, hit] of forecast.hits.entries()) {
				const row = hits[index];
				expect(row.dataset.targetId).toBe(hit.targetId);
				expect(row.textContent).toContain('Senior Brother Lu');
				expect(row.textContent).toContain(`−${hit.applied} HP`);
				expect(row.textContent).toContain(`${hit.healthBefore} → ${hit.healthAfter} HP`);
				if (hit.calculated !== hit.applied) {
					expect(row.textContent).toContain(`${hit.calculated} raw`);
				}
				expect(row.textContent).toContain(facingLabel(hit.facingPercent));
				if (hit.guardPercent !== 100) {
					expect(row.textContent).toContain(`Guard ${hit.guardPercent}%`);
				}
			}

			const counters = card.querySelectorAll<HTMLElement>(
				'[data-testid="battle-forecast-counter"]'
			);
			expect(counters).toHaveLength(forecast.counters.length);
			for (const [index, hit] of forecast.counters.entries()) {
				const row = counters[index];
				expect(row.textContent).toContain('Counter');
				expect(row.textContent).toContain('Initiate');
				expect(row.textContent).toContain(`−${hit.applied} HP`);
				expect(row.textContent).toContain(`${hit.healthBefore} → ${hit.healthAfter} HP`);
				if (hit.defeated) expect(row.textContent).toContain('Defeated');
			}
			if (forecast.actorDefeated) {
				expect(card.textContent).toContain('The counter ends the battle');
			}
			expect(card.textContent).toContain('Enter confirm · Esc back');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders every hit row without re-deriving applied damage', async () => {
		const hud = createBattleHudWithForecast();
		const hit = hud.forecast!.hits[0];
		const combat = {
			...hud,
			forecast: {
				...hud.forecast!,
				hits: [hit, { ...hit, applied: 7, calculated: 9, healthBefore: 27, healthAfter: 20 }],
				counters: []
			}
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle: combat } });
		try {
			const rows = host.querySelectorAll<HTMLElement>('[data-testid="battle-forecast-hit"]');
			expect(rows).toHaveLength(2);
			expect(rows[0].textContent).toContain(`−${hit.applied} HP`);
			expect(rows[1].textContent).toContain('−7 HP');
			expect(rows[1].textContent).toContain('9 raw');
			expect(rows[1].textContent).toContain('27 → 20 HP');
			expect(host.querySelector('[data-testid="battle-forecast-counter"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows the qi a hit drains, and says nothing when a hit drains none', async () => {
		const hud = createBattleHudWithForecast();
		const hit = { ...hud.forecast!.hits[0], healthAfter: 40, defeated: false };
		const combat = {
			...hud,
			forecast: {
				...hud.forecast!,
				hits: [
					{ ...hit, qiBefore: 55, qiAfter: 35 },
					{ ...hit, qiBefore: 8, qiAfter: 0 },
					{ ...hit, qiBefore: 55, qiAfter: 55 },
					{ ...hit, qiBefore: 55, qiAfter: 35, healthAfter: 0, defeated: true }
				]
			}
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle: combat } });
		try {
			const drains = [
				...host.querySelectorAll<HTMLElement>('[data-testid="battle-forecast-hit"]')
			].map((row) => row.querySelector('.drain')?.textContent);
			// A defeated target's qi no longer matters, so its row stays about the defeat.
			expect(drains).toEqual(['Qi 55 → 35', 'Qi 8 → 0', undefined, undefined]);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows no card for an empty, invalid, canceled or busy aim', async () => {
		const base = createHudHost(1180, 720);
		const hud = toHudSnapshot(
			(() => {
				const state = createInitialGameState();
				state.mode = {
					kind: 'battle',
					session: createBattleSession(
						createBattle(
							createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items)
						).state,
						'first_day_spar'
					)
				};
				return state;
			})()
		).battle!;
		const view = render(BattleForecast, { target: base, props: { battle: hud } });
		try {
			expect(base.querySelector('[data-testid="battle-forecast"]')).toBeNull();
			for (const override of [
				{ selection: { ...hud.selection, mode: 'aim' as const }, forecast: null },
				{ phase: 'busy' as const, forecast: null },
				{ selection: { ...hud.selection, mode: 'idle' as const }, forecast: null }
			]) {
				await view.rerender({ battle: { ...hud, ...override } });
				expect(base.querySelector('[data-testid="battle-forecast"]')).toBeNull();
			}
		} finally {
			await view.unmount();
			base.remove();
		}
	});

	it.each([
		[960, 640],
		[1180, 720],
		[1600, 900]
	])('fits the reserved right lane at %i x %i', async (width, height) => {
		const hud = createBattleHudWithForecast();
		const host = createHudHost(width, height);
		const view = render(BattleForecast, { target: host, props: { battle: hud } });
		try {
			const card = host.querySelector<HTMLElement>('[data-testid="battle-forecast"]')!;
			const rect = card.getBoundingClientRect();
			const layout = battleLayout({ width, height });
			const actionsTop = height - layout.panels.inset - layout.panels.actions.height;
			expect(Math.round(rect.right)).toBe(width - layout.panels.inset);
			expect(Math.round(rect.width)).toBe(layout.panels.forecast.width);
			expect(Math.round(rect.bottom)).toBe(actionsTop - 8);
			expect(rect.top).toBeGreaterThanOrEqual(layout.insets.top);
			expect(card.scrollHeight).toBeLessThanOrEqual(card.clientHeight + 1);
			expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps overflowed rows reachable by pointer and keyboard scrolling', async () => {
		const hud = createBattleHudWithForecast();
		const hit = hud.forecast!.hits[0];
		const battle = {
			...hud,
			forecast: {
				...hud.forecast!,
				hits: Array.from({ length: 8 }, (_, index) => ({ ...hit, targetId: `target_${index}` })),
				counters: []
			}
		};
		const host = createHudHost(960, 640);
		const view = render(BattleForecast, { target: host, props: { battle } });
		try {
			const card = host.querySelector<HTMLElement>('[data-testid="battle-forecast"]')!;
			expect(card.scrollHeight).toBeGreaterThan(card.clientHeight);
			expect(getComputedStyle(card).pointerEvents).toBe('auto');
			expect(card.tabIndex).toBe(0);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('leaves scrolling keys with the focused card when the input controller is mounted', async () => {
		const host = createHudHost(960, 640);
		const scene = document.createElement('div');
		document.body.append(scene);
		const input = createInputController(scene);
		input.setBattleActive(true);
		const hud = createBattleHudWithForecast();
		const hit = hud.forecast!.hits[0];
		const battle = {
			...hud,
			forecast: {
				...hud.forecast!,
				hits: Array.from({ length: 8 }, (_, index) => ({ ...hit, targetId: `target_${index}` })),
				counters: []
			}
		};
		const view = render(BattleForecast, {
			target: host,
			props: { battle }
		});
		try {
			const card = host.querySelector<HTMLElement>('[data-testid="battle-forecast"]')!;
			expect(card.scrollHeight).toBeGreaterThan(card.clientHeight);
			card.focus();
			expect(document.activeElement).toBe(card);
			for (const key of ['ArrowUp', 'ArrowDown', ' ']) {
				input.clear();
				const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
				card.dispatchEvent(event);
				expect(event.defaultPrevented, key).toBe(false);
				expect(input.getSnapshot().battleIntents, key).toEqual([]);
			}
		} finally {
			input.dispose();
			scene.remove();
			await view.unmount();
			host.remove();
		}
	});

	it('announces a finishing blow that ends the battle', async () => {
		const hud = createBattleHudWithForecast();
		const battle = {
			...hud,
			forecast: { ...hud.forecast!, outcome: 'victory' as const, actorDefeated: false }
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle } });
		try {
			const outcome = host.querySelector('[data-testid="battle-forecast-outcome"]');
			expect(outcome?.textContent).toContain('This attack ends the battle');
			await view.rerender({
				battle: { ...battle, forecast: { ...battle.forecast!, actorDefeated: true } }
			});
			expect(host.querySelector('[data-testid="battle-forecast-outcome"]')?.textContent).toContain(
				'The counter ends the battle'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('labels rear, side and front hits with the engine facing bonus', async () => {
		const hud = createBattleHudWithForecast();
		const hit = hud.forecast!.hits[0];
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, {
			target: host,
			props: {
				battle: { ...hud, forecast: { ...hud.forecast!, hits: [{ ...hit, facingPercent: 150 }] } }
			}
		});
		try {
			expect(host.textContent).toContain('Rear +50%');
			await view.rerender({
				battle: { ...hud, forecast: { ...hud.forecast!, hits: [{ ...hit, facingPercent: 100 }] } }
			});
			expect(host.textContent).toContain('Front');
			expect(host.textContent).not.toContain('Side');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('falls back to raw ids for unknown moves and targets', async () => {
		const hud = createBattleHudWithForecast();
		const hit = hud.forecast!.hits[0];
		const battle = {
			...hud,
			forecast: {
				...hud.forecast!,
				moveId: 'falling_willow' as const,
				hits: [{ ...hit, targetId: 'stray_blade' }]
			}
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle } });
		try {
			expect(host.querySelector('[data-testid="battle-forecast"]')?.textContent).toContain(
				'falling_willow'
			);
			expect(host.querySelector('[data-testid="battle-forecast-hit"]')?.textContent).toContain(
				'stray_blade'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('names the mastery bonus and the drained qi that comes back', async () => {
		const hud = createBattleHudWithForecast();
		const hit = { ...hud.forecast!.hits[0], healthAfter: 40, defeated: false };
		const battle = {
			...hud,
			forecast: {
				...hud.forecast!,
				hits: [
					{ ...hit, masteryPercent: 110, qiReturned: 10 },
					{ ...hit, masteryPercent: 110, qiReturned: 4 }
				]
			}
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle: hud } });
		try {
			const card = host.querySelector<HTMLElement>('[data-testid="battle-forecast"]')!;
			expect(card.textContent).not.toContain('Mastery');
			expect(card.querySelector('.qi-returned')).toBeNull();

			await view.rerender({ battle });
			expect(card.querySelector('.mods')?.textContent).toContain('Mastery +10%');
			expect(card.querySelector('.qi-returned')?.textContent).toBe('+14 qi back');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('lists cover, passive and lethal details from the engine rows', async () => {
		const hud = createBattleHudWithForecast();
		const hit = hud.forecast!.hits[0];
		const counter = hud.forecast!.counters[0];
		const battle = {
			...hud,
			forecast: {
				...hud.forecast!,
				hits: [
					{
						...hit,
						coverPercent: 50,
						passivePercent: 50
					}
				],
				counters: counter
					? [{ ...counter, defeated: true, healthAfter: 0 }]
					: hud.forecast!.counters
			}
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle } });
		try {
			const row = host.querySelector<HTMLElement>('[data-testid="battle-forecast-hit"]')!;
			expect(row.textContent).toContain('Cover 50%');
			expect(row.textContent).toContain('Passive 50%');
			const counterRow = host.querySelector<HTMLElement>(
				'[data-testid="battle-forecast-counter"]'
			)!;
			expect(counterRow.textContent).toContain('Defeated');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('refreshes qi and damage figures when the forecast updates', async () => {
		const hud = createBattleHudWithForecast();
		const forecast = hud.forecast!;
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle: hud } });
		try {
			await view.rerender({
				battle: {
					...hud,
					forecast: {
						...forecast,
						qiBefore: 80,
						qiAfter: 35,
						hits: [{ ...forecast.hits[0], applied: 30, healthBefore: 100, healthAfter: 70 }]
					}
				}
			});
			const card = host.querySelector<HTMLElement>('[data-testid="battle-forecast"]')!;
			expect(card.textContent).toContain('80 → 35');
			expect(card.textContent).toContain('−30 HP');
			expect(card.textContent).toContain('100 → 70 HP');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders empty values for missing forecast numbers instead of leaking undefined', async () => {
		const hud = createBattleHudWithForecast();
		const hit = hud.forecast!.hits[0];
		const battle = {
			...hud,
			forecast: {
				...hud.forecast!,
				qiBefore: undefined as unknown as number,
				qiAfter: undefined as unknown as number,
				qiCost: undefined as unknown as number,
				hits: [
					{
						...hit,
						applied: 7,
						calculated: undefined as unknown as number,
						healthBefore: undefined as unknown as number,
						healthAfter: undefined as unknown as number
					}
				],
				counters: [
					{
						...hit,
						targetId: 'hero',
						applied: undefined as unknown as number,
						healthBefore: undefined as unknown as number,
						healthAfter: undefined as unknown as number
					}
				]
			}
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle } });
		try {
			const card = host.querySelector<HTMLElement>('[data-testid="battle-forecast"]')!;
			expect(card.textContent).not.toContain('undefined');
			expect(card.textContent).toContain('→');
			expect(card.textContent).toContain('− HP');
			expect(card.textContent).toContain('− HP');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('distinguishes a nonterminal companion counter defeat from terminal outcomes', async () => {
		const base = createBattleHudWithForecast();
		const squad = createSquadBattleHud();
		const battle = {
			...squad,
			forecast: {
				...base.forecast!,
				actorId: 'mei',
				actorDefeated: true,
				outcome: 'ongoing' as const
			}
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleForecast, { target: host, props: { battle } });
		try {
			const outcomeText = () =>
				host.querySelector<HTMLElement>('[data-testid="battle-forecast-outcome"]')?.textContent ??
				'';
			expect(outcomeText()).toContain('Mei falls to the counter · the battle continues');

			await view.rerender({
				battle: {
					...battle,
					forecast: { ...battle.forecast, actorId: 'hero', outcome: 'defeat' }
				}
			});
			expect(outcomeText()).toContain('The counter ends the battle');

			await view.rerender({
				battle: {
					...battle,
					forecast: { ...battle.forecast, actorDefeated: false, outcome: 'victory' }
				}
			});
			expect(outcomeText()).toContain('This attack ends the battle');

			await view.rerender({
				battle: {
					...battle,
					forecast: { ...battle.forecast, actorDefeated: false, outcome: 'ongoing' }
				}
			});
			expect(host.querySelector('[data-testid="battle-forecast-outcome"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
