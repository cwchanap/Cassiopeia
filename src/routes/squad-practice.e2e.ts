import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
	computeWuxiaCameraPose,
	projectWorldToScreen,
	type WuxiaViewport
} from '$lib/game/render/camera';
import { battleLayout, getBattleInsets } from '$lib/hud/layout';
import {
	DISCIPLES,
	ENCOUNTERS,
	EXTERNAL_ARTS,
	FULL_ROSTER,
	INTERNAL_ARTS,
	SECT_TRAINING_YARD_CELL_SIZE,
	SECT_TRAINING_YARD_ORIGIN,
	cloneRoster,
	createBattle,
	createEncounterSetup,
	sectTrainingYardCellCentre,
	sectTrainingYardDimensions,
	type Cell
} from '$lib/game/simulation/battle';
import { ITEM_CATALOG, createStarterItemProgress } from '$lib/game/simulation/items';
import { PRACTICE_DEPLOYMENT, PRACTICE_TACTIC } from '$lib/game/simulation/practiceTactic';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import { QUEST_STEPS } from '$lib/game/simulation/villageContent';
import { holdKeys } from '$lib/test-harness/heldKeys';
import type { BattleIntent } from '$lib/game/simulation/types';

// The one dedicated full-browser five-discipline victory. It seeds a valid v5 completed-quest
// save only to skip the first-day journey, then deploys, fights and wins through public DOM and
// keyboard input with the authored stepGame tactic. Software WebGL needs the whole budget.
const PRACTICE_TEST_TIMEOUT = 900_000;
// The practice journey runs at the smallest supported combat viewport to keep software WebGL
// affordable; deployment and the victory result are captured at both reference sizes and then
// this viewport is restored.
const VIEWPORT = { width: 960, height: 640 };
const REFERENCE_SIZES = [
	{ width: 1600, height: 900 },
	{ width: 1180, height: 720 }
];

const YARD = sectTrainingYardDimensions(ENCOUNTERS.practice_spar.board.terrain);
const BOARD_WIDTH = YARD.columns * SECT_TRAINING_YARD_CELL_SIZE;
const BOARD_DEPTH = YARD.rows * SECT_TRAINING_YARD_CELL_SIZE;
const BOARD_CENTRE = {
	x: SECT_TRAINING_YARD_ORIGIN.x + BOARD_WIDTH / 2,
	z: SECT_TRAINING_YARD_ORIGIN.z + BOARD_DEPTH / 2
};
const SKILLED_DISCIPLES = ['hero', 'lu', 'mei', 'shi', 'tao'] as const;
const TACTIC_KEYS: Record<BattleIntent['type'], string | undefined> = {
	moveMode: 'm',
	selectMove: undefined,
	guard: 'g',
	gatherQi: 'q',
	cursor: undefined,
	confirm: 'Enter',
	hoverCell: undefined,
	clickCell: undefined,
	pointerExit: undefined,
	selectDisciple: undefined,
	reserveDisciple: undefined,
	beginBattle: undefined,
	faceMode: 'e',
	useQuickSlot: undefined,
	cancel: undefined,
	retry: 'r',
	return: undefined
};

type BoardRead = {
	round: number;
	active: string | null;
	phase: string | null;
	selection: string | null;
	result: string | null;
	fighters: Record<string, { side: string; health: number; maxHealth: number; qi: number }>;
};

type DeploymentRead = {
	count: number;
	selected: string;
	cursor: string;
	rejected: boolean;
	cards: Record<
		string,
		{ placed: boolean; cell: string; selected: boolean; disabled: boolean; state: string }
	>;
};

async function attachHudShot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	const shotPath = testInfo.outputPath(`${name}.png`);
	await page.screenshot({ path: shotPath });
	await testInfo.attach(name, { path: shotPath, contentType: 'image/png' });
}

/** The fixed deployment pose centres the board with no fighter follow, so it is projectable. */
function deploymentPoint(cell: Cell, viewport: WuxiaViewport) {
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: BOARD_CENTRE,
			active: BOARD_CENTRE,
			width: BOARD_WIDTH,
			depth: BOARD_DEPTH,
			insets: getBattleInsets(viewport, 'deployment')
		}
	});
	return projectWorldToScreen(
		{ ...sectTrainingYardCellCentre(cell, ENCOUNTERS.practice_spar.board), y: 0 },
		pose,
		viewport
	);
}

test.use({ viewport: VIEWPORT });

