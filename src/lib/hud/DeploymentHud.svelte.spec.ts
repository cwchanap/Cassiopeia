import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import {
	BAMBOO_SHRINE_GROVE_BOARD,
	ENCOUNTERS,
	FULL_ROSTER,
	boardFrame,
	cloneRoster,
	sectTrainingYardCellCentre,
	type DiscipleId,
	type FirstWinId,
	type PracticeGradeId
} from '$lib/game/simulation/battle';
import { createDeploymentSession } from '$lib/game/simulation/deployment';
import { createInputController } from '$lib/game/input/createInputController';
import { computeWuxiaCameraPose, projectWorldToScreen } from '$lib/game/render/camera';
import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
import { createInitialGameState, stepGame, toHudSnapshot } from '$lib/game/simulation/state';
import type {
	BattleIntent,
	DeploymentSession,
	GameState,
	HudSnapshot,
	InputSnapshot
} from '$lib/game/simulation/types';
import { battleLayout, getBattleInsets } from './layout';
import {
	createBanditDeploymentHud,
	createDeploymentHud,
	createDeploymentSnapshot,
	createHudHost
} from './battleFixture';
import DeploymentHud from './DeploymentHud.svelte';
import './hud.css';

const IDLE_INPUT: InputSnapshot = {
	moveX: 0,
	moveZ: 0,
	dash: false,
	interact: false,
	pause: false,
	toggleInventory: false,
	toggleArts: false,
	battleIntents: [],
	reducedMotion: true
};

let intentSequence = 0;

function createDeploymentState(): { game: GameState; session: DeploymentSession } {
	const game = createInitialGameState({ roster: cloneRoster(FULL_ROSTER) });
	game.mode = { kind: 'battle', session: createDeploymentSession('practice_spar') };
	if (game.mode.session.phase !== 'deployment') throw new Error('expected a deployment session');
	return { game, session: game.mode.session };
}

function applyIntents(game: GameState, ...intents: BattleIntent[]): HudSnapshot {
	stepGame(
		game,
		IDLE_INPUT,
		1 / 60,
		intents.map((intent) => ({ type: 'battleIntent' as const, intent, sequence: ++intentSequence }))
	);
	return toHudSnapshot(game);
}

function deploymentFrame(width = 1180, height = 720): WuxiaProjectionFrame {
	const viewport = { width, height };
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: { x: 0, z: 0 },
			active: { x: 0, z: 0 },
			width: 12,
			depth: 12,
			insets: getBattleInsets(viewport, 'deployment')
		}
	});
	return { pose, viewport };
}

function banditDeploymentFrame(width: number, height: number): WuxiaProjectionFrame {
	const viewport = { width, height };
	const board = boardFrame(BAMBOO_SHRINE_GROVE_BOARD);
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: board.centre,
			active: board.centre,
			width: board.width,
			depth: board.depth,
			insets: getBattleInsets(viewport, 'deployment')
		}
	});
	return { pose, viewport };
}

