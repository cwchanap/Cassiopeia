import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
	DEFAULT_HERO_ROSTER,
	DISCIPLES,
	ENCOUNTERS,
	FULL_ROSTER,
	boardFrame,
	cloneRoster,
	joinDisciple,
	sectTrainingYardCellCentre,
	type Cell
} from '$lib/game/simulation/battle';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import type { Vec2 } from '$lib/game/simulation/types';
import {
	MEI_DART_POINTS,
	QUEST_STEPS,
	SHRINE_BELL,
	getVillager
} from '$lib/game/simulation/villageContent';
import {
	BATTLE_HEAD_ANCHOR_HEIGHT,
	computeWuxiaCameraPose,
	projectWorldToScreen,
	worldDirectionToScreen,
	type WuxiaViewport
} from '$lib/game/render/camera';
import { getBattleInsets } from '$lib/hud/layout';
import {
	HIDE_WORLD_ANCHORS,
	cellClick,
	drainFrames,
	expectCellHit,
	expectPlacement,
	paceFrames,
	pollFrames,
	readPlayerPosition,
	waitAssetsSettled,
	watchPageErrors,
	type FramePacer
} from './journeyHelpers';

// Test A crosses most of the map at software-WebGL frame pace, so it carries the same 780 s
// ceiling as the first-day journey. Test B is a short village walk plus one deployment.
const RECRUIT_TIMEOUT = 780_000;
const BANDIT_TIMEOUT = 300_000;
const LEG_TIMEOUT = 300_000;
// Acceptance captures rerun these journeys at a second viewport by exporting
// CASSIOPEIA_E2E_VIEWPORT=<width>x<height>; the default stays the 1600x900 journey viewport.
const VIEWPORT = (() => {
	const match = /^(\d+)x(\d+)$/.exec(process.env.CASSIOPEIA_E2E_VIEWPORT ?? '');
	return match
		? { width: Number(match[1]), height: Number(match[2]) }
		: { width: 1600, height: 900 };
})();
// Intermediate waypoints stop one lane-width early; the final approach ends on Lan's prompt.
const ARRIVAL_METRES = 1.2;
const STEER_DEADZONE_METRES = 0.15;
const STEER_BATCH_FRAMES = 4;

async function attachHudShot(
	page: Page,
	testInfo: TestInfo,
	name: string,
	style?: string
): Promise<void> {
	const shotPath = testInfo.outputPath(`${name}.png`);
	await page.screenshot({ path: shotPath, style });
	await testInfo.attach(name, { path: shotPath, contentType: 'image/png' });
}

/** One-shot v5 seed across reloads; the sessionStorage guard keeps the saved progress authoritative. */
async function seedV5(page: Page, progress: unknown): Promise<void> {
	await page.addInitScript(
		(seed) => {
			// Only the first navigation seeds: a reload must read back the game's own writes.
			if (sessionStorage.getItem(seed.guard) === '1') return;
			sessionStorage.setItem(seed.guard, '1');
			localStorage.setItem('cassiopeia.gameProgress.v5', JSON.stringify(seed.progress));
		},
		{ guard: 'recruitment-e2e-seeded', progress }
	);
}

const readProgress = (page: Page) =>
	page.evaluate(() => JSON.parse(localStorage.getItem('cassiopeia.gameProgress.v5') ?? 'null'));

async function boot(page: Page): Promise<FramePacer> {
	await waitAssetsSettled(page);
	// One animation callback per fast-forward, matching the game's 50 ms dt cap.
	return paceFrames(page);
}

const advanceFrame = (page: Page) => page.clock.fastForward(50);

/** Poll helper for values that only move when a rendered game frame advances. */
const framePoll = <T>(page: Page, read: () => Promise<T>, timeout = 60_000) =>
	expect.poll(
		async () => {
			await advanceFrame(page);
			return read();
		},
		{ timeout, intervals: [0] }
	);

/** Calibrates the minimap's pixels-per-metre from a known position-to-marker distance. */
async function calibrateMapScale(page: Page, marker: Vec2, from: Vec2): Promise<number> {
	await expect(page.getByTestId('map-target')).toBeVisible();
	const transform = await page.getByTestId('map-target').getAttribute('transform');
	const match = transform && /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(transform);
	if (!match) throw new Error(`Missing minimap marker offset at ${from.x},${from.z}`);
	const distance = Math.hypot(marker.x - from.x, marker.z - from.z);
	const scale = Math.hypot(Number(match[1]), Number(match[2])) / distance;
	expect(scale).toBeGreaterThan(0);
	return scale;
}

