import { expect, test, type Page } from '@playwright/test';
import { PRACTICE_DEPLOYMENT } from '$lib/game/simulation/practiceTactic';
import {
	ENCOUNTERS,
	FULL_ROSTER,
	cloneRoster,
	createBattle,
	createEncounterSetup,
	sectTrainingYardCellCentre,
	sectTrainingYardDimensions,
	SECT_TRAINING_YARD_CELL_SIZE,
	SECT_TRAINING_YARD_ORIGIN,
	type Cell
} from '$lib/game/simulation/battle';
import {
	computeWuxiaCameraPose,
	projectWorldToScreen,
	type WuxiaViewport
} from '$lib/game/render/camera';
import { getBattleInsets } from '$lib/hud/layout';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { QUEST_STEPS } from '$lib/game/simulation/villageContent';
import { holdKeys } from '$lib/test-harness/heldKeys';
import { installProbe, readMasterGain, readProbe, startCount } from './battleAudioProbe';

/**
 * The shared real-browser audio journey (HPA-1318 task 4). Every scenario drives the production
 * game through real trusted input — keyboard, mouse and the pause panel — while the test-only
 * probe from battleAudioProbe.ts wraps the native Web Audio seam. The controller's MCP acceptance
 * pass injects the same BATTLE_AUDIO_PROBE_SCRIPT, so both runners share one journey.
 */

const VIEWPORT = { width: 960, height: 640 };
const BOOT_TIMEOUT = 120_000;
const CUE_TIMEOUT = 30_000;
const ROUND_TIMEOUT = 120_000;
// Asset preparation notes: the decoded PCM durations of the two music loops.
const BATTLE_LOOP_SECONDS = 59.996;
const RESULT_LOOP_SECONDS = 59.997;
const LOOP_TOLERANCE_SECONDS = 0.005;

test.use({ viewport: VIEWPORT });

type FramePacer = {
	advanceFrame: () => Promise<void>;
	resumeClock: () => Promise<void>;
};

/** Freezes the clock and returns a one-rendered-frame stepper for deterministic pacing. */
async function paceFrames(page: Page): Promise<FramePacer> {
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000);
	return {
		advanceFrame: () => page.clock.fastForward(50),
		resumeClock: () => page.clock.resume()
	};
}

/** Poll helper for values that only move when a rendered game frame advances. */
function pollFrames<T>(pacer: FramePacer, read: () => Promise<T>, timeout = CUE_TIMEOUT) {
	return expect.poll(
		async () => {
			await pacer.advanceFrame();
			return read();
		},
		{ timeout, intervals: [0] }
	);
}

async function waitAssetsReady(page: Page): Promise<void> {
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expect(page.locator('canvas.wuxia-canvas')).not.toHaveAttribute('data-assets', 'loading', {
		timeout: BOOT_TIMEOUT
	});
	await expect(page.locator('canvas.wuxia-canvas')).toHaveAttribute('data-assets', 'ready');
}

/** Walks the initiate from the spawn to Senior Brother Lu through held real movement keys. */
async function walkToLu(page: Page, pacer: FramePacer): Promise<void> {
	const prompt = page.getByTestId('game-prompt');
	await holdKeys(page.keyboard, ['s', 'd'], async () => {
		await pollFrames(pacer, () => prompt.count(), ROUND_TIMEOUT).toBe(1);
		await expect(prompt).toHaveText('Press E to speak with Senior Brother Lu');
	});
}

/** Opens the first-day spar through Lu's real dialogue (quest step 4 save). */
async function openSpar(page: Page, pacer: FramePacer): Promise<void> {
	await walkToLu(page, pacer);
	const prompt = page.getByTestId('game-prompt');
	await page.keyboard.press('e');
	await pacer.advanceFrame();
	await expect(prompt).toContainText('Elder Shen sent you?');
	await page.keyboard.press('e');
	await pacer.advanceFrame();
	await expect(prompt).toContainText('Enough talk');
	await page.keyboard.press('e');
	await pacer.advanceFrame();
	await expect(page.getByTestId('battle-hud')).toBeVisible();
}

