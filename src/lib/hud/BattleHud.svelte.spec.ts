import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { HudBattle, HudBattleFighter } from '$lib/game/simulation/types';
import { createInputController } from '$lib/game/input/createInputController';
import { createBattle, createSparSetup, forecastMove } from '$lib/game/simulation/battle';
import { createBattleSession, stepBattleSession } from '$lib/game/simulation/battleSession';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialGameState, stepGame, toHudSnapshot } from '$lib/game/simulation/state';
import { computeWuxiaCameraPose, projectWorldToScreen } from '$lib/game/render/camera';
import { battleLayout, getBattleInsets } from './layout';
import BattleHud from './BattleHud.svelte';
import './hud.css';

const fighter: HudBattleFighter = {
	id: 'hero',
	side: 'squad',
	name: 'Initiate',
	shortName: 'You',
	pose: 'idle',
	cell: { x: 3, z: 3 },
	position: { x: 0, z: 0 },
	health: 90,
	maxHealth: 110,
	qi: 4,
	maxQi: 10,
	facing: 'N',
	guarding: false,
	power: 12,
	agility: 20,
	moveBudget: 4,
	externalArtId: 'sect_sword_form',
	externalArtName: 'Sect Sword Form',
	internalArtId: 'sect_breathing',
	internalArtName: 'Sect Breathing Method'
};

function battle(): HudBattle {
	return {
		round: 2,
		activeId: 'hero',
		heroId: 'hero',
		activeName: 'You',
		activeIsHero: true,
		phase: 'select',
		fighters: {
			hero: fighter,
			lu: {
				...fighter,
				id: 'lu',
				side: 'enemy',
				name: 'Senior Brother Lu',
				shortName: 'Lu',
				health: 55,
				facing: 'S'
			}
		},
		order: ['hero', 'lu'],
		actedIds: [],
		nextRound: ['hero', 'lu'],
		objective: 'Win the spar',
		remainingFoes: 1,
		step: 'act',
		prompt: 'Choose a move (J/K/L), Guard (G) or Gather (Q).',
		selection: { mode: 'idle', cursor: { x: 3, z: 3 }, moveId: null, aim: null, facing: 'N' },
		moves: [
			{
				slot: 'basic',
				moveId: 'sword_cut',
				name: 'Sword Cut',
				qiCost: 0,
				targeting: { shape: 'single', range: 1 },
				enabled: true,
				reason: null
			}
		],
		moveCost: null,
		cellTag: {
			cell: { x: 3, z: 3 },
			world: { x: 0, z: 0 },
			terrain: 'ground',
			cost: null,
			budget: 4
		},
		forecast: null,
		quickSlots: [{ slot: 1, pillId: null, label: 'Empty', count: 0, usable: false }],
		moveEnabled: true,
		guardEnabled: false,
		gatherEnabled: true,
		faceEnabled: true,
		confirmEnabled: false,
		cancelEnabled: false,
		result: null,
		error: null
	};
}

function forecastHit(applied: number, defeated = false) {
	return {
		sourceId: 'hero',
		targetId: 'lu',
		moveId: 'sword_cut' as const,
		calculated: applied + 4,
		applied,
		facingPercent: 110,
		coverPercent: 100,
		guardPercent: 100,
		passivePercent: 100,
		attackPercent: 100,
		healthBefore: 55,
		healthAfter: Math.max(0, 55 - applied),
		defeated
	};
}

