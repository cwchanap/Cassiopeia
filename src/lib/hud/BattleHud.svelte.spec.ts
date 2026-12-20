import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { HudBattle } from '$lib/game/simulation/types';
import { createInputController } from '$lib/game/input/createInputController';
import {
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	getTurnOrder,
	sectTrainingYardCellCentre,
	SECT_TRAINING_YARD_BOARD
} from '$lib/game/simulation/battle';
import { createBattleSession, stepBattleSession } from '$lib/game/simulation/battleSession';
import { createInitialGameState, stepGame, toHudSnapshot } from '$lib/game/simulation/state';
import { computeWuxiaCameraPose, projectWorldToScreen } from '$lib/game/render/camera';
import { battleLayout, getBattleInsets } from './layout';
import {
	createBanditBattleHud,
	createBattleHud,
	createBattleHudWithForecast,
	createHudHost,
	createSquadBattleHud
} from './battleFixture';
import BattleHud from './BattleHud.svelte';
import './hud.css';

const VIEWPORTS = [
	{ width: 960, height: 640 },
	{ width: 1000, height: 720 },
	{ width: 1100, height: 720 },
	{ width: 1180, height: 720 },
	{ width: 1440, height: 900 },
	{ width: 1600, height: 900 }
];

function overlap(a: DOMRect, b: DOMRect): boolean {
	return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function frameFor(battle: HudBattle, width: number, height: number) {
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

function resultBattle(outcome: 'victory' | 'defeat'): HudBattle {
	const battle = createBattleHud();
	battle.phase = 'result';
	battle.step = null;
	battle.result =
		outcome === 'victory'
			? {
					outcome,
					rewards: [
						{
							itemId: 'reinforced_training_robe',
							count: 1,
							kind: 'equipment',
							description: 'Layered robes for harder sparring. Max health +20.',
							isNewArt: false
						}
					],
					questAdvanced: true,
					rounds: 5
				}
			: { outcome, rewards: [], questAdvanced: false, rounds: 3 };
	return battle;
}

function createPalmArcBattleHud(): HudBattle {
	const state = createInitialGameState();
	state.mode = {
		kind: 'battle',
		session: createBattleSession(
			createBattle(
				createEncounterSetup(
					'practice_spar',
					{ hero: { x: 4, z: 3 } },
					DEFAULT_HERO_ROSTER,
					state.items
				)
			).state,
			'practice_spar'
		)
	};
	const session = state.mode.session;
	if (session.phase !== 'combat') throw new Error('expected a combat session');
	stepBattleSession(
		session,
		[{ type: 'selectMove', slot: 'finisher' }],
		1 / 60,
		true,
		state.items.quickSlots
	);
	stepBattleSession(
		session,
		[{ type: 'hoverCell', cell: { x: 5, z: 3 } }],
		1 / 60,
		true,
		state.items.quickSlots
	);
	return toHudSnapshot(state).battle!;
}

describe('BattleHud', () => {
	it('shows the round, active resources, prompt and forwards one intent per activation', async () => {
		const onIntent = vi.fn();
		const onPause = vi.fn();
		render(BattleHud, {
			props: { battle: createBattleHud(), isPaused: false, onIntent, onPause }
		});
		await expect.element(page.getByTestId('battle-round')).toHaveTextContent('Round 1');
		await expect.element(page.getByTestId('battle-turn')).toHaveTextContent('You');
		await expect.element(page.getByTestId('battle-active-health')).toHaveTextContent('110/110');
		await expect.element(page.getByTestId('battle-active-qi')).toHaveTextContent('100/100');
		await expect.element(page.getByTestId('battle-objective')).toHaveTextContent('Win the spar');
		await expect.element(page.getByTestId('battle-objective')).toHaveTextContent('1 foe remaining');
		expect(
			getComputedStyle(page.getByTestId('battle-objective').element().querySelector('strong')!)
				.color
		).toBe('rgb(27, 24, 21)');
		await expect.element(page.getByTestId('battle-prompt')).toHaveTextContent('Move (M)');
		await expect.element(page.getByTestId('battle-steps')).toHaveAttribute('data-step', 'act');
		await expect.element(page.getByTestId('battle-move-basic')).toHaveTextContent('J');
		await expect.element(page.getByTestId('battle-guard')).not.toBeDisabled();
		await expect.element(page.getByTestId('battle-quick-slot-1')).toBeDisabled();

		await page.getByTestId('battle-move').click();
		await page.getByTestId('battle-guard').click();
		await page.getByTestId('battle-pause').click();
		expect(onIntent.mock.calls).toEqual([[{ type: 'moveMode' }], [{ type: 'guard' }]]);
		expect(onPause).toHaveBeenCalledOnce();
	});

	it('lights the facing step and keeps confirm/back available during facing', async () => {
		const onIntent = vi.fn();
		const battle = createBattleHud();
		battle.phase = 'facing';
		battle.step = 'face';
		battle.selection = { ...battle.selection, mode: 'facing' };
		battle.prompt = 'Arrows face · Enter ends turn · Esc pauses';
		battle.faceEnabled = true;
		battle.confirmEnabled = true;
		battle.cancelEnabled = true;
		render(BattleHud, { props: { battle, isPaused: false, onIntent, onPause: () => {} } });

		await expect
			.element(page.getByTestId('battle-prompt'))
			.toHaveTextContent('Arrows face · Enter ends turn · Esc pauses');
		const faceStep = page.getByTestId('battle-steps').element().querySelectorAll('li')[2];
		expect(faceStep.getAttribute('aria-current')).toBe('step');
		expect(faceStep.classList.contains('active')).toBe(true);
		await page.getByTestId('battle-confirm').click();
		await page.getByTestId('battle-cancel').click();
		expect(onIntent.mock.calls).toEqual([[{ type: 'confirm' }], [{ type: 'cancel' }]]);
	});

	it('ends a real facing turn from the visible End turn action', async () => {
		const state = createInitialGameState();
		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};
		const session = state.mode.session;
		if (session.phase !== 'combat') throw new Error('expected a combat session');
		stepBattleSession(session, [{ type: 'guard' }], 0.05, true, state.items.quickSlots);
		const before = toHudSnapshot(state).battle!;
		expect(before.selection.mode).toBe('facing');
		const onIntent = vi.fn((intent) => {
			stepBattleSession(session, [intent], 0.05, true, state.items.quickSlots);
		});
		const view = render(BattleHud, {
			props: { battle: before, isPaused: false, onIntent, onPause: () => {} }
		});
		try {
			await expect
				.element(page.getByTestId('battle-face'))
				.toHaveAttribute('aria-label', 'End turn (Enter)');
			await page.getByTestId('battle-face').click();
			expect(onIntent).toHaveBeenCalledWith({ type: 'confirm' });
			expect(getTurnOrder(session.battle).activeId).toBe('lu');
			await view.rerender({ battle: toHudSnapshot(state).battle! });
			await expect.element(page.getByTestId('battle-turn')).toHaveTextContent('Senior Brother Lu');
		} finally {
			await view.unmount();
		}
	});

	it('keeps an accepted forecast visible while paused but disables confirm and back', async () => {
		const battle = createBattleHudWithForecast();
		const view = render(BattleHud, {
			props: { battle, isPaused: true, onIntent: () => {}, onPause: () => {} }
		});
		await expect.element(page.getByTestId('battle-forecast')).toBeInTheDocument();
		await expect.element(page.getByTestId('battle-confirm')).toBeDisabled();
		await expect.element(page.getByTestId('battle-cancel')).toBeDisabled();
		await view.rerender({ battle, isPaused: false });
		await expect.element(page.getByTestId('battle-confirm')).not.toBeDisabled();
		await expect.element(page.getByTestId('battle-cancel')).not.toBeDisabled();
	});

	it('labels repeated Palm opponents distinctly in matching forecast rows and plates', async () => {
		const battle = createPalmArcBattleHud();
		const palmIds = ['practice_palm_2', 'practice_palm_1', 'practice_palm_3'];
		expect(battle.forecast?.targetIds).toEqual(palmIds);
		const frame = frameFor(battle, 960, 640);
		const host = createHudHost(960, 640);
		const view = render(BattleHud, {
			target: host,
			props: { battle, frame, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const rows = [...host.querySelectorAll<HTMLElement>('[data-testid="battle-forecast-hit"]')];
			expect(rows.map((row) => row.dataset.targetId)).toEqual(palmIds);
			for (const [index, id] of palmIds.entries()) {
				const label = battle.fighters[id].shortName;
				expect(rows[index].querySelector('.row-head strong')?.textContent).toBe(label);
				const plate = host.querySelector<HTMLElement>(`[data-testid="battle-plate-card-${id}"]`)!;
				expect(plate.querySelector('.plate-head strong')?.textContent).toBe(label);
				expect(plate.querySelector('meter')?.getAttribute('aria-label')).toBe(`${label} health`);
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each(['victory', 'defeat'] as const)(
		'renders the %s result with real rounds, reward and focusable actions at 320px',
		async (outcome) => {
			const battle = resultBattle(outcome);
			const onIntent = vi.fn();
			const onPointerActivate = vi.fn();
			const viewport = { width: window.innerWidth, height: window.innerHeight };
			await page.viewport(320, 640);
			const host = createHudHost(320, 640);
			const view = render(BattleHud, {
				target: host,
				props: {
					battle,
					isPaused: false,
					onIntent,
					onPause: () => {},
					onPointerActivate
				}
			});
			try {
				expect(host.querySelector('[data-testid="battle-controls"]')).toBeNull();
				expect(host.querySelector('[data-testid="battle-world-anchors"]')).toBeNull();
				expect(host.querySelector('[data-testid="battle-steps"]')).toBeNull();
				const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
				expect(result.dataset.outcome).toBe(outcome);
				expect(result.textContent).toContain(outcome === 'victory' ? 'Victory' : 'Defeat');
				expect(result.textContent).toContain(`${outcome === 'victory' ? 5 : 3} rounds`);
				if (outcome === 'victory') {
					expect(result.textContent).toContain('Reinforced Training Robe x1');
					expect(result.textContent).toContain('Objective complete');
				} else {
					expect(result.textContent).not.toContain('Reinforced Training Robe');
					expect(result.textContent).not.toContain('Objective complete');
				}
				expect(result.scrollHeight).toBeLessThanOrEqual(result.clientHeight + 1);
				const resultBox = result.getBoundingClientRect();
				expect(resultBox.left).toBeGreaterThanOrEqual(0);
				expect(resultBox.right).toBeLessThanOrEqual(320);
				for (const child of result.children) {
					const box = child.getBoundingClientRect();
					expect(box.left).toBeGreaterThanOrEqual(resultBox.left - 0.5);
					expect(box.right).toBeLessThanOrEqual(resultBox.right + 0.5);
				}

				const returnButton = host.querySelector<HTMLButtonElement>(
					'[data-testid="battle-return"]'
				)!;
				const retry = host.querySelector<HTMLButtonElement>('[data-testid="battle-retry"]')!;
				expect(retry.textContent).toContain(outcome === 'victory' ? 'Spar again' : 'Retry');
				returnButton.focus();
				await userEvent.keyboard('{Enter}');
				expect(onIntent).toHaveBeenCalledWith({ type: 'return' });
				retry.click();
				expect(onIntent).toHaveBeenCalledWith({ type: 'retry' });
				expect(onIntent).toHaveBeenCalledTimes(2);

				await view.rerender({
					battle: { ...battle, result: { ...battle.result!, rewards: [], questAdvanced: false } }
				});
				expect(result.textContent).not.toContain('Reinforced Training Robe');
				expect(result.textContent).not.toContain('Objective complete');
			} finally {
				await view.unmount();
				host.remove();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);

	it('renders result rejection feedback inside the scroll without covering its buttons', async () => {
		const battle = resultBattle('victory');
		render(BattleHud, {
			props: {
				battle,
				isPaused: false,
				feedback: 'Cannot change your loadout during the spar',
				onIntent: () => {},
				onPause: () => {}
			}
		});

		const result = page.getByTestId('battle-result').element();
		const feedback = page.getByTestId('battle-result-feedback').element();
		await expect
			.element(page.getByTestId('battle-result-feedback'))
			.toHaveTextContent('Cannot change your loadout during the spar');
		expect(feedback.parentElement).toBe(result);
		expect(document.querySelector('[data-testid="item-feedback"]')).toBeNull();
		// The result replaces the board chrome, so rejection feedback cannot overlap the tracker.
		expect(document.querySelector('[data-testid="battle-steps"]')).toBeNull();
		expect(document.querySelector('[data-testid="battle-world-anchors"]')).toBeNull();
		const feedbackBox = feedback.getBoundingClientRect();
		for (const id of ['battle-retry', 'battle-return']) {
			const box = result.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
			expect(overlap(feedbackBox, box)).toBe(false);
		}
	});

	it('keeps the AI-error retry and return exits after a battle error', async () => {
		const onIntent = vi.fn();
		const battle = createBattleHud();
		battle.error = 'Lu could not act: planner failure';
		render(BattleHud, { props: { battle, isPaused: false, onIntent, onPause: () => {} } });
		await expect.element(page.getByRole('alert')).toHaveTextContent('planner failure');
		await page.getByTestId('battle-retry').click();
		await page.getByTestId('battle-return').click();
		expect(onIntent.mock.calls).toEqual([[{ type: 'retry' }], [{ type: 'return' }]]);
	});

	it('returns scene focus after pointer activation, but not keyboard activation', async () => {
		const onPointerActivate = vi.fn();
		render(BattleHud, {
			props: {
				battle: createBattleHud(),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {},
				onPointerActivate
			}
		});
		const button = page.getByTestId('battle-move');
		await button.click();
		expect(onPointerActivate).toHaveBeenCalledOnce();
		(button.element() as HTMLButtonElement).focus();
		await userEvent.keyboard('{Enter}');
		expect(onPointerActivate).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(button.element());
	});

	it('keeps the deterministic keyboard path and pause focus restoration', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1180, 720);
		const host = createHudHost(1180, 720);
		const scene = document.createElement('div');
		scene.tabIndex = 0;
		scene.style.cssText = 'position:absolute;inset:0';
		host.append(scene);
		const input = createInputController(scene);
		const sparState = createInitialGameState();
		sparState.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(
					createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, sparState.items)
				).state,
				'first_day_spar'
			)
		};
		const session = sparState.mode.session;
		if (session.phase !== 'combat') throw new Error('expected a combat session');
		const tick = () => stepGame(sparState, { ...input.getSnapshot(), reducedMotion: true }, 1 / 60);
		const view = () => toHudSnapshot(sparState).battle!;
		const pauseSpy = vi.fn(() =>
			stepGame(sparState, input.getSnapshot(), 1 / 60, [{ type: 'togglePause' }])
		);
		const rendered = render(BattleHud, {
			target: host,
			props: {
				battle: view(),
				isPaused: false,
				onIntent: () => {},
				onPause: pauseSpy,
				onPointerActivate: () => scene.focus()
			}
		});
		try {
			scene.focus();
			await userEvent.keyboard('m');
			tick();
			expect(session.selection.mode).toBe('move');
			await rendered.rerender({ battle: view() });
			const root = () => document.querySelector<HTMLElement>('[data-testid="battle-hud"]')!;
			expect(root().dataset.selectionMode).toBe('move');
			expect(root().dataset.moveCost).toBe('');

			await page.getByTestId('battle-pause').click();
			expect(pauseSpy).toHaveBeenCalledOnce();
			expect(sparState.paused).toBe(true);
			expect(document.activeElement).toBe(scene);
			await rendered.rerender({ battle: view(), isPaused: true });
			await page.getByTestId('battle-pause').click();
			expect(sparState.paused).toBe(false);
			expect(document.activeElement).toBe(scene);
			await rendered.rerender({ battle: view(), isPaused: false });

			await userEvent.keyboard('{ArrowRight}');
			tick();
			expect(session.selection.cursor).toEqual({ x: 2, z: 3 });
			await rendered.rerender({ battle: view() });
			expect(root().dataset.cursor).toBe('2,3');
			expect(root().dataset.moveCost).toBe('1');

			await userEvent.keyboard('{Enter}');
			tick();
			expect(
				session.battle.fighters.find((fighter) => fighter.id === session.battle.heroId)?.cell
			).toEqual({ x: 2, z: 3 });
			await rendered.rerender({ battle: view() });
			expect(root().dataset.moveCost).toBe('');

			const button = document.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')!;
			button.focus();
			await userEvent.keyboard('{Enter}');
			expect(sparState.paused).toBe(true);
			expect(document.activeElement).toBe(button);
			expect(input.getSnapshot().battleIntents).toEqual([]);
			await rendered.rerender({ battle: view(), isPaused: true });
			await userEvent.keyboard(' ');
			expect(sparState.paused).toBe(false);
			expect(document.activeElement).toBe(button);
			expect(input.getSnapshot().battleIntents).toEqual([]);
		} finally {
			input.dispose();
			await rendered.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it.each(VIEWPORTS)(
		'keeps every panel inside its $width x $height layout band',
		async ({ width, height }) => {
			const viewport = { width: window.innerWidth, height: window.innerHeight };
			await page.viewport(width, height);
			const host = createHudHost(width, height);
			const view = render(BattleHud, {
				target: host,
				props: { battle: createBattleHud(), isPaused: false, onIntent: () => {}, onPause: () => {} }
			});
			try {
				const layout = battleLayout({ width, height });
				const turn = host
					.querySelector<HTMLElement>('[data-testid="battle-turn-order"]')!
					.getBoundingClientRect();
				const objective = host
					.querySelector<HTMLElement>('[data-testid="battle-objective"]')!
					.getBoundingClientRect();
				const fighter = host
					.querySelector<HTMLElement>('[data-testid="battle-fighter-panel"]')!
					.getBoundingClientRect();
				const steps = host
					.querySelector<HTMLElement>('[data-testid="battle-steps"]')!
					.getBoundingClientRect();
				const prompt = host
					.querySelector<HTMLElement>('[data-testid="battle-prompt"]')!
					.getBoundingClientRect();
				const actions = host
					.querySelector<HTMLElement>('[data-testid="battle-controls"]')!
					.getBoundingClientRect();

				expect(turn.top).toBeGreaterThanOrEqual(0);
				expect(turn.bottom).toBeLessThanOrEqual(layout.insets.top);
				expect(overlap(turn, objective)).toBe(false);
				expect(Math.round(objective.top)).toBe(layout.panels.inset);
				expect(Math.round(objective.right)).toBe(width - layout.panels.inset);
				expect(Math.round(fighter.left)).toBe(layout.panels.inset);
				expect(Math.round(fighter.bottom)).toBe(height - layout.panels.inset);
				expect(Math.round(fighter.width)).toBe(layout.panels.fighter.width);
				expect(Math.round(fighter.height)).toBe(layout.panels.fighter.height);
				expect(Math.round(height - steps.bottom)).toBe(layout.panels.tracker.bottom);
				expect(Math.round(steps.height)).toBe(layout.panels.tracker.height);
				expect(steps.bottom).toBeLessThanOrEqual(fighter.top);
				expect(steps.bottom).toBeLessThanOrEqual(actions.top);
				expect(Math.round(actions.right)).toBe(width - layout.panels.inset);
				expect(Math.round(actions.bottom)).toBe(height - layout.panels.inset);
				expect(Math.round(actions.width)).toBe(layout.panels.actions.width);
				expect(Math.round(actions.height)).toBe(layout.panels.actions.height);
				expect(fighter.right + 11.9).toBeLessThanOrEqual(actions.left);
				expect(prompt.left).toBeGreaterThanOrEqual(fighter.right + 11.9);
				expect(prompt.right).toBeLessThanOrEqual(actions.left - 11.9);
				expect(prompt.bottom).toBeLessThanOrEqual(height);
				expect(prompt.right).toBeLessThanOrEqual(width);
				expect(overlap(prompt, steps)).toBe(false);
				expect(overlap(prompt, fighter)).toBe(false);
				expect(overlap(prompt, actions)).toBe(false);
			} finally {
				await view.unmount();
				host.remove();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);

	it.each([752, 900, 959])(
		'keeps the prompt readable above the narrow-screen panels at %i px',
		async (width) => {
			const viewport = { width: window.innerWidth, height: window.innerHeight };
			await page.viewport(width, 640);
			const host = createHudHost(width, 640);
			const view = render(BattleHud, {
				target: host,
				props: { battle: createBattleHud(), isPaused: false, onIntent: () => {}, onPause: () => {} }
			});
			try {
				const prompt = host
					.querySelector<HTMLElement>('[data-testid="battle-prompt"]')!
					.getBoundingClientRect();
				const steps = host
					.querySelector<HTMLElement>('[data-testid="battle-steps"]')!
					.getBoundingClientRect();
				expect(prompt.width).toBeGreaterThan(300);
				expect(prompt.bottom).toBeLessThanOrEqual(steps.top + 0.5);
			} finally {
				await view.unmount();
				host.remove();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);

	it('keeps adjacent right-edge fighter plates clear of the forecast card', async () => {
		const base = createBattleHudWithForecast();
		const battle = {
			...base,
			fighters: {
				...base.fighters,
				hero: {
					...base.fighters.hero,
					position: sectTrainingYardCellCentre({ x: 2, z: 0 }, SECT_TRAINING_YARD_BOARD)
				},
				lu: {
					...base.fighters.lu,
					position: sectTrainingYardCellCentre({ x: 7, z: 0 }, SECT_TRAINING_YARD_BOARD)
				}
			}
		};
		const frame = frameFor(battle, 960, 640);
		const host = createHudHost(960, 640);
		const view = render(BattleHud, {
			target: host,
			props: { battle, frame, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const forecast = host
				.querySelector('[data-testid="battle-forecast"]')!
				.getBoundingClientRect();
			for (const id of ['hero', 'lu']) {
				const plate = host
					.querySelector(`[data-testid="battle-plate-card-${id}"]`)!
					.getBoundingClientRect();
				expect(overlap(plate, forecast)).toBe(false);
			}
			const flank = host.querySelector<HTMLElement>('[data-testid="battle-flank-lu"]');
			expect(flank).not.toBeNull();
			const seal = flank!.getBoundingClientRect();
			expect(seal.right).toBeLessThanOrEqual(forecast.left - 5.5);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('leaves actual reachable cell hit targets outside the HUD panels at 960 x 640', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(960, 640);
		const host = createHudHost(960, 640);
		const scene = document.createElement('div');
		scene.style.cssText = 'position:absolute;inset:0';
		host.prepend(scene);
		const view = render(BattleHud, {
			target: host,
			props: { battle: createBattleHud(), isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const pose = computeWuxiaCameraPose({
				mode: 'battle',
				playerPosition: { x: 0, z: 0 },
				viewport: { width: 960, height: 640 },
				battle: {
					centre: { x: 0, z: 0 },
					active: { x: -5, z: -5 },
					width: 12,
					depth: 12,
					insets: getBattleInsets({ width: 960, height: 640 })
				}
			});
			for (const point of [
				{ x: 4.5, z: 4.5 },
				{ x: 4.5, z: 6 },
				{ x: 6, z: 4.5 },
				{ x: 6, z: 6 },
				{ x: 5.75, z: 5.75 }
			]) {
				const screen = projectWorldToScreen({ ...point, y: 0.035 }, pose, {
					width: 960,
					height: 640
				});
				expect(document.elementFromPoint(screen.x, screen.y)).toBe(scene);
			}
		} finally {
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('updates the remaining-foe count when the roster changes', async () => {
		const view = render(BattleHud, {
			props: { battle: createBattleHud(), isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			await expect
				.element(page.getByTestId('battle-objective'))
				.toHaveTextContent('1 foe remaining');
			await view.rerender({
				battle: {
					...createBattleHud(),
					remainingFoes: 2,
					objective: 'Defeat both sparring partners'
				}
			});
			await expect
				.element(page.getByTestId('battle-objective'))
				.toHaveTextContent('2 foes remaining');
			await expect
				.element(page.getByTestId('battle-objective'))
				.toHaveTextContent('Defeat both sparring partners');
		} finally {
			await view.unmount();
		}
	});

	it('renders the foe count slot empty when the count is missing', async () => {
		const view = render(BattleHud, {
			props: {
				battle: { ...createBattleHud(), remainingFoes: undefined as unknown as number },
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const objective = page.getByTestId('battle-objective');
			await expect.element(objective).toHaveTextContent('foes remaining');
			expect(objective.element().textContent).not.toContain('undefined');
		} finally {
			await view.unmount();
		}
	});

	it('keeps hero identity and the active ally cell as separate data attributes', async () => {
		const battle = createSquadBattleHud();
		const hero = battle.fighters.hero;
		const mei = battle.fighters.mei;
		const view = render(BattleHud, {
			props: {
				battle: { ...battle, activeId: 'mei', activeName: 'Junior Sister Mei' },
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const root = page.getByTestId('battle-hud').element();
			expect(root.dataset.heroCell).toBe(`${hero.cell.x},${hero.cell.z}`);
			expect(root.dataset.activeCell).toBe(`${mei.cell.x},${mei.cell.z}`);
			expect(root.dataset.active).toBe('mei');
			expect(root.dataset.heroCell).not.toBe(root.dataset.activeCell);
			await expect.element(page.getByTestId('battle-turn')).toHaveTextContent('Junior Sister Mei');
			await expect.element(page.getByTestId('battle-active-health')).toHaveTextContent('80/80');
		} finally {
			await view.unmount();
		}
	});

	it('shows the actual failing enemy in the AI error and prompt copy', async () => {
		const battle = {
			...createSquadBattleHud(),
			error: 'Palm 1 could not act: planner failure',
			prompt: 'Palm 1 could not act · R retry · Enter return'
		};
		render(BattleHud, {
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		await expect.element(page.getByRole('alert')).toHaveTextContent('Palm 1 could not act');
		await expect
			.element(page.getByTestId('battle-prompt'))
			.toHaveTextContent('Palm 1 could not act');
	});

	it('labels the bandit battle with its own glyph and name over the neutral controls', async () => {
		render(BattleHud, {
			props: {
				battle: createBanditBattleHud(),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});

		await expect.element(page.getByRole('region', { name: 'Battle controls' })).toBeInTheDocument();
		const objective = page.getByTestId('battle-objective');
		await expect.element(objective).toHaveTextContent('敌 Bandits at the Gate');
		await expect.element(objective).toHaveTextContent('Drive the bandits from the shrine grove');
		// Assistive technology hears the encounter name; only the Hanzi glyph is decorative.
		const eyebrow = document.querySelector<HTMLElement>('.objective .eyebrow')!;
		expect(eyebrow.getAttribute('aria-hidden')).toBeNull();
		expect(eyebrow.textContent).toContain('Bandits at the Gate');
		expect(eyebrow.querySelector('[aria-hidden="true"]')?.textContent).toBe('敌');
	});

	it.each([
		[960, 640],
		[1180, 720],
		[1600, 900]
	])('keeps the ten-fighter lane clear of the objective at %i x %i', async (width, height) => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(width, height);
		const host = createHudHost(width, height);
		const view = render(BattleHud, {
			target: host,
			props: {
				battle: createSquadBattleHud(),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const layout = battleLayout({ width, height });
			const strip = host
				.querySelector<HTMLElement>('[data-testid="battle-turn-order"]')!
				.getBoundingClientRect();
			const objective = host
				.querySelector<HTMLElement>('[data-testid="battle-objective"]')!
				.getBoundingClientRect();
			const list = host.querySelector<HTMLElement>('.initiative-scroll')!;
			expect(strip.top).toBeGreaterThanOrEqual(0);
			expect(strip.bottom).toBeLessThanOrEqual(layout.insets.top);
			expect(overlap(strip, objective)).toBe(false);
			expect(strip.right).toBeLessThanOrEqual(objective.left);
			expect(strip.right).toBeLessThanOrEqual(
				width - layout.panels.inset - layout.panels.objective.width - 10 + 0.5
			);
			expect(getComputedStyle(list).overflowX).toBe('auto');
			expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth + 1);
			expect(host.querySelectorAll('.initiative.current [data-fighter-id]')).toHaveLength(10);
			const active = list.querySelector<HTMLElement>('[data-active="true"]')!;
			const activeRect = active.getBoundingClientRect();
			const listRect = list.getBoundingClientRect();
			expect(activeRect.left).toBeGreaterThanOrEqual(listRect.left - 1);
			expect(activeRect.right).toBeLessThanOrEqual(listRect.right + 1);
		} finally {
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});
});
