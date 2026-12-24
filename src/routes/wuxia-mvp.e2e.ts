import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import {
	computeWuxiaCameraPose,
	projectWorldToScreen,
	type WuxiaViewport
} from '$lib/game/render/camera';
import { battleLayout, getBattleInsets } from '$lib/hud/layout';
import {
	DISCIPLES,
	EXTERNAL_ARTS,
	DEFAULT_HERO_ROSTER,
	INTERNAL_ARTS,
	cloneRoster,
	joinDisciple,
	sectTrainingYardCellCentre,
	SECT_TRAINING_YARD_BOARD
} from '$lib/game/simulation/battle';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import {
	DASH_MARKERS,
	getVillager,
	PLAYER_SPAWN,
	QUEST_LINES,
	QUEST_STEPS
} from '$lib/game/simulation/villageContent';
import type { Vec2 } from '$lib/game/simulation/types';
import { driveDash } from '$lib/test-harness/dashDriver';
import { holdKeys } from '$lib/test-harness/heldKeys';
import { walkLeg } from '$lib/test-harness/walkLeg';
import {
	HIDE_WORLD_ANCHORS,
	drainFrames,
	paceFrames,
	pollFrames,
	readPlayerPosition,
	waitAssetsSettled,
	watchPageErrors
} from './journeyHelpers';

const VIEWPORT = { width: 960, height: 640 };
const QIN_ANCHOR_HEIGHT = 1.95;
const QIN_PROBE_HEIGHT = 0.45;

// After the earned spar (hero + Lu), the chip tracks Mei's open errand instead of free roam.
const MEI_ERRAND = {
	objective: QUEST_LINES[0].steps[0].instruction,
	stepCount: `Step 1 of ${QUEST_LINES[0].steps.length}`
};

// Sanity check only; build identity comes from the launched preview's readiness output.
async function expectCassiopeia(page: Page): Promise<void> {
	await expect(page).toHaveTitle(/Cassiopeia/);
}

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

function waitFrames(page: Page, count: number): Promise<void> {
	return page.evaluate(
		(ticks) =>
			new Promise<void>((resolve) => {
				let remaining = ticks;
				const tick = () => {
					remaining -= 1;
					if (remaining <= 0) {
						resolve();
					} else {
						requestAnimationFrame(tick);
					}
				};
				requestAnimationFrame(tick);
			}),
		count
	);
}

// Keep software WebGL affordable while exercising the full gameplay and persistence flow.
test.use({ viewport: VIEWPORT });

const VICTORY_REWARD = {
	testId: 'bag-item-reinforced_training_robe',
	text: 'Reinforced Training Robe x1'
};

// Readiness and the per-leg deadline are separate budgets: 120 s covers the one-time GLB swap,
// each 300 s leg is the restored walking acceptance budget, and 60 s covers the final capture and
// assertions. Quiet-runner timings are unmeasured; this host renders 3-4 s frames, so a leg can
// still miss its deadline here without indicating a route defect.
const JADE_READY_TIMEOUT = 120_000;
const JADE_LEG_TIMEOUT = 300_000;
const JADE_FINAL_RESERVE = 60_000;
const JADE_TEST_TIMEOUT = JADE_READY_TIMEOUT + 2 * JADE_LEG_TIMEOUT + JADE_FINAL_RESERVE;
// Slow software-WebGL runners reach reward reload at ~545 s; the remaining roster/v2
// epilogue needs about two more minutes at that frame rate, so 13 min is the safe budget.
const FIRST_DAY_TEST_TIMEOUT = 780_000;
const DASH_DRIVER_TIMEOUT = 120_000;
// The dash driver must stop with enough time for the outer test to report and tear the page down;
// never let a marker's driver deadline consume the whole first-day budget.
const DASH_CLEANUP_RESERVE = 30_000;
// The longest straight walk (spawn to Auntie Qin) takes about 50 steps.
const WALK_FRAME_BUDGET = 200;

async function expectBagItemCount(page: Page, testId: string, count: number): Promise<void> {
	const bagItem = page.getByTestId(testId);

	await expect(bagItem).toBeVisible();
	await expect(bagItem).toContainText(new RegExp(`x${count}(?!\\d)`), { timeout: 15000 });
}

const elder = getVillager('elder_shen');
const lu = getVillager('senior_brother_lu');

type Signature = 'maroon' | 'darkGreen' | 'nearBlack' | 'paleGold' | 'sage';

type DiscProbe = {
	samples: number;
	sig: number;
	run: number;
	x: number;
	y: number;
	anchor: { left: number; top: number } | null;
	inView: boolean;
};

type DiscRequest =
	| { x: number; y: number; r: number; sig?: Signature }
	| {
			anchorVillagerId: string;
			offsetX: number;
			offsetY: number;
			r: number;
			sig?: Signature;
	  };

function projectAt(point: { x: number; y: number; z: number }, focus: Vec2) {
	const pose = computeWuxiaCameraPose({ mode: 'explore', playerPosition: focus });
	return projectWorldToScreen(point, pose, VIEWPORT);
}

/**
 * The rendered anchor's inline left/top is the actual projection at 1.95 m. The screen delta to
 * the 0.45 m chest is the difference of two orthographic projections; the fixed camera orientation
 * makes that delta translation-invariant, so the smoothed camera focus no longer matters.
 */
function screenHeightDelta(fromHeight: number, toHeight: number): { x: number; y: number } {
	const pose = computeWuxiaCameraPose({
		mode: 'explore',
		playerPosition: { x: 0, z: 0 }
	});
	const from = projectWorldToScreen({ x: 0, y: fromHeight, z: 0 }, pose, VIEWPORT);
	const to = projectWorldToScreen({ x: 0, y: toHeight, z: 0 }, pose, VIEWPORT);
	return { x: to.x - from.x, y: to.y - from.y };
}

// Reads back the preserved WebGL canvas through a 2D copy. Each disc is sampled on a
// strided grid; `sig` counts samples matching the named signature and `run` is the
// longest run of consecutive matching samples on one scan line — a real ring band or
// robe is contiguous, while flagstone speckle never forms a run.
async function probeDiscs(page: Page, requests: DiscRequest[]): Promise<DiscProbe[]> {
	return page.evaluate((rawRequests) => {
		const signatures: Record<string, (r: number, g: number, b: number) => boolean> = {
			maroon: (r, g, b) => r > g + 12 && r > b + 12 && r < 170 && g < 110,
			// Two-tone: the lit robe is green, its sky-blue shadow tone blue-green.
			darkGreen: (r, g, b) => g > r + 8 && g > b - 8 && g <= 140,
			nearBlack: (r, g, b) => r + g + b < 60,
			paleGold: (r, g, b) => r > 220 && g > 210 && b > 170 && r > b + 15 && r - g < 25,
			sage: (r, g, b) => g > r + 8 && g > b + 10 && g < 215
		};
		const discs = rawRequests.map((request) => {
			if ('anchorVillagerId' in request) {
				const anchor = document.querySelector<HTMLElement>(
					`[data-villager-id="${request.anchorVillagerId}"]`
				);
				const left = anchor ? parseFloat(anchor.style.left) : Number.NaN;
				const top = anchor ? parseFloat(anchor.style.top) : Number.NaN;
				return {
					x: left + request.offsetX,
					y: top + request.offsetY,
					r: request.r,
					sig: request.sig,
					anchor: { left, top }
				};
			}
			return { x: request.x, y: request.y, r: request.r, sig: request.sig, anchor: null };
		});
		const canvas = document.querySelector<HTMLCanvasElement>('canvas.wuxia-canvas');
		const inView = (x: number, y: number) =>
			Number.isFinite(x) &&
			Number.isFinite(y) &&
			canvas !== null &&
			x >= 0 &&
			y >= 0 &&
			x <= canvas.clientWidth &&
			y <= canvas.clientHeight;
		const empty = (disc: (typeof discs)[number]) => ({
			samples: 0,
			sig: 0,
			run: 0,
			x: disc.x,
			y: disc.y,
			anchor: disc.anchor,
			inView: false
		});
		if (!canvas || canvas.width < 8 || canvas.clientWidth === 0) {
			return discs.map(empty);
		}
		const probe = document.createElement('canvas');
		probe.width = canvas.width;
		probe.height = canvas.height;
		const ctx = probe.getContext('2d', { willReadFrequently: true });
		if (!ctx) return discs.map(empty);
		ctx.drawImage(canvas, 0, 0);
		const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
		const scale = (canvas.width / canvas.clientWidth + canvas.height / canvas.clientHeight) / 2;
		return discs.map(({ x, y, r, sig, anchor }) => {
			const px = Math.round((x * canvas.width) / canvas.clientWidth);
			const py = Math.round((y * canvas.height) / canvas.clientHeight);
			const pr = Math.max(3, Math.round(r * scale));
			const match = sig ? signatures[sig] : undefined;
			const stats = { samples: 0, sig: 0, run: 0 };
			for (let sy = Math.max(0, py - pr); sy <= Math.min(canvas.height - 1, py + pr); sy += 2) {
				let streak = 0;
				for (let sx = Math.max(0, px - pr); sx <= Math.min(canvas.width - 1, px + pr); sx += 2) {
					if ((sx - px) * (sx - px) + (sy - py) * (sy - py) > pr * pr) {
						streak = 0;
						continue;
					}
					const i = (sy * canvas.width + sx) * 4;
					const red = data[i];
					const green = data[i + 1];
					const blue = data[i + 2];
					stats.samples += 1;
					if (match?.(red, green, blue)) {
						stats.sig += 1;
						streak += 1;
						if (streak > stats.run) stats.run = streak;
					} else {
						streak = 0;
					}
				}
			}
			return { ...stats, x, y, anchor, inView: inView(x, y) };
		});
	}, requests);
}

// The actor's robe/skin signature fills its projected chest disc while the paired disc
// one `dx` shift over sits on plain scenery — hiding the actor collapses the target
// signature to the control's level.
async function expectActorVisible(
	page: Page,
	point: { x: number; y: number },
	signature: Signature,
	{ r = 11, dx = 30 }: { r?: number; dx?: number } = {}
): Promise<void> {
	const [target, control] = await probeDiscs(page, [
		{ x: point.x, y: point.y, r, sig: signature },
		{ x: point.x + dx, y: point.y, r, sig: signature }
	]);
	console.log('actorProbe', signature, JSON.stringify({ point, target, control }));
	expect(target.samples).toBeGreaterThan(0);
	expect(target.sig).toBeGreaterThan(20);
	expect(target.sig).toBeGreaterThan(control.sig * 3 + 10);
}