/**
 * Frame-paced minimap walking: the hero's absolute position comes from inverting the tracked
 * marker's live minimap offset (both marker states), and WASD steering recomputes from the
 * screen-space bearing every few frames — the `readPlayerPosition` pattern from the first-day
 * journey applied to a fixed isometric walk instead of a dash.
 */
function createWalker(page: Page, mapScale: number) {
	const prompt = page.getByTestId('game-prompt');
	const promptIs = async (text: string) =>
		(await prompt.allInnerTexts().catch(() => []))[0] === text;

	// The shared readPlayerPosition inverts the live tracked-marker offset (both marker states)
	// into the hero's absolute position.
	const readPosition = (marker: Vec2) => readPlayerPosition(page, mapScale, marker);

	const near = async (destination: Vec2, marker: Vec2) => {
		const position = await readPosition(marker);
		return Math.hypot(destination.x - position.x, destination.z - position.z) <= ARRIVAL_METRES;
	};

	const steerTowards = async (
		destination: Vec2,
		marker: Vec2,
		description: string,
		done: () => Promise<boolean>
	) => {
		const deadline = performance.now() + LEG_TIMEOUT;
		let held: string[] = [];
		let failure: { error: unknown } | null = null;
		let releaseFailure: unknown = null;
		try {
			for (;;) {
				if (performance.now() >= deadline) {
					throw new Error(`Timed out walking: ${description}`);
				}
				if (await done()) {
					break;
				}
				const position = await readPosition(marker);
				const screen = worldDirectionToScreen(
					destination.x - position.x,
					destination.z - position.z
				);
				const next = [
					screen.down > STEER_DEADZONE_METRES
						? 's'
						: screen.down < -STEER_DEADZONE_METRES
							? 'w'
							: null,
					screen.right > STEER_DEADZONE_METRES
						? 'd'
						: screen.right < -STEER_DEADZONE_METRES
							? 'a'
							: null
				].filter((key): key is string => key !== null);
				for (const key of held) {
					if (!next.includes(key)) await page.keyboard.up(key);
				}
				for (const key of next) {
					if (!held.includes(key)) await page.keyboard.down(key);
				}
				held = next;
				for (let frame = 0; frame < STEER_BATCH_FRAMES; frame += 1) {
					await advanceFrame(page);
				}
			}
		} catch (error) {
			failure = { error };
		}
		// Every held key is released even when the leg fails; a release error only surfaces when it
		// would not mask the walking failure (heldKeys semantics).
		for (const key of held.reverse()) {
			try {
				await page.keyboard.up(key);
			} catch (error) {
				releaseFailure ??= error;
			}
		}
		if (failure !== null) throw failure.error;
		if (releaseFailure !== null) throw releaseFailure;
	};

	return { promptIs, near, steerTowards };
}

/** The page must not scroll horizontally during deployment or combat, at either viewport. */
async function expectDeploymentAndBodyFit(page: Page): Promise<void> {
	const fit = await page.evaluate(() => ({
		document: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
		body: document.body.scrollWidth <= document.body.clientWidth
	}));
	expect(
		fit.document,
		`documentElement scrollWidth fits clientWidth at ${page.viewportSize()?.width}x${page.viewportSize()?.height}`
	).toBe(true);
	expect(fit.body, `body scrollWidth fits clientWidth`).toBe(true);
}

/**
 * The fixed deployment pose centres the bandits encounter's grove board with no fighter follow, so
 * it is projectable; the same projection serves the placement click and the authored enemy cells.
 */
function grovePoint(cell: Cell, viewport: WuxiaViewport) {
	const grove = boardFrame(ENCOUNTERS.bandits_at_the_gate.board);
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: grove.centre,
			active: grove.centre,
			width: grove.width,
			depth: grove.depth,
			insets: getBattleInsets(viewport, 'deployment')
		}
	});
	return projectWorldToScreen(
		{ ...sectTrainingYardCellCentre(cell, ENCOUNTERS.bandits_at_the_gate.board), y: 0 },
		pose,
		viewport
	);
}

