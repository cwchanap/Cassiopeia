import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { HudBattle } from '$lib/game/simulation/types';
import { createInputController } from '$lib/game/input/createInputController';
import { createBattle, createSparSetup } from '$lib/game/simulation/battle';
import { createBattleSession } from '$lib/game/simulation/battleSession';
import { createInitialGameState, stepGame, toHudSnapshot } from '$lib/game/simulation/state';
import { computeWuxiaCameraPose, projectWorldToScreen } from '$lib/game/render/camera';
import { battleLayout, getBattleInsets } from './layout';
import BattleHud from './BattleHud.svelte';
import Vitals from './Vitals.svelte';
import './hud.css';

const fighter = {
	cell: { x: 3, z: 3 },
	health: 90,
	maxHealth: 110,
	qi: 4,
	maxQi: 10,
	facing: 'N' as const,
	guarding: false
};

function battle(): HudBattle {
	return {
		round: 2,
		activeId: 'hero',
		activeName: 'You',
		activeIsHero: true,
		phase: 'select',
		hero: fighter,
		rival: { ...fighter, health: 55 },
		selection: { mode: 'idle', cursor: { x: 3, z: 3 }, moveId: null, aim: null, facing: 'N' },
		moves: [
			{
				slot: 'basic',
				moveId: 'sword_cut',
				name: 'Sword Cut',
				qiCost: 0,
				enabled: true,
				reason: null
			}
		],
		moveCost: null,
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

describe('BattleHud', () => {
	it('shows battle status and forwards enabled controls while disabling unavailable actions', async () => {
		const onIntent = vi.fn();
		const onPause = vi.fn();
		render(BattleHud, { props: { battle: battle(), isPaused: false, onIntent, onPause } });
		await expect.element(page.getByTestId('battle-round')).toHaveTextContent('Round 2');
		await expect.element(page.getByTestId('battle-hero-health')).toHaveTextContent('90/110');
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
		state.result = { outcome: 'defeat', rewardText: null };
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
							rewardText: outcome === 'victory' ? 'Reinforced Training Robe x1' : null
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
		state.result = { outcome: 'defeat', rewardText: null };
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
			aim: { x: 5, z: 3 },
			damage: 28,
			counter: 9,
			qiCost: 45,
			actorHealthAfter: 101,
			targetIds: ['lu'],
			outcome: 'ongoing'
		};
		const applyBattleLayout = (width: number, height: number) => {
			for (const [name, value] of Object.entries(battleLayout({ width, height }).cssVars)) {
				host.style.setProperty(name, value);
			}
		};
		applyBattleLayout(960, 640);
		const status = render(Vitals, {
			target: host,
			props: { health: 110, maxHealth: 110, qi: 100, maxQi: 100 }
		});
		const hudView = render(BattleHud, {
			target: host,
			props: { battle: hud, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const bounds = host.getBoundingClientRect();
			const controls = host.querySelector<HTMLElement>('.controls')!;
			const statusBox = host.querySelector<HTMLElement>('.status')!.getBoundingClientRect();
			const vitalsBox = host
				.querySelector<HTMLElement>('[data-testid="status-cluster"]')!
				.getBoundingClientRect();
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
			expect(statusBox.left - bounds.left).toBe(338);
			expect(vitalsBox.right - bounds.left).toBe(322);
			expect(statusBox.left).toBeGreaterThan(vitalsBox.right);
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
			await status.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});
});