async function expectAnchorActorVisible(
	page: Page,
	villagerId: string,
	heightDelta: { x: number; y: number },
	signature: Signature,
	{ r = 11, dx = 30 }: { r?: number; dx?: number } = {}
): Promise<void> {
	await expect(page.locator(`[data-villager-id="${villagerId}"]`)).toBeVisible();
	const [target, control] = await probeDiscs(page, [
		{
			anchorVillagerId: villagerId,
			offsetX: heightDelta.x,
			offsetY: heightDelta.y,
			r,
			sig: signature
		},
		{
			anchorVillagerId: villagerId,
			offsetX: heightDelta.x + dx,
			offsetY: heightDelta.y,
			r,
			sig: signature
		}
	]);
	console.log(
		'actorProbe',
		signature,
		JSON.stringify({
			anchor: target.anchor,
			point: { x: target.x, y: target.y },
			target,
			control
		})
	);
	expect(target.inView).toBe(true);
	expect(target.samples).toBeGreaterThan(0);
	expect(target.sig).toBeGreaterThan(20);
	expect(target.sig).toBeGreaterThan(control.sig * 3 + 10);
}

// The next dash marker is a contiguous pale-gold emissive ring while the two idle
// markers — the same torus in the same corridor — render sage. Counting a contiguous
// gold run separates the emissive band from flagstone speckle, and requiring the idle
// controls to still show sage proves the comparison is between rendered markers, so a
// hidden mesh, a grey highlight, or a wrongly-lit marker all fail.
async function expectActiveMarker(page: Page, focus: Vec2): Promise<void> {
	const points = DASH_MARKERS.map((marker) => projectAt({ ...marker, y: 0.1 }, focus));
	for (const point of points) {
		expect(point.inView).toBe(true);
	}
	const discs = points.map((point) => ({ x: point.x, y: point.y, r: 26 }));
	const [active, ...idle] = await probeDiscs(
		page,
		discs.map((disc) => ({ ...disc, sig: 'paleGold' as const }))
	);
	const [, ...idleSage] = await probeDiscs(
		page,
		discs.map((disc) => ({ ...disc, sig: 'sage' as const }))
	);
	console.log('markerProbes', JSON.stringify({ points, active, idle, idleSage }));
	expect(active.samples).toBeGreaterThan(0);
	expect(active.sig).toBeGreaterThanOrEqual(25);
	expect(active.run).toBeGreaterThanOrEqual(5);
	for (const idleProbe of idle) {
		expect(active.sig).toBeGreaterThan(idleProbe.sig);
		expect(active.run).toBeGreaterThan(idleProbe.run);
	}
	for (const sageProbe of idleSage) {
		expect(sageProbe.sig).toBeGreaterThanOrEqual(12);
	}
}