/** Opens the practice deployment through Lu's completed-quest dialogue. */
async function openDeployment(page: Page, pacer: FramePacer): Promise<void> {
	await walkToLu(page, pacer);
	const prompt = page.getByTestId('game-prompt');
	await page.keyboard.press('e');
	await pacer.advanceFrame();
	await expect(prompt).toContainText('So the initiate can hold a blade');
	await page.keyboard.press('e');
	await pacer.advanceFrame();
	await expect(prompt).toContainText('bring the others and we will drill as a squad');
	await page.keyboard.press('e');
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	await expect(page.getByTestId('deployment-hud')).toBeVisible();
}

const readStarts = async (page: Page, id: string): Promise<number> =>
	startCount(await readProbe(page), id);

const readActiveIds = async (page: Page): Promise<string[]> =>
	(await readProbe(page)).sources
		.filter((source) => source.active)
		.map((source) => source.id ?? '');

/**
 * Asserts the native decoded music loop identity: duration within the prepared tolerance,
 * exactly one source so far, looped over the full buffer, currently started.
 */
async function expectNativeMusicLoop(
	page: Page,
	pacer: FramePacer,
	id: string,
	expectedSeconds: number
): Promise<void> {
	await pollFrames(pacer, async () => (await readProbe(page)).decoded[id] ?? null).not.toBeNull();
	const snapshot = await readProbe(page);
	const decoded = snapshot.decoded[id];
	expect(
		Math.abs(decoded.duration - expectedSeconds),
		`${id} decoded duration ${decoded.duration}s`
	).toBeLessThanOrEqual(LOOP_TOLERANCE_SECONDS);
	expect(decoded.sampleRate).toBeGreaterThan(0);
	expect(decoded.length).toBeGreaterThan(0);
	const musicSources = snapshot.sources.filter((source) => source.id === id);
	expect(musicSources).toHaveLength(1);
	const music = musicSources[0];
	expect(music.loop, `${id} loops natively`).toBe(true);
	expect(music.loopStart).toBe(0);
	expect(music.loopEnd).toBe(0);
	expect(music.active).toBe(true);
}

/** Clicks the range track at `percent` with a real, unforced pointer click. */
async function setVolumeByPointer(page: Page, percent: number): Promise<void> {
	const box = await page.getByTestId('audio-volume').boundingBox();
	if (!box) throw new Error('volume slider is missing');
	// A 16 px thumb leaves 8 px dead travel at each end of the track's value mapping.
	const thumbHalf = 8;
	const x = box.x + thumbHalf + (percent / 100) * (box.width - 2 * thumbHalf);
	await page.mouse.click(x, box.y + box.height / 2);
}

/** Focuses the slider with a real pointer click on its label text, without touching the track. */
async function focusVolumeSlider(page: Page): Promise<void> {
	await page
		.getByTestId('pause-settings')
		.locator('span')
		.filter({ hasText: 'Volume' })
		.first()
		.click();
}

/** The stacking context number for a computed z-index; 'auto' means the default level of 0. */
const stackLevel = (zIndex: string): number => (zIndex === 'auto' ? 0 : Number(zIndex));

/**
 * The pause panel must stack above battle chrome: a higher stacking order than each listed panel
 * and the pointer over the panel's own centre resolves inside the pause panel.
 */
async function expectPausePanelAbove(page: Page, chromeTestIds: string[]): Promise<void> {
	const panel = page.getByTestId('pause-panel');
	await expect(panel).toBeVisible();
	const panelZ = await panel.evaluate((element) => getComputedStyle(element).zIndex);
	for (const testId of chromeTestIds) {
		const chrome = page.getByTestId(testId);
		await expect(chrome).toBeVisible();
		const chromeZ = await chrome.evaluate((element) => getComputedStyle(element).zIndex);
		expect(stackLevel(panelZ), `pause panel must sit above ${testId}`).toBeGreaterThan(
			stackLevel(chromeZ)
		);
	}
	const centreHitsPanel = await panel.evaluate((element) => {
		const box = element.getBoundingClientRect();
		const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
		return Boolean(hit && element.contains(hit));
	});
	expect(centreHitsPanel, 'pause panel receives the pointer over its own chrome').toBe(true);
}

