import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { FULL_ROSTER, cloneRoster, type DiscipleId } from '$lib/game/simulation/battle';
import { createDeploymentSession } from '$lib/game/simulation/deployment';
import { createInputController } from '$lib/game/input/createInputController';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialQuest } from '$lib/game/simulation/quest';
import { createInitialGameState, stepGame, toHudSnapshot } from '$lib/game/simulation/state';
import type { BattleIntent, InputSnapshot } from '$lib/game/simulation/types';
import { battleLayout } from './layout';
import { createDeploymentHud, createHudHost } from './battleFixture';
import DeploymentHud from './DeploymentHud.svelte';
import './hud.css';

const IDLE_INPUT: InputSnapshot = {
	moveX: 0,
	moveZ: 0,
	dash: false,
	interact: false,
	pause: false,
	toggleInventory: false,
	battleIntents: [],
	reducedMotion: true
};

function overlap(a: DOMRect, b: DOMRect): boolean {
	return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function card(id: DiscipleId): HTMLElement {
	return document.querySelector<HTMLElement>(`[data-testid="deployment-card-${id}"]`)!;
}

describe('DeploymentHud', () => {
	it('renders the banner, grouped opponents and all six cards with both arts and states', async () => {
		const deployment = createDeploymentHud((session) => {
			session.placements.lu = { x: 2, z: 2 };
		});
		const view = render(DeploymentHud, {
			props: {
				deployment,
				isPaused: false,
				onIntent: () => {},
				onSceneFocus: () => {}
			}
		});
		try {
			await expect.element(page.getByTestId('deployment-banner')).toHaveTextContent('布阵');
			await expect.element(page.getByTestId('deployment-banner')).toHaveTextContent('Deployment');
			await expect
				.element(page.getByTestId('deployment-banner'))
				.toHaveTextContent('Win the squad practice');
			await expect
				.element(page.getByTestId('deployment-prompt'))
				.toHaveTextContent('Select an ally');

			await expect
				.element(page.getByTestId('deployment-opponents'))
				.toHaveTextContent('Opponents · 5');
			const groups = page.getByTestId('deployment-opponent-group').all();
			expect(groups).toHaveLength(3);
			const rows = groups.map((group) => group.element().textContent ?? '');
			expect(rows[0]).toContain('Senior Disciple');
			expect(rows[0]).toContain('Guardian');
			expect(rows[0]).toContain('Monk Staff');
			expect(rows[1]).toContain('3×');
			expect(rows[1]).toContain('Sparring Disciple');
			expect(rows[1]).toContain('Aggressor');
			expect(rows[1]).toContain('Stone Palm');
			expect(rows[1]).toContain('Sect Breathing Method');
			expect(rows[2]).toContain('Dart Thrower');
			expect(rows[2]).toContain('Marksman');

			const cards = document.querySelectorAll('[data-testid^="deployment-card-"]');
			expect(cards).toHaveLength(6);
			const arts: Record<DiscipleId, string[]> = {
				hero: ['Sect Sword Form', 'Sect Breathing Method'],
				lu: ['Sect Sword Form', 'Iron Body'],
				mei: ['Willow Darts', 'Flowing Cloud Steps'],
				shi: ['Monk Staff', 'Iron Body'],
				lan: ['Sect Sword Form', 'Flowing Cloud Steps'],
				tao: ['Willow Darts', 'Sect Breathing Method']
			};
			for (const [id, names] of Object.entries(arts) as [DiscipleId, string[]][]) {
				for (const name of names) {
					expect(card(id).textContent, `${id} missing ${name}`).toContain(name);
				}
			}

			await expect
				.element(page.getByTestId('deployment-state-hero'))
				.toHaveTextContent('Always fights');
			await expect.element(page.getByTestId('deployment-state-lu')).toHaveTextContent('Placed');
			await expect.element(page.getByTestId('deployment-state-mei')).toHaveTextContent('Reserve');
			expect(card('lu').dataset.cell).toBe('2,2');
			expect(card('mei').dataset.cell).toBe('');
			await expect.element(page.getByTestId('deployment-count')).toHaveTextContent('2 / 5');
			await expect.element(page.getByTestId('deployment-begin')).toHaveTextContent('Begin battle');
			await expect.element(page.getByTestId('deployment-return')).toHaveTextContent('Return');

			// Hero and Lu reuse the authored ink portraits; companions get their hanzi medallions.
			for (const id of ['hero', 'lu'] as const) {
				expect(card(id).querySelector('.portrait')).not.toBeNull();
				expect(card(id).querySelector('.fallback')).toBeNull();
			}
			const medallions: [DiscipleId, string][] = [
				['mei', '梅'],
				['shi', '石'],
				['lan', '岚'],
				['tao', '陶']
			];
			for (const [id, glyph] of medallions) {
				expect(card(id).querySelector('.portrait')).toBeNull();
				expect(card(id).querySelector('.fallback')?.textContent).toBe(glyph);
			}

			view.rerender({
				deployment: createDeploymentHud((session) => {
					session.selectedDiscipleId = 'mei';
				})
			});
			await expect.element(page.getByTestId('deployment-state-mei')).toHaveTextContent('Placing');
			await expect
				.element(page.getByTestId('deployment-select-mei'))
				.toHaveAttribute('aria-pressed', 'true');
		} finally {
			await view.unmount();
		}
	});

	it('emits selection, Reserve, Begin and Return intents and never offers to reserve the hero', async () => {
		const deployment = createDeploymentHud((session) => {
			session.placements.lu = { x: 2, z: 2 };
		});
		const onIntent = vi.fn();
		const onSceneFocus = vi.fn();
		const view = render(DeploymentHud, {
			props: { deployment, isPaused: false, onIntent, onSceneFocus }
		});
		try {
			await page.getByTestId('deployment-select-mei').click();
			expect(onIntent).toHaveBeenCalledWith({ type: 'selectDisciple', discipleId: 'mei' });
			expect(onSceneFocus).toHaveBeenCalledOnce();

			await page.getByTestId('deployment-reserve-lu').click();
			expect(onIntent).toHaveBeenCalledWith({ type: 'reserveDisciple', discipleId: 'lu' });

			await page.getByTestId('deployment-begin').click();
			expect(onIntent).toHaveBeenLastCalledWith({ type: 'beginBattle' });

			await page.getByTestId('deployment-return').click();
			expect(onIntent).toHaveBeenLastCalledWith({ type: 'return' });

			expect(page.getByTestId('deployment-reserve-hero').all()).toHaveLength(0);
			await expect.element(page.getByTestId('deployment-reserve-mei')).toBeDisabled();
			await expect.element(page.getByTestId('deployment-reserve-lu')).not.toBeDisabled();
			await expect
				.element(page.getByTestId('deployment-select-hero'))
				.toHaveAttribute(
					'aria-label',
					'Initiate, Always fights, Sect Sword Form, Sect Breathing Method'
				);
		} finally {
			await view.unmount();
		}
	});

	it('keeps Begin available while a card is placing', async () => {
		const deployment = createDeploymentHud((session) => {
			session.selectedDiscipleId = 'mei';
		});
		const onIntent = vi.fn();
		render(DeploymentHud, {
			props: { deployment, isPaused: false, onIntent, onSceneFocus: () => {} }
		});
		await expect
			.element(page.getByTestId('deployment-select-mei'))
			.toHaveAttribute('aria-pressed', 'true');
		await expect.element(page.getByTestId('deployment-begin')).not.toBeDisabled();
		await page.getByTestId('deployment-begin').click();
		expect(onIntent).toHaveBeenCalledWith({ type: 'beginBattle' });
	});

	it('disables every control while paused', async () => {
		render(DeploymentHud, {
			props: {
				deployment: createDeploymentHud((session) => {
					session.placements.lu = { x: 2, z: 2 };
				}),
				isPaused: true,
				onIntent: () => {},
				onSceneFocus: () => {}
			}
		});
		for (const id of [
			'deployment-select-hero',
			'deployment-select-mei',
			'deployment-reserve-lu',
			'deployment-begin',
			'deployment-return'
		]) {
			await expect.element(page.getByTestId(id)).toBeDisabled();
		}
	});

	it('hands scene focus to the board from both pointer and keyboard card activation', async () => {
		const host = createHudHost(1180, 720, 'deployment');
		const scene = document.createElement('div');
		scene.tabIndex = 0;
		scene.style.cssText = 'position:absolute;inset:0';
		host.append(scene);
		const view = render(DeploymentHud, {
			target: host,
			props: {
				deployment: createDeploymentHud(),
				isPaused: false,
				onIntent: () => {},
				onSceneFocus: () => scene.focus({ preventScroll: true })
			}
		});
		try {
			await page.getByTestId('deployment-select-mei').click();
			expect(document.activeElement).toBe(scene);

			(page.getByTestId('deployment-select-lu').element() as HTMLButtonElement).focus();
			await userEvent.keyboard('{Enter}');
			expect(document.activeElement).toBe(scene);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('drives placement with Tab, Enter, arrows/WASD and Enter after the card hands focus back', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1180, 720);
		const host = createHudHost(1180, 720, 'deployment');
		const scene = document.createElement('div');
		scene.tabIndex = 0;
		scene.style.cssText = 'position:absolute;inset:0';
		host.append(scene);
		const input = createInputController(scene);
		const state = createInitialGameState(
			createStarterItemProgress(),
			createInitialQuest(),
			cloneRoster(FULL_ROSTER)
		);
		state.mode = { kind: 'battle', session: createDeploymentSession('practice_spar') };
		const session = state.mode.session;
		if (session.phase !== 'deployment') throw new Error('expected a deployment session');
		let sequence = 0;
		const send = (intent: BattleIntent) => {
			stepGame(state, IDLE_INPUT, 1 / 60, [{ type: 'battleIntent', intent, sequence: ++sequence }]);
		};
		const tick = () => {
			stepGame(state, input.getSnapshot(), 1 / 60);
		};
		const view = render(DeploymentHud, {
			target: host,
			props: {
				deployment: toHudSnapshot(state).deployment!,
				isPaused: false,
				onIntent: send,
				onSceneFocus: () => scene.focus({ preventScroll: true })
			}
		});
		try {
			scene.focus();
			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(page.getByTestId('deployment-select-hero').element());
			await userEvent.keyboard('{Enter}');
			expect(session.selectedDiscipleId).toBe('hero');
			// The card moved focus back to the board for the placement keys.
			expect(document.activeElement).toBe(scene);

			await userEvent.keyboard('d');
			tick();
			expect(session.cursor).toEqual({ x: 2, z: 3 });
			await userEvent.keyboard('{ArrowDown}');
			tick();
			expect(session.cursor).toEqual({ x: 2, z: 4 });
			await view.rerender({ deployment: toHudSnapshot(state).deployment! });
			expect(page.getByTestId('deployment-hud').element().dataset.cursor).toBe('2,4');

			await userEvent.keyboard('{Enter}');
			tick();
			expect(session.placements.hero).toEqual({ x: 2, z: 4 });
			await view.rerender({ deployment: toHudSnapshot(state).deployment! });

			// Escape clears the uncommitted selection first and only then pauses.
			await page.getByTestId('deployment-select-mei').click();
			expect(session.selectedDiscipleId).toBe('mei');
			await userEvent.keyboard('{Escape}');
			tick();
			expect(session.selectedDiscipleId).toBeNull();
			expect(state.paused).toBe(false);
			expect(document.activeElement).toBe(scene);
			await userEvent.keyboard('{Escape}');
			tick();
			expect(state.paused).toBe(true);
			await view.rerender({
				deployment: toHudSnapshot(state).deployment!,
				isPaused: true
			});
			await expect.element(page.getByTestId('deployment-begin')).toBeDisabled();
		} finally {
			input.dispose();
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it.each([
		{ width: 960, height: 640, columns: 3, rows: 2 },
		{ width: 1180, height: 720, columns: 6, rows: 1 },
		{ width: 1452, height: 900, columns: 6, rows: 1 },
		{ width: 1600, height: 900, columns: 6, rows: 1 }
	])(
		'keeps the banner, opponents, prompt and $columns x $rows card tray inside their bands at $width x $height',
		async ({ width, height, columns, rows }) => {
			const viewport = { width: window.innerWidth, height: window.innerHeight };
			await page.viewport(width, height);
			await document.fonts.load('10px "Cormorant Garamond"');
			await document.fonts.ready;
			const host = createHudHost(width, height, 'deployment');
			const view = render(DeploymentHud, {
				target: host,
				props: {
					deployment: createDeploymentHud(),
					isPaused: false,
					onIntent: () => {},
					onSceneFocus: () => {}
				}
			});
			try {
				const layout = battleLayout({ width, height }, 'deployment');
				const tray = host
					.querySelector<HTMLElement>('[data-testid="deployment-tray"]')!
					.getBoundingClientRect();
				const banner = host
					.querySelector<HTMLElement>('[data-testid="deployment-banner"]')!
					.getBoundingClientRect();
				const opponents = host
					.querySelector<HTMLElement>('[data-testid="deployment-opponents"]')!
					.getBoundingClientRect();
				const prompt = host
					.querySelector<HTMLElement>('[data-testid="deployment-prompt"]')!
					.getBoundingClientRect();

				expect(Math.round(tray.left)).toBe(layout.panels.inset);
				expect(Math.round(tray.right)).toBe(width - layout.panels.inset);
				expect(Math.round(tray.height)).toBe(layout.panels.tray.height);
				expect(Math.round(tray.width)).toBe(layout.panels.tray.width);
				expect(overlap(banner, opponents)).toBe(false);
				expect(banner.bottom).toBeLessThanOrEqual(layout.insets.top);
				expect(opponents.bottom).toBeLessThanOrEqual(layout.insets.top);
				expect(prompt.bottom).toBeLessThanOrEqual(tray.top + 0.5);

				const cards = [
					...host.querySelectorAll<HTMLElement>('[data-testid^="deployment-card-"]')
				].map((entry) => entry.getBoundingClientRect());
				expect(cards).toHaveLength(6);
				expect(new Set(cards.map((entry) => Math.round(entry.top))).size).toBe(rows);
				expect(new Set(cards.map((entry) => Math.round(entry.left))).size).toBe(columns);
				for (const entry of cards) {
					expect(entry.left).toBeGreaterThanOrEqual(tray.left);
					expect(entry.right).toBeLessThanOrEqual(tray.right);
					expect(entry.width).toBeLessThanOrEqual(layout.panels.tray.card.width + 0.5);
					expect(entry.width).toBeGreaterThanOrEqual(
						layout.panels.tray.card.width - (columns === 6 ? 3 : 0.5)
					);
					expect(entry.top).toBeGreaterThanOrEqual(tray.top);
					expect(entry.bottom).toBeLessThanOrEqual(tray.bottom);
				}
				const trayElement = host.querySelector<HTMLElement>('[data-testid="deployment-tray"]')!;
				const bannerElement = host.querySelector<HTMLElement>('[data-testid="deployment-banner"]')!;
				const opponentsElement = host.querySelector<HTMLElement>(
					'[data-testid="deployment-opponents"]'
				)!;
				expect(trayElement.scrollWidth).toBeLessThanOrEqual(trayElement.clientWidth + 1);
				expect(trayElement.scrollHeight).toBeLessThanOrEqual(trayElement.clientHeight + 1);
				expect(bannerElement.scrollWidth).toBeLessThanOrEqual(bannerElement.clientWidth + 1);
				expect(bannerElement.scrollHeight).toBeLessThanOrEqual(bannerElement.clientHeight + 1);
				expect(opponentsElement.scrollHeight).toBeLessThanOrEqual(
					opponentsElement.clientHeight + 1
				);
				for (const element of host.querySelectorAll<HTMLElement>(
					'[data-testid^="deployment-card-"]'
				)) {
					expect(element.scrollHeight).toBeLessThanOrEqual(element.clientHeight + 1);
				}
				for (const id of ['deployment-begin', 'deployment-return', 'deployment-count']) {
					const box = host
						.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
						.getBoundingClientRect();
					expect(box.left).toBeGreaterThanOrEqual(tray.left);
					expect(box.right).toBeLessThanOrEqual(tray.right);
					expect(box.top).toBeGreaterThanOrEqual(tray.top);
					expect(box.bottom).toBeLessThanOrEqual(tray.bottom);
				}
			} finally {
				await view.unmount();
				host.remove();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);
});