test('plays through the first day quest, turn-based spar, reward, and free roam', async ({
	page
}, testInfo) => {
	// Software WebGL can drop below 5 fps; the capped simulation step then advances only a
	// fraction of a game second per wall second, so keep wall-clock limits generous.
	test.setTimeout(FIRST_DAY_TEST_TIMEOUT);
	const testStarted = performance.now();
	// shortcut: Playwright tracks fixture-inclusive elapsed time in a private slot; upgrade if
	// TestInfo exposes it. Reading elapsed on the worker clock keeps the deadline and its reserve
	// on the same clock as the dash driver.
	const fixtureSetupMs = (
		testInfo as TestInfo & {
			_timeoutManager?: { defaultSlot(): { elapsed: number } };
		}
	)._timeoutManager?.defaultSlot().elapsed;
	if (typeof fixtureSetupMs !== 'number') {
		throw new Error('Playwright fixture elapsed time is unavailable');
	}
	const outerDashDeadline =
		testStarted + FIRST_DAY_TEST_TIMEOUT - fixtureSetupMs - DASH_CLEANUP_RESERVE;
	let phaseStarted = testStarted;
	const markPhase = (phase: string) => {
		const now = performance.now();
		console.log(
			'phase',
			JSON.stringify({
				phase,
				ms: Math.round(now - phaseStarted),
				totalMs: Math.round(now - testStarted)
			})
		);
		phaseStarted = now;
	};
	const expectNoPageErrors = watchPageErrors(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	await page.goto('/');

	await Promise.all([
		expect(page.getByTestId('game-shell')).toBeVisible(),
		expectCassiopeia(page),
		expect(page.getByTestId('objective-chip')).toContainText('拜师 Pay Respects'),
		expect(page.getByTestId('objective-chip')).toContainText(
			'Pay respects to Elder Shen in the courtyard'
		),
		expect(page.locator('canvas')).toBeVisible()
	]);
	// A slow GLB load on a loaded host can exceed the 5 s assertion default; the shared helper
	// waits out both loads with a real budget, and a `fallback` of either still fails.
	await waitAssetsSettled(page);
	await expect(page.locator('canvas')).toHaveAttribute('data-characters', 'ready');
	await Promise.all([
		expect(page.getByTestId('status-cluster')).toContainText('110/110'),
		expect(page.getByRole('meter', { name: 'Health', exact: true })).toHaveAttribute(
			'value',
			'110'
		),
		expect(page.getByTestId('quick-slot-1')).toContainText('Heal Pill'),
		expect(page.getByTestId('quick-slot-2')).toContainText('x2')
	]);

	const spawnFocus = { x: 0, z: 0 };
	const elderPoint = projectAt({ ...elder.position, y: 1.15 }, spawnFocus);
	const luPoint = projectAt({ ...lu.position, y: 1.15 }, spawnFocus);
	expect(elderPoint.inView).toBe(true);
	expect(luPoint.inView).toBe(true);
	await expectActorVisible(page, elderPoint, 'darkGreen');
	await expectActorVisible(page, luPoint, 'maroon');
	const qinName = page.getByTestId('world-anchor').filter({ hasText: 'Auntie Qin' });
	await Promise.all([
		expect(page.getByTestId('mini-map')).toBeVisible(),
		expect(page.getByTestId('map-target')).toBeVisible(),
		expect(page.getByTestId('world-anchors')).toBeVisible(),
		expect(qinName).toBeVisible()
	]);
	await expect(async () => {
		const measured = await page.evaluate(() => {
			const name = document.querySelector('[data-villager-id="auntie_qin"]');
			const map = document.querySelector('[data-testid="mini-map"]');
			if (!name || !map) throw new Error('Missing Auntie Qin name or minimap');
			const n = name.getBoundingClientRect();
			const m = map.getBoundingClientRect();
			return {
				overlap: n.left < m.right && m.left < n.right && n.top < m.bottom && m.top < n.bottom
			};
		});
		expect(measured.overlap).toBe(false);
	}).toPass({ timeout: 60000 });
	await Promise.all([
		expect(page.locator('.control-hint')).toBeVisible(),
		expect(page.locator('.pause-hint')).toBeVisible()
	]);
	expect(await page.locator('[data-testid="game-prompt"]').count()).toBeLessThanOrEqual(1);
	await attachHudShot(page, testInfo, 'hud-1-explore');

	markPhase('boot');
	const qinggongReady = page.locator('.technique', { hasText: 'Qinggong' }).locator('small');
	// The rigged Initiate on a stepped clock: standing, mid-stride and mid-dash.
	const village = await paceFrames(page);
	await attachHudShot(page, testInfo, 'village-1-standing', HIDE_WORLD_ANCHORS);
	await holdKeys(page.keyboard, ['d'], async () => {
		for (let frame = 0; frame < 6; frame += 1) await village.advanceFrame(page);
		await attachHudShot(page, testInfo, 'village-2-walking', HIDE_WORLD_ANCHORS);
		await holdKeys(page.keyboard, ['Space'], () => village.advanceFrame(page));
		await drainFrames(page, village);
		await expect(qinggongReady).not.toHaveText('Ready');
		await attachHudShot(page, testInfo, 'village-3-dashing', HIDE_WORLD_ANCHORS);
	});
	await village.resumeClock();
	markPhase('village-poses');

	const prompt = page.getByTestId('game-prompt');
	const renderedFrames = (count: number) =>
		page.evaluate(
			(ticks) =>
				new Promise<void>((resolve) => {
					let remaining = ticks;
					const tick = () => {
						remaining -= 1;
						if (remaining <= 0) {
							resolve();
						} else {
							requestAnimationFrame(tick);
						}
					};
					requestAnimationFrame(tick);
				}),
			count
		);
	// Walk on a paused clock, one capped 50 ms game step per frame. In real time a slow renderer
	// delivers key releases many frames late, so the hero overshoots the 1.5 m prompt range and
	// swings past the villager until the budget runs out.
	const walkFramesToPrompt = async (fallbackKeys: string[], text: string) => {
		await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000);
		let held: string[] = [];
		const hold = async (next: string[]) => {
			for (const key of held) if (!next.includes(key)) await page.keyboard.up(key);
			for (const key of next) if (!held.includes(key)) await page.keyboard.down(key);
			held = next;
		};
		for (let frame = 0; frame < WALK_FRAME_BUDGET; frame++) {
			if ((await prompt.allInnerTexts())[0] === text) break;
			// A target beyond the minimap has no marker: query the DOM immediately instead of
			// waiting for a locator that never resolves.
			const transform = await page.evaluate(
				() =>
					document.querySelector('[data-testid="map-target"]')?.getAttribute('transform') ?? null
			);
			const match = transform && /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(transform);
			const right = Number(match?.[1] ?? 0);
			const down = Number(match?.[2] ?? 0);
			const towardsMarker = [
				Math.abs(down) > 4 ? (down > 0 ? 's' : 'w') : null,
				Math.abs(right) > 4 ? (right > 0 ? 'd' : 'a') : null
			].filter((key): key is string => key !== null);
			await hold(towardsMarker.length > 0 ? towardsMarker : fallbackKeys);
			await page.clock.fastForward(50);
		}
		await hold([]);
		// The prompt must still stand once the hero has stopped.
		await page.clock.fastForward(50);
		expect(await prompt.allInnerTexts()).toEqual([text]);
		await page.clock.resume();
	};

	await walkFramesToPrompt(['w'], 'Press E to speak with Elder Shen');

	await expect(async () => {
		const boxes = await page.evaluate(() => {
			const name = document.querySelector('[data-villager-id="elder_shen"]');
			const marker = document.querySelector('[data-testid="quest-anchor"]');
			const interaction = document.querySelector('[data-testid="game-prompt"]');
			if (!name || !marker || !interaction) throw new Error('Missing Elder Shen labels');
			const nameBox = name.getBoundingClientRect();
			return {
				nameLeft: nameBox.left,
				nameBottom: nameBox.bottom,
				markerRight: marker.getBoundingClientRect().right,
				promptTop: interaction.getBoundingClientRect().top
			};
		});
		expect(boxes.markerRight).toBeLessThanOrEqual(boxes.nameLeft + 1);
		expect(boxes.promptTop).toBeGreaterThanOrEqual(boxes.nameBottom - 1);
	}).toPass({ timeout: 15000 });

	await page.keyboard.press('e');
	await Promise.all([
		expect(prompt).toBeInViewport(),
		expect(prompt).toContainText('Elder Shen:'),
		expect(page.getByTestId('dialogue-scroll')).toBeVisible(),
		expect(page.locator('.dialogue-scroll .speaker-title')).toHaveText('沈长老'),
		expect(page.getByTestId('dialogue-quest-context')).toContainText('拜师 Pay Respects'),
		expect(page.getByTestId('dialogue-quest-context')).toContainText('Step 1 of 5'),
		expect(page.getByTestId('objective-chip')).toHaveCount(0),
		expect(page.getByTestId('mini-map')).toHaveCount(0),
		expect(page.getByTestId('status-cluster')).toHaveCount(0),
		expect(page.locator('.control-hint')).toBeHidden(),
		expect(page.locator('.pause-hint')).toBeHidden()
	]);
	expect(await page.locator('[data-testid="game-prompt"]').count()).toBe(1);
	await attachHudShot(page, testInfo, 'hud-2-dialogue');
	await expect(page.getByTestId('bag-toggle')).toBeHidden();
	await page.keyboard.press('i');
	await expect(page.getByTestId('bag-panel')).toBeHidden();
	await expect(prompt).toContainText('So you are the new initiate');
	await page.keyboard.press('e');
	await expect(prompt).toContainText('From today you train beneath this roof');
	await page.keyboard.press('e');
	await expect(prompt).toContainText('gate markers on the north road');
	await page.keyboard.press('e');
	const objectiveChip = page.getByTestId('objective-chip');
	await expect(objectiveChip).toContainText('Dash through the three gate markers in order');
	await expect(objectiveChip).toContainText('0/3');
	await expect(page.getByTestId('bag-toggle')).toBeEnabled();
	markPhase('elder-dialogue');

	await page.reload();
	await waitAssetsSettled(page);
	await expect(objectiveChip).toContainText('Dash through the three gate markers in order');
	await expect(objectiveChip).toContainText('0/3');
	await expect(prompt).toHaveCount(0);

	// After the reload the player is at the authored spawn, so the camera focus is the
	// exact spawn point — the marker projections are deterministic.
	await renderedFrames(6);
	await expectActiveMarker(page, { x: 0, z: 0 });
	markPhase('reload-dash');

	// Calibrate the minimap's pixels-per-metre from the known spawn-to-first-marker offset.
	const spawnMarker = DASH_MARKERS[0];
	const spawnTransform = await page.getByTestId('map-target').getAttribute('transform');
	const spawnMatch = spawnTransform && /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(spawnTransform);
	if (!spawnMatch) throw new Error('Missing first dash marker minimap offset at spawn');
	const spawnDistance = Math.hypot(spawnMarker.x - PLAYER_SPAWN.x, spawnMarker.z - PLAYER_SPAWN.z);
	const mapScale = Math.hypot(Number(spawnMatch[1]), Number(spawnMatch[2])) / spawnDistance;
	expect(mapScale).toBeGreaterThan(0);

	// Fast-forward runs one animation callback per jump. Match the game's 50 ms dt cap so
	// native key delivery and minimap reads cannot let the hero take unobserved walking steps.
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000);
	const dashTickMs = 50;
	const advanceDashFrame = () => page.clock.fastForward(dashTickMs);

	let spacePresses = 0;
	const keyboard = {
		down: (key: string) => {
			if (key === 'Space') spacePresses += 1;
			return page.keyboard.down(key);
		},
		up: (key: string) => page.keyboard.up(key)
	};

	// Dash readiness is rendered-frame progress, not wall time: each fast-forward advances the
	// 50 ms-capped simulation exactly once, so the 1.2 s cooldown needs 24 frames however long a
	// frame takes. The 72-frame budget is three cooldowns (mirrors DASH_COOLDOWN in
	// simulation/world.ts, whose JSON import does not load in this Playwright context), while the
	// dash and first-day deadlines still bound the wait inside the existing budget.
	const READY_FRAME_BUDGET = 72;
	const waitForQinggongReady = async () => {
		for (let frame = 0; frame < READY_FRAME_BUDGET; frame++) {
			await advanceDashFrame();
			if ((await qinggongReady.textContent()) === 'Ready') return;
		}
		// Keep the exact readiness assertion and its actual-value diagnostic.
		expect(await qinggongReady.textContent()).toBe('Ready');
	};

	const dashThroughNextMarker = async (expected: RegExp, marker: Vec2, label: string) => {
		const started = performance.now();
		const before = spacePresses;
		const deadline = Math.min(performance.now() + DASH_DRIVER_TIMEOUT, outerDashDeadline);
		if (deadline <= performance.now()) {
			throw new Error(`First-day outer budget exhausted before ${label}`);
		}
		try {
			await driveDash({
				control: keyboard,
				marker,
				deadline,
				waitTick: advanceDashFrame,
				// The active marker is the quest target; readPlayerPosition inverts its live minimap
				// offset to recover the player.
				readPosition: () => readPlayerPosition(page, mapScale, marker),
				waitForReady: waitForQinggongReady,
				description: label
			});
			expect(spacePresses - before).toBe(1);
			// The ordered HUD is the proof that the native Space crossed the marker.
			await expect(objectiveChip).toContainText(expected);
		} catch (error) {
			// Any driver failure ends this page. Keep the original failure for the report.
			// A raced keydown/keyup is not cancelled; closing is the terminal path.
			await page.close().catch(() => {});
			throw error;
		}
		console.log(
			'dashPhase',
			JSON.stringify({
				marker: label,
				elapsedMs: Math.round(performance.now() - started),
				spacePresses: spacePresses - before
			})
		);
	};
	await dashThroughNextMarker(/1\/3/, DASH_MARKERS[0], 'marker-1');
	await dashThroughNextMarker(/2\/3/, DASH_MARKERS[1], 'marker-2');
	await dashThroughNextMarker(/Fetch medicine from Auntie Qin/, DASH_MARKERS[2], 'marker-3');
	expect(spacePresses).toBe(3);
	await page.clock.resume();
	markPhase('dash-markers');

	await page.reload();
	await waitAssetsSettled(page);
	await expect(objectiveChip).toContainText('Fetch medicine from Auntie Qin');
	await expect(objectiveChip).toContainText('assign a pill to a quick slot');
	await expect(prompt).toHaveCount(0);
	markPhase('reload-qin');

	await walkFramesToPrompt(['w', 'd'], 'Press E to speak with Auntie Qin');

	await renderedFrames(8);
	// Probe from the anchor's actual last published head projection, not a smoothed camera pose.
	// The mist overlay can transiently darken the actor-relative control disc on one slow frame;
	// retry the identical thresholds across rendered frames rather than weakening them.
	for (let attempt = 1; attempt <= 4; attempt++) {
		try {
			await expectAnchorActorVisible(
				page,
				'auntie_qin',
				screenHeightDelta(QIN_ANCHOR_HEIGHT, QIN_PROBE_HEIGHT),
				'nearBlack',
				{ r: 20, dx: 46 }
			);
			break;
		} catch (error) {
			if (attempt === 4) throw error;
			await renderedFrames(2);
		}
	}
	markPhase('qin-probe');

	await page.keyboard.press('e');
	await expect(prompt).toContainText('Auntie Qin:');
	await expect(prompt).toContainText('He sends every first-day disciple to me');
	await page.keyboard.press('e');
	await expect(prompt).toContainText('Two Lesser Healing Pills');
	await page.keyboard.press('e');
	await expect(prompt).toContainText('set it on a quick slot');
	await page.keyboard.press('e');
	await expect(prompt).toHaveText('Press E to speak with Auntie Qin', { timeout: 30000 });
	await expect(objectiveChip).toContainText('Fetch medicine from Auntie Qin');
	await expect(page.getByTestId('item-feedback')).toHaveText('Received Lesser Healing Pill x2');

	await page.keyboard.press('i');
	await expect(page.getByTestId('bag-panel')).toBeVisible();
	await expect(page.getByTestId('bag-close')).toBeFocused();
	await expectBagItemCount(page, 'bag-item-lesser_healing_pill', 5);
	await page.getByTestId('bag-assign-lesser_healing_pill-slot-1').click();
	await expect(page.getByTestId('item-feedback')).toHaveText(
		'Assigned Lesser Healing Pill to slot 1'
	);
	await page.keyboard.press('b');
	await expect(page.getByTestId('bag-panel')).toBeHidden();
	// Body was the opener and cannot take programmatic focus, so the scene host takes it.
	expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe(
		'scene-host'
	);
	await expect(objectiveChip).toContainText('Whispering Bamboo Shrine');
	markPhase('qin-bag');

	await page.evaluate(() => {
		localStorage.setItem(
			'cassiopeia.gameProgress.v5',
			JSON.stringify({
				items: {
					version: 1,
					inventory: {
						lesser_healing_pill: 5,
						lesser_qi_pill: 2,
						training_sword: 1,
						linen_training_robe: 1
					},
					equipment: {
						weapon: 'training_sword',
						robe: 'linen_training_robe',
						accessory: null
					},
					quickSlots: {
						1: 'lesser_healing_pill',
						2: 'lesser_qi_pill',
						3: 'lesser_qi_pill'
					},
					rewardSeed: 7,
					lastReward: null
				},
				quest: { stepIndex: 4, stepProgress: 0 },
				questLines: {
					mei_darts: { stepIndex: 0, stepProgress: 0 },
					shi_spar: { stepIndex: 0, stepProgress: 0 },
					lan_medicine: { stepIndex: 0, stepProgress: 0 },
					tao_pair_spar: { stepIndex: 0, stepProgress: 0 },
					bandits_at_the_gate: { stepIndex: 0, stepProgress: 0 }
				},
				roster: [
					{
						discipleId: 'hero',
						externalArtId: 'sect_sword_form',
						internalArtId: 'sect_breathing'
					}
				],
				learnedArtIds: [],
				seenArtIds: ['sect_sword_form', 'sect_breathing'],
				firstWinsClaimed: []
			})
		);
	});
	await page.reload();
	await waitAssetsSettled(page);
	await expect(objectiveChip).toContainText('Speak with Senior Brother Lu and win the spar');
	await expect(prompt).toHaveCount(0);
	markPhase('reload-spar');

	await walkFramesToPrompt(['s', 'd'], 'Press E to speak with Senior Brother Lu');
	await page.keyboard.press('e');
	await expect(prompt).toContainText('Senior Brother Lu:');
	await expect(prompt).toContainText('Elder Shen sent you?');

	// A blocked bag shortcut must explain itself over the dialogue scroll and pause panel.
	await page.keyboard.press('i');
	await expect(page.getByTestId('item-feedback')).toHaveText('Cannot open the bag right now');
	await expect(page.getByTestId('bag-panel')).toHaveCount(0);
	await expect(prompt).toContainText('Senior Brother Lu:');

	await page.keyboard.press('Escape');
	await expect(page.getByTestId('pause-panel')).toBeVisible();
	await page.keyboard.press('i');
	await expect(page.getByTestId('item-feedback')).toHaveText('Cannot open the bag right now');
	await expect(page.getByTestId('bag-panel')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('pause-panel')).toBeHidden();
	await expect(prompt).toContainText('Senior Brother Lu:');

	await page.keyboard.press('e');
	await expect(prompt).toContainText('Enough talk');
	await page.keyboard.press('e');
	await expect(prompt).toHaveCount(0);

	const battleHud = page.getByTestId('battle-hud');
	const battleRound = page.getByTestId('battle-round');
	await Promise.all([
		expect(battleHud).toBeVisible(),
		expect(battleRound).toHaveText('Round 1'),
		expect(page.getByTestId('battle-turn')).toHaveText('You'),
		expect(page.getByTestId('battle-active-health')).toHaveText('110/110'),
		expect(page.getByTestId('battle-plate-lu')).toHaveJSProperty('value', 100),
		expect(page.getByTestId('battle-plate-lu')).toHaveJSProperty('max', 100),
		expect(page.getByTestId('battle-active-qi')).toHaveText('100/100'),
		expect(page.getByTestId('objective-chip')).toHaveCount(0)
	]);
	markPhase('spar-start');
	await expect(page.getByTestId('bag-toggle')).toHaveCount(0);
	await attachHudShot(page, testInfo, 'hud-3-battle');

	// Escape pauses and resumes the spar without touching its session.
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('pause-panel')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('pause-panel')).toBeHidden();
	await expect(battleHud).toBeVisible();

	const selectAim = async () => {
		await expect(battleHud).toHaveAttribute('data-selection-mode', 'aim', { timeout: 30000 });
	};
	const endTurn = async (keys: string[], nextRound: number) => {
		for (const key of keys) await page.keyboard.press(key);
		await page.keyboard.press('Enter');
		await expect(battleRound).toHaveText(`Round ${nextRound}`, { timeout: 30000 });
		await expect(page.getByTestId('battle-turn')).toHaveText('You');
	};

	// A sweep confirmed with motion on (reduced motion plays no battle clip), captured as the
	// damage number appears and again on the first frame that asks for a facing. The pose is idle
	// again by then, so only the clip still shows the swing.
	const captureSweep = async (name: string) => {
		const pacer = await paceFrames(page);
		const damage = page.getByTestId('damage-number');
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await pollFrames(page, pacer, () => damage.count()).toBe(0);
		await page.keyboard.press('Enter');
		await pollFrames(page, pacer, () => damage.count()).toBe(1);
		await expect(battleHud).toHaveAttribute('data-phase', 'busy');
		await attachHudShot(page, testInfo, `${name}-damage`, HIDE_WORLD_ANCHORS);
		await pollFrames(page, pacer, () => battleHud.getAttribute('data-phase')).toBe('facing');
		await attachHudShot(page, testInfo, `${name}-facing`, HIDE_WORLD_ANCHORS);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await pacer.resumeClock();
	};

	// Task-1 recorded victory line, driven with the real engine and Lu planner.
	// Turn 1: move (1,3) -> (4,3), Cloud Sweep (5,3), face E.
	await page.keyboard.press('m');
	await expect(battleHud).toHaveAttribute('data-selection-mode', 'move');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await expect(battleHud).toHaveAttribute('data-hero-cell', '4,3', { timeout: 30000 });
	await page.keyboard.press('l');
	await selectAim();
	// A legal aim exposes the rules-engine forecast card; HUD pass-through only, no damage matrix.
	const battleForecast = page.getByTestId('battle-forecast');
	await expect(battleForecast).toBeVisible();
	await expect(battleForecast).toContainText('Cloud Sweep');
	await expect(battleForecast.getByTestId('battle-forecast-hit')).toHaveCount(1);
	await expect(battleForecast.getByTestId('battle-forecast-hit')).toHaveAttribute(
		'data-target-id',
		'lu'
	);
	await expect(page.getByTestId('battle-confirm')).toBeEnabled();
	await captureSweep('yard-1-sweep');
	await endTurn([], 2);

	// Turn 2: Cloud Sweep (4,2) north at Lu while still facing east, then face N.
	await page.keyboard.press('l');
	await selectAim();
	await captureSweep('yard-2-sweep-north');
	await endTurn(['ArrowUp'], 3);

	// Turn 3: Piercing Thrust (5,3), face E.
	await page.keyboard.press('k');
	await selectAim();
	await page.keyboard.press('Enter');
	await expect(battleHud).toHaveAttribute('data-phase', 'facing', { timeout: 30000 });
	await endTurn(['ArrowRight'], 4);

	// Turn 4: Sword Cut (4,2), face N.
	await page.keyboard.press('j');
	await selectAim();
	await page.keyboard.press('Enter');
	await expect(battleHud).toHaveAttribute('data-phase', 'facing', { timeout: 30000 });
	await endTurn(['ArrowUp'], 5);

	// Turn 5: Piercing Thrust (5,3) ends the spar.
	await page.keyboard.press('k');
	await selectAim();
	await page.keyboard.press('Enter');

	const battleResult = page.getByTestId('battle-result');
	await expect(battleResult).toBeVisible({ timeout: 30000 });
	await expect(battleResult).toHaveAttribute('data-outcome', 'victory');
	await expect(battleResult).toContainText('Victory');
	await expect(battleResult).toContainText(VICTORY_REWARD.text);
	// Final HP is asserted at the snapshot boundary in state.spec.ts; the result suppresses the
	// board panels instead of leaving hidden health placeholders behind the scroll.
	await attachHudShot(page, testInfo, 'hud-3b-victory');
	markPhase('spar-victory');

	await page.keyboard.press('Enter');
	await expect(battleResult).toBeHidden();
	await expect(battleHud).toHaveCount(0);
	// With hero + Lu earned, the chip tracks the first open errand instead of free roam.
	await Promise.all([
		expect(page.getByTestId('objective-chip')).toContainText(MEI_ERRAND.objective),
		expect(page.getByTestId('objective-chip')).toContainText(MEI_ERRAND.stepCount),
		expect(prompt).toHaveText('Press E to speak with Senior Brother Lu')
	]);

	await page.reload();
	// The maroon signature matches the loaded GLB robe — the procedural fallback is
	// teal-grey, so the probe must wait for assets to be ready like the opening probe.
	await waitAssetsSettled(page);
	await expect(page.getByTestId('objective-chip')).toContainText(MEI_ERRAND.objective);
	await renderedFrames(3);
	await expectActorVisible(page, luPoint, 'maroon');
	await page.getByTestId('bag-toggle').click();
	await expect(page.getByTestId('bag-panel')).toBeVisible();
	await expectBagItemCount(page, 'bag-item-lesser_healing_pill', 5);
	await expectBagItemCount(page, 'bag-item-lesser_qi_pill', 2);
	await expectBagItemCount(page, VICTORY_REWARD.testId, 1);
	await page.getByTestId('bag-close').click();
	await expect(page.getByTestId('quick-slot-2')).toContainText('x2');
	markPhase('reward-reload');

	// The solo win joins only Lu now and saves hero + Lu with the completed quest.
	const earnedRoster = joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'lu');
	const savedProgress = await page.evaluate(() =>
		JSON.parse(localStorage.getItem('cassiopeia.gameProgress.v5') ?? 'null')
	);
	expect(savedProgress?.roster).toEqual(earnedRoster);
	expect(savedProgress?.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	// The won spar advances no errand line, so every line is saved still fresh.
	expect(savedProgress?.questLines).toEqual(createInitialQuestLines());
	// The earned cards and their exact arts are visible through the real deployment UI.
	const deployment = page.getByTestId('deployment-hud');
	await walkFramesToPrompt(['s', 'd'], 'Press E to speak with Senior Brother Lu');
	await page.keyboard.press('e');
	await expect(prompt).toContainText('So the initiate can hold a blade');
	await page.keyboard.press('e');
	await expect(prompt).toContainText('bring the others and we will drill as a squad');
	await page.keyboard.press('e');
	await expect(deployment).toBeVisible({ timeout: 30000 });
	await expect(page.getByTestId('deployment-count')).toContainText('1 / 5');
	await expect(page.getByTestId('battle-turn-order')).toHaveCount(0);
	await expect(page.getByTestId('battle-hud')).toHaveCount(0);
	for (const entry of earnedRoster) {
		const card = page.getByTestId(`deployment-card-${entry.discipleId}`);
		await expect(card).toBeVisible();
		await expect(card).toContainText(DISCIPLES[entry.discipleId].name);
		await expect(card).toContainText(EXTERNAL_ARTS[entry.externalArtId].name);
		await expect(card).toContainText(INTERNAL_ARTS[entry.internalArtId].name);
		await expect(card).toHaveAttribute(
			'data-placed',
			entry.discipleId === 'hero' ? 'true' : 'false'
		);
	}
	await page.getByTestId('deployment-return').click();
	await expect(deployment).toHaveCount(0, { timeout: 30000 });
	await expect(page.getByTestId('objective-chip')).toContainText(MEI_ERRAND.objective);
	markPhase('roster-practice');

	// The earned v5 save is authoritative. A valid, distinguishable v2 save alone (v5 removed)
	// must still boot the fresh starter village, proving the v2 key is ignored rather than used
	// as a fallback when v5 is absent.
	await page.evaluate(() => {
		localStorage.removeItem('cassiopeia.gameProgress.v5');
		localStorage.setItem(
			'cassiopeia.gameProgress.v2',
			JSON.stringify({
				items: {
					version: 1,
					inventory: { lesser_qi_pill: 9, lesser_healing_pill: 1, jade_breathing_charm: 1 },
					equipment: { weapon: null, robe: null, accessory: 'jade_breathing_charm' },
					quickSlots: { 1: 'lesser_qi_pill', 2: 'lesser_qi_pill', 3: 'lesser_qi_pill' },
					rewardSeed: 99,
					lastReward: null
				},
				quest: { stepIndex: 3, stepProgress: 0 }
			})
		);
	});
	await page.reload();
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expect(page.getByTestId('objective-chip')).toContainText(
		'Pay respects to Elder Shen in the courtyard'
	);
	await expect(page.getByTestId('objective-chip')).toContainText('Step 1 of 5');
	await page.getByTestId('bag-toggle').click();
	await expect(page.getByTestId('bag-panel')).toBeVisible();
	await expectBagItemCount(page, 'bag-item-lesser_healing_pill', 3);
	await expectBagItemCount(page, 'bag-item-lesser_qi_pill', 2);
	await expect(page.getByTestId(VICTORY_REWARD.testId)).toHaveCount(0);
	await page.getByTestId('bag-close').click();
	await expect(page.getByTestId('quick-slot-2')).toContainText('x2');
	// The v2 key stays untouched and no v5 save is migrated or written for fresh progress.
	const legacyState = await page.evaluate(() => ({
		v2: localStorage.getItem('cassiopeia.gameProgress.v2'),
		v5: localStorage.getItem('cassiopeia.gameProgress.v5')
	}));
	expect(legacyState.v2).not.toBeNull();
	expect(legacyState.v5).toBeNull();
	markPhase('v2-ignored');
	expectNoPageErrors();
});