test('deploys five disciples, wins the practice through the authored tactic, and persists its first-win manual', async ({
	page
}, testInfo) => {
	test.setTimeout(PRACTICE_TEST_TIMEOUT);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	// A valid completed-quest roster; Lan's saved internal art deliberately differs from the
	// catalog default so a reload can prove the exact saved roster is preserved verbatim.
	const rosterSeed = cloneRoster(FULL_ROSTER).map((entry) =>
		entry.discipleId === 'lan' ? { ...entry, internalArtId: 'iron_body' as const } : entry
	);
	const progress = {
		items: createStarterItemProgress(),
		quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
		// The full roster unlocks the bandits line, so its errand is seeded complete.
		questLines: {
			...createInitialQuestLines(),
			bandits_at_the_gate: { stepIndex: 1, stepProgress: 0 }
		},
		roster: rosterSeed,
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		firstWinsClaimed: []
	};
	// The engine's own opening initiative order; the HUD must render this exact sequence.
	const expectedOpeningOrder = createBattle(
		createEncounterSetup(
			'practice_spar',
			PRACTICE_DEPLOYMENT,
			cloneRoster(rosterSeed),
			progress.items
		)
	).state.turnOrder;
	await page.addInitScript((seed) => {
		// Genuinely one-shot across reloads: a reappearing fixture must never repair a v5 save
		// the game deleted during victory or Return. Only the first navigation seeds.
		if (sessionStorage.getItem('squad-practice-seeded') === '1') return;
		sessionStorage.setItem('squad-practice-seeded', '1');
		localStorage.setItem('cassiopeia.gameProgress.v5', JSON.stringify(seed));
	}, progress);
	await page.goto('/');

	const prompt = page.getByTestId('game-prompt');
	const deployment = page.getByTestId('deployment-hud');
	const battleHud = page.getByTestId('battle-hud');
	const result = page.getByTestId('battle-result');
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expect(page.getByTestId('objective-chip')).toContainText('free roam');
	await expect(page.locator('canvas.wuxia-canvas')).not.toHaveAttribute('data-assets', 'loading', {
		timeout: 120_000
	});
	await expect(page.locator('canvas.wuxia-canvas')).toHaveAttribute('data-assets', 'ready');

	// Pace real RAF/render frames from here on; every documented wait advances one game frame.
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000);
	const advanceFrame = () => page.clock.fastForward(50);

	const readDeployment = (): Promise<DeploymentRead> =>
		page.evaluate(() => {
			const panel = document.querySelector<HTMLElement>('[data-testid="deployment-hud"]');
			if (!panel) throw new Error('deployment HUD is missing');
			const cards: DeploymentRead['cards'] = {};
			for (const card of document.querySelectorAll<HTMLElement>(
				'[data-testid^="deployment-card-"]'
			)) {
				const discipleId = card.dataset.disciple ?? '';
				const select = card.querySelector<HTMLButtonElement>(
					`[data-testid="deployment-select-${discipleId}"]`
				);
				cards[discipleId] = {
					placed: card.dataset.placed === 'true',
					cell: card.dataset.cell ?? '',
					selected: card.dataset.selected === 'true',
					disabled: select?.disabled ?? true,
					state:
						card.querySelector<HTMLElement>(`[data-testid="deployment-state-${discipleId}"]`)
							?.textContent ?? ''
				};
			}
			return {
				count: Number(panel.dataset.count ?? 0),
				selected: panel.dataset.selected ?? '',
				cursor: panel.dataset.cursor ?? '',
				rejected:
					document
						.querySelector<HTMLElement>('[data-testid="deployment-prompt"]')
						?.getAttribute('data-rejected') === 'true',
				cards
			};
		});

	const readBoard = (): Promise<BoardRead> =>
		page.evaluate(() => {
			const hud = document.querySelector<HTMLElement>('[data-testid="battle-hud"]');
			const fighters: BoardRead['fighters'] = {};
			for (const card of document.querySelectorAll<HTMLElement>(
				'[data-testid^="battle-plate-card-"]'
			)) {
				const id = card.dataset.fighterId ?? '';
				const meter = card.querySelector<HTMLMeterElement>('meter');
				const fill = card.querySelector<HTMLElement>('.qi-fill');
				fighters[id] = {
					side: card.dataset.side ?? '',
					health: meter?.value ?? 0,
					maxHealth: meter?.max ?? 0,
					qi: fill ? parseFloat(fill.style.width) : 0
				};
			}
			return {
				round: Number(
					(document.querySelector('[data-testid="battle-round"]')?.textContent ?? '').replace(
						/\D/g,
						''
					)
				),
				active: hud?.dataset.active ?? null,
				phase: hud?.getAttribute('data-phase') ?? null,
				selection: hud?.getAttribute('data-selection-mode') ?? null,
				result:
					document
						.querySelector<HTMLElement>('[data-testid="battle-result"]')
						?.getAttribute('data-outcome') ?? null,
				fighters
			};
		});

	const settleCanvas = async (size: { width: number; height: number }) => {
		await expect
			.poll(
				async () => {
					await advanceFrame();
					return page.locator('canvas.wuxia-canvas').evaluate((element, viewport) => {
						const canvas = element as HTMLCanvasElement;
						const ratio = Math.min(window.devicePixelRatio, 2);
						return (
							canvas.clientWidth === viewport.width &&
							canvas.clientHeight === viewport.height &&
							canvas.width === Math.floor(viewport.width * ratio) &&
							canvas.height === Math.floor(viewport.height * ratio)
						);
					}, size);
				},
				{ timeout: 60_000, intervals: [0] }
			)
			.toBe(true);
		// The route derives the phase variables from the same rendered frame; read the shared
		// layout value instead of assuming the Svelte update landed with the canvas.
		const phase = (await deployment.count()) > 0 ? 'deployment' : 'combat';
		const expected = battleLayout(size, phase);
		const variable = phase === 'deployment' ? '--deployment-tray-height' : '--battle-forecast-lane';
		await expect
			.poll(() =>
				page.evaluate((name) => {
					const hudLayer = document.querySelector<HTMLElement>('.hud-layer');
					return hudLayer ? getComputedStyle(hudLayer).getPropertyValue(name).trim() : '';
				}, variable)
			)
			.toBe(expected.cssVars[variable]);
		await advanceFrame();
	};

	const cellClick = async (cell: Cell) => {
		const viewport = page.viewportSize();
		if (!viewport) throw new Error('viewport is missing');
		const canvas = await page.locator('canvas.wuxia-canvas').boundingBox();
		if (!canvas) throw new Error('scene canvas is missing');
		const projected = deploymentPoint(cell, viewport);
		expect(projected.inView).toBe(true);
		await page.mouse.click(canvas.x + projected.x, canvas.y + projected.y);
		await advanceFrame();
	};

	const expectCellHit = async (cell: Cell, label: string) => {
		const viewport = page.viewportSize();
		if (!viewport) throw new Error('viewport is missing');
		const canvas = await page.locator('canvas.wuxia-canvas').boundingBox();
		if (!canvas) throw new Error('scene canvas is missing');
		const projected = deploymentPoint(cell, viewport);
		const hit = await page.evaluate(
			({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null,
			{ x: canvas.x + projected.x, y: canvas.y + projected.y }
		);
		expect(hit, `${label} at ${viewport.width}x${viewport.height}`).toBe('CANVAS');
	};

	const selectCard = async (discipleId: string) => {
		await page.getByTestId(`deployment-select-${discipleId}`).click();
		await advanceFrame();
	};

	const expectPlacement = async (
		expected: Record<string, { placed: boolean; cell: string }>,
		count: number
	) => {
		const deploymentState = await readDeployment();
		expect(deploymentState.count).toBe(count);
		for (const [discipleId, card] of Object.entries(expected)) {
			expect(deploymentState.cards[discipleId], discipleId).toMatchObject(card);
		}
		return deploymentState;
	};

	// Approaching Lu through the real village UI opens his completed-quest practice lines.
	await holdKeys(page.keyboard, ['s', 'd'], async () => {
		await expect
			.poll(
				async () => {
					await advanceFrame();
					return prompt.count();
				},
				{ timeout: 120_000, intervals: [0] }
			)
			.toBe(1);
		await expect(prompt).toHaveText('Press E to speak with Senior Brother Lu');
	});
	await page.keyboard.press('e');
	await advanceFrame();
	await expect(prompt).toContainText('So the initiate can hold a blade');
	await page.keyboard.press('e');
	await advanceFrame();
	await expect(prompt).toContainText('bring the others and we will drill as a squad');
	await page.keyboard.press('e');
	await advanceFrame();
	await advanceFrame();

	// Deployment opens on the authored roster with only the hero committed.
	await expect(deployment).toBeVisible();
	await expect(page.getByTestId('deployment-banner')).toContainText('Deployment');
	await expect(page.getByTestId('deployment-banner')).toContainText(
		'Place up to 5 disciples on jade cells'
	);
	await expect(page.getByTestId('deployment-opponents')).toContainText('Opponents · 5');
	await expect(page.getByTestId('deployment-count')).toContainText('1 / 5');
	await expect(page.getByTestId('deployment-prompt')).toHaveText(
		'Select an ally · Enter begins the battle'
	);
	// No initiative exists before Begin.
	await expect(page.getByTestId('battle-turn-order')).toHaveCount(0);
	await expect(page.getByTestId('battle-hud')).toHaveCount(0);
	const initial = await readDeployment();
	expect(initial.cards.hero).toMatchObject({
		placed: true,
		cell: '1,3',
		state: 'Always fights'
	});
	for (const discipleId of ['lu', 'mei', 'shi', 'lan', 'tao']) {
		expect(initial.cards[discipleId]).toMatchObject({ placed: false, state: 'Reserve' });
	}
	// Every card carries the saved identity and both arts.
	for (const entry of rosterSeed) {
		const card = page.getByTestId(`deployment-card-${entry.discipleId}`);
		await expect(card).toContainText(DISCIPLES[entry.discipleId].name);
		await expect(card).toContainText(EXTERNAL_ARTS[entry.externalArtId].name);
		await expect(card).toContainText(INTERNAL_ARTS[entry.internalArtId].name);
	}

	// Pointer placement: Junior Sister Mei takes the first jade cell.
	await selectCard('mei');
	await expect(deployment).toHaveAttribute('data-selected', 'mei');
	await expect(page.getByTestId('deployment-state-mei')).toHaveText('Placing');
	await expect(page.getByTestId('deployment-card-mei')).toHaveAttribute('data-selected', 'true');
	await cellClick(PRACTICE_DEPLOYMENT.mei!);
	await expectPlacement({ mei: { placed: true, cell: '1,2' } }, 2);

	// Keyboard placement: Senior Brother Lu takes the second-column middle cell.
	await selectCard('lu');
	expect(
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid)
	).toBe('scene-host');
	await page.keyboard.press('ArrowRight');
	await advanceFrame();
	await expect(deployment).toHaveAttribute('data-cursor', '2,2');
	await page.keyboard.press('Enter');
	await advanceFrame();
	await expectPlacement({ lu: { placed: true, cell: '2,2' } }, 3);

	// Repositioning: place Brother Shi low, then move him to the authored (2,4) cell.
	await selectCard('shi');
	await cellClick({ x: 1, z: 4 });
	await expectPlacement({ shi: { placed: true, cell: '1,4' } }, 4);
	await selectCard('shi');
	await page.keyboard.press('ArrowRight');
	await advanceFrame();
	await expect(deployment).toHaveAttribute('data-cursor', '2,4');
	await page.keyboard.press('Enter');
	await advanceFrame();
	await expectPlacement({ shi: { placed: true, cell: '2,4' } }, 4);

	// Place Brother Tao, then reserve and re-place Senior Brother Lu inside the five-fighter cap.
	await selectCard('tao');
	await cellClick(PRACTICE_DEPLOYMENT.tao!);
	await expectPlacement({ tao: { placed: true, cell: '2,3' } }, 5);

	// Reserve and re-place inside the five-fighter cap.
	await page.getByTestId('deployment-reserve-lu').click();
	await advanceFrame();
	let five = await expectPlacement({}, 4);
	expect(five.cards.lu).toMatchObject({ placed: false, state: 'Reserve', disabled: false });
	await selectCard('lu');
	await page.keyboard.press('ArrowUp');
	await advanceFrame();
	await expect(deployment).toHaveAttribute('data-cursor', '2,2');
	await page.keyboard.press('Enter');
	await advanceFrame();
	five = await expectPlacement({ lu: { placed: true, cell: '2,2' } }, 5);
	expect(five.cards.shi).toMatchObject({ placed: true, cell: '2,4' });
	expect(five.cards.mei).toMatchObject({ placed: true, cell: '1,2' });
	expect(five.cards.tao).toMatchObject({ placed: true, cell: '2,3' });
	expect(five.cards.hero).toMatchObject({ placed: true, cell: '1,3' });
	// Lan is the sixth roster member and stays a reserve at the cap.
	expect(five.cards.lan).toMatchObject({ placed: false, state: 'Reserve', disabled: true });

	// Gold selection on a placed ally; Begin stays enabled while placing.
	await selectCard('lu');
	await expect(page.getByTestId('deployment-begin')).toBeEnabled();
	const goldBorder = await page.evaluate(() => {
		const card = document.querySelector<HTMLElement>('[data-testid="deployment-card-lu"]');
		const hudLayer = document.querySelector<HTMLElement>('.hud-layer');
		if (!card || !hudLayer) throw new Error('selection card is missing');
		const token = getComputedStyle(hudLayer).getPropertyValue('--gold').trim();
		const hex = /^#([0-9a-f]{6})$/i.exec(token);
		const expected = hex
			? `rgb(${parseInt(hex[1].slice(0, 2), 16)}, ${parseInt(hex[1].slice(2, 4), 16)}, ${parseInt(
					hex[1].slice(4, 6),
					16
				)})`
			: token;
		return { border: getComputedStyle(card).borderTopColor, expected };
	});
	expect(goldBorder.border).toBe(goldBorder.expected);

	const expectDeploymentGeometry = async (size: { width: number; height: number }) => {
		const expected = battleLayout(size, 'deployment');
		expect(expected.supported).toBe(true);
		const panel = async (testId: string) => {
			const box = await page.getByTestId(testId).boundingBox();
			if (!box) throw new Error(`${testId} is missing at ${size.width}x${size.height}`);
			return box;
		};
		const [banner, opponents, tray] = await Promise.all([
			panel('deployment-banner'),
			panel('deployment-opponents'),
			panel('deployment-tray')
		]);
		const tolerance = 1.5;
		expect(Math.abs(banner.x + banner.width / 2 - size.width / 2)).toBeLessThanOrEqual(tolerance);
		expect(Math.abs(banner.y - expected.panels.inset)).toBeLessThanOrEqual(tolerance);
		expect(Math.abs(banner.width - expected.panels.banner.width)).toBeLessThanOrEqual(tolerance);
		expect(Math.abs(banner.height - expected.panels.banner.height)).toBeLessThanOrEqual(tolerance);
		expect(Math.abs(opponents.x + opponents.width - (size.width - expected.panels.inset))) //
			.toBeLessThanOrEqual(tolerance);
		expect(Math.abs(opponents.y - expected.panels.inset)).toBeLessThanOrEqual(tolerance);
		expect(Math.abs(opponents.width - expected.panels.opponents.width)).toBeLessThanOrEqual(
			tolerance
		);
		expect(Math.abs(tray.x - expected.panels.inset)).toBeLessThanOrEqual(tolerance);
		expect(Math.abs(tray.y + tray.height - (size.height - expected.panels.inset))) //
			.toBeLessThanOrEqual(tolerance);
		expect(tray.width).toBeLessThanOrEqual(expected.panels.tray.width + tolerance);
		expect(tray.height).toBeLessThanOrEqual(expected.panels.tray.height + tolerance);

		// Six cards, one compact row, all inside the tray, with no clipped content.
		const cards = await page.locator('[data-testid^="deployment-card-"]').all();
		expect(cards).toHaveLength(6);
		const cardBoxes = [];
		for (const card of cards) {
			const box = await card.boundingBox();
			if (!box) throw new Error('deployment card has no box');
			cardBoxes.push(box);
			expect(box.x).toBeGreaterThanOrEqual(tray.x - tolerance);
			expect(box.y).toBeGreaterThanOrEqual(tray.y - tolerance);
			expect(box.x + box.width).toBeLessThanOrEqual(tray.x + tray.width + tolerance);
			expect(box.y + box.height).toBeLessThanOrEqual(tray.y + tray.height + tolerance);
			const overflow = await card.evaluate((element) => ({
				x: element.scrollWidth - element.clientWidth,
				y: element.scrollHeight - element.clientHeight
			}));
			expect(overflow.x).toBeLessThanOrEqual(0);
			expect(overflow.y).toBeLessThanOrEqual(0);
		}
		expect(new Set(cardBoxes.map((box) => Math.round(box.y))).size).toBe(1);
		expect(
			cardBoxes.every(
				(box) =>
					Math.abs(box.width - expected.panels.tray.card.width) <= tolerance &&
					Math.abs(box.height - expected.panels.tray.card.height) <= tolerance
			)
		).toBe(true);

		// Count and Begin sit inside the tray; the whole page has no horizontal overflow.
		for (const testId of ['deployment-count', 'deployment-begin', 'deployment-return']) {
			const box = await panel(testId);
			expect(box.y).toBeGreaterThanOrEqual(tray.y - tolerance);
			expect(box.y + box.height).toBeLessThanOrEqual(tray.y + tray.height + tolerance);
			expect(box.x + box.width).toBeLessThanOrEqual(tray.x + tray.width + tolerance);
		}
		await expect(page.getByTestId('deployment-begin')).toHaveText('Begin battle');
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
		).toBeLessThanOrEqual(0);

		// The board stays clear and clickable at every authored starting cell.
		for (const cell of ENCOUNTERS.practice_spar.startingCells) {
			await expectCellHit(cell, `starting cell ${cell.x},${cell.z}`);
		}
	};

	// Capture the populated deployment at both reference sizes, then restore combat's viewport.
	const settled = Date.now();
	for (const size of REFERENCE_SIZES) {
		await page.setViewportSize(size);
		await settleCanvas(size);
		await page.evaluate(() => document.fonts.ready);
		await advanceFrame();
		await expectDeploymentGeometry(size);
		await attachHudShot(page, testInfo, `practice-deployment-${size.width}x${size.height}`);
	}
	await page.setViewportSize(VIEWPORT);
	await settleCanvas(VIEWPORT);
	await page.evaluate(() => document.fonts.ready);
	await advanceFrame();
	await expect(deployment).toHaveAttribute('data-selected', 'lu');
	await page.keyboard.press('Escape');
	await advanceFrame();
	await expect(deployment).toHaveAttribute('data-selected', '');
	await expect(page.getByTestId('deployment-prompt')).toHaveText(
		'Select an ally · Enter begins the battle'
	);
	console.log('practice captures', JSON.stringify({ ms: Date.now() - settled }));

	// Invalid placement: a non-jade cell and an occupied jade cell both reject and keep the
	// selection; the committed formation is untouched.
	await selectCard('tao');
	await cellClick({ x: 4, z: 4 });
	await expect(page.getByTestId('deployment-prompt')).toHaveText('Choose a jade starting cell');
	await expect(page.getByTestId('deployment-prompt')).toHaveAttribute('data-rejected', 'true');
	await cellClick({ x: 1, z: 3 });
	await expect(page.getByTestId('deployment-prompt')).toHaveText('That starting cell is taken');
	await expectPlacement(
		{
			hero: { placed: true, cell: '1,3' },
			lu: { placed: true, cell: '2,2' },
			mei: { placed: true, cell: '1,2' },
			shi: { placed: true, cell: '2,4' },
			tao: { placed: true, cell: '2,3' }
		},
		5
	);
	await expect(deployment).toHaveAttribute('data-selected', 'tao');
	await expect(page.getByTestId('deployment-begin')).toBeEnabled();
	// The rejection is a 3 s simulated transient; clear it through game frames so the deployment
	// and combat captures show the intended board, not a stale "cell is taken" toast.
	for (let frame = 0; frame < 80 && (await readDeployment()).rejected; frame++) {
		await advanceFrame();
	}
	await expect(page.getByTestId('deployment-prompt')).toHaveAttribute('data-rejected', 'false');
	await page.keyboard.press('Escape');
	await advanceFrame();
	await expect(deployment).toHaveAttribute('data-selected', '');

	// Begin: the ten-fighter combat HUD replaces deployment with the full initiative order.
	await page.getByTestId('deployment-begin').click();
	await advanceFrame();
	await advanceFrame();
	await page.getByTestId('scene-host').focus();
	await expect(battleHud).toBeVisible();
	await expect(deployment).toHaveCount(0);
	const turnOrder = page.getByTestId('battle-turn-order');
	await expect(turnOrder).toHaveAttribute('data-squad', 'true');
	const currentTokens = turnOrder.locator('.initiative.current [data-fighter-id]');
	await expect(currentTokens).toHaveCount(10);
	const tokenIds = await currentTokens.evaluateAll((tokens) =>
		tokens.map((token) => ({
			id: token.getAttribute('data-fighter-id'),
			side: token.getAttribute('data-side'),
			active: token.getAttribute('data-active') === 'true'
		}))
	);
	// The rendered opening sequence, not just membership: compare the unsorted turn-order lane
	// against the engine's opening initiative order and assert the active token is the hero.
	expect(tokenIds.map((token) => token.id)).toEqual(expectedOpeningOrder);
	expect(tokenIds.filter((token) => token.side === 'squad')).toHaveLength(5);
	expect(tokenIds.filter((token) => token.side === 'enemy')).toHaveLength(5);
	expect(tokenIds.filter((token) => token.active).map((token) => token.id)).toEqual(['hero']);
	await expect(page.getByTestId('battle-round')).toHaveText('Round 1');
	await expect(battleHud).toHaveAttribute('data-active', 'hero');
	await expect(page.getByTestId('battle-remaining')).toHaveText('5 foes remaining');

	// Ten health markers and five ally plates are projected for the live board.
	const plates = await readBoard();
	expect(Object.keys(plates.fighters)).toHaveLength(10);
	expect(Object.values(plates.fighters).filter((fighter) => fighter.side === 'squad')).toHaveLength(
		5
	);
	expect(Object.values(plates.fighters).filter((fighter) => fighter.side === 'enemy')).toHaveLength(
		5
	);
	expect(Object.values(plates.fighters).every((fighter) => fighter.maxHealth > 0)).toBe(true);
	await expect(page.getByTestId('battle-active-marker')).toHaveCount(1);
	await expect(page.getByTestId('battle-fighter-panel')).toHaveAttribute('data-fighter', 'hero');

	// Turn-order and controls sit in the shared bands without covering the board.
	const expectCombatChrome = async (size: { width: number; height: number }) => {
		const expected = battleLayout(size, 'combat');
		expect(expected.supported).toBe(true);
		const panel = async (testId: string) => {
			const box = await page.getByTestId(testId).boundingBox();
			if (!box) throw new Error(`${testId} is missing at ${size.width}x${size.height}`);
			return box;
		};
		const tolerance = 1.5;
		const [order, objective, fighter, controls, steps] = await Promise.all([
			panel('battle-turn-order'),
			panel('battle-objective'),
			panel('battle-fighter-panel'),
			panel('battle-controls'),
			panel('battle-steps')
		]);
		expect(order.y + order.height).toBeLessThanOrEqual(expected.insets.top + tolerance);
		expect(objective.y + objective.height).toBeLessThanOrEqual(expected.insets.top + tolerance);
		expect(order.x + order.width).toBeLessThanOrEqual(objective.x - 9);
		expect(fighter.y).toBeGreaterThanOrEqual(expected.clear.bottom - tolerance);
		expect(controls.y).toBeGreaterThanOrEqual(expected.clear.bottom - tolerance);
		expect(steps.y).toBeGreaterThanOrEqual(expected.clear.bottom - tolerance);
		expect(fighter.y + fighter.height).toBeLessThanOrEqual(
			size.height - expected.panels.inset + tolerance
		);
		expect(controls.x + controls.width).toBeLessThanOrEqual(size.width + tolerance);
		const controlsPanel = page.getByTestId('battle-controls');
		for (const button of await controlsPanel.locator('button').all()) {
			const box = await button.boundingBox();
			if (!box) throw new Error('combat control has no box');
			expect(box.x).toBeGreaterThanOrEqual(controls.x - tolerance);
			expect(box.x + box.width).toBeLessThanOrEqual(controls.x + controls.width + tolerance);
		}
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
		).toBeLessThanOrEqual(0);
	};
	await expectCombatChrome(VIEWPORT);

	const keyForIntent = (intent: BattleIntent): string => {
		if (intent.type === 'selectMove') {
			return { basic: 'j', technique: 'k', finisher: 'l' }[intent.slot];
		}
		if (intent.type === 'cursor') {
			if (intent.dx > 0) return 'ArrowRight';
			if (intent.dx < 0) return 'ArrowLeft';
			return intent.dz > 0 ? 'ArrowDown' : 'ArrowUp';
		}
		const key = TACTIC_KEYS[intent.type];
		if (!key) throw new Error(`The authored tactic contains unsupported intent ${intent.type}`);
		return key;
	};

	const enemyHealth = (board: BoardRead) =>
		Object.entries(board.fighters)
			.filter(([, fighter]) => fighter.side === 'enemy')
			.reduce((total, [, fighter]) => total + fighter.health, 0);

	const waitForActor = async (round: number, actor: string): Promise<BoardRead> => {
		let last: BoardRead | null = null;
		for (let frame = 0; frame < 400; frame++) {
			last = await readBoard();
			if (last.result) {
				throw new Error(`battle ended (${last.result}) before ${actor} acted in round ${round}`);
			}
			if (last.active === actor && last.round === round) {
				await expect(page.getByTestId('battle-fighter-panel')).toHaveAttribute(
					'data-fighter',
					actor
				);
				const marker = await page.evaluate(() =>
					document
						.querySelector('[data-testid="battle-active-marker"]')
						?.closest('[data-testid^="battle-plate-card-"]')
						?.getAttribute('data-fighter-id')
				);
				expect(marker).toBe(actor);
				return last;
			}
			await advanceFrame();
		}
		throw new Error(
			`${actor} never became active in round ${round} (last ${JSON.stringify(last)})`
		);
	};

	// Drive the authored stepGame tactic verbatim through the real keyboard mapping.
	const acted = new Set<string>();
	let combatCaptured = false;
	const tacticStarted = Date.now();
	for (const [index, step] of PRACTICE_TACTIC.entries()) {
		if (index % 10 === 0) {
			console.log(
				'practice tactic',
				JSON.stringify({
					step: index,
					total: PRACTICE_TACTIC.length,
					round: step.round,
					actor: step.actor,
					ms: Date.now() - tacticStarted
				})
			);
		}
		const before = await waitForActor(step.round, step.actor);
		for (const intent of step.intents) {
			await page.keyboard.press(keyForIntent(intent));
		}
		await advanceFrame();
		const after = await readBoard();
		const actorBefore = before.fighters[step.actor];
		const actorAfter = after.fighters[step.actor];
		// Attribute only effects of the ally's own input in this frame: qi spent, or damage dealt
		// before the turn advances. Taking a counter-hit is not an action.
		if (
			(actorBefore && actorAfter && actorAfter.qi < actorBefore.qi - 0.5) ||
			enemyHealth(after) < enemyHealth(before)
		) {
			acted.add(step.actor);
		}
		if (!combatCaptured && step.round === 2 && step.actor === 'hero') {
			await page.evaluate(() => document.fonts.ready);
			await attachHudShot(page, testInfo, `practice-combat-${VIEWPORT.width}x${VIEWPORT.height}`);
			combatCaptured = true;
		}
	}
	expect(combatCaptured).toBe(true);
	// Every deployed ally took a real action: qi spent or damage dealt while active.
	expect([...acted].sort()).toEqual([...SKILLED_DISCIPLES].sort());

	let won: BoardRead | null = null;
	for (let frame = 0; frame < 400; frame++) {
		won = await readBoard();
		if (won.result) break;
		await advanceFrame();
	}
	expect(won?.result).toBe('victory');
	await expect(result).toBeVisible();
	await expect(result).toHaveAttribute('data-outcome', 'victory');
	await expect(result).toContainText('Victory');
	await expect(page.locator('.result-rounds')).toHaveText('6 rounds');
	// The actual first-win grant, projected from the session result: the manual's catalog name and
	// description with the New art badge (stone_palm is not known), and no quest advancement.
	const rewardRow = page.getByTestId('battle-result-reward');
	await expect(rewardRow).toHaveCount(1);
	await expect(rewardRow).toContainText('Manual: Stone Palm x1');
	await expect(page.getByTestId('battle-result-new-art')).toHaveText('New art');
	await expect(rewardRow).toContainText(ITEM_CATALOG.manual_stone_palm.description);
	await expect(page.getByTestId('battle-result-quest')).toHaveCount(0);
	await expect(page.getByTestId('battle-retry')).toContainText('Practice again');
	// Capture the result at both reference sizes and the smallest supported combat viewport, then
	// leave the combat viewport in place for the replay.
	for (const size of REFERENCE_SIZES) {
		await page.setViewportSize(size);
		await settleCanvas(size);
		await page.evaluate(() => document.fonts.ready);
		await advanceFrame();
		await attachHudShot(page, testInfo, `practice-result-${size.width}x${size.height}`);
	}
	await page.setViewportSize(VIEWPORT);
	await settleCanvas(VIEWPORT);
	await page.evaluate(() => document.fonts.ready);
	await advanceFrame();
	await attachHudShot(page, testInfo, `practice-result-${VIEWPORT.width}x${VIEWPORT.height}`);
	await expect(result).toBeVisible();

	// Replay opens a fresh deployment with only the hero; the roster is intact.
	await page.getByTestId('battle-retry').click();
	await advanceFrame();
	await advanceFrame();
	await expect(deployment).toBeVisible();
	await expect(battleHud).toHaveCount(0);
	await expect(result).toHaveCount(0);
	const replay = await readDeployment();
	expect(replay.count).toBe(1);
	expect(replay.cards.hero).toMatchObject({ placed: true, cell: '1,3' });
	expect(
		Object.values(replay.cards)
			.filter((card) => card.placed)
			.map(() => 'placed')
	).toHaveLength(1);
	expect(replay.cards.lan).toMatchObject({ placed: false, state: 'Reserve' });
	await expect(page.getByTestId('battle-turn-order')).toHaveCount(0);

	// Return to the village: the manual reached the bag once, and the completed quest and roster
	// are unchanged.
	await page.getByTestId('deployment-return').click();
	await advanceFrame();
	await advanceFrame();
	await expect(deployment).toHaveCount(0);
	await expect(page.getByTestId('objective-chip')).toContainText('free roam');
	await page.getByTestId('bag-toggle').click();
	await advanceFrame();
	await expect(page.getByTestId('bag-panel')).toBeVisible();
	await expect(page.getByTestId('bag-item-lesser_healing_pill')).toContainText('x3');
	await expect(page.getByTestId('bag-item-lesser_qi_pill')).toContainText('x2');
	await expect(page.getByTestId('bag-item-reinforced_training_robe')).toHaveCount(0);
	// The first-win manual is one actual bag row, still unknown so it stays readable.
	const manualRow = page.getByTestId('bag-manual-manual_stone_palm');
	await expect(manualRow).toBeVisible();
	await expect(manualRow).toContainText('Manual: Stone Palm');
	await expect(manualRow).toContainText(ITEM_CATALOG.manual_stone_palm.description);
	await expect(manualRow.locator('small')).toHaveText('x1');
	await expect(page.getByTestId('bag-read-manual_stone_palm')).toBeEnabled();
	await page.getByTestId('bag-close').click();
	await advanceFrame();
	// The game itself must have persisted the roster, quest and first-win claim before the reload;
	// the one-shot fixture is already spent, so a missing or rewritten save is a real failure.
	const earned = await page.evaluate(() =>
		JSON.parse(localStorage.getItem('cassiopeia.gameProgress.v5') ?? 'null')
	);
	expect(earned?.roster).toEqual(rosterSeed);
	expect(earned?.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	expect(earned?.questLines).toEqual(progress.questLines);
	expect(earned?.items.inventory.lesser_healing_pill).toBe(3);
	expect(earned?.items.inventory.manual_stone_palm).toBe(1);
	expect(earned?.firstWinsClaimed).toEqual(['practice_spar']);
	expect(earned?.learnedArtIds).toEqual([]);
	expect(earned?.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
	await page.clock.resume();
	await page.reload();
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expect(page.getByTestId('objective-chip')).toContainText('free roam');
	await expect(page.locator('.hud-layer')).toHaveAttribute('data-mode', 'explore');
	await expect(deployment).toHaveCount(0);
	await expect(battleHud).toHaveCount(0);
	const saved = await page.evaluate(() =>
		JSON.parse(localStorage.getItem('cassiopeia.gameProgress.v5') ?? 'null')
	);
	expect(saved?.roster).toEqual(rosterSeed);
	expect(saved?.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	expect(saved?.questLines).toEqual(progress.questLines);
	expect(saved?.items.inventory.lesser_healing_pill).toBe(3);
	expect(saved?.items.inventory.manual_stone_palm).toBe(1);
	expect(saved?.firstWinsClaimed).toEqual(['practice_spar']);
});