/** The battle viewport fallback must sit above the still-open pause panel below 960x640. */
async function expectFallbackAbovePausePanel(page: Page): Promise<void> {
	const fallback = page.getByTestId('battle-viewport-fallback');
	const panel = page.getByTestId('pause-panel');
	await expect(fallback).toBeVisible();
	await expect(panel).toBeVisible();
	const fallbackZ = await fallback.evaluate((element) => getComputedStyle(element).zIndex);
	const panelZ = await panel.evaluate((element) => getComputedStyle(element).zIndex);
	expect(stackLevel(fallbackZ), 'viewport fallback must sit above the pause panel').toBeGreaterThan(
		stackLevel(panelZ)
	);
	const centreHitsFallback = await fallback.evaluate((element) => {
		const box = element.getBoundingClientRect();
		const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
		return Boolean(hit && element.contains(hit));
	});
	expect(centreHitsFallback, 'fallback covers the paused panel').toBe(true);
	await expect(page.getByTestId('battle-fighter-panel')).toHaveCount(0);
	await expect(page.getByTestId('deployment-hud')).toHaveCount(0);
}

// One hero plus the starter inventory, quest parked on the recorded spar step (wuxia-mvp seed).
const sparProgress = () => {
	const items = createStarterItemProgress();
	items.inventory.lesser_healing_pill = 5;
	items.quickSlots[3] = 'lesser_qi_pill';
	return {
		items,
		quest: { stepIndex: 4, stepProgress: 0 },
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
	};
};

// Lan's saved internal art deliberately differs from the catalog default (squad-practice seed).
const squadProgress = () => ({
	items: createStarterItemProgress(),
	quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
	roster: cloneRoster(FULL_ROSTER).map((entry) =>
		entry.discipleId === 'lan' ? { ...entry, internalArtId: 'iron_body' as const } : entry
	),
	learnedArtIds: [],
	seenArtIds: ['sect_sword_form', 'sect_breathing'],
	firstWinsClaimed: []
});

// The deployment board projection (squad-practice reuse): the fixed pose centres the board.
const YARD = sectTrainingYardDimensions(ENCOUNTERS.practice_spar.terrain);
const BOARD_CENTRE = {
	x: SECT_TRAINING_YARD_ORIGIN.x + (YARD.columns * SECT_TRAINING_YARD_CELL_SIZE) / 2,
	z: SECT_TRAINING_YARD_ORIGIN.z + (YARD.rows * SECT_TRAINING_YARD_CELL_SIZE) / 2
};

function deploymentPoint(cell: Cell, viewport: WuxiaViewport) {
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: BOARD_CENTRE,
			active: BOARD_CENTRE,
			width: YARD.columns * SECT_TRAINING_YARD_CELL_SIZE,
			depth: YARD.rows * SECT_TRAINING_YARD_CELL_SIZE,
			insets: getBattleInsets(viewport, 'deployment')
		}
	});
	const projected = projectWorldToScreen(
		{ ...sectTrainingYardCellCentre(cell), y: 0 },
		pose,
		viewport
	);
	if (!projected.inView) throw new Error(`cell ${cell.x},${cell.z} is not in view`);
	return projected;
}

async function clickDeploymentCell(page: Page, cell: Cell): Promise<void> {
	const viewport = page.viewportSize();
	if (!viewport) throw new Error('viewport is missing');
	const canvas = await page.locator('canvas.wuxia-canvas').boundingBox();
	if (!canvas) throw new Error('scene canvas is missing');
	const projected = deploymentPoint(cell, viewport);
	await page.mouse.click(canvas.x + projected.x, canvas.y + projected.y);
}