test('restores the starter village from an invalid save and fits the HUD', async ({
	page
}, testInfo) => {
	test.setTimeout(120_000);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript(() => {
		localStorage.setItem('cassiopeia.gameProgress.v5', '{');
		localStorage.setItem(
			'cassiopeia.itemProgress.v1',
			JSON.stringify({
				version: 1,
				inventory: { lesser_qi_pill: 9 },
				equipment: { weapon: null, robe: null, accessory: null },
				quickSlots: { 1: null, 2: 'lesser_qi_pill', 3: null },
				rewardSeed: 4,
				lastReward: null
			})
		);
	});
	await page.goto('/');
	await expectCassiopeia(page);
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expect(page.getByTestId('objective-chip')).toContainText(
		'Pay respects to Elder Shen in the courtyard'
	);
	await page.getByTestId('bag-toggle').click();
	await expect(page.getByTestId('bag-panel')).toBeVisible();
	await expectBagItemCount(page, 'bag-item-lesser_qi_pill', 2);
	await page.getByTestId('bag-close').click();

	await page.setViewportSize({ width: 1180, height: 720 });
	await expect(page.getByTestId('objective-chip')).toBeInViewport();
	await expect(page.getByTestId('status-cluster')).toBeInViewport();
	await expect(async () => {
		expect(await page.locator('canvas.wuxia-canvas').evaluate((el) => el.clientWidth)).toBe(1180);
	}).toPass({ timeout: 15000 });
	await attachHudShot(page, testInfo, 'hud-1180x720-sanity');

	for (const width of [320, 390]) {
		await page.setViewportSize({ width, height: 640 });
		const chrome = [
			page.getByTestId('status-cluster'),
			page.getByTestId('mini-map'),
			page.getByTestId('objective-chip'),
			page.locator('.bottom-hud')
		];
		const boxes = await Promise.all(
			chrome.map(async (locator) => {
				await expect(locator).toBeInViewport();
				return (await locator.boundingBox())!;
			})
		);
		for (let i = 0; i < boxes.length; i++) {
			for (let j = i + 1; j < boxes.length; j++) {
				const a = boxes[i];
				const b = boxes[j];
				const overlapX = a.x < b.x + b.width && b.x < a.x + a.width;
				const overlapY = a.y < b.y + b.height && b.y < a.y + a.height;
				expect(overlapX && overlapY, `HUD panels must not overlap at ${width}px`).toBe(false);
			}
		}
	}
});