/**
 * Orthographic drop from the 1.95 m head anchor to ground at the live combat scale. Combat
 * viewHeight is derived only from the board extents, the phase insets and the viewport — never
 * from the active-fighter focus, and the Begin switch seeds the pose outright — so this
 * centre-focused combat pose reproduces the real frame's drop exactly; the enemy point itself
 * is read from the battle HUD's published anchor instead of any reconstruction.
 */
function combatGroundDelta(viewport: WuxiaViewport) {
	const grove = boardFrame(ENCOUNTERS.bandits_at_the_gate.board);
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: grove.centre,
			active: grove.centre,
			width: grove.width,
			depth: grove.depth,
			insets: getBattleInsets(viewport, 'combat')
		}
	});
	const head = projectWorldToScreen({ x: 0, y: BATTLE_HEAD_ANCHOR_HEIGHT, z: 0 }, pose, viewport);
	const ground = projectWorldToScreen({ x: 0, y: 0, z: 0 }, pose, viewport);
	return { x: ground.x - head.x, y: ground.y - head.y };
}

test.use({ viewport: VIEWPORT });

test('recruits Lan for Auntie Qin and keeps her through a reload', async ({ page }, testInfo) => {
	test.setTimeout(RECRUIT_TIMEOUT);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	// First day complete, three companions: Mei's and Shi's lines close by derivation, the bandits
	// line stays locked at three, and Auntie Qin's errand for Lan is the one tracked quest.
	let roster = cloneRoster(DEFAULT_HERO_ROSTER);
	for (const discipleId of ['lu', 'mei', 'shi'] as const) {
		roster = joinDisciple(roster, discipleId);
	}
	const progress = {
		items: createStarterItemProgress(),
		quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
		questLines: createInitialQuestLines(),
		roster,
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		cultivation: 0,
		artMastery: {},
		firstWinsClaimed: []
	};
	await seedV5(page, progress);
	await page.goto('/');
	await boot(page);

	const chip = page.getByTestId('objective-chip');
	const qin = getVillager('auntie_qin');
	const lan = getVillager('sister_lan');
	await expect(chip).toContainText('Ask Auntie Qin about Sister Lan');

	// The seeded companions stand at their posts: Shi, Tao and Lu name tags project in view at
	// spawn (WorldAnchors renders an anchor only for an in-view villager).
	for (const id of ['brother_shi', 'brother_tao', 'senior_brother_lu'] as const) {
		await expect(
			page.locator(`[data-testid="world-anchor"][data-villager-id="${id}"]`)
		).toBeVisible();
	}
	await attachHudShot(page, testInfo, 'village-spawn-disciples');

	// Calibrate from the known spawn-to-Qin offset, then walk the errand through the live marker.
	const mapScale = await calibrateMapScale(page, qin.position, { x: 0, z: 0 });
	const walker = createWalker(page, mapScale);

	await walker.steerTowards(
		qin.position,
		qin.position,
		'the walk from spawn to Auntie Qin',
		async () => walker.promptIs('Press E to speak with Auntie Qin')
	);
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('dialogue-scroll')).toBeVisible();
	await expect(page.getByTestId('dialogue-quest-context')).toContainText('Ask Auntie Qin');
	await expect(page.getByTestId('dialogue-quest-context')).toContainText('Step 1 of 2');
	await attachHudShot(page, testInfo, 'recruit-qin-dialogue');
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('game-prompt')).toContainText('Her joints ache in the river mist');
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('dialogue-scroll')).toHaveCount(0);

	// Qin sent the hero to Lan: the scroll tracks step 2 of 2 and Lan is a rim marker away.
	await expect(chip).toContainText('Medicine for Sister Lan');
	await expect(chip).toContainText('Visit Sister Lan');
	await expect(chip).toContainText('Step 2 of 2');
	await expect(page.getByTestId('open-quests')).toContainText('Two Against Two');
	await expect(page.getByTestId('map-rim-target')).toBeVisible();
	await expect(page.getByTestId('map-target')).toHaveCount(0);
	await attachHudShot(page, testInfo, 'recruit-scroll-errands');

	// The simulation's own detour route: south lane, west lane, shrine lawn, bell, Lan's post.
	const waypoints: Vec2[] = [
		{ x: 0, z: -9.5 },
		{ x: 0, z: 8.5 },
		{ x: -44, z: 8.5 },
		{ x: -44, z: -9 },
		SHRINE_BELL.position
	];
	for (const [index, waypoint] of waypoints.entries()) {
		await walker.steerTowards(
			waypoint,
			lan.position,
			`Lan's errand route leg ${index + 1} to ${waypoint.x},${waypoint.z}`,
			() => walker.near(waypoint, lan.position)
		);
	}
	// Inside 20 m the rim pointer is replaced by the on-map marker.
	await expect(page.getByTestId('map-target')).toBeVisible();
	await expect(page.getByTestId('map-rim-target')).toHaveCount(0);
	await walker.steerTowards(lan.position, lan.position, 'the final approach to Sister Lan', () =>
		walker.promptIs('Press E to speak with Sister Lan')
	);
	await attachHudShot(page, testInfo, 'recruit-lan-shrine');

	// Lan's two lines close the errand and she joins with feedback.
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('game-prompt')).toContainText('Auntie Qin sent you?');
	// A disciple villager's dialogue carries the portrait cell over the speaking lines.
	await expect(page.getByTestId('dialogue-portrait')).toBeVisible();
	await attachHudShot(page, testInfo, 'dialogue-disciple-portrait');
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('game-prompt')).toContainText('Sit with me a while');
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('dialogue-scroll')).toHaveCount(0);
	await framePoll(
		page,
		async () =>
			(await page
				.getByTestId('item-feedback')
				.textContent()
				.catch(() => null)) ?? ''
	).toBe(`${DISCIPLES.lan.name} joined the squad · +20 cultivation`);

	// The arts scroll carries the new roster card.
	await page.getByTestId('scene-host').focus();
	await page.keyboard.press('u');
	await advanceFrame(page);
	await expect(page.getByTestId('arts-overlay')).toBeVisible();
	await expect(page.getByTestId('arts-disciple-lan')).toBeVisible();
	// The errand's reward is in the pool, not only in its message.
	await expect(page.getByTestId('arts-cultivation')).toHaveText('20');
	await attachHudShot(page, testInfo, 'recruit-arts-lan');
	await page.keyboard.press('Escape');
	await advanceFrame(page);
	await expect(page.getByTestId('arts-overlay')).toHaveCount(0);

	// Four companions unlock the bandits line; the scroll tracks Tao's pair spar next.
	await expect(chip).toContainText('Two Against Two');
	await expect(page.getByTestId('open-quests')).toContainText('Bandits at the Gate');

	// Reload without reseeding: the v5 save keeps Lan, the closed Lan line and the same scroll.
	await page.reload();
	await boot(page);
	await expect(chip).toContainText('Two Against Two');
	await expect(page.getByTestId('open-quests')).toContainText('Bandits at the Gate');
	await expect(chip).not.toContainText('Medicine for Sister Lan');
	// The chip only proves the tracked chain; the also-open list proves the Lan line itself closed.
	await expect(page.getByTestId('open-quests')).not.toContainText('Medicine for Sister Lan');
	expect((await readProgress(page))?.roster).toEqual(joinDisciple(roster, 'lan'));
	await page.getByTestId('scene-host').focus();
	await page.keyboard.press('u');
	await advanceFrame(page);
	await expect(page.getByTestId('arts-disciple-lan')).toBeVisible();
	await expect(page.getByTestId('arts-cultivation')).toHaveText('20');
	await page.keyboard.press('Escape');
	await advanceFrame(page);
	await expect(page.getByTestId('arts-overlay')).toHaveCount(0);
});