test('first-day spar plays presented cues, native loops, and victory result music', async ({
	page
}) => {
	test.setTimeout(600_000);
	// Missing-asset scenario shares this journey: one aborted effect MP3, one warning, no errors.
	const consoleWarnings: string[] = [];
	const pageErrors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'warning') consoleWarnings.push(message.text());
	});
	page.on('pageerror', (error) => pageErrors.push(error.message));
	await page.route('**/audio/battle/gather-qi.mp3', (route) => route.abort());
	await installProbe(page);
	await page.addInitScript((seed) => {
		if (sessionStorage.getItem('battle-audio-seeded') === '1') return;
		sessionStorage.setItem('battle-audio-seeded', '1');
		localStorage.setItem('cassiopeia.gameProgress.v4', JSON.stringify(seed));
	}, sparProgress());
	await page.goto('/');
	await waitAssetsReady(page);

	// Scenario 1: before any trusted input nothing may have created a context or a source.
	const idleProbe = await readProbe(page);
	expect(idleProbe.contextsCreated).toBe(0);
	expect(idleProbe.sources).toHaveLength(0);

	const pacer = await paceFrames(page);
	await openSpar(page, pacer);
	const hud = page.getByTestId('battle-hud');
	const round = page.getByTestId('battle-round');

	// One context, unlocked by the first real keydown; the battle loop decodes and loops natively.
	expect((await readProbe(page)).contextsCreated).toBe(1);
	await expectNativeMusicLoop(page, pacer, 'music-battle-loop', BATTLE_LOOP_SECONDS);

	// Turn 1 (move + Cloud Sweep + face E): the presented move plays exactly one footstep cue.
	const beforeFootstep = await readStarts(page, 'footstep-stone');
	await page.keyboard.press('m');
	await pacer.advanceFrame();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await pollFrames(pacer, () => hud.getAttribute('data-hero-cell')).toBe('4,3');
	await pollFrames(pacer, () => readStarts(page, 'footstep-stone')).toBe(beforeFootstep + 1);

	// Turns 1-5 are the recorded victory line; each presented attack starts its strike cue once
	// inside the hero's own turn, where no other fighter can act. The final blow ends the spar,
	// so the post-confirm wait accepts the result scroll instead of a facing phase.
	const result = page.getByTestId('battle-result');
	const attackTurn = async (
		key: string,
		cue: string,
		facing: string | null,
		nextRound: number | null
	) => {
		const before = await readStarts(page, cue);
		await page.keyboard.press(key);
		await pollFrames(pacer, () => hud.getAttribute('data-selection-mode')).toBe('aim');
		await page.keyboard.press('Enter');
		await pollFrames(pacer, async () => {
			if ((await result.count()) > 0) return 'facing';
			return (await hud.getAttribute('data-phase')) === 'facing' ? 'facing' : 'busy';
		}).toBe('facing');
		await pollFrames(pacer, () => readStarts(page, cue)).toBe(before + 1);
		// Only continuing turns pick a facing and confirm the end; the final blow ends the spar
		// at the aim confirm itself.
		if (nextRound === null) return;
		if (facing) await page.keyboard.press(facing);
		await page.keyboard.press('Enter');
		await pollFrames(pacer, () => round.textContent(), ROUND_TIMEOUT).toBe(`Round ${nextRound}`);
		await pollFrames(pacer, () => page.getByTestId('battle-turn').textContent()).toBe('You');
	};
	await attackTurn('l', 'sword-cut', 'ArrowRight', 2);
	await attackTurn('l', 'sword-cut', 'ArrowUp', 3);
	await attackTurn('k', 'sword-thrust', 'ArrowRight', 4);
	await attackTurn('j', 'sword-cut', 'ArrowUp', 5);
	await attackTurn('k', 'sword-thrust', null, null);

	await pollFrames(pacer, () => result.count()).toBe(1);
	await expect(result).toHaveAttribute('data-outcome', 'victory');
	await expect(result).toContainText('Victory');
	await expect(result).toContainText('Reinforced Training Robe x1');
	await pollFrames(pacer, () => readStarts(page, 'victory-sting')).toBe(1);
	// Squad turn chimes: the opening combat frame plus hero turns 2-5; enemy turns stay silent.
	await pollFrames(pacer, () => readStarts(page, 'turn-chime')).toBe(5);
	await expectNativeMusicLoop(page, pacer, 'music-result-loop', RESULT_LOOP_SECONDS);

	// The music switch stops the battle loop without replacing the result loop.
	let snapshot = await readProbe(page);
	const battleLoop = snapshot.sources.filter((source) => source.id === 'music-battle-loop');
	expect(battleLoop).toHaveLength(1);
	expect(battleLoop[0].active).toBe(false);
	expect(battleLoop[0].stoppedAt).not.toBeNull();
	const resultLoopSeq = snapshot.sources.find((source) => source.id === 'music-result-loop')?.seq;
	expect(resultLoopSeq).toBeDefined();

	// Return through the real result control: music silences, rewards unchanged.
	await page.getByTestId('battle-return').click();
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	await expect(result).toBeHidden();
	await expect(hud).toHaveCount(0);
	await expect(page.getByTestId('objective-chip')).toContainText('free roam');
	snapshot = await readProbe(page);
	expect(startCount(snapshot, 'victory-sting')).toBe(1);
	expect(startCount(snapshot, 'music-battle-loop')).toBe(1);
	expect(startCount(snapshot, 'music-result-loop')).toBe(1);
	expect(snapshot.sources.find((source) => source.id === 'music-result-loop')?.active).toBe(false);

	// The victory reward is real gameplay progress, untouched by the audio journey.
	await page.getByTestId('bag-toggle').click();
	await pacer.advanceFrame();
	const robe = page.getByTestId('bag-item-reinforced_training_robe');
	await expect(robe).toBeVisible();
	await expect(robe).toContainText(/x1(?!\d)/);
	await page.getByTestId('bag-close').click();
	await pacer.advanceFrame();

	// Missing-asset scenario: exactly one warning for the intercepted MP3, zero page errors.
	// Chromium's software WebGL emits 'GL Driver Message' performance noise on this host; it is
	// environment output, not app audio logging.
	const appWarnings = consoleWarnings.filter((text) => !text.includes('GL Driver Message'));
	const gatherWarnings = appWarnings.filter((text) => text.includes('gather-qi.mp3'));
	expect(gatherWarnings).toHaveLength(1);
	expect(appWarnings).toEqual(gatherWarnings);
	expect(pageErrors).toEqual([]);
});