type BannerProbe = {
	visible: boolean;
	opacity: number;
	hanzi: string | null;
	name: string | null;
} | null;

function probePlaceBanner(page: Page): Promise<BannerProbe> {
	return page.evaluate(() => {
		const el = document.querySelector<HTMLElement>('[data-testid="place-banner"]');
		if (!el) return null;
		const style = getComputedStyle(el);
		return {
			visible: style.display !== 'none' && style.visibility !== 'hidden',
			opacity: Number(style.opacity),
			hanzi: el.querySelector('.place-hanzi')?.textContent ?? null,
			name: el.querySelector('.place-name')?.textContent ?? null
		};
	});
}

test('plays the spar with the mouse through defeat, retry, and victory', async ({
	page
}, testInfo) => {
	// The four reference states are captured at 1600 × 900 and 1180 × 720; each resize and
	// screenshot still renders real software WebGL frames, so keep room for the eight captures.
	test.setTimeout(600_000);
	const items = createStarterItemProgress();
	items.inventory.lesser_healing_pill = 5;
	items.quickSlots[3] = 'lesser_qi_pill';
	await page.addInitScript(
		(progress) => {
			localStorage.setItem('cassiopeia.gameProgress.v5', JSON.stringify(progress));
		},
		{
			items,
			quest: { stepIndex: 4, stepProgress: 0 },
			questLines: createInitialQuestLines(),
			roster: [
				{
					discipleId: 'hero',
					externalArtId: 'sect_sword_form',
					internalArtId: 'sect_breathing'
				}
			],
			learnedArtIds: [],
			seenArtIds: ['sect_sword_form', 'sect_breathing'],
			firstWinsClaimed: []
		}
	);
	const expectNoPageErrors = watchPageErrors(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	await page.goto('/');

	const prompt = page.getByTestId('game-prompt');
	await expect(page.getByTestId('objective-chip')).toContainText('win the spar');
	await waitAssetsSettled(page);
	await expect(page.locator('canvas.wuxia-canvas')).toHaveAttribute('data-characters', 'ready');
	// The paused clock avoids rendering during the round trips between native mouse actions.
	// Each explicit advancement still runs the real game loop and renderer.
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000);
	const advanceFrame = () => page.clock.fastForward(50);
	await holdKeys(page.keyboard, ['s', 'd'], async () => {
		await expect
			.poll(
				async () => {
					await advanceFrame();
					return prompt.count();
				},
				{ timeout: 30_000, intervals: [0] }
			)
			.toBe(1);
		await expect(prompt).toHaveText('Press E to speak with Senior Brother Lu');
	});
	await page.keyboard.press('e');
	await advanceFrame();
	await expect(prompt).toContainText('Elder Shen sent you?');
	await page.keyboard.press('e');
	await advanceFrame();
	await expect(prompt).toContainText('Enough talk');
	await page.keyboard.press('e');
	await advanceFrame();

	const hud = page.getByTestId('battle-hud');
	const round = page.getByTestId('battle-round');
	const result = page.getByTestId('battle-result');
	const confirm = hud.getByRole('button', { name: /^Confirm/ });
	const click = async (button: Locator) => {
		await button.click();
		await advanceFrame();
	};
	const waitWithFrames = <T>(read: () => Promise<T>) =>
		expect.poll(
			async () => {
				await advanceFrame();
				return read();
			},
			{ timeout: 30_000, intervals: [0] }
		);
	const waitForResult = (outcome: 'defeat' | 'victory') =>
		waitWithFrames(() =>
			result.evaluateAll((panels) => panels[0]?.getAttribute('data-outcome'))
		).toBe(outcome);
	const waitForRound = async (number: number) => {
		if ((await round.textContent()) !== `Round ${number}`) {
			await waitWithFrames(() => round.textContent()).toBe(`Round ${number}`);
		}
		await waitWithFrames(async () => ({
			turn: await page.getByTestId('battle-turn').textContent(),
			phase: await hud.getAttribute('data-phase')
		})).toEqual({ turn: 'You', phase: 'select' });
	};
	const initialCanvas = await page.locator('canvas.wuxia-canvas').boundingBox();
	if (!initialCanvas) throw new Error('Battle canvas is missing');
	let canvas = initialCanvas;
	const refreshCanvasBounds = async () => {
		const next = await page.locator('canvas.wuxia-canvas').boundingBox();
		if (!next) throw new Error('Battle canvas is missing after resize');
		canvas = next;
		return canvas;
	};
	const resizeBattleViewport = async (width: number, height: number) => {
		await page.setViewportSize({ width, height });
		await expect
			.poll(
				async () => {
					await advanceFrame();
					return page.locator('canvas.wuxia-canvas').evaluate(
						(element, size) => {
							const canvasElement = element as HTMLCanvasElement;
							const ratio = Math.min(window.devicePixelRatio, 2);
							return (
								canvasElement.clientWidth === size.width &&
								canvasElement.clientHeight === size.height &&
								canvasElement.width === Math.floor(size.width * ratio) &&
								canvasElement.height === Math.floor(size.height * ratio)
							);
						},
						{ width, height }
					);
				},
				{ timeout: 30_000, intervals: [0] }
			)
			.toBe(true);
		// The route derives the panel variables from the same rendered frame, so wait for the
		// shared layout value rather than assuming the Svelte update landed with the canvas.
		await expect
			.poll(() =>
				page.evaluate(() => {
					const hudLayer = document.querySelector<HTMLElement>('.hud-layer');
					return hudLayer
						? getComputedStyle(hudLayer).getPropertyValue('--battle-forecast-lane').trim()
						: '';
				})
			)
			.toBe(battleLayout({ width, height }).cssVars['--battle-forecast-lane']);
		await refreshCanvasBounds();
		expect(canvas.width).toBe(width);
		expect(canvas.height).toBe(height);
	};
	const overlaps = (
		a: { x: number; y: number; width: number; height: number },
		b: { x: number; y: number; width: number; height: number }
	) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
	let heroCell = { x: 1, z: 3 };
	const pointAt = (cell: Vec2, y = 0) => {
		const viewport: WuxiaViewport = { width: canvas.width, height: canvas.height };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			viewport,
			battle: {
				centre: { x: 0, z: 0 },
				active: sectTrainingYardCellCentre(heroCell, SECT_TRAINING_YARD_BOARD),
				width: 12,
				depth: 12,
				insets: getBattleInsets(viewport)
			}
		});
		const projected = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre(cell, SECT_TRAINING_YARD_BOARD), y },
			pose,
			viewport
		);
		expect(projected.inView).toBe(true);
		return { x: canvas.x + projected.x, y: canvas.y + projected.y };
	};
	const settleBattleCamera = async () => {
		const home = pointAt(heroCell);
		await waitWithFrames(async () => {
			await page.mouse.move(home.x, home.y);
			return (await hud.getAttribute('data-cursor')) === `${heroCell.x},${heroCell.z}`;
		}).toBe(true);
	};

	type ScreenshotSize = { width: number; height: number };
	const SCREENSHOT_SIZES: ScreenshotSize[] = [
		{ width: 1600, height: 900 },
		{ width: 1180, height: 720 }
	];

	// A native pointer move is consumed by the next game frame. Advance after moving so every
	// cursor/aim check reads the new pointer instead of the previous viewport's state.
	const movePointerAndSettle = async (point: { x: number; y: number }) => {
		await page.mouse.move(point.x, point.y);
		await advanceFrame();
	};

	// The pointer's actual canvas hit target must be the canvas, not an interactive panel, and
	// must stay inside the clear field at the reference size.
	const expectCanvasHit = async (
		point: { x: number; y: number },
		size: ScreenshotSize,
		label: string
	) => {
		const expected = battleLayout(size);
		expect(point.x).toBeGreaterThanOrEqual(expected.clear.left - 2);
		expect(point.x).toBeLessThanOrEqual(expected.clear.right + 2);
		expect(point.y).toBeGreaterThanOrEqual(expected.clear.top - 2);
		expect(point.y).toBeLessThanOrEqual(expected.clear.bottom + 2);
		const hit = await page.evaluate(
			({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null,
			point
		);
		expect(hit, `${label} at ${size.width}x${size.height}`).toBe('CANVAS');
	};

	// Semantic spot-check against the shared layout contract: panels stay in their bands around
	// the clear field, controls fit, and near-edge cell centres still hit the canvas.
	const expectBoardLayout = async (
		size: ScreenshotSize,
		{ forecast = false }: { forecast?: boolean } = {}
	) => {
		const expected = battleLayout(size);
		const tolerance = 1.5;
		const panel = async (testId: string) => {
			const box = await page.getByTestId(testId).boundingBox();
			if (!box) throw new Error(`${testId} is missing at ${size.width}x${size.height}`);
			return box;
		};
		const [fighter, actions, objective, tracker, turnOrder] = await Promise.all([
			panel('battle-fighter-panel'),
			panel('battle-controls'),
			panel('battle-objective'),
			panel('battle-steps'),
			panel('battle-turn-order')
		]);
		// Top and bottom bands, tracker and the right forecast lane all stay outside the clear
		// field; the lower panels sit on the shared inset.
		expect(objective.y + objective.height).toBeLessThanOrEqual(expected.insets.top + tolerance);
		expect(turnOrder.y + turnOrder.height).toBeLessThanOrEqual(expected.insets.top + tolerance);
		expect(fighter.y).toBeGreaterThanOrEqual(expected.clear.bottom - tolerance);
		expect(actions.y).toBeGreaterThanOrEqual(expected.clear.bottom - tolerance);
		// The tracker must stay in the band between the clear field and the lower panels, not
		// drift up over the board.
		expect(tracker.y).toBeGreaterThanOrEqual(expected.clear.bottom - tolerance);
		expect(tracker.y + tracker.height).toBeLessThanOrEqual(
			Math.min(fighter.y, actions.y) + tolerance
		);
		expect(fighter.x).toBeGreaterThanOrEqual(expected.panels.inset - tolerance);
		expect(fighter.width).toBeLessThanOrEqual(expected.panels.fighter.width + tolerance);
		expect(actions.x + actions.width).toBeLessThanOrEqual(
			size.width - expected.panels.inset + tolerance
		);
		expect(actions.width).toBeLessThanOrEqual(expected.panels.actions.width + tolerance);
		expect(fighter.y + fighter.height).toBeLessThanOrEqual(
			size.height - expected.panels.inset + tolerance
		);
		expect(actions.y + actions.height).toBeLessThanOrEqual(
			size.height - expected.panels.inset + tolerance
		);

		if (forecast) {
			const card = await panel('battle-forecast');
			expect(card.x).toBeGreaterThanOrEqual(expected.clear.right - tolerance);
			expect(card.x + card.width).toBeLessThanOrEqual(
				size.width - expected.panels.inset + tolerance
			);
			expect(card.y).toBeGreaterThanOrEqual(expected.insets.top - tolerance);
			expect(card.y + card.height).toBeLessThanOrEqual(actions.y + tolerance);
			expect(actions.y - (card.y + card.height)).toBeLessThanOrEqual(12);
		} else {
			await expect(page.getByTestId('battle-forecast')).toHaveCount(0);
		}

		// Supported sizes keep the page and the action bar free of horizontal overflow.
		const overflow = await page.evaluate(() => {
			const controls = document.querySelector<HTMLElement>('[data-testid="battle-controls"]');
			return {
				page: document.documentElement.scrollWidth - window.innerWidth,
				actions: controls ? controls.scrollWidth - controls.clientWidth : 0
			};
		});
		expect(overflow.page).toBeLessThanOrEqual(0);
		expect(overflow.actions).toBeLessThanOrEqual(0);

		// Every action control fits inside the action band at compact sizes.
		for (const button of await page.getByTestId('battle-controls').locator('button').all()) {
			const box = await button.boundingBox();
			if (!box) throw new Error('Battle control has no box');
			expect(box.x).toBeGreaterThanOrEqual(actions.x - tolerance);
			expect(box.y).toBeGreaterThanOrEqual(actions.y - tolerance);
			expect(box.x + box.width).toBeLessThanOrEqual(actions.x + actions.width + tolerance);
			expect(box.y + box.height).toBeLessThanOrEqual(actions.y + actions.height + tolerance);
		}

		// Near-edge cell centres are still inside the clear field and their browser hit target is
		// the canvas, so no interactive panel obscures an actionable cell.
		for (const cell of [
			{ x: 0, z: 0 },
			{ x: 7, z: 0 },
			{ x: 0, z: 7 },
			{ x: 7, z: 7 },
			{ x: 4, z: 3 }
		]) {
			await expectCanvasHit(pointAt(cell), size, `cell ${cell.x},${cell.z}`);
		}
	};

	const expectResultLayout = async (size: ScreenshotSize) => {
		const scroll = await result.boundingBox();
		if (!scroll) throw new Error('Result scroll is missing');
		expect(scroll.x).toBeGreaterThanOrEqual(0);
		expect(scroll.y).toBeGreaterThanOrEqual(0);
		expect(scroll.x + scroll.width).toBeLessThanOrEqual(size.width);
		expect(scroll.y + scroll.height).toBeLessThanOrEqual(size.height);
		for (const testId of ['battle-retry', 'battle-return']) {
			const button = page.getByTestId(testId);
			await expect(button).toBeInViewport();
			const box = await button.boundingBox();
			if (!box) throw new Error(`${testId} has no box`);
			expect(box.x).toBeGreaterThanOrEqual(scroll.x - 1);
			expect(box.y).toBeGreaterThanOrEqual(scroll.y - 1);
			expect(box.x + box.width).toBeLessThanOrEqual(scroll.x + scroll.width + 1);
			expect(box.y + box.height).toBeLessThanOrEqual(scroll.y + scroll.height + 1);
		}
	};

	// The single screenshot helper for this journey: settle the renderer/HUD at each reference
	// size, restore the same hover/aim with recomputed coordinates, prove the state is unchanged,
	// then restore the journey's viewport before any further click or command.
	const captureBattleState = async (
		prefix: string,
		restorePointer: () => Promise<void>,
		assertUnchanged: (size: ScreenshotSize) => Promise<void>
	) => {
		const original = page.viewportSize();
		if (!original) throw new Error('Battle viewport is unavailable');
		for (const size of SCREENSHOT_SIZES) {
			await resizeBattleViewport(size.width, size.height);
			await page.evaluate(async () => {
				await document.fonts.ready;
			});
			await advanceFrame();
			await restorePointer();
			await assertUnchanged(size);
			await attachHudShot(page, testInfo, `${prefix}-${size.width}x${size.height}`);
		}
		await resizeBattleViewport(original.width, original.height);
		await advanceFrame();
		await restorePointer();
		await assertUnchanged(original);
	};

	// Guards once with motion on, to capture the guard stance and then the hit of Lu's answer.
	const captureGuardTurn = async () => {
		const hurt = page.locator('[data-testid="damage-number"].on-squad');
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await click(hud.getByRole('button', { name: /^Guard/ }));
		await waitWithFrames(() => hud.getAttribute('data-phase')).toBe('facing');
		await waitWithFrames(() => hurt.count()).toBe(0);
		await attachHudShot(page, testInfo, 'yard-3-guard', HIDE_WORLD_ANCHORS);
		await click(confirm);
		await waitWithFrames(() => hurt.count()).toBe(1);
		// Two frames on, the 0.35 s hit clip has faded in.
		await advanceFrame();
		await advanceFrame();
		await attachHudShot(page, testInfo, 'yard-4-hit', HIDE_WORLD_ANCHORS);
		await page.emulateMedia({ reducedMotion: 'reduce' });
	};

	// The deterministic defeat line leaves the hero facing east while Lu approaches; round three
	// guards instead of gathering (as the audio journey does) and still ends in defeat.
	for (let number = 1; number <= 6; number++) {
		await waitForRound(number);
		if (number === 3) {
			await captureGuardTurn();
			continue;
		}
		await click(hud.getByRole('button', { name: /^Gather/ }));
		await expect(hud).toHaveAttribute('data-phase', 'facing');
		await click(confirm);
	}
	await waitForResult('defeat');
	await captureBattleState(
		'battle-hud-defeat',
		async () => {},
		async (size) => {
			await expect(result).toHaveAttribute('data-outcome', 'defeat');
			await expect(result).toContainText('Defeat');
			await expect(page.getByTestId('battle-result-reward')).toHaveCount(0);
			await expect(page.getByTestId('battle-retry')).toBeEnabled();
			await expectResultLayout(size);
		}
	);
	await click(page.getByTestId('battle-retry'));
	await waitForRound(1);
	await expect(page.getByTestId('battle-active-health')).toHaveText('110/110');
	await expect(page.getByTestId('battle-active-qi')).toHaveText('100/100');
	await expect(page.getByTestId('battle-plate-lu')).toHaveJSProperty('value', 100);
	await expect(page.getByTestId('battle-plate-lu')).toHaveJSProperty('max', 100);

	await expect(hud).toHaveAttribute('data-selection-mode', 'idle');
	// 960 × 640 remains fully playable: the narrow bands and near-edge cells are unobscured.
	await expectBoardLayout(VIEWPORT);

	// The page-level rejection toast sits in the gap between the lower panels; the temporary
	// action panel must not cover it at the smallest supported viewport.
	await page.keyboard.press('i');
	await advanceFrame();
	const feedback = page.getByTestId('item-feedback');
	await expect(feedback).toBeVisible();
	await expect(feedback).toHaveText('Cannot open the bag right now');
	const feedbackBox = await feedback.boundingBox();
	const controlsBox = await page.getByTestId('battle-controls').boundingBox();
	if (!feedbackBox || !controlsBox) throw new Error('Battle feedback or controls are missing');
	expect(overlaps(feedbackBox, controlsBox)).toBe(false);
	expect(feedbackBox.x).toBeGreaterThanOrEqual(0);
	expect(feedbackBox.y + feedbackBox.height).toBeLessThanOrEqual(VIEWPORT.height);

	// Both compact boundaries must keep the actual toast clear of the action panel: 1000 px is
	// below the compact tier and 1100 px is its first rendered width.
	const expectCompactToastClear = async (width: number) => {
		await resizeBattleViewport(width, 720);
		await page.keyboard.press('i');
		await advanceFrame();
		await expect(feedback).toBeVisible();
		const toastBox = await feedback.boundingBox();
		const controls = await page.getByTestId('battle-controls').boundingBox();
		if (!toastBox || !controls) {
			throw new Error(`Battle feedback or controls are missing at ${width}`);
		}
		expect(overlaps(toastBox, controls), `toast overlaps controls at ${width}`).toBe(false);
		expect(toastBox.x + toastBox.width, `toast/action gap at ${width}`).toBeLessThanOrEqual(
			controls.x - 11.5
		);
		expect(toastBox.x, `toast left edge at ${width}`).toBeGreaterThanOrEqual(0);
		expect(toastBox.x + toastBox.width, `toast right edge at ${width}`).toBeLessThanOrEqual(width);
		expect(toastBox.y + toastBox.height, `toast bottom at ${width}`).toBeLessThanOrEqual(720);
	};
	await expectCompactToastClear(1000);
	await expectCompactToastClear(1100);

	// The paused clock expires the 3 s rejection toast only through rendered frames; clear it so
	// the reference captures show the intended board state rather than a stale bag rejection.
	for (let frame = 0; frame < 72 && (await feedback.count()) > 0; frame++) {
		await advanceFrame();
	}
	await expect(feedback).toHaveCount(0);

	// Resize to the compact reference, wait for the renderer's new backing size, then pick a cell
	// using fresh canvas bounds and no stale pointer mapping.
	await resizeBattleViewport(1180, 720);

	// A short desktop window cannot fit the board; the explicit fallback must replace the panels,
	// ignore combat keys, and clear again after resizing back.
	const battleState = async () => ({
		phase: await hud.getAttribute('data-phase'),
		active: await hud.getAttribute('data-active'),
		step: await hud.getAttribute('data-step'),
		selection: await hud.getAttribute('data-selection-mode'),
		hero: await hud.getAttribute('data-hero-cell'),
		cursor: await hud.getAttribute('data-cursor'),
		round: await round.textContent(),
		turn: await page.getByTestId('battle-turn').textContent(),
		health: await page.getByTestId('battle-active-health').textContent(),
		qi: await page.getByTestId('battle-active-qi').textContent()
	});
	const stateBeforeFallback = await battleState();
	await resizeBattleViewport(1280, 360);
	await expect(page.getByTestId('battle-viewport-fallback')).toBeVisible();
	await expect(page.getByTestId('battle-fighter-panel')).toHaveCount(0);
	// Guard and confirm must not reach the hidden board. Blur first so the window-level battle
	// shortcuts, rather than a focused HUD control, receive the keys.
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
	await page.keyboard.press('g');
	await page.keyboard.press('Enter');
	await advanceFrame();
	await advanceFrame();
	await resizeBattleViewport(1180, 720);
	await expect(page.getByTestId('battle-viewport-fallback')).toHaveCount(0);
	await expect(page.getByTestId('battle-fighter-panel')).toBeVisible();
	await expect(await battleState()).toEqual(stateBeforeFallback);

	const frontCorner = pointAt({ x: 7, z: 7 });
	await page.mouse.move(frontCorner.x, frontCorner.y);
	await advanceFrame();
	await expect(hud).toHaveAttribute('data-cursor', '7,7');
	await expect(confirm).toBeDisabled();

	const MOVE_DESTINATION = { x: 4, z: 3 };
	const expectMoveHoverState = async () => {
		await expect(hud).toHaveAttribute('data-cursor', '4,3');
		await expect(hud).toHaveAttribute('data-move-cost', '3');
		await expect(hud).toHaveAttribute('data-selection-mode', 'idle');
		const cellTag = page.getByTestId('battle-cell-tag');
		await expect(cellTag).toBeVisible();
		await expect(cellTag).toHaveAttribute('data-cell', '4,3');
		await expect(cellTag).toHaveAttribute('data-cost', '3');
		await expect(confirm).toBeDisabled();
	};
	const restoreMoveHover = () => movePointerAndSettle(pointAt(MOVE_DESTINATION));
	// Establish the intended hover before the first capture resize; each capture size then moves
	// to its recomputed point and advances one frame before the state is verified again.
	await restoreMoveHover();
	await expectMoveHoverState();
	await captureBattleState('battle-hud-1-move', restoreMoveHover, async (size) => {
		await expectMoveHoverState();
		await expectBoardLayout(size);
	});
	// Commit only after the capture restored the original viewport and the same valid hover.
	const destination = pointAt(MOVE_DESTINATION);
	await page.mouse.click(destination.x, destination.y);
	await advanceFrame();
	await expect(hud).toHaveAttribute('data-hero-cell', '4,3');
	heroCell = { x: 4, z: 3 };

	const attacks = [
		{ label: 'Cloud Sweep', name: /^Cloud Sweep/, aim: { x: 5, z: 3 }, facing: 'E' },
		{ label: 'Cloud Sweep', name: /^Cloud Sweep/, aim: { x: 4, z: 2 }, facing: 'N' },
		{ label: 'Piercing Thrust', name: /^Piercing Thrust/, aim: { x: 5, z: 3 }, facing: 'E' },
		{ label: 'Sword Cut', name: /^Sword Cut/, aim: { x: 4, z: 2 }, facing: 'N' },
		{ label: 'Piercing Thrust', name: /^Piercing Thrust/, aim: { x: 5, z: 3 }, facing: null }
	];
	for (const [index, attack] of attacks.entries()) {
		await waitForRound(index + 1);
		await click(hud.getByRole('button', { name: attack.name }));
		await expect(hud).toHaveAttribute('data-selection-mode', 'aim');
		await settleBattleCamera();
		const target = pointAt(attack.aim, 1.1);
		await page.mouse.click(target.x, target.y);
		await advanceFrame();
		const aimCursor = `${attack.aim.x},${attack.aim.z}`;
		await expect(hud).toHaveAttribute('data-cursor', aimCursor);
		await expect(hud).toHaveAttribute('data-selection-mode', 'aim');
		if (index === 0) {
			const aimValue = await hud.getAttribute('data-aim');
			if (!aimValue) throw new Error('A legal aim did not publish a forecast aim');
			const aimPoint = () => pointAt(attack.aim, 1.1);
			const restoreAim = () => movePointerAndSettle(aimPoint());
			const expectAim = async (size: ScreenshotSize) => {
				await expect(hud).toHaveAttribute('data-cursor', aimCursor);
				await expect(hud).toHaveAttribute('data-aim', aimValue);
				await expect(hud).toHaveAttribute('data-selection-mode', 'aim');
				const forecast = page.getByTestId('battle-forecast');
				await expect(forecast).toBeVisible();
				await expect(forecast).toContainText(attack.label);
				await expect(forecast.getByTestId('battle-forecast-hit')).toHaveCount(1);
				await expect(forecast.getByTestId('battle-forecast-hit')).toHaveAttribute(
					'data-target-id',
					'lu'
				);
				await expect(confirm).toBeEnabled();
				// The actual recomputed Lu aim point is the pointer target for the aim click.
				await expectCanvasHit(aimPoint(), size, 'aim point');
				await expectBoardLayout(size, { forecast: true });
			};
			await captureBattleState('battle-hud-2-target', restoreAim, expectAim);
		}
		const confirmTarget = pointAt(attack.aim, 1.1);
		await page.mouse.click(confirmTarget.x, confirmTarget.y);
		await advanceFrame();
		if (attack.facing) {
			await expect(hud).toHaveAttribute('data-phase', 'facing');
			const direction = pointAt(attack.aim);
			await page.mouse.click(direction.x, direction.y);
			await advanceFrame();
			await expect(hud).toHaveAttribute('data-facing', attack.facing);
			await click(confirm);
		}
	}
	await waitForResult('victory');
	await expect(result).toContainText(VICTORY_REWARD.text);
	await captureBattleState(
		'battle-hud-4-victory',
		async () => {},
		async (size) => {
			await expect(result).toHaveAttribute('data-outcome', 'victory');
			await expect(result).toContainText(VICTORY_REWARD.text);
			await expect(page.getByTestId('battle-retry')).toBeEnabled();
			await expectResultLayout(size);
		}
	);
	await page.keyboard.press('i');
	await advanceFrame();
	const resultFeedback = page.getByTestId('battle-result-feedback');
	await expect(resultFeedback).toBeVisible();
	await expect(resultFeedback).toHaveText('Cannot open the bag right now');
	await expect(page.getByTestId('item-feedback')).toHaveCount(0);
	const resultBox = await result.boundingBox();
	const resultFeedbackBox = await resultFeedback.boundingBox();
	if (!resultBox || !resultFeedbackBox)
		throw new Error('Battle result or result feedback is missing');
	expect(resultFeedbackBox.y).toBeGreaterThanOrEqual(resultBox.y);
	expect(resultFeedbackBox.y + resultFeedbackBox.height).toBeLessThanOrEqual(
		resultBox.y + resultBox.height + 1
	);

	// Spar again starts a fresh session without replaying Return/reload; the keyboard journey
	// already covers the quest-complete return and persisted reward.
	await click(page.getByTestId('battle-retry'));
	await waitForRound(1);
	await expect(result).toHaveCount(0);
	await expect(page.getByTestId('battle-active-health')).toHaveText('110/110');
	await expect(page.getByTestId('battle-active-qi')).toHaveText('100/100');
	await expect(page.getByTestId('battle-plate-lu')).toHaveJSProperty('value', 100);
	await expect(page.getByTestId('battle-plate-lu')).toHaveJSProperty('max', 100);
	await expect(hud).toHaveAttribute('data-hero-cell', '1,3');
	await expect(hud).toHaveAttribute('data-selection-mode', 'idle');
	expectNoPageErrors();
});