function overlap(a: DOMRect, b: DOMRect): boolean {
	return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function card(id: DiscipleId): HTMLElement {
	return document.querySelector<HTMLElement>(`[data-testid="deployment-card-${id}"]`)!;
}

describe('DeploymentHud', () => {
	it('draws a plain figure for a disciple who has no portrait yet', async () => {
		const deployment = createDeploymentHud();
		const view = render(DeploymentHud, {
			props: {
				deployment: {
					...deployment,
					roster: deployment.roster.map((entry) =>
						entry.discipleId === 'tao'
							? { ...entry, discipleId: 'new_recruit' as DiscipleId }
							: entry
					)
				},
				frame: null,
				isPaused: false,
				onIntent: () => {},
				onSceneFocus: () => {}
			}
		});
		try {
			expect(
				card('new_recruit' as DiscipleId).querySelector('[data-icon="figure"]')
			).not.toBeNull();
			expect(card('lu').querySelector('[data-icon="figure"]')).toBeNull();
		} finally {
			await view.unmount();
		}
	});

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
			await expect.element(page.getByTestId('deployment-banner')).toHaveTextContent('Deployment');
			await expect
				.element(page.getByTestId('deployment-banner'))
				.toHaveTextContent('Place up to 5 on jade cells');
			await expect
				.element(page.getByTestId('deployment-banner'))
				.not.toHaveTextContent('Win the squad practice');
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
				lu: ['Flowing Water Sabre', 'Iron Body'],
				mei: ['Willow Darts', 'Flowing Cloud Steps'],
				shi: ['Monk Staff', 'Iron Body'],
				lan: ['Cotton Palm', 'Flowing Cloud Steps'],
				tao: ['Vanguard Spear', 'Sect Breathing Method']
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

			// Every disciple draws a painted portrait; the hero and Lu stay on the village sheet and
			// the four companions come from the battle sheet.
			const sheets: [DiscipleId, 'village' | 'battle'][] = [
				['hero', 'village'],
				['lu', 'village'],
				['mei', 'battle'],
				['shi', 'battle'],
				['lan', 'battle'],
				['tao', 'battle']
			];
			for (const [id, atlas] of sheets) {
				const portrait = card(id).querySelector<HTMLElement>('.portrait');
				expect(portrait?.dataset.atlas).toBe(atlas);
				expect(card(id).querySelector('.fallback')).toBeNull();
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

	it('groups the bandit opponents into one Chief, four Blades and two Archers', async () => {
		const deployment = createBanditDeploymentHud();
		const host = createHudHost(1180, 720, 'deployment');
		const view = render(DeploymentHud, {
			target: host,
			props: { deployment, isPaused: false, onIntent: () => {}, onSceneFocus: () => {} }
		});
		try {
			await expect
				.element(page.getByTestId('deployment-opponents'))
				.toHaveTextContent('Opponents · 7');
			const groups = page.getByTestId('deployment-opponent-group').all();
			expect(groups).toHaveLength(3);
			const rows = groups.map((group) => group.element().textContent ?? '');
			expect(rows[0]).toContain('1×');
			expect(rows[0]).toContain('Bandit Chief');
			expect(rows[0]).toContain('Guardian');
			expect(rows[1]).toContain('4×');
			expect(rows[1]).toContain('Bandit Blade');
			expect(rows[1]).toContain('Aggressor');
			expect(rows[1]).toContain('Sect Sword Form');
			expect(rows[2]).toContain('2×');
			expect(rows[2]).toContain('Bandit Archer');
			expect(rows[2]).toContain('Marksman');
			expect(rows[2]).toContain('Willow Darts');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('names the encounter being deployed on the banner', async () => {
		const cases = [
			[createDeploymentHud(), 'Squad Practice'],
			[createBanditDeploymentHud(), 'Bandits at the Gate']
		] as const;
		for (const [deployment, name] of cases) {
			const host = createHudHost(1180, 720, 'deployment');
			const view = render(DeploymentHud, {
				target: host,
				props: { deployment, isPaused: false, onIntent: () => {}, onSceneFocus: () => {} }
			});
			try {
				await expect.element(page.getByTestId('deployment-banner')).toHaveTextContent(name);
				expect(host.querySelector('[data-testid="deployment-banner"] strong')?.textContent).toBe(
					name
				);
			} finally {
				await view.unmount();
				host.remove();
			}
		}
	});

	it('keeps a long encounter name to one line inside the fixed-height banner', async () => {
		const host = createHudHost(1180, 720, 'deployment');
		const deployment = {
			...createBanditDeploymentHud(),
			name: 'The Battle of the Whispering Bamboo Shrine Gate'
		};
		const view = render(DeploymentHud, {
			target: host,
			props: { deployment, isPaused: false, onIntent: () => {}, onSceneFocus: () => {} }
		});
		try {
			await document.fonts.load('600 16px "Cormorant Garamond"');
			await document.fonts.ready;
			const title = host.querySelector<HTMLElement>('[data-testid="deployment-banner"] strong')!;
			expect(title.textContent).toBe(deployment.name);
			const { height } = title.getBoundingClientRect();
			expect(height).toBeGreaterThan(0);
			expect(height).toBeLessThan(20);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		{ width: 752, height: 640 },
		{ width: 960, height: 640 },
		{ width: 1180, height: 720 },
		{ width: 1600, height: 900 }
	])(
		'keeps the banner title and instruction unclipped at $width x $height',
		async ({ width, height }) => {
			const viewport = { width: window.innerWidth, height: window.innerHeight };
			await page.viewport(width, height);
			const host = createHudHost(width, height, 'deployment');
			const view = render(DeploymentHud, {
				target: host,
				props: {
					deployment: createBanditDeploymentHud(),
					isPaused: false,
					onIntent: () => {},
					onSceneFocus: () => {}
				}
			});
			try {
				await document.fonts.load('600 16px "Cormorant Garamond"');
				await document.fonts.load('9px "Cormorant Garamond"');
				await document.fonts.ready;
				const lines = [
					...host.querySelectorAll<HTMLElement>(
						'[data-testid="deployment-banner"] strong, [data-testid="deployment-banner"] .banner-copy span'
					)
				];
				expect(lines).toHaveLength(2);
				const banner = host.querySelector<HTMLElement>('[data-testid="deployment-banner"]')!;
				const rightEdge =
					banner.getBoundingClientRect().right - parseFloat(getComputedStyle(banner).paddingRight);
				for (const line of lines) {
					expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth + 1);
					expect(line.getBoundingClientRect().right).toBeLessThanOrEqual(rightEdge + 0.5);
				}
			} finally {
				await view.unmount();
				host.remove();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);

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

	it('offers Cancel only for an active placement selection and emits the cancel intent', async () => {
		const selected = createDeploymentHud((session) => {
			session.selectedDiscipleId = 'mei';
		});
		const onIntent = vi.fn();
		const view = render(DeploymentHud, {
			props: { deployment: selected, isPaused: false, onIntent, onSceneFocus: () => {} }
		});
		try {
			await expect.element(page.getByTestId('deployment-cancel')).not.toBeDisabled();
			await page.getByTestId('deployment-cancel').click();
			expect(onIntent).toHaveBeenCalledWith({ type: 'cancel' });

			await view.rerender({
				deployment: createDeploymentHud(),
				isPaused: false,
				onIntent,
				onSceneFocus: () => {}
			});
			await expect.element(page.getByTestId('deployment-cancel')).toBeDisabled();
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
			'deployment-cancel',
			'deployment-return'
		]) {
			await expect.element(page.getByTestId(id)).toBeDisabled();
		}
	});

	it('projects a compact starting-health bar over every fixed opponent from the rendered frame', async () => {
		const snapshot = createDeploymentSnapshot();
		// The preview reads authored start data only; no battle/session combat state exists yet.
		expect(snapshot.battle).toBeNull();
		const deployment = snapshot.deployment!;
		expect(deployment.enemies.map((enemy) => enemy.maxHealth)).toEqual([100, 75, 75, 75, 70]);
		const host = createHudHost(1180, 720, 'deployment');
		const view = render(DeploymentHud, {
			target: host,
			props: {
				deployment,
				frame: deploymentFrame(),
				isPaused: false,
				onIntent: () => {},
				onSceneFocus: () => {}
			}
		});
		try {
			expect(host.querySelectorAll('[data-testid="deployment-opponent-bars"]')).toHaveLength(1);
			expect(host.querySelectorAll('[data-testid^="deployment-enemy-health-"]')).toHaveLength(
				deployment.enemies.length
			);
			for (const enemy of deployment.enemies) {
				const bar = host.querySelector<HTMLElement>(
					`[data-testid="deployment-enemy-health-${enemy.id}"]`
				)!;
				expect(bar.dataset.enemyId).toBe(enemy.id);
				expect(bar.dataset.health).toBe(String(enemy.maxHealth));
				expect(bar.dataset.maxHealth).toBe(String(enemy.maxHealth));
				expect(bar.getAttribute('aria-label')).toBe(
					`${enemy.name} starting health ${enemy.maxHealth} of ${enemy.maxHealth}`
				);
				expect(bar.getAttribute('role')).toBe('meter');
				expect(bar.getAttribute('aria-valuenow')).toBe(String(enemy.maxHealth));
				expect(bar.querySelector('.enemy-fill')).not.toBeNull();
				const rect = bar.getBoundingClientRect();
				expect(rect.left).toBeGreaterThanOrEqual(0);
				expect(rect.right).toBeLessThanOrEqual(1180);
				expect(rect.top).toBeGreaterThanOrEqual(0);
				expect(rect.bottom).toBeLessThanOrEqual(720);
			}

			const hidden = {
				...deployment,
				enemies: deployment.enemies.map((enemy, index) =>
					index === 0 ? { ...enemy, position: { x: 1000, z: 1000 } } : enemy
				)
			};
			await view.rerender({
				deployment: hidden,
				frame: deploymentFrame(),
				isPaused: false,
				onIntent: () => {},
				onSceneFocus: () => {}
			});
			expect(
				host.querySelector(`[data-testid="deployment-enemy-health-${deployment.enemies[0].id}"]`)
			).toBeNull();
			expect(host.querySelectorAll('[data-testid^="deployment-enemy-health-"]')).toHaveLength(
				deployment.enemies.length - 1
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('staggers overlapping opponent health bars at the supported 1024 x 560 viewport', async () => {
		const width = 1024;
		const height = 560;
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(width, height);
		const deployment = createBanditDeploymentHud();
		const host = createHudHost(width, height, 'deployment');
		const view = render(DeploymentHud, {
			target: host,
			props: {
				deployment,
				frame: banditDeploymentFrame(width, height),
				isPaused: false,
				onIntent: () => {},
				onSceneFocus: () => {}
			}
		});
		try {
			await document.fonts.load('8px "Cormorant Garamond"');
			await document.fonts.ready;
			const bars = deployment.enemies.map((enemy) => ({
				id: enemy.id,
				rect: host
					.querySelector<HTMLElement>(`[data-testid="deployment-enemy-health-${enemy.id}"]`)!
					.getBoundingClientRect()
			}));
			expect(bars).toHaveLength(7);
			for (const [index, first] of bars.entries()) {
				expect(first.rect.width, `${first.id} has no rendered width`).toBeGreaterThan(0);
				for (const second of bars.slice(index + 1)) {
					expect(overlap(first.rect, second.rect), `${first.id} overlaps ${second.id}`).toBe(false);
				}
			}
		} finally {
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('shows an occupied-cell rejection in the prompt slot instead of the placement prompt', async () => {
		const { game } = createDeploymentState();
		applyIntents(
			game,
			{ type: 'selectDisciple', discipleId: 'lu' },
			{ type: 'clickCell', cell: { x: 2, z: 2 } }
		);
		const snapshot = applyIntents(
			game,
			{ type: 'selectDisciple', discipleId: 'hero' },
			{ type: 'hoverCell', cell: { x: 2, z: 2 } },
			{ type: 'confirm' }
		);
		expect(game.itemFeedback).toBe('That starting cell is taken');
		const deployment = snapshot.deployment!;
		expect(deployment.placements.find((entry) => entry.discipleId === 'hero')?.cell).toEqual({
			x: 1,
			z: 3
		});
		const view = render(DeploymentHud, {
			props: {
				deployment,
				frame: deploymentFrame(),
				isPaused: false,
				feedback: snapshot.inventory.feedback,
				onIntent: () => {},
				onSceneFocus: () => {}
			}
		});
		try {
			const prompt = page.getByTestId('deployment-prompt');
			await expect.element(prompt).toHaveTextContent('That starting cell is taken');
			await expect.element(prompt).toHaveAttribute('role', 'alert');
			await expect.element(prompt).toHaveAttribute('data-rejected', 'true');
			expect(prompt.element().textContent).not.toContain('Select an ally');
			expect(document.querySelectorAll('[data-testid="deployment-prompt"]')).toHaveLength(1);
			expect(document.querySelectorAll('[data-testid="item-feedback"]')).toHaveLength(0);
		} finally {
			await view.unmount();
		}
	});

	it('activates Reserve with Enter through the native Tab path without confirming the board', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1180, 720);
		const host = createHudHost(1180, 720, 'deployment');
		const scene = document.createElement('div');
		scene.tabIndex = 0;
		scene.style.cssText = 'position:absolute;inset:0';
		host.append(scene);
		const input = createInputController(scene);
		const { game, session } = createDeploymentState();
		session.placements.lu = { x: 2, z: 2 };
		const send = (intent: BattleIntent) => {
			stepGame(game, IDLE_INPUT, 1 / 60, [
				{ type: 'battleIntent', intent, sequence: ++intentSequence }
			]);
		};
		const view = render(DeploymentHud, {
			target: host,
			props: {
				deployment: toHudSnapshot(game).deployment!,
				isPaused: false,
				onIntent: send,
				onSceneFocus: () => scene.focus({ preventScroll: true })
			}
		});
		try {
			scene.focus();
			// Past the four locked grade dots, which stay focusable.
			for (let tab = 0; tab < 4 + 3; tab += 1) await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(page.getByTestId('deployment-reserve-lu').element());
			await userEvent.keyboard('{Enter}');
			expect(session.placements.lu).toBeUndefined();
			expect(input.getSnapshot().battleIntents).toEqual([]);
		} finally {
			input.dispose();
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('shows the focus indicator on the card so overflow clipping cannot cut it', async () => {
		const host = createHudHost(1180, 720, 'deployment');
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
			const select = host.querySelector<HTMLButtonElement>(
				'[data-testid="deployment-select-hero"]'
			)!;
			select.focus();
			expect(document.activeElement).toBe(select);
			expect(getComputedStyle(card('hero')).boxShadow).toContain('rgb(233, 196, 106)');
			// The button's own ring is inset, so the card's overflow:hidden cannot clip it.
			expect(parseFloat(getComputedStyle(select).outlineOffset)).toBeLessThan(0);
		} finally {
			await view.unmount();
			host.remove();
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
		const state = createInitialGameState({ roster: cloneRoster(FULL_ROSTER) });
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
			// Past the four locked grade dots, which stay focusable.
			for (let tab = 0; tab < 4 + 1; tab += 1) await userEvent.keyboard('{Tab}');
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

				// Arts, states and the placement prompt stay legible at every supported size.
				for (const selector of [
					'[data-testid="deployment-card-hero"] .art',
					'[data-testid="deployment-state-hero"]'
				]) {
					const text = host.querySelector<HTMLElement>(selector)!;
					expect(parseFloat(getComputedStyle(text).fontSize)).toBeGreaterThanOrEqual(9);
				}
				const promptStyle = getComputedStyle(
					host.querySelector<HTMLElement>('[data-testid="deployment-prompt"]')!
				);
				expect(promptStyle.backgroundColor).not.toBe('');
				expect(promptStyle.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
				expect(promptStyle.backgroundColor).not.toBe('transparent');
				expect(promptStyle.borderTopWidth).toBe('1px');
			} finally {
				await view.unmount();
				host.remove();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);
});

describe('practice grade card', () => {
	function showCard(
		options: {
			grade?: PracticeGradeId;
			wins?: FirstWinId[];
			viewport?: { width: number; height: number };
			frame?: WuxiaProjectionFrame;
		} = {}
	) {
		const viewport = options.viewport ?? { width: 1180, height: 720 };
		const host = createHudHost(viewport.width, viewport.height, 'deployment');
		const onIntent = vi.fn();
		const onSceneFocus = vi.fn();
		const view = render(DeploymentHud, {
			target: host,
			props: {
				deployment: createDeploymentHud((session) => {
					session.grade = options.grade ?? 1;
				}, options.wins),
				frame: options.frame ?? null,
				isPaused: false,
				onIntent,
				onSceneFocus
			}
		});
		const find = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
		return {
			onIntent,
			onSceneFocus,
			find,
			card: find('practice-grade')!,
			async close() {
				await view.unmount();
				host.remove();
			}
		};
	}

	it('shows the five dots, the opponents strength and both rewards', async () => {
		const shown = showCard({ grade: 2, wins: ['practice_spar'] });
		try {
			const dots = [...shown.card.querySelectorAll<HTMLElement>('[data-status]')];
			expect(dots.map((dot) => dot.dataset.status)).toEqual([
				'won',
				'open',
				'locked',
				'locked',
				'locked'
			]);
			expect(dots.map((dot) => dot.getAttribute('aria-label'))).toEqual([
				'Grade 1, won',
				'Grade 2, open',
				'Grade 3, locked',
				'Grade 4, locked',
				'Grade 5, locked'
			]);
			expect(dots.map((dot) => dot.getAttribute('aria-current'))).toEqual([
				null,
				'true',
				null,
				null,
				null
			]);
			expect(shown.find('practice-grade-health')!.textContent).toContain('×1.2');
			expect(shown.find('practice-grade-power')!.textContent).toContain('+1');
			expect(shown.find('practice-grade-stage')!.textContent).toMatch(/4\s*Adept/);
			expect(shown.find('practice-first-win')!.textContent).toContain('60');
			expect(shown.find('practice-first-win')!.dataset.bright).toBe('true');
			expect(shown.find('practice-repeat-win')!.textContent).toContain('15');
			expect(shown.find('practice-repeat-win')!.dataset.bright).toBe('false');
		} finally {
			await shown.close();
		}
	});

	it('keeps only the repeat reward bright once the first win is claimed', async () => {
		const shown = showCard({ grade: 1, wins: ['practice_spar'] });
		try {
			expect(shown.find('practice-first-win')!.dataset.bright).toBe('false');
			expect(shown.find('practice-repeat-win')!.dataset.bright).toBe('true');
		} finally {
			await shown.close();
		}
	});

	it('steps with the arrows, jumps with a dot and hands the keyboard back to the board', async () => {
		const shown = showCard({ grade: 2, wins: ['practice_spar', 'practice_spar_2'] });
		try {
			for (const id of ['practice-grade-previous', 'practice-grade-next', 'practice-grade-1']) {
				shown.find(id)!.click();
			}
			expect(shown.onIntent.mock.calls).toEqual([
				[{ type: 'stepGrade', by: -1 }],
				[{ type: 'stepGrade', by: 1 }],
				[{ type: 'pickGrade', grade: 1 }]
			]);
			expect(shown.onSceneFocus).toHaveBeenCalledTimes(3);
			expect((shown.find('practice-grade-2') as HTMLButtonElement).disabled).toBe(true);
		} finally {
			await shown.close();
		}
	});

	it('marks a locked dot as disabled, yet lets a click ask what opens it', async () => {
		const shown = showCard();
		try {
			const pressable = [...shown.card.querySelectorAll('button:not(:disabled)')];
			expect(pressable.map((button) => button.getAttribute('data-testid'))).toEqual(
				[2, 3, 4, 5].map((grade) => `practice-grade-${grade}`)
			);
			for (const dot of pressable) expect(dot.getAttribute('aria-disabled')).toBe('true');
			shown.find('practice-grade-3')!.click();
			expect(shown.onIntent.mock.calls).toEqual([[{ type: 'pickGrade', grade: 3 }]]);
		} finally {
			await shown.close();
		}
	});

	it('belongs to Squad Practice only', async () => {
		const host = createHudHost(1180, 720);
		const view = render(DeploymentHud, {
			target: host,
			props: {
				deployment: createBanditDeploymentHud(),
				isPaused: false,
				onIntent: () => {},
				onSceneFocus: () => {}
			}
		});
		try {
			expect(host.querySelector('[data-testid="practice-grade"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		{ width: 1600, height: 900 },
		{ width: 1180, height: 720 },
		{ width: 960, height: 640 },
		{ width: 752, height: 640 }
	])('covers no panel, starting cell or opponent at $width x $height', async (viewport) => {
		const { board, startingCells } = ENCOUNTERS.practice_spar;
		const { centre, width, depth } = boardFrame(board);
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			viewport,
			battle: {
				centre,
				active: centre,
				width,
				depth,
				insets: getBattleInsets(viewport, 'deployment')
			}
		});
		const shown = showCard({
			grade: 5,
			wins: ['practice_spar', 'practice_spar_2', 'practice_spar_3', 'practice_spar_4'],
			viewport,
			frame: { pose, viewport }
		});
		try {
			const box = shown.card.getBoundingClientRect();
			for (const id of ['banner', 'opponents', 'tray', 'prompt']) {
				const other = shown.find(`deployment-${id}`)!.getBoundingClientRect();
				expect(overlap(box, other), id).toBe(false);
			}
			const bars = [...document.querySelectorAll('.enemy-health')];
			expect(bars).toHaveLength(5);
			for (const bar of bars) expect(overlap(box, bar.getBoundingClientRect())).toBe(false);

			const origin = shown.card.closest('.deployment-hud')!.getBoundingClientRect();
			for (const cell of startingCells) {
				const { x, y } = projectWorldToScreen(
					{ ...sectTrainingYardCellCentre(cell, board), y: 0 },
					pose,
					viewport
				);
				const inside = x + origin.left > box.left && y + origin.top < box.bottom;
				expect(inside, `${cell.x},${cell.z}`).toBe(false);
			}
			// The dots keep their size, in one row between the arrows.
			const dots = [...shown.card.querySelectorAll('[data-status]')].map((dot) =>
				dot.getBoundingClientRect()
			);
			const size = viewport.width >= 1180 ? 32 : 24;
			for (const dot of dots)
				expect([dot.width, dot.height, dot.top]).toEqual([size, size, dots[0].top]);
			const row = [
				shown.find('practice-grade-previous')!.getBoundingClientRect(),
				...dots,
				shown.find('practice-grade-next')!.getBoundingClientRect()
			];
			for (const [index, part] of row.slice(1).entries()) {
				expect(part.left).toBeGreaterThan(row[index].right);
			}
			// Nothing inside the card is clipped or spills over its edge.
			expect(shown.card.scrollWidth).toBeLessThanOrEqual(shown.card.clientWidth);
			expect(shown.card.scrollHeight).toBeLessThanOrEqual(shown.card.clientHeight);
		} finally {
			await shown.close();
		}
	});
});