test('defeat and retry swap result music back to the battle loop through real controls', async ({
	page
}) => {
	test.setTimeout(900_000);
	await installProbe(page);
	await page.addInitScript((seed) => {
		if (sessionStorage.getItem('battle-audio-seeded') === '1') return;
		sessionStorage.setItem('battle-audio-seeded', '1');
		localStorage.setItem('cassiopeia.gameProgress.v4', JSON.stringify(seed));
	}, sparProgress());
	await page.goto('/');
	await waitAssetsReady(page);
	const pacer = await paceFrames(page);
	await openSpar(page, pacer);
	const hud = page.getByTestId('battle-hud');
	const round = page.getByTestId('battle-round');
	const result = page.getByTestId('battle-result');

	// Hero gathers every turn through the real keyboard until Lu's line ends in defeat; each
	// gather presents exactly once inside the hero's own turn window.
	let gatherTurns = 0;
	for (let guard = 0; guard < 12; guard += 1) {
		if ((await result.count()) > 0) break;
		const before = await readStarts(page, 'gather-qi');
		await page.keyboard.press('q');
		await pollFrames(pacer, () => hud.getAttribute('data-phase')).toBe('facing');
		await pollFrames(pacer, () => readStarts(page, 'gather-qi')).toBe(before + 1);
		gatherTurns += 1;
		await page.keyboard.press('Enter');
		await pollFrames(
			pacer,
			async () => {
				if ((await result.count()) > 0) return 'ended';
				const turn = await page.getByTestId('battle-turn').textContent();
				return (await round.textContent()) === `Round ${gatherTurns + 1}` && turn === 'You'
					? 'round'
					: 'waiting';
			},
			ROUND_TIMEOUT
		).not.toBe('waiting');
	}
	expect(gatherTurns).toBeGreaterThanOrEqual(6);
	await expect(result).toHaveAttribute('data-outcome', 'defeat');
	await expect(result).toContainText('Defeat');
	await pollFrames(pacer, () => readStarts(page, 'defeat-sting')).toBe(1);
	await expectNativeMusicLoop(page, pacer, 'music-result-loop', RESULT_LOOP_SECONDS);
	let snapshot = await readProbe(page);
	const stoppedBattleLoop = snapshot.sources.filter((source) => source.id === 'music-battle-loop');
	expect(stoppedBattleLoop).toHaveLength(1);
	expect(stoppedBattleLoop[0].active).toBe(false);

	// Retry through the real control: the battle loop restarts on a new source and the session
	// change stopped every old effect, leaving the fresh music as the only active source.
	await page.getByTestId('battle-retry').click();
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	await pollFrames(pacer, () => round.textContent(), ROUND_TIMEOUT).toBe('Round 1');
	await expect(page.getByTestId('battle-turn')).toHaveText('You');
	await pollFrames(pacer, async () => startCount(await readProbe(page), 'music-battle-loop')).toBe(
		2
	);
	snapshot = await readProbe(page);
	const battleLoops = snapshot.sources.filter((source) => source.id === 'music-battle-loop');
	expect(battleLoops).toHaveLength(2);
	expect(battleLoops[0].active).toBe(false);
	expect(battleLoops[1].active).toBe(true);
	expect(battleLoops[1].seq).not.toBe(battleLoops[0].seq);
	expect(startCount(snapshot, 'music-result-loop')).toBe(1);
	expect(snapshot.sources.find((source) => source.id === 'music-result-loop')?.active).toBe(false);
	// The session change stopped every old effect; the fresh battle loop is the only pre-retry
	// source still sounding (the new session's own opening chime may already be playing).
	const retrySeq = battleLoops[1].seq;
	const staleActive = snapshot.sources.filter(
		(source) => source.active && source.seq < retrySeq && source.id !== 'music-battle-loop'
	);
	expect(staleActive.map((source) => source.id)).toEqual([]);
	expect(startCount(snapshot, 'defeat-sting')).toBe(1);
});