test('bag focus returns to the real pointer opener', async ({ page }) => {
	test.setTimeout(120000);
	await page.goto('/');
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expectCassiopeia(page);
	await expect(page.locator('canvas')).toBeVisible();
	await page.getByTestId('bag-toggle').click();
	await expect(page.getByTestId('bag-panel')).toBeVisible();
	await expect(page.getByTestId('bag-close')).toBeFocused();
	await page.getByTestId('bag-close').click();
	await expect(page.getByTestId('bag-panel')).toBeHidden();
	await expect(page.getByTestId('bag-toggle')).toBeFocused();
});

test('reduced-motion bag restores pointer focus after assigning a quick slot', async ({ page }) => {
	test.setTimeout(120000);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/');
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expectCassiopeia(page);
	await expect(page.locator('canvas')).toBeVisible();
	await page.getByTestId('bag-toggle').click();
	await expect(page.getByTestId('bag-close')).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(page.getByTestId('bag-panel').locator(':focus')).toHaveCount(1);
	await expect(page.getByTestId('bag-item-training_sword')).toContainText('Equipped');
	await page.getByTestId('bag-assign-lesser_qi_pill-slot-3').click();
	await expect(page.getByTestId('item-feedback')).toHaveText('Assigned Lesser Qi Pill to slot 3');
	await expect(page.getByTestId('bag-assign-lesser_qi_pill-slot-3')).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await page.getByTestId('bag-close').click();
	await expect(page.getByTestId('bag-panel')).toBeHidden();
	await expect(page.getByTestId('bag-toggle')).toBeFocused();
	await expect(page.getByTestId('quick-slot-3')).toContainText('Qi Pill');
	await page.locator('canvas.wuxia-canvas').click();
	await expect(page.getByTestId('scene-host')).toBeFocused();
	await page.reload();
	await expect(page.getByTestId('quick-slot-3')).toContainText('Qi Pill');
});