describe('BattleHud', () => {
	it('shows battle status and forwards enabled controls while disabling unavailable actions', async () => {
		const onIntent = vi.fn();
		const onPause = vi.fn();
		render(BattleHud, { props: { battle: battle(), isPaused: false, onIntent, onPause } });
		await expect.element(page.getByTestId('battle-round')).toHaveTextContent('Round 2');
		await expect.element(page.getByTestId('battle-active-health')).toHaveTextContent('90/110');
		await expect.element(page.getByTestId('battle-hud')).toHaveTextContent('Phase: select');
		await expect
			.element(page.getByTestId('battle-key-hint'))
			.toHaveTextContent('W/↑N D/→E S/↓S A/←W');
		await expect.element(page.getByTestId('battle-move-basic')).toHaveTextContent('J');
		await expect.element(page.getByTestId('battle-guard')).toBeDisabled();
		await expect.element(page.getByTestId('battle-quick-slot-1')).toBeDisabled();
		await page.getByTestId('battle-move').click();
		await page.getByTestId('battle-move-basic').click();
		await page.getByTestId('battle-pause').click();
		expect(onIntent.mock.calls).toEqual([
			[{ type: 'moveMode' }],
			[{ type: 'selectMove', slot: 'basic' }]
		]);
		expect(onPause).toHaveBeenCalledOnce();
	});

	it('labels mouse and keyboard facing controls during the facing phase', async () => {
		const state = battle();
		state.phase = 'facing';
		state.selection = { ...state.selection, mode: 'facing' };
		render(BattleHud, {
			props: { battle: state, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});

		await expect
			.element(page.getByTestId('battle-key-hint'))
			.toHaveTextContent('W/↑N D/→E S/↓S A/←W · Face: click yard or keys');
	});

	it('shows result and routes retry and return for defeat', async () => {
		const onIntent = vi.fn();
		const state = battle();
		state.phase = 'result';
		state.result = { outcome: 'defeat', reward: null, questAdvanced: false, rounds: 3 };
		render(BattleHud, { props: { battle: state, isPaused: false, onIntent, onPause: () => {} } });
		await expect.element(page.getByTestId('battle-result')).toHaveTextContent('Defeat');
		await page.getByTestId('battle-retry').click();
		await page.getByTestId('battle-return').click();
		expect(onIntent.mock.calls).toEqual([[{ type: 'retry' }], [{ type: 'return' }]]);
	});

	it('shows retry and return exits after a battle error', async () => {
		const onIntent = vi.fn();
		const state = battle();
		state.error = 'Lu could not act: planner failure';
		render(BattleHud, { props: { battle: state, isPaused: false, onIntent, onPause: () => {} } });
		await expect.element(page.getByRole('alert')).toHaveTextContent('planner failure');
		await page.getByTestId('battle-retry').click();
		await page.getByTestId('battle-return').click();
		expect(onIntent.mock.calls).toEqual([[{ type: 'retry' }], [{ type: 'return' }]]);
	});

	it.each(['victory', 'defeat'] as const)(
		'shows the %s result and exit controls without scrolling at 320px',
		async (outcome) => {
			const viewport = { width: window.innerWidth, height: window.innerHeight };
			await page.viewport(320, 640);
			const host = document.createElement('div');
			host.className = 'hud-layer';
			host.style.cssText = 'position:fixed;inset:0;width:320px;height:640px';
			document.body.append(host);
			await document.fonts.ready;
			const state = createInitialGameState();
			state.mode = {
				kind: 'battle',
				session: createBattleSession(createBattle(createSparSetup(state.items)).state)
			};
			const hud = toHudSnapshot(state).battle!;
			const onIntent = vi.fn();
			const rendered = render(BattleHud, {
				target: host,
				props: { battle: hud, isPaused: false, onIntent, onPause: () => {} }
			});
			try {
				const controls = host.querySelector<HTMLElement>('.controls')!;
				controls.scrollTop = controls.scrollHeight;
				expect(controls.scrollTop).toBeGreaterThan(0);
				await rendered.rerender({
					battle: {
						...hud,
						phase: 'result',
						result: {
							outcome,
							reward:
								outcome === 'victory' ? { itemId: 'reinforced_training_robe', count: 1 } : null,
							questAdvanced: outcome === 'victory',
							rounds: 5
						}
					}
				});
				const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
				const returnButton = host.querySelector<HTMLButtonElement>(
					'[data-testid="battle-return"]'
				)!;
				const retry = host.querySelector<HTMLButtonElement>('[data-testid="battle-retry"]');
				const panel = controls.getBoundingClientRect();
				expect(controls.scrollTop).toBe(0);
				expect(result.textContent).toContain(outcome === 'victory' ? 'Victory' : 'Defeat');
				if (outcome === 'victory')
					expect(result.textContent).toContain('Reinforced Training Robe x1');
				for (const element of [result, ...Array.from(result.children)]) {
					const rect = element.getBoundingClientRect();
					expect(rect.top).toBeGreaterThanOrEqual(panel.top);
					expect(rect.bottom).toBeLessThanOrEqual(panel.bottom);
					expect(rect.left).toBeGreaterThanOrEqual(panel.left);
					expect(rect.right).toBeLessThanOrEqual(panel.right);
				}
				expect(host.querySelector('[data-testid="battle-move"]')).toBeNull();
				expect(Boolean(retry)).toBe(outcome === 'defeat');
				returnButton.focus();
				await userEvent.keyboard('{Enter}');
				expect(onIntent).toHaveBeenCalledWith({ type: 'return' });
				if (retry) {
					await page.getByTestId('battle-retry').click();
					expect(onIntent).toHaveBeenCalledWith({ type: 'retry' });
				}
			} finally {
				await rendered.unmount();
				host.remove();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);

	it('renders result rejection feedback in the result flow', async () => {
		const state = battle();
		state.phase = 'result';
		state.result = { outcome: 'defeat', reward: null, questAdvanced: false, rounds: 3 };
		render(BattleHud, {
			props: {
				battle: state,
				isPaused: false,
				feedback: 'Cannot change your loadout during the spar',
				onIntent: () => {},
				onPause: () => {}
			}
		});

		const result = page.getByTestId('battle-result');
		const feedback = page.getByTestId('battle-result-feedback');
		await expect.element(feedback).toHaveTextContent('Cannot change your loadout during the spar');
		expect(feedback.element().parentElement).toBe(result.element());
		expect(document.querySelector('[data-testid="item-feedback"]')).toBeNull();
	});

	it('returns focus after pointer activation, but not keyboard activation', async () => {
		const onPointerActivate = vi.fn();
		render(BattleHud, {
			props: {
				battle: battle(),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {},
				onPointerActivate
			}
		});
		const button = page.getByTestId('battle-move');
		await button.click();
		expect(onPointerActivate).toHaveBeenCalledOnce();
		(document.querySelector('[data-testid="battle-move"]') as HTMLButtonElement).focus();
		await userEvent.keyboard('{Enter}');
		expect(onPointerActivate).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(document.querySelector('[data-testid="battle-move"]'));
	});

	it('pointer pause and resume restore scene input, while keyboard pause retains native focus', async () => {
		const host = document.createElement('div');
		document.body.append(host);
		const input = createInputController(host);
		const state = createInitialGameState();
		state.mode = {
			kind: 'battle',
			session: createBattleSession(createBattle(createSparSetup(state.items)).state)
		};
		const session = state.mode.session;
		const tick = () => stepGame(state, { ...input.getSnapshot(), reducedMotion: true }, 1 / 60);
		const view = () => toHudSnapshot(state).battle!;
		const rendered = render(BattleHud, {
			props: {
				battle: view(),
				isPaused: false,
				onIntent: () => {},
				onPause: () => stepGame(state, input.getSnapshot(), 1 / 60, [{ type: 'togglePause' }]),
				onPointerActivate: () => host.focus()
			}
		});
		try {
			host.focus();
			await userEvent.keyboard('m');
			tick();
			expect(session.selection.mode).toBe('move');
			await rendered.rerender({ battle: view() });
			const moveCost = page.getByText(/Move cost:/);
			await expect.element(moveCost).not.toBeInTheDocument();
			await page.getByTestId('battle-pause').click();
			expect(state.paused).toBe(true);
			expect(document.activeElement).toBe(host);
			await rendered.rerender({ battle: view(), isPaused: true });
			await page.getByTestId('battle-pause').click();
			expect(state.paused).toBe(false);
			expect(document.activeElement).toBe(host);
			await rendered.rerender({ battle: view(), isPaused: false });
			await userEvent.keyboard('{ArrowRight}');
			tick();
			expect(session.selection.cursor).toEqual({ x: 2, z: 3 });
			await rendered.rerender({ battle: view() });
			expect(moveCost.query()?.textContent).toBe('Move cost: 1');
			await userEvent.keyboard('{Enter}');
			tick();
			expect(
				session.battle.fighters.find((fighter) => fighter.id === session.battle.heroId)?.cell
			).toEqual({ x: 2, z: 3 });
			await rendered.rerender({ battle: view() });
			await expect.element(moveCost).not.toBeInTheDocument();
			expect(state.paused).toBe(false);
			const button = document.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')!;
			button.focus();
			await userEvent.keyboard('{Enter}');
			expect(state.paused).toBe(true);
			expect(document.activeElement).toBe(button);
			expect(input.getSnapshot().battleIntents).toEqual([]);
			await rendered.rerender({ battle: view(), isPaused: true });
			await userEvent.keyboard(' ');
			expect(state.paused).toBe(false);
			expect(document.activeElement).toBe(button);
			expect(input.getSnapshot().battleIntents).toEqual([]);
		} finally {
			input.dispose();
			host.remove();
		}
	});

	it('shows an accepted real 1v1 forecast and hides it for an invalid or busy aim', async () => {
		const state = createInitialGameState(createStarterItemProgress());
		state.mode = {
			kind: 'battle',
			session: createBattleSession(createBattle(createSparSetup(state.items)).state)
		};
		const session = state.mode.session;
		session.battle.fighters.find((entry) => entry.id === 'hero')!.cell = { x: 4, z: 3 };
		const step = (intents: Parameters<typeof stepBattleSession>[1], reducedMotion = true) =>
			stepBattleSession(session, intents, 1 / 60, reducedMotion, state.items.quickSlots);

		step([{ type: 'selectMove', slot: 'finisher' }]);
		const engine = forecastMove(session.battle, session.battle.heroId, 'cloud_sweep', {
			x: 5,
			z: 3
		});
		if (!engine.accepted) throw new Error('expected an accepted engine forecast');
		const hud = toHudSnapshot(state).battle!;
		expect(hud.forecast).toMatchObject({
			moveId: 'cloud_sweep',
			hits: engine.forecast.hits,
			counters: engine.forecast.counters
		});
		const damage = hud.forecast!.hits.reduce((total, hit) => total + hit.applied, 0);
		const counter = hud.forecast!.counters.reduce((total, hit) => total + hit.applied, 0);
		const controlsText = () => page.getByTestId('battle-controls').element().textContent ?? '';

		const rendered = render(BattleHud, {
			props: { battle: hud, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			expect(controlsText()).toContain(`Forecast: damage ${damage}`);
			expect(controlsText()).toContain(`counter ${counter}`);

			step([{ type: 'cursor', dx: 1, dz: 1 }]);
			await rendered.rerender({ battle: toHudSnapshot(state).battle! });
			expect(controlsText()).not.toContain('Forecast:');

			step([{ type: 'selectMove', slot: 'finisher' }]);
			step([{ type: 'confirm' }], false);
			expect(session.pending.length).toBeGreaterThan(0);
			await rendered.rerender({ battle: toHudSnapshot(state).battle! });
			expect(controlsText()).not.toContain('Forecast:');
		} finally {
			await rendered.unmount();
		}
	});

	it('fits forecast actions at desktop sizes without covering the board and scrolls on narrow screens', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(960, 640);
		const host = document.createElement('div');
		host.className = 'hud-layer battle-hud-measure';
		host.style.cssText = 'position:fixed;inset:0;line-height:1.5';
		const pageStyles = document.createElement('style');
		pageStyles.textContent =
			'.battle-hud-measure * { box-sizing: border-box } .battle-hud-measure button { font: inherit }';
		host.append(pageStyles);
		const scene = document.createElement('div');
		scene.style.cssText = 'position:absolute;inset:0';
		host.append(scene);
		document.body.append(host);
		const input = createInputController(scene);
		await document.fonts.load('16px "Cormorant Garamond"');
		const state = createInitialGameState();
		state.mode = {
			kind: 'battle',
			session: createBattleSession(createBattle(createSparSetup(state.items)).state)
		};
		const hud = toHudSnapshot(state).battle!;
		hud.selection.mode = 'aim';
		hud.forecast = {
			moveId: 'sword_cut',
			actorId: 'hero',
			aim: { x: 5, z: 3 },
			qiCost: 45,
			qiBefore: 100,
			qiAfter: 55,
			hits: [forecastHit(28)],
			counters: [forecastHit(9)],
			actorHealthAfter: 101,
			actorDefeated: false,
			outcome: 'ongoing',
			activeFighterId: 'hero',
			round: 2,
			cells: [{ x: 5, z: 3 }],
			targetIds: ['lu']
		};
		const applyBattleLayout = (width: number, height: number) => {
			for (const [name, value] of Object.entries(battleLayout({ width, height }).cssVars)) {
				host.style.setProperty(name, value);
			}
		};
		applyBattleLayout(960, 640);
		const hudView = render(BattleHud, {
			target: host,
			props: { battle: hud, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const bounds = host.getBoundingClientRect();
			const controls = host.querySelector<HTMLElement>('.controls')!;
			const battlePose = (width: number, height: number) =>
				computeWuxiaCameraPose({
					mode: 'battle',
					playerPosition: { x: 0, z: 0 },
					viewport: { width, height },
					battle: {
						centre: { x: 0, z: 0 },
						active: { x: -5, z: -5 },
						width: 12,
						depth: 12,
						insets: getBattleInsets({ width, height })
					}
				});
			expect(controls.textContent).toContain('Forecast: damage 28');
			const buttons = controls.querySelectorAll('button');
			expect(buttons).toHaveLength(12);
			for (const [width, height] of [
				[960, 640],
				[1000, 720],
				[1180, 720],
				[1440, 900]
			]) {
				await page.viewport(width, height);
				applyBattleLayout(width, height);
				const layout = battleLayout({ width, height });
				const panel = controls.getBoundingClientRect();
				const tip = projectWorldToScreen({ x: 6, y: 0.035, z: 6 }, battlePose(width, height), {
					width,
					height
				});
				const feedbackRight = layout.panels.feedback.centre + layout.panels.feedback.width / 2;
				expect(panel.top).toBeGreaterThan(tip.y + 4);
				expect(panel.left, `feedback clearance at ${width}`).toBeGreaterThanOrEqual(
					feedbackRight + 11.9
				);
				expect(Math.round(panel.right)).toBe(width - layout.panels.inset);
				expect(Math.round(panel.width)).toBe(layout.panels.actions.width);
				const lastButton = buttons[buttons.length - 1];
				controls.scrollTop = controls.scrollHeight;
				const lastRect = lastButton.getBoundingClientRect();
				expect(lastRect.top).toBeGreaterThanOrEqual(panel.top - 1);
				expect(lastRect.bottom).toBeLessThanOrEqual(panel.bottom + 1);
				controls.scrollTop = 0;
			}
			await page.viewport(960, 640);
			applyBattleLayout(960, 640);
			await hudView.rerender({
				battle: {
					...hud,
					error:
						'The selected destination is not reachable. Choose another destination before confirming.'
				}
			});
			const tip = projectWorldToScreen({ x: 6, y: 0.035, z: 6 }, battlePose(960, 640), {
				width: 960,
				height: 640
			});
			const tallTop = controls.getBoundingClientRect().top - bounds.top;
			expect(tallTop).toBe(506);
			expect(tallTop).toBeGreaterThan(tip.y + 4);
			const upper = battleLayout({ width: 960, height: 640 });
			const turn = host
				.querySelector<HTMLElement>('[data-testid="battle-turn-order"]')!
				.getBoundingClientRect();
			const objective = host
				.querySelector<HTMLElement>('[data-testid="battle-objective"]')!
				.getBoundingClientRect();
			const fighterPanel = host
				.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!
				.getBoundingClientRect();
			const steps = host
				.querySelector<HTMLElement>('[data-testid="battle-steps"]')!
				.getBoundingClientRect();
			const prompt = host
				.querySelector<HTMLElement>('[data-testid="battle-prompt"]')!
				.getBoundingClientRect();
			expect(turn.top).toBeGreaterThanOrEqual(0);
			expect(turn.bottom).toBeLessThanOrEqual(upper.insets.top);
			expect(Math.round(objective.top)).toBe(upper.panels.inset);
			expect(Math.round(objective.right)).toBe(960 - upper.panels.inset);
			expect(Math.round(fighterPanel.left)).toBe(upper.panels.inset);
			expect(Math.round(fighterPanel.bottom)).toBe(640 - upper.panels.inset);
			expect(Math.round(640 - steps.bottom)).toBe(upper.panels.tracker.bottom);
			expect(prompt.left).toBeGreaterThanOrEqual(fighterPanel.right + 11.9);
			expect(prompt.right).toBeLessThanOrEqual(controls.getBoundingClientRect().left - 11.9);
			for (const point of [
				{ x: 4.5, z: 4.5 },
				{ x: 4.5, z: 6 },
				{ x: 6, z: 4.5 },
				{ x: 6, z: 6 },
				{ x: 5.75, z: 5.75 }
			]) {
				const screen = projectWorldToScreen({ ...point, y: 0.035 }, battlePose(960, 640), {
					width: 960,
					height: 640
				});
				expect(document.elementFromPoint(screen.x, screen.y)).toBe(scene);
			}
			await hudView.rerender({ battle: toHudSnapshot(state).battle! });
			const idleTop = controls.getBoundingClientRect().top;
			stepGame(state, input.getSnapshot(), 1 / 60, [
				{ type: 'battleIntent', intent: { type: 'moveMode' }, sequence: 1 },
				{ type: 'battleIntent', intent: { type: 'hoverCell', cell: { x: 0, z: 1 } }, sequence: 2 }
			]);
			await hudView.rerender({ battle: toHudSnapshot(state).battle! });
			expect(page.getByText(/Move cost:/).query()?.textContent).toBe('Move cost: 4');
			expect(controls.getBoundingClientRect().top).toBe(idleTop);
			expect(idleTop - bounds.top).toBeGreaterThan(tip.y + 4);
			await page.viewport(320, 640);
			applyBattleLayout(320, 640);
			await hudView.rerender({ battle: hud });
			expect(controls.scrollHeight).toBeGreaterThan(controls.clientHeight);
			controls.focus();
			await userEvent.keyboard('{PageDown}');
			await expect.poll(() => controls.scrollTop).toBeGreaterThan(0);
			expect(input.getSnapshot().battleIntents).toEqual([]);
		} finally {
			input.dispose();
			await hudView.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});
});