test('opens the Bandits at the Gate deployment on the bamboo shrine grove', async ({
	page
}, testInfo) => {
	test.setTimeout(BANDIT_TIMEOUT);
	const expectNoPageErrors = watchPageErrors(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	const items = createStarterItemProgress();
	items.inventory.jade_coin = 40;
	const progress = {
		items,
		quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
		// The full roster closes every errand by derivation and unlocks the bandits line at four.
		questLines: createInitialQuestLines(),
		roster: cloneRoster(FULL_ROSTER),
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		cultivation: 0,
		artMastery: {},
		firstWinsClaimed: []
	};
	await seedV5(page, progress);
	await page.goto('/');
	const pacer = await boot(page);
	await expect(page.locator('canvas.wuxia-canvas')).toHaveAttribute('data-characters', 'ready');

	const elder = getVillager('elder_shen');
	await expect(page.getByTestId('objective-chip')).toContainText(
		'Speak with Elder Shen to drive the bandits from the shrine grove'
	);
	// The tracked quest surface names the encounter itself (QuestScroll's chain-title span); the
	// scroll hides in battle mode, so this is its word alongside the deployment assertions below.
	await expect(page.getByTestId('objective-chip')).toContainText('Bandits at the Gate');

	const mapScale = await calibrateMapScale(page, elder.position, { x: 0, z: 0 });
	const walker = createWalker(page, mapScale);

	// The seeded coin stock reads in the bag's Coin section. The Coin row sits below the bag
	// panel's scroll fold, so bring it into view and prove its medallion is on screen before the
	// capture, at both viewports.
	await page.getByTestId('bag-toggle').click();
	await advanceFrame(page);
	await expect(page.getByTestId('bag-panel')).toBeVisible();
	await expect(page.getByTestId('bag-currency')).toContainText('Jade Coin');
	await expect(page.getByTestId('bag-currency')).toContainText('x40');
	await page.getByTestId('bag-currency').scrollIntoViewIfNeeded();
	await expect(page.locator('[data-testid="bag-currency"] .item-medallion')).toBeInViewport();
	await attachHudShot(page, testInfo, 'bandits-bag-coin');
	await page.getByTestId('bag-close').click();
	await advanceFrame(page);
	await expect(page.getByTestId('bag-panel')).toHaveCount(0);

	await walker.steerTowards(
		elder.position,
		elder.position,
		'the walk from spawn to Elder Shen',
		() => walker.promptIs('Press E to speak with Elder Shen')
	);

	// Still the tracked chain on the scroll: "Bandits at the Gate" is on screen up to the
	// deployment transition, and the deployment banner names it again once deployment opens.
	await expect(page.getByTestId('objective-chip')).toContainText('Bandits at the Gate');

	// Elder Shen's errand dialogue opens the deployable encounter.
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('game-prompt')).toContainText('Bandits hold the shrine grove');
	await expect(page.getByTestId('dialogue-quest-context')).toContainText('Drive Off the Bandits');
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('game-prompt')).toContainText(
		'Choose four companions to march with you'
	);
	await page.keyboard.press('e');
	await advanceFrame(page);

	const deployment = page.getByTestId('deployment-hud');
	await framePoll(page, () => deployment.count()).toBe(1);
	// No horizontal overflow during deployment (document and body), at both viewports.
	await expectDeploymentAndBodyFit(page);
	// The banner names the encounter being deployed, above the mode and the place cap.
	await expect(page.getByTestId('deployment-banner')).toContainText('Bandits at the Gate');
	await expect(page.getByTestId('deployment-banner')).toContainText('Deployment');
	await expect(page.getByTestId('deployment-banner')).toContainText('Place up to 5 on jade cells');
	await expect(page.getByTestId('deployment-opponents')).toContainText('Opponents · 7');
	const groups = page.getByTestId('deployment-opponent-group');
	await expect(groups).toHaveCount(3);
	await expect(groups.filter({ hasText: 'Bandit Chief' })).toContainText('1×');
	await expect(groups.filter({ hasText: 'Bandit Blade' })).toContainText('4×');
	await expect(groups.filter({ hasText: 'Bandit Archer' })).toContainText('2×');
	await expect(page.getByTestId('deployment-count')).toContainText('1 / 5');

	// Real picking before Begin: a jade cell click places Junior Sister Mei.
	await page.getByTestId('deployment-select-mei').click();
	await advanceFrame(page);
	await expect(deployment).toHaveAttribute('data-selected', 'mei');
	await expectCellHit(page, { x: 3, z: 1 }, `grove cell 3,1 under the pointer`, grovePoint);
	await cellClick(page, () => advanceFrame(page), { x: 3, z: 1 }, grovePoint);
	await expectPlacement(
		page,
		{ mei: { placed: true, cell: '3,1' }, hero: { placed: true, cell: '4,1' } },
		2
	);
	await attachHudShot(page, testInfo, 'bandits-grove-deployment');

	await page.getByTestId('deployment-begin').click();
	const battleHud = page.getByTestId('battle-hud');
	await framePoll(page, () => battleHud.count()).toBe(1);
	// No horizontal overflow once the combat HUD is live either.
	await expectDeploymentAndBodyFit(page);
	await expect(page.getByTestId('battle-objective')).toContainText('Bandits at the Gate');
	await expect(page.getByTestId('battle-objective')).toContainText(
		'Drive the bandits from the shrine grove'
	);
	// Each bandit's ground cell must sit inside the canvas through the actual combat projection:
	// the battle HUD publishes the fighter's head projection from the renderer's own frame (a
	// displaced plate carries a link-end pinned to the true head), and combatGroundDelta drops it
	// to ground with the combat phase's own insets — the deployment-pose grovePoint above only
	// serves the placement click, never this check.
	const viewport = page.viewportSize();
	if (!viewport) throw new Error('viewport is missing');
	const canvasBox = await page.locator('canvas.wuxia-canvas').boundingBox();
	if (!canvasBox) throw new Error('scene canvas is missing');
	const enemyIds = ENCOUNTERS.bandits_at_the_gate.enemies.map((enemy) => enemy.id);
	const groundDrop = combatGroundDelta(viewport);
	// Plates exist only for living fighters whose head projection is in view, so the poll also
	// proves every bandit is rendered before the anchors are read.
	await framePoll(page, () =>
		page.evaluate(
			(ids) => ids.every((id) => document.querySelector(`[data-testid="battle-plate-card-${id}"]`)),
			enemyIds
		)
	).toBe(true);
	const heads = await page.evaluate((ids) => {
		const canvas = document.querySelector<HTMLElement>('canvas.wuxia-canvas');
		const layer = document.querySelector<HTMLElement>('[data-testid="battle-hud"] .world-anchors');
		if (!canvas || !layer) return null;
		const canvasRect = canvas.getBoundingClientRect();
		const layerRect = layer.getBoundingClientRect();
		const heads: Record<string, { x: number; y: number } | null> = {};
		for (const id of ids) {
			const anchor =
				document.querySelector<HTMLElement>(`[data-testid="battle-plate-link-end-${id}"]`) ??
				document.querySelector<HTMLElement>(`[data-testid="battle-plate-card-${id}"]`);
			heads[id] = anchor
				? {
						x: layerRect.left - canvasRect.left + parseFloat(anchor.style.left),
						y: layerRect.top - canvasRect.top + parseFloat(anchor.style.top)
					}
				: null;
		}
		return heads;
	}, enemyIds);
	if (!heads) throw new Error('battle HUD anchors are missing');
	for (const enemy of ENCOUNTERS.bandits_at_the_gate.enemies) {
		const head = heads[enemy.id];
		if (!head) throw new Error(`bandit ${enemy.id} has no published head projection`);
		const ground = { x: head.x + groundDrop.x, y: head.y + groundDrop.y };
		expect(
			ground.x >= 0 && ground.x <= canvasBox.width && ground.y >= 0 && ground.y <= canvasBox.height,
			`bandit ${enemy.id} ground cell ${enemy.cell.x},${enemy.cell.z} inside the canvas`
		).toBe(true);
	}
	// Extra plate check: a plate renders only for a fighter whose projection is in view, so one
	// bandit plate fully inside the canvas confirms a live enemy actor on the board.
	await framePoll(
		page,
		() =>
			page.evaluate(() => {
				const canvas = document.querySelector('canvas.wuxia-canvas');
				const plate = document.querySelector<HTMLElement>(
					'[data-testid^="battle-plate-card-bandit"]'
				);
				if (!canvas || !plate) return false;
				const c = canvas.getBoundingClientRect();
				const p = plate.getBoundingClientRect();
				return p.left >= c.left && p.right <= c.right && p.top >= c.top && p.bottom <= c.bottom;
			}),
		60_000
	).toBe(true);
	await attachHudShot(page, testInfo, 'bandits-combat');

	// The Initiate acts first. Play that turn with motion on, so its clips run among the
	// recoloured fighters: move to (5,3), then Piercing Thrust through (5,4) into Blade 2.
	await expect(battleHud).toHaveAttribute('data-active', 'hero');
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.keyboard.press('m');
	await pollFrames(page, pacer, () => battleHud.getAttribute('data-selection-mode')).toBe('move');
	for (const key of ['ArrowRight', 'ArrowDown', 'ArrowDown']) await page.keyboard.press(key);
	await pollFrames(page, pacer, () => battleHud.getAttribute('data-cursor')).toBe('5,3');
	await page.keyboard.press('Enter');
	// Two frames into the 0.14 s move the Initiate is still on the way.
	await drainFrames(page, pacer);
	await expect(battleHud).toHaveAttribute('data-phase', 'busy');
	await attachHudShot(page, testInfo, 'bandits-move', HIDE_WORLD_ANCHORS);
	await pollFrames(page, pacer, () => battleHud.getAttribute('data-phase')).toBe('select');
	await expect(battleHud).toHaveAttribute('data-hero-cell', '5,3');

	await page.keyboard.press('k');
	await pollFrames(page, pacer, () => battleHud.getAttribute('data-selection-mode')).toBe('aim');
	// The only target in reach, so the aim is already on it.
	await expect(battleHud).toHaveAttribute('data-aim', '5,4');
	await expect(page.getByTestId('battle-forecast-hit')).toHaveAttribute(
		'data-target-id',
		'bandit_blade_2'
	);
	await page.keyboard.press('Enter');
	await pollFrames(page, pacer, () => page.getByTestId('damage-number').count()).toBe(1);
	await attachHudShot(page, testInfo, 'bandits-strike', HIDE_WORLD_ANCHORS);
	await pollFrames(page, pacer, () => battleHud.getAttribute('data-phase')).toBe('facing');
	expectNoPageErrors();
});