test('keeps the old Initiate walking when its model cannot load', async ({ page }, testInfo) => {
	test.setTimeout(120_000);
	const pageErrors: string[] = [];
	page.on('pageerror', (error) => pageErrors.push(error.message));
	await page.route('**/models/wuxia/characters/initiate.glb', (route) => route.abort());
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	await page.goto('/');
	await waitAssetsSettled(page);
	await expect(page.locator('canvas.wuxia-canvas')).toHaveAttribute('data-characters', 'fallback');

	// The camera follows the hero, so the quest marker moving on the minimap is the hero walking.
	const marker = page.getByTestId('map-target');
	const atSpawn = await marker.getAttribute('transform');
	const pacer = await paceFrames(page);
	await holdKeys(page.keyboard, ['a'], async () => {
		await pollFrames(page, pacer, () => marker.getAttribute('transform')).not.toBe(atSpawn);
		for (let frame = 0; frame < 5; frame += 1) await pacer.advanceFrame(page);
		await attachHudShot(page, testInfo, 'village-fallback-walking');
	});
	expect(pageErrors).toEqual([]);
});

test('place banner probe resolves without waiting when the banner is absent', async ({ page }) => {
	test.setTimeout(60000);
	await page.goto('/');
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expectCassiopeia(page);
	// A direct await verifies the probe resolves as soon as the page can run it. A banner-seeking
	// probe would never resolve; an arbitrary 2 s race only measured main-thread scheduling under
	// software WebGL.
	const result = await probePlaceBanner(page);
	expect(result).toBeNull();
});