test('squad practice keeps one music source through Begin with ordered ui ticks', async ({
	page
}) => {
	test.setTimeout(900_000);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await installProbe(page);
	const progress = squadProgress();
	await page.addInitScript((seed) => {
		if (sessionStorage.getItem('battle-audio-seeded') === '1') return;
		sessionStorage.setItem('battle-audio-seeded', '1');
		localStorage.setItem('cassiopeia.gameProgress.v4', JSON.stringify(seed));
	}, progress);
	// The engine's own opening initiative order grounds the companion chime expectation.
	const opening = createBattle(
		createEncounterSetup(
			'practice_spar',
			PRACTICE_DEPLOYMENT,
			cloneRoster(progress.roster),
			progress.items
		)
	).state;
	const sideOf = (fighterId: string) =>
		opening.fighters.find((fighter) => fighter.id === fighterId)?.side ?? '';
	const companionIndex = opening.turnOrder.findIndex(
		(fighterId) => fighterId !== 'hero' && sideOf(fighterId) === 'squad'
	);
	const companionId = opening.turnOrder[companionIndex];
	const companionChimes = opening.turnOrder
		.slice(0, companionIndex + 1)
		.filter((fighterId) => sideOf(fighterId) === 'squad').length;
	await page.goto('/');
	await waitAssetsReady(page);
	const pacer = await paceFrames(page);
	await openDeployment(page, pacer);
	const deployment = page.getByTestId('deployment-hud');

	// Deployment music: decoded, looping, started before any Begin.
	await expectNativeMusicLoop(page, pacer, 'music-battle-loop', BATTLE_LOOP_SECONDS);
	const deploymentSeq = (await readProbe(page)).sources.find(
		(source) => source.id === 'music-battle-loop'
	)?.seq;
	expect(deploymentSeq).toBeDefined();

	// Accepted selection: exactly one ui-select tick, and the ticks stay ordered.
	const selectCard = async (discipleId: string) => {
		await page.getByTestId(`deployment-select-${discipleId}`).click();
		await pacer.advanceFrame();
		await expect(deployment).toHaveAttribute('data-selected', discipleId);
	};
	let snapshot = await readProbe(page);
	const beforeSelect = startCount(snapshot, 'ui-select');
	await selectCard('mei');
	await pollFrames(pacer, () => readStarts(page, 'ui-select')).toBe(beforeSelect + 1);
	const beforeConfirm = await readStarts(page, 'ui-confirm');
	await clickDeploymentCell(page, PRACTICE_DEPLOYMENT.mei ?? { x: 1, z: 2 });
	await pacer.advanceFrame();
	await pollFrames(pacer, () => readStarts(page, 'ui-confirm')).toBe(beforeConfirm + 1);
	// The placement confirm itself clears the selection, so the cancel tick comes from
	// deselecting the rejected 'tao' selection further below.
	await expect(deployment).toHaveAttribute('data-selected', '');

	// Hover across the board is silent: no source starts at all.
	const totalStarts = (probe: Awaited<ReturnType<typeof readProbe>>) =>
		probe.events.filter((event) => event.kind === 'start').length;
	const startsBeforeHover = totalStarts(await readProbe(page));
	const viewport = page.viewportSize();
	if (!viewport) throw new Error('viewport is missing');
	const canvas = await page.locator('canvas.wuxia-canvas').boundingBox();
	if (!canvas) throw new Error('scene canvas is missing');
	for (const cell of [
		{ x: 3, z: 2 },
		{ x: 4, z: 3 },
		{ x: 5, z: 4 }
	]) {
		const projected = deploymentPoint(cell, viewport);
		await page.mouse.move(canvas.x + projected.x, canvas.y + projected.y);
		await pacer.advanceFrame();
	}
	expect(totalStarts(await readProbe(page))).toBe(startsBeforeHover);

	// A rejected placement is silent too, and the accepted selection tick still plays once.
	await selectCard('tao');
	const afterSelectForReject = await readStarts(page, 'ui-select');
	const startsBeforeReject = totalStarts(await readProbe(page));
	await clickDeploymentCell(page, { x: 4, z: 4 });
	await pacer.advanceFrame();
	await expect(page.getByTestId('deployment-prompt')).toHaveText('Choose a jade starting cell');
	await expect(page.getByTestId('deployment-prompt')).toHaveAttribute('data-rejected', 'true');
	snapshot = await readProbe(page);
	expect(totalStarts(snapshot), 'rejected placement stays silent').toBe(startsBeforeReject);
	expect(startCount(snapshot, 'ui-select')).toBe(afterSelectForReject);
	const beforeCancel = await readStarts(page, 'ui-cancel');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(deployment).toHaveAttribute('data-selected', '');
	await pollFrames(pacer, () => readStarts(page, 'ui-cancel')).toBe(beforeCancel + 1);
	snapshot = await readProbe(page);
	const order = (ids: string[]) =>
		ids.map((id) => {
			const index = snapshot.events.findIndex((event) => event.kind === 'start' && event.id === id);
			expect(index, `${id} played`).toBeGreaterThanOrEqual(0);
			return index;
		});
	const [selectIndex, confirmIndex, cancelIndex] = order(['ui-select', 'ui-confirm', 'ui-cancel']);
	expect(selectIndex).toBeLessThan(confirmIndex);
	expect(confirmIndex).toBeLessThan(cancelIndex);

	// Begin keeps the exact same music source: no restart, no second battle-loop start.
	await page.getByTestId('deployment-begin').click();
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	const hud = page.getByTestId('battle-hud');
	await expect(deployment).toHaveCount(0);
	await expect(hud).toBeVisible();
	await pollFrames(pacer, () => readActiveIds(page)).toContain('music-battle-loop');
	snapshot = await readProbe(page);
	expect(startCount(snapshot, 'music-battle-loop')).toBe(1);
	const activeLoop = snapshot.sources.find((source) => source.id === 'music-battle-loop');
	expect(activeLoop?.seq).toBe(deploymentSeq);
	expect(activeLoop?.active).toBe(true);

	// The opening combat frame chimes once for the hero's squad turn.
	await pollFrames(pacer, () => readStarts(page, 'turn-chime')).toBe(1);

	// Hero guards through the real keyboard; the guarded cue presents exactly once.
	const beforeGuard = await readStarts(page, 'guard-up');
	await page.keyboard.press('g');
	await pollFrames(pacer, () => hud.getAttribute('data-phase')).toBe('facing');
	await pollFrames(pacer, () => readStarts(page, 'guard-up')).toBe(beforeGuard + 1);
	await page.keyboard.press('Enter');

	// The first companion squad turn chimes: opening chime plus every squad turn through it.
	await pollFrames(pacer, () => hud.getAttribute('data-active'), ROUND_TIMEOUT).toBe(companionId);
	await pollFrames(pacer, () => readStarts(page, 'turn-chime')).toBe(companionChimes);

	// Pause and resume without any music replay.
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(page.getByTestId('pause-panel')).toBeVisible();
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(page.getByTestId('pause-panel')).toBeHidden();
	snapshot = await readProbe(page);
	expect(startCount(snapshot, 'music-battle-loop')).toBe(1);
	const loopAfterPause = snapshot.sources.find((source) => source.id === 'music-battle-loop');
	expect(loopAfterPause?.seq).toBe(deploymentSeq);
	expect(loopAfterPause?.active).toBe(true);
	expect(loopAfterPause?.stoppedAt).toBeNull();
});