test("tracks Mei's errand in the village and captures her post, the next dart and her dialogue", async ({
	page
}, testInfo) => {
	test.setTimeout(RECRUIT_TIMEOUT);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	// First day complete, hero + Lu: Mei's talk step is already done, so her errand is the tracked
	// line at its collect step and only the next dart of the three is shown on the river's west bank.
	const questLines = createInitialQuestLines();
	questLines.mei_darts = { stepIndex: 1, stepProgress: 0 };
	const progress = {
		items: createStarterItemProgress(),
		quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
		questLines,
		roster: joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'lu'),
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		cultivation: 0,
		artMastery: {},
		firstWinsClaimed: []
	};
	await seedV5(page, progress);
	await page.goto('/');
	await boot(page);

	const chip = page.getByTestId('objective-chip');
	const mei = getVillager('junior_sister_mei');
	// The tracked collect step aims at the first dart, which stays on-map from spawn to Mei's post.
	const firstDart = MEI_DART_POINTS[0];
	await expect(chip).toContainText("Junior Sister Mei's Darts");
	await expect(chip).toContainText('Pick up the three practice darts');
	await expect(page.getByTestId('open-quests')).toContainText("Brother Shi's Challenge");

	const mapScale = await calibrateMapScale(page, firstDart, { x: 0, z: 0 });
	const walker = createWalker(page, mapScale);

	// The probed walkable lane from the yard to Mei's bridge-end post (moveThroughWorld in
	// world.spec.ts style): east along the spawn lane, then east along her bank lane.
	const waypoint: Vec2 = { x: 8, z: 2.5 };
	await walker.steerTowards(
		waypoint,
		firstDart,
		`Mei's errand route leg to ${waypoint.x},${waypoint.z}`,
		() => walker.near(waypoint, firstDart)
	);
	// Dart capture overlook probed walkable in two straight legs (canStandAt along both lines):
	// from there the next dart mesh projects into the HUD-free mid frame at both capture viewports.
	const dartLane: Vec2 = { x: 14, z: 2.5 };
	await walker.steerTowards(
		dartLane,
		firstDart,
		`Mei's errand route leg east to ${dartLane.x},${dartLane.z}`,
		() => walker.near(dartLane, firstDart)
	);
	const dartSpot: Vec2 = { x: 15, z: -7 };
	await walker.steerTowards(
		dartSpot,
		firstDart,
		`Mei's errand route leg north to the dart overlook ${dartSpot.x},${dartSpot.z}`,
		() => walker.near(dartSpot, firstDart)
	);
	await attachHudShot(page, testInfo, 'village-mei-post-darts');
	await walker.steerTowards(
		mei.position,
		firstDart,
		'the final approach to Junior Sister Mei',
		() => walker.promptIs('Press E to speak with Junior Sister Mei')
	);
	// Mei at her post under her name tag before the dialogue scroll covers the frame.
	await attachHudShot(page, testInfo, 'village-mei-post');

	// The collect step targets the darts, so E opens Mei's own dialogue under the errand context.
	await page.keyboard.press('e');
	await advanceFrame(page);
	await expect(page.getByTestId('dialogue-scroll')).toBeVisible();
	await expect(page.getByTestId('dialogue-portrait')).toBeVisible();
	await attachHudShot(page, testInfo, 'dialogue-disciple-portrait-mei');
	await expect(page.getByTestId('dialogue-quest-context')).toContainText('Pick Up the Darts');
	await expect(page.getByTestId('dialogue-quest-context')).toContainText('Step 2 of 3');
});