test('announces the Jadebank Market arrival banner via the z = 0 bridge route', async ({
	page
}, testInfo) => {
	test.setTimeout(JADE_TEST_TIMEOUT);
	await page.goto('/');
	await page.evaluate(() => localStorage.clear());
	await page.reload();
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expectCassiopeia(page);
	await expect(page.getByTestId('mini-map')).toBeVisible();
	// Wait out the one-time GLB swap before measuring movement; walking during the fallback-to-
	// loaded transition otherwise spends part of the budget on a loading hitch.
	await expect(page.locator('canvas')).not.toHaveAttribute('data-assets', 'loading', {
		timeout: JADE_READY_TIMEOUT
	});
	await expect(page.locator('canvas')).toHaveAttribute('data-assets', 'ready');

	// One DOM read keeps the rim bearing and metre label from different movement frames.
	const readPlayerPosition = (): Promise<Vec2 | null> =>
		page.evaluate((target) => {
			const rim = document.querySelector('[data-testid="map-rim-target"]');
			const metresText = document.querySelector('[data-testid="map-rim-metres"]')?.textContent;
			const transform = rim?.getAttribute('transform') ?? null;
			const match = transform && /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(transform);
			const metres = metresText && Number(/([\d.]+)m/.exec(metresText)?.[1]);
			if (!match || !metres) return null;
			const magnitude = Math.hypot(Number(match[1]), Number(match[2]));
			if (magnitude === 0) return null;
			const right = (Number(match[1]) / magnitude) * metres;
			const down = (Number(match[2]) / magnitude) * metres;
			const cos = Math.cos(Math.PI / 4);
			const sin = Math.sin(Math.PI / 4);
			return {
				x: target.x - (right * cos + down * sin),
				z: target.z - (-right * sin + down * cos)
			};
		}, elder.position);

	const walkBatchesUntil = (
		keys: string[],
		done: () => Promise<boolean>,
		description: string,
		perFrame = false
	) =>
		walkLeg({
			control: page.keyboard,
			keys,
			description,
			timeoutMs: JADE_LEG_TIMEOUT,
			// Readiness checks are deliberately every other frame unless the banner probe needs
			// every frame. Both the frame wait and the probe are bounded inside walkLeg.
			waitFrames: () => waitFrames(page, perFrame ? 1 : 2),
			done,
			close: () => page.close()
		});

	const arrival: { hanzi: string | null; name: string | null; opacity: number; shot: string } = {
		hanzi: null,
		name: null,
		opacity: 0,
		shot: testInfo.outputPath('hud-4-arrival.png')
	};

	await walkBatchesUntil(
		['s', 'd'],
		async () => ((await readPlayerPosition())?.x ?? 0) >= 22,
		'crossing the z = 0 bridge east to x >= 22'
	);
	await walkBatchesUntil(
		['s', 'a'],
		async () => {
			const info = await probePlaceBanner(page);
			if (info?.visible && info.opacity >= 0.8) {
				arrival.hanzi = info.hanzi;
				arrival.name = info.name;
				arrival.opacity = info.opacity;
				// Values are captured while visible; the evidence screenshot is taken only after the
				// helper releases movement keys, so a slow capture cannot keep walking the hero.
				return true;
			}
			if (info?.visible) {
				return false;
			}
			return ((await readPlayerPosition())?.z ?? 0) >= 28;
		},
		'heading south along x ~= 24 into Jadebank Market at z >= 28',
		true
	);

	if (arrival.opacity < 0.8) {
		throw new Error(
			`Reached z >= 28 without an opaque Jadebank Market place banner (opacity ${arrival.opacity})`
		);
	}
	expect(arrival.hanzi).toBe('玉岸集');
	expect(arrival.name).toBe('Jadebank Market');
	expect(arrival.opacity).toBeGreaterThanOrEqual(0.8);

	if (arrival.hanzi) {
		// The banner is a 5 s wall-clock transient. On software WebGL a full-page screenshot can
		// itself take longer than that, so its survival after the capture is not a product
		// assertion; visibility/opacity/text above were captured before it.
		await page.screenshot({ path: arrival.shot });
		await testInfo.attach('hud-4-arrival', { path: arrival.shot, contentType: 'image/png' });
	}
	await expect(page.getByTestId('mini-map')).toBeVisible();
	await expect(page.getByTestId('map-rim-target')).toBeVisible();
	const metres = (await page.getByTestId('map-rim-metres').textContent()) ?? '';
	expect(Number(/([\d.]+)m/.exec(metres)?.[1])).toBeGreaterThan(20);
	await expect(page.getByRole('img', { name: /quest target \d+ metres away/ })).toBeVisible();
	await page.setViewportSize({ width: 390, height: 640 });
	await expect(async () => {
		const effectiveFontSize = await page.getByTestId('map-rim-metres').evaluate((element) => {
			const text = element as SVGGraphicsElement;
			return parseFloat(getComputedStyle(text).fontSize) * (text.getScreenCTM()?.a ?? 0);
		});
		expect(effectiveFontSize).toBeGreaterThanOrEqual(10);
	}).toPass({ timeout: 15000 });
});