test('pause-panel audio controls persist, drive master gain, and stack above battle chrome', async ({
	page
}) => {
	test.setTimeout(900_000);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await installProbe(page);
	await page.addInitScript((seed) => {
		if (sessionStorage.getItem('battle-audio-seeded') === '1') return;
		sessionStorage.setItem('battle-audio-seeded', '1');
		localStorage.setItem('cassiopeia.gameProgress.v4', JSON.stringify(seed));
	}, squadProgress());
	await page.goto('/');
	await waitAssetsReady(page);
	let pacer = await paceFrames(page);
	const panel = page.getByTestId('pause-panel');
	const mute = page.getByTestId('audio-mute');
	const volumeValue = page.getByTestId('audio-volume-value');
	const expectGain = async (expected: number) => {
		expect(await readMasterGain(page)).toBeCloseTo(expected, 4);
	};

	// Still no context before the first trusted input of this document.
	expect((await readProbe(page)).contextsCreated).toBe(0);

	// Escape unlocks inside the trusted gesture; the default 70% is on the live master gain.
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeVisible();
	expect((await readProbe(page)).contextsCreated).toBe(1);
	await expectGain(0.7);

	// Real pointer: 35%, mute to 0, then 50% while muted keeps the master at 0.
	await setVolumeByPointer(page, 35);
	await expect(volumeValue).toHaveText('35%');
	await expectGain(0.35);
	await mute.click();
	await expect(mute).toBeChecked();
	await expectGain(0);
	await setVolumeByPointer(page, 50);
	await expect(volumeValue).toHaveText('50%');
	await expectGain(0);

	// Reload: muted + 50% persisted; a fresh unlock applies the persisted mute immediately.
	await pacer.resumeClock();
	await page.reload();
	await waitAssetsReady(page);
	pacer = await paceFrames(page);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeVisible();
	expect((await readProbe(page)).contextsCreated).toBe(1);
	await expect(mute).toBeChecked();
	await expect(volumeValue).toHaveText('50%');
	await expectGain(0);
	await mute.click();
	await expect(mute).not.toBeChecked();
	await expectGain(0.5);
	await setVolumeByPointer(page, 0);
	await expect(volumeValue).toHaveText('0%');
	await expectGain(0);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeHidden();

	// Paused deployment at 960x640: checkbox and slider with real, unforced pointer input.
	await openDeployment(page, pacer);
	const deployment = page.getByTestId('deployment-hud');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeVisible();
	await expectGain(0);
	await setVolumeByPointer(page, 60);
	await expect(volumeValue).toHaveText('60%');
	await expectGain(0.6);
	await mute.click();
	await expect(mute).toBeChecked();
	await expectGain(0);
	await expectPausePanelAbove(page, ['deployment-hud']);

	// The native slider arrows stay on the slider: the placement cursor must not move.
	const deploymentCursor = await deployment.getAttribute('data-cursor');
	await focusVolumeSlider(page);
	await page.keyboard.press('ArrowRight');
	await pacer.advanceFrame();
	await expect(volumeValue).toHaveText('65%');
	await expectGain(0);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeHidden();
	await expect(deployment).toBeVisible();
	await pollFrames(pacer, () => deployment.getAttribute('data-cursor')).toBe(deploymentCursor);

	// Paused combat at 960x640: the same real-pointer controls over the combat chrome.
	await page.getByTestId('deployment-begin').click();
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	const hud = page.getByTestId('battle-hud');
	await expect(deployment).toHaveCount(0);
	await expect(hud).toBeVisible();
	const combatCursor = await hud.getAttribute('data-cursor');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeVisible();
	await mute.click();
	await expect(mute).not.toBeChecked();
	// 65%: the deployment slider-arrow step above persisted 65 while muted.
	await expectGain(0.65);
	await setVolumeByPointer(page, 30);
	await expect(volumeValue).toHaveText('30%');
	await expectGain(0.3);
	await expectPausePanelAbove(page, ['battle-fighter-panel', 'battle-controls']);
	await focusVolumeSlider(page);
	await page.keyboard.press('ArrowRight');
	await pacer.advanceFrame();
	await expect(volumeValue).toHaveText('35%');
	await expectGain(0.35);

	// Below the supported 960x640 the viewport fallback takes precedence over the paused panel.
	// The layout's own floor is a 752 px combat width, so 720 px is below both.
	await page.setViewportSize({ width: 720, height: 600 });
	await pacer.advanceFrame();
	await expectFallbackAbovePausePanel(page);
	await page.setViewportSize(VIEWPORT);
	await pacer.advanceFrame();
	await expect(page.getByTestId('battle-viewport-fallback')).toHaveCount(0);
	await expect(panel).toBeVisible();

	// Resuming keeps the combat cursor exactly where the slider arrows left the board.
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeHidden();
	await expect(hud).toBeVisible();
	await pollFrames(pacer, () => hud.getAttribute('data-cursor')).toBe(combatCursor);
});
