import { expect, type Page } from '@playwright/test';
import { SOUND_IDS } from '$lib/game/audio/battleAudioCues';
import { PRACTICE_DEPLOYMENT } from '$lib/game/simulation/practiceTactic';
import {
	ENCOUNTERS,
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
import { holdKeys } from '$lib/test-harness/heldKeys';
import {
	assertBattleLoopDecoded as assertBattleLoopDecodedNow,
	assertExactlyOnce as assertExactlyOnceInPage,
	assertNoNewSources,
	assertOrderedCueSubsequence,
	assertResultLoopDecoded as assertResultLoopDecodedNow,
	assertUninterruptedLoopSource,
	installProbe,
	readMasterGain,
	readProbe,
	readStartCount as readStarts,
	seedInitScript,
	sparProgress,
	squadProgress,
	type ProbeSnapshot
} from './battleAudioProbe';

/**
 * The shared real-browser audio journey (HPA-1318 task 4): the four scenario runners, journey
 * seeds and step helpers in one module so the automated Playwright suite and the controller's
 * acceptance runner do not maintain two journeys. Playwright executes the exported runner
 * functions verbatim (this file is the Playwright side; it may use `expect`). The browser/MCP
 * acceptance pass cannot execute Playwright `Page` code, so per the spec's fallback rule it
 * drives the same real controls (click / press_key / navigate_page / evaluate_script) while
 * reusing, byte for byte, the shared definitions that live in battleAudioProbe.ts:
 * `BATTLE_AUDIO_PROBE_SCRIPT` as the init script — which also installs the
 * `window.__battleAudio.checks.*` assertions both sides execute — plus `sparProgress`/
 * `squadProgress` + `seedInitScript` as the exact v5 seeds, with the checks invoked through
 * `evaluate_script`. Real-time pacing is inherent to the MCP pass (it drives the live browser
 * frame by frame); the Playwright runners use the `paceFrames` fake-clock pacer below.
 */

export const VIEWPORT = { width: 960, height: 640 };
export const BOOT_TIMEOUT = 120_000;
export const CUE_TIMEOUT = 30_000;
export const ROUND_TIMEOUT = 120_000;

export type FramePacer = {
	advanceFrame: (page: Page) => Promise<void>;
	resumeClock: () => Promise<void>;
};

/** Freezes the clock and returns a one-rendered-frame stepper for deterministic pacing. */
export async function paceFrames(page: Page): Promise<FramePacer> {
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000);
	return {
		advanceFrame: () => page.clock.fastForward(50),
		resumeClock: () => page.clock.resume()
	};
}

/** Poll helper for values that only move when a rendered game frame advances. */
export function pollFrames<T>(
	page: Page,
	pacer: FramePacer,
	read: () => Promise<T>,
	timeout = CUE_TIMEOUT
) {
	return expect.poll(
		async () => {
			await pacer.advanceFrame(page);
			return read();
		},
		{ timeout, intervals: [0] }
	);
}

/** Two rendered frames of drain so a duplicate start on a later presentation frame is recorded. */
export async function drainFrames(page: Page, pacer: FramePacer): Promise<void> {
	await pacer.advanceFrame(page);
	await pacer.advanceFrame(page);
}

export async function waitAssetsReady(page: Page): Promise<void> {
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expect(page.locator('canvas.wuxia-canvas')).not.toHaveAttribute('data-assets', 'loading', {
		timeout: BOOT_TIMEOUT
	});
	await expect(page.locator('canvas.wuxia-canvas')).toHaveAttribute('data-assets', 'ready');
}

/** Walks the initiate from the spawn to Senior Brother Lu through held real movement keys. */
export async function walkToLu(page: Page, pacer: FramePacer): Promise<void> {
	const prompt = page.getByTestId('game-prompt');
	await holdKeys(page.keyboard, ['s', 'd'], async () => {
		await pollFrames(page, pacer, () => prompt.count(), ROUND_TIMEOUT).toBe(1);
		await expect(prompt).toHaveText('Press E to speak with Senior Brother Lu');
	});
}

/** Opens the first-day spar through Lu's real dialogue (quest step 4 save). */
export async function openSpar(page: Page, pacer: FramePacer): Promise<void> {
	await walkToLu(page, pacer);
	// The held s/d walk keys were trusted input: audio is unlocked and decoding. Waiting for the
	// opening chime's decode BEFORE the final 'e' keeps the exact chime counts below immune to
	// host decode latency — a slow decode would otherwise legitimately drop the opening one-shot
	// per production spec and fail the journey.
	await waitDecodes(page, pacer, ['music-battle-loop', 'turn-chime']);
	const prompt = page.getByTestId('game-prompt');
	await page.keyboard.press('e');
	await pacer.advanceFrame(page);
	await expect(prompt).toContainText('Elder Shen sent you?');
	await page.keyboard.press('e');
	await pacer.advanceFrame(page);
	await expect(prompt).toContainText('Enough talk');
	await page.keyboard.press('e');
	await pacer.advanceFrame(page);
	await expect(page.getByTestId('battle-hud')).toBeVisible();
}

/** Opens the practice deployment through Lu's completed-quest dialogue. */
export async function openDeployment(page: Page, pacer: FramePacer): Promise<void> {
	await walkToLu(page, pacer);
	const prompt = page.getByTestId('game-prompt');
	await page.keyboard.press('e');
	await pacer.advanceFrame(page);
	await expect(prompt).toContainText('So the initiate can hold a blade');
	await page.keyboard.press('e');
	await pacer.advanceFrame(page);
	await expect(prompt).toContainText('bring the others and we will drill as a squad');
	await page.keyboard.press('e');
	await pacer.advanceFrame(page);
	await pacer.advanceFrame(page);
	await expect(page.getByTestId('deployment-hud')).toBeVisible();
}

/** Installs a progress seed before navigation; the sessionStorage guard keeps reloads intact. */
export async function seedProgress(page: Page, progress: unknown): Promise<void> {
	await page.addInitScript(seedInitScript(progress));
}

export const readActiveIds = async (page: Page): Promise<string[]> =>
	(await readProbe(page)).sources
		.filter((source) => source.active)
		.map((source) => source.id ?? '');

/** Total number of source starts of any kind — the hover/rejected/busy-silence baseline. */
export const countAllStarts = (snapshot: ProbeSnapshot): number =>
	snapshot.events.filter((event) => event.kind === 'start').length;

/** Waits until every named MP3 decoded natively before combat actions trigger effects. */
export async function waitDecodes(
	page: Page,
	pacer: FramePacer,
	ids: readonly string[] = SOUND_IDS
): Promise<void> {
	await pollFrames(page, pacer, async () => {
		const decoded = (await readProbe(page)).decoded;
		return ids.filter((id) => !(id in decoded)).length;
	}).toBe(0);
}

/** Polls until the named music asset decoded natively. */
async function waitDecodedMusic(page: Page, pacer: FramePacer, id: string): Promise<void> {
	await pollFrames(
		page,
		pacer,
		async () => (await readProbe(page)).decoded[id] ?? null
	).not.toBeNull();
}

/** Waits for the native battle-loop decode, then runs the shared in-page prepared-duration check. */
export async function assertBattleLoopDecoded(page: Page, pacer: FramePacer): Promise<void> {
	await waitDecodedMusic(page, pacer, 'music-battle-loop');
	await assertBattleLoopDecodedNow(page);
}

/** Waits for the native result-loop decode, then runs the shared in-page prepared-duration check. */
export async function assertResultLoopDecoded(page: Page, pacer: FramePacer): Promise<void> {
	await waitDecodedMusic(page, pacer, 'music-result-loop');
	await assertResultLoopDecodedNow(page);
}

/**
 * The exactly-once check that survives late duplicates: after the action's settle boundary plus a
 * two-frame drain, the cue count must STILL be strictly `before + 1` — a duplicate on any later
 * presentation frame fails here instead of being absorbed into the next action's baseline.
 */
export async function assertExactlyOnce(
	page: Page,
	pacer: FramePacer,
	id: string,
	before: number
): Promise<void> {
	await drainFrames(page, pacer);
	await assertExactlyOnceInPage(page, id, before);
}

/**
 * Sends real inputs while the combat presentation is draining and proves the frame that consumed
 * them was still busy: the busy early-return discards every intent before the command loop, so no
 * tick or effect cue may start. Even at the busy→facing boundary frame the keys stay silent —
 * facing mode phase-rejects command intents — and the caller re-checks the counts after settle.
 * The caller captures the probe baseline BEFORE calling this, so an erroneous start shows up as a
 * brand-new start instead of being absorbed into the baseline.
 */
export async function pressDuringBusy(
	page: Page,
	pacer: FramePacer,
	keys: readonly string[]
): Promise<void> {
	const hud = page.getByTestId('battle-hud');
	await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('busy');
	for (const key of keys) await page.keyboard.press(key);
	await pacer.advanceFrame(page);
}

/** The deployment board projection (squad-practice reuse): the fixed pose centres the board. */
const YARD = sectTrainingYardDimensions(ENCOUNTERS.practice_spar.board.terrain);
const BOARD_CENTRE = {
	x: SECT_TRAINING_YARD_ORIGIN.x + (YARD.columns * SECT_TRAINING_YARD_CELL_SIZE) / 2,
	z: SECT_TRAINING_YARD_ORIGIN.z + (YARD.rows * SECT_TRAINING_YARD_CELL_SIZE) / 2
};

export function deploymentPoint(cell: Cell, viewport: WuxiaViewport) {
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
		{ ...sectTrainingYardCellCentre(cell, ENCOUNTERS.practice_spar.board), y: 0 },
		pose,
		viewport
	);
	if (!projected.inView) throw new Error(`cell ${cell.x},${cell.z} is not in view`);
	return projected;
}

export async function clickDeploymentCell(page: Page, cell: Cell): Promise<void> {
	const viewport = page.viewportSize();
	if (!viewport) throw new Error('viewport is missing');
	const canvas = await page.locator('canvas.wuxia-canvas').boundingBox();
	if (!canvas) throw new Error('scene canvas is missing');
	const projected = deploymentPoint(cell, viewport);
	await page.mouse.click(canvas.x + projected.x, canvas.y + projected.y);
}

/** Clicks the range track at `percent` with a real, unforced pointer click. */
export async function setVolumeByPointer(page: Page, percent: number): Promise<void> {
	const box = await page.getByTestId('audio-volume').boundingBox();
	if (!box) throw new Error('volume slider is missing');
	// A 16 px thumb leaves 8 px dead travel at each end of the track's value mapping.
	const thumbHalf = 8;
	const x = box.x + thumbHalf + (percent / 100) * (box.width - 2 * thumbHalf);
	await page.mouse.click(x, box.y + box.height / 2);
}

/** Focuses the slider with a real pointer click on its label text, without touching the track. */
export async function focusVolumeSlider(page: Page): Promise<void> {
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
export async function expectPausePanelAbove(page: Page, chromeTestIds: string[]): Promise<void> {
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
export async function expectFallbackAbovePausePanel(page: Page): Promise<void> {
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

/**
 * Scenario 1 — first-day spar: presented cues exactly once, native music loops, victory result
 * music, return through the real control with rewards unchanged. This runner doubles as the
 * shared missing-asset scenario: gather-qi.mp3 is intercepted once, so exactly one warning must
 * appear while the other sound and the gameplay continue with no unhandled errors.
 */
export async function runSparVictoryJourney(page: Page): Promise<void> {
	const consoleWarnings: string[] = [];
	const pageErrors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'warning') consoleWarnings.push(message.text());
	});
	page.on('pageerror', (error) => pageErrors.push(error.message));
	await page.route('**/audio/battle/gather-qi.mp3', (route) => route.abort());
	await installProbe(page);
	await seedProgress(page, sparProgress());
	await page.goto('/');
	await waitAssetsReady(page);

	// Before any trusted input nothing may have created a context or a source.
	const idleProbe = await readProbe(page);
	expect(idleProbe.contextsCreated).toBe(0);
	expect(idleProbe.sources).toHaveLength(0);

	const pacer = await paceFrames(page);
	await openSpar(page, pacer);
	const hud = page.getByTestId('battle-hud');
	const round = page.getByTestId('battle-round');

	// One context, unlocked by the first real keydown; the battle loop decodes and loops natively.
	expect((await readProbe(page)).contextsCreated).toBe(1);
	await assertBattleLoopDecoded(page, pacer);
	// Assets decode concurrently with the music; an unloaded one-shot would be dropped on play.
	// gather-qi is intercepted by the missing-asset scenario and never decodes.
	await waitDecodes(
		page,
		pacer,
		SOUND_IDS.filter((id) => id !== 'gather-qi')
	);

	// Turn 1 (move + Cloud Sweep + face E): the presented move plays exactly one footstep cue.
	const beforeFootstep = await readStarts(page, 'footstep-stone');
	await page.keyboard.press('m');
	await pacer.advanceFrame(page);
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await pollFrames(page, pacer, () => hud.getAttribute('data-hero-cell')).toBe('4,3');
	await pollFrames(page, pacer, () => readStarts(page, 'footstep-stone')).toBe(beforeFootstep + 1);
	// The walk presentation must finish draining before the attack key, or the busy early-return
	// would silently drop it.
	await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('select');

	// Turns 1-5 are the recorded victory line; each presented attack starts its strike cue once
	// inside the hero's own turn, where no other fighter can act. The final blow ends the spar,
	// so the post-confirm wait accepts the result scroll instead of a facing phase.
	const result = page.getByTestId('battle-result');
	const attackTurn = async (
		key: string,
		cue: string,
		facing: string | null,
		nextRound: number | null,
		afterSettle?: () => Promise<void>
	) => {
		const before = await readStarts(page, cue);
		await page.keyboard.press(key);
		await pollFrames(page, pacer, () => hud.getAttribute('data-selection-mode')).toBe('aim');
		await page.keyboard.press('Enter');
		await pollFrames(page, pacer, async () => {
			if ((await result.count()) > 0) return 'facing';
			return (await hud.getAttribute('data-phase')) === 'facing' ? 'facing' : 'busy';
		}).toBe('facing');
		await pollFrames(page, pacer, () => readStarts(page, cue)).toBe(before + 1);
		// The settle boundary is the facing phase: the presentation has drained and the shown turn
		// is still the hero's own, so a drain plus a re-assert here catches a duplicate on any
		// later presentation frame without counting an enemy strike that legitimately shares the
		// cue in a later turn.
		await assertExactlyOnce(page, pacer, cue, before);
		if (afterSettle) await afterSettle();
		// Only continuing turns pick a facing and confirm the end; the final blow ends the spar
		// at the aim confirm itself.
		if (nextRound !== null) {
			if (facing) await page.keyboard.press(facing);
			await page.keyboard.press('Enter');
			await pollFrames(page, pacer, () => round.textContent(), ROUND_TIMEOUT).toBe(
				`Round ${nextRound}`
			);
			await pollFrames(page, pacer, () => page.getByTestId('battle-turn').textContent()).toBe(
				'You'
			);
		}
	};
	await attackTurn('l', 'sword-cut', 'ArrowRight', 2, () =>
		assertExactlyOnce(page, pacer, 'footstep-stone', beforeFootstep)
	);
	await attackTurn('l', 'sword-cut', 'ArrowUp', 3);
	await attackTurn('k', 'sword-thrust', 'ArrowRight', 4);
	await attackTurn('j', 'sword-cut', 'ArrowUp', 5);
	await attackTurn('k', 'sword-thrust', null, null);

	await pollFrames(page, pacer, () => result.count()).toBe(1);
	await expect(result).toHaveAttribute('data-outcome', 'victory');
	await expect(result).toContainText('Victory');
	await expect(result).toContainText('Reinforced Training Robe x1');
	await pollFrames(page, pacer, () => readStarts(page, 'victory-sting')).toBe(1);
	// Squad turn chimes: the opening combat frame plus hero turns 2-5; enemy turns stay silent.
	await pollFrames(page, pacer, () => readStarts(page, 'turn-chime')).toBe(5);
	await assertResultLoopDecoded(page, pacer);
	// Drain past the result transition and re-check: no late chime or sting duplicate either.
	await pacer.advanceFrame(page);
	await pacer.advanceFrame(page);
	expect(await readStarts(page, 'turn-chime')).toBe(5);
	expect(await readStarts(page, 'victory-sting')).toBe(1);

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
	await pacer.advanceFrame(page);
	await pacer.advanceFrame(page);
	await expect(result).toBeHidden();
	await expect(hud).toHaveCount(0);
	// The won spar leaves every errand open, so the chip tracks Mei's line instead of free roam.
	await expect(page.getByTestId('objective-chip')).toContainText('Speak with Junior Sister Mei');
	snapshot = await readProbe(page);
	expect(await readStarts(page, 'victory-sting')).toBe(1);
	expect(await readStarts(page, 'music-battle-loop')).toBe(1);
	expect(await readStarts(page, 'music-result-loop')).toBe(1);
	expect(snapshot.sources.find((source) => source.id === 'music-result-loop')?.active).toBe(false);

	// The victory reward is real gameplay progress, untouched by the audio journey.
	await page.getByTestId('bag-toggle').click();
	await pacer.advanceFrame(page);
	const robe = page.getByTestId('bag-item-reinforced_training_robe');
	await expect(robe).toBeVisible();
	await expect(robe).toContainText(/x1(?!\d)/);
	await page.getByTestId('bag-close').click();
	await pacer.advanceFrame(page);

	// Missing-asset scenario: exactly one warning for the intercepted MP3, zero page errors.
	// Chromium's software WebGL emits 'GL Driver Message' performance noise on this host; it is
	// environment output, not app audio logging.
	const appWarnings = consoleWarnings.filter((text) => !text.includes('GL Driver Message'));
	const gatherWarnings = appWarnings.filter((text) => text.includes('gather-qi.mp3'));
	expect(gatherWarnings).toHaveLength(1);
	expect(appWarnings).toEqual(gatherWarnings);
	expect(pageErrors).toEqual([]);
}

/**
 * Scenario 2 — defeat and retry through real controls: the result music swaps back to a fresh
 * battle loop and the session change stops every old effect. Every one-shot decodes on this
 * journey, and the hero's guard turn carries the busy-input silence check: command keys pressed
 * while the guard presentation drains must never start a tick or an effect cue.
 */
export async function runSparDefeatRetryJourney(page: Page): Promise<void> {
	await installProbe(page);
	await seedProgress(page, sparProgress());
	await page.goto('/');
	await waitAssetsReady(page);
	const pacer = await paceFrames(page);
	await openSpar(page, pacer);
	// The gather below is the first effect trigger; every one-shot must be decoded by now so a
	// slower concurrent decode cannot drop the cue and flake the exactly-once assertions.
	await waitDecodes(page, pacer);
	const hud = page.getByTestId('battle-hud');
	const round = page.getByTestId('battle-round');
	const result = page.getByTestId('battle-result');

	// Hero gathers every turn through the real keyboard until Lu's line ends in defeat; each
	// gather presents exactly once inside the hero's own turn window. Round 3 guards instead so
	// the guarded-damage ordering is exercised: Lu's strike lands on the guarding hero.
	let gatherTurns = 0;
	let beforeGuardBlock = 0;
	let guardEventOffset = 0;
	for (let guard = 0; guard < 12; guard += 1) {
		if ((await result.count()) > 0) break;
		gatherTurns += 1;
		const guardTurn = gatherTurns === 3;
		const actionKey = guardTurn ? 'g' : 'q';
		const cue = guardTurn ? 'guard-up' : 'gather-qi';
		const before = await readStarts(page, cue);
		if (guardTurn) {
			beforeGuardBlock = await readStarts(page, 'guard-block');
			// Scope every guard-ordering assertion to starts after the guard press, so an earlier
			// end-turn ui-confirm can never satisfy the guard confirm in the chain below.
			guardEventOffset = (await readProbe(page)).events.length;
		}
		// Busy-input silence lives on the guard turn because every effect is decoded here — the
		// missing-asset victory journey could never start gather-qi even with a broken busy guard.
		// The baseline is captured BEFORE the busy keys are sent, so an erroneous cue from the
		// discarded q/g/ArrowLeft intents must appear as a brand-new start, never as baseline.
		const busyBaseline = guardTurn ? countAllStarts(await readProbe(page)) : null;
		await page.keyboard.press(actionKey);
		if (guardTurn) await pressDuringBusy(page, pacer, ['q', 'g', 'ArrowLeft']);
		await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('facing');
		await pollFrames(page, pacer, () => readStarts(page, cue)).toBe(before + 1);
		if (busyBaseline !== null) {
			// At the facing settle — before the turn-end confirm — exactly two new starts may
			// exist: the guard's own ui-confirm and the guard-up presentation. A ui tick or a
			// gather-qi started from the busy keys would be a third new start and fail here.
			const starts = countAllStarts(await readProbe(page));
			expect(starts, 'busy input during the guard presentation stays silent').toBe(
				busyBaseline + 2
			);
			// Before the end-turn confirm, the guard action itself must be exactly
			// ui-confirm then guard-up — nothing earlier in the probe may stand in for it.
			const guardStarts = (await readProbe(page)).events
				.slice(guardEventOffset)
				.filter((event) => event.kind === 'start')
				.map((event) => event.id);
			expect(guardStarts, 'guard action starts').toEqual(['ui-confirm', 'guard-up']);
		}
		await page.keyboard.press('Enter');
		await pollFrames(
			page,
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
		// The next hero turn has settled; the cue must still be exactly once.
		await assertExactlyOnce(page, pacer, cue, before);
		if (guardTurn) {
			// The complete guarded combat ordering: the hero's guard confirm, the guard-up
			// presentation, Lu's strike breaking on the guard (guard-block), then the next hero
			// turn chime — in that order, and the blocked damage exactly once.
			await assertOrderedCueSubsequence(
				page,
				['ui-confirm', 'guard-up', 'guard-block', 'turn-chime'],
				guardEventOffset
			);
			await assertExactlyOnce(page, pacer, 'guard-block', beforeGuardBlock);
		}
	}
	expect(gatherTurns).toBeGreaterThanOrEqual(6);
	await expect(result).toHaveAttribute('data-outcome', 'defeat');
	await expect(result).toContainText('Defeat');
	await pollFrames(page, pacer, () => readStarts(page, 'defeat-sting')).toBe(1);
	await assertResultLoopDecoded(page, pacer);
	let snapshot = await readProbe(page);
	const stoppedBattleLoop = snapshot.sources.filter((source) => source.id === 'music-battle-loop');
	expect(stoppedBattleLoop).toHaveLength(1);
	expect(stoppedBattleLoop[0].active).toBe(false);

	// Retry through the real control: the battle loop restarts on a new source and the session
	// change stopped every old effect, leaving the fresh music as the only active source.
	await page.getByTestId('battle-retry').click();
	await pacer.advanceFrame(page);
	await pacer.advanceFrame(page);
	await pollFrames(page, pacer, () => round.textContent(), ROUND_TIMEOUT).toBe('Round 1');
	await expect(page.getByTestId('battle-turn')).toHaveText('You');
	await pollFrames(page, pacer, () => readStarts(page, 'music-battle-loop')).toBe(2);
	snapshot = await readProbe(page);
	const battleLoops = snapshot.sources.filter((source) => source.id === 'music-battle-loop');
	expect(battleLoops).toHaveLength(2);
	expect(battleLoops[0].active).toBe(false);
	expect(battleLoops[1].active).toBe(true);
	expect(battleLoops[1].seq).not.toBe(battleLoops[0].seq);
	expect(await readStarts(page, 'music-result-loop')).toBe(1);
	expect(snapshot.sources.find((source) => source.id === 'music-result-loop')?.active).toBe(false);
	// The session change stopped every old effect; the fresh battle loop is the only pre-retry
	// source still sounding (the new session's own opening chime may already be playing).
	const retrySeq = battleLoops[1].seq;
	const staleActive = snapshot.sources.filter(
		(source) => source.active && source.seq < retrySeq && source.id !== 'music-battle-loop'
	);
	expect(staleActive.map((source) => source.id)).toEqual([]);
	expect(await readStarts(page, 'defeat-sting')).toBe(1);
}

/**
 * Scenario 3 — squad practice under reduced motion: accepted selection/confirm/cancel ticks,
 * deployment music uninterrupted through Begin, ordered combat cue chain scoped to the combat
 * window, companion guard-up exactly once past the drain, and pause/resume with no replay.
 */
export async function runSquadPracticeJourney(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await installProbe(page);
	const progress = squadProgress();
	await seedProgress(page, progress);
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
	const companionId = opening.turnOrder[companionIndex] ?? '';
	const companionChimes = opening.turnOrder
		.slice(0, companionIndex + 1)
		.filter((fighterId) => sideOf(fighterId) === 'squad').length;
	await page.goto('/');
	await waitAssetsReady(page);
	const pacer = await paceFrames(page);
	await openDeployment(page, pacer);
	const deployment = page.getByTestId('deployment-hud');

	// Deployment music: decoded, looping, started before any Begin.
	await assertBattleLoopDecoded(page, pacer);
	// The ui ticks below are the first effect triggers; wait for every decode first.
	await waitDecodes(page, pacer);
	const deploymentSeq = (await readProbe(page)).sources.find(
		(source) => source.id === 'music-battle-loop'
	)?.seq;
	if (deploymentSeq === undefined) throw new Error('deployment music never started');

	// Accepted selection: exactly one ui-select tick, and the ticks stay ordered.
	const selectCard = async (discipleId: string) => {
		await page.getByTestId(`deployment-select-${discipleId}`).click();
		await pacer.advanceFrame(page);
		await expect(deployment).toHaveAttribute('data-selected', discipleId);
	};
	let snapshot = await readProbe(page);
	const beforeSelect = await readStarts(page, 'ui-select');
	await selectCard('mei');
	await pollFrames(page, pacer, () => readStarts(page, 'ui-select')).toBe(beforeSelect + 1);
	await assertExactlyOnce(page, pacer, 'ui-select', beforeSelect);
	const beforeConfirm = await readStarts(page, 'ui-confirm');
	await clickDeploymentCell(page, PRACTICE_DEPLOYMENT.mei ?? { x: 1, z: 2 });
	await pacer.advanceFrame(page);
	await pollFrames(page, pacer, () => readStarts(page, 'ui-confirm')).toBe(beforeConfirm + 1);
	await assertExactlyOnce(page, pacer, 'ui-confirm', beforeConfirm);
	// The placement confirm itself clears the selection, so the cancel tick comes from
	// deselecting the rejected 'tao' selection further below.
	await expect(deployment).toHaveAttribute('data-selected', '');

	// Hover across the board is silent: no source starts at all.
	const startsBeforeHover = countAllStarts(await readProbe(page));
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
		await pacer.advanceFrame(page);
		// The board must actually receive the hover (cursor moved) — otherwise silent
		// pointer-move forwarding failures would pass the no-sound check below vacuously.
		await expect(deployment).toHaveAttribute('data-cursor', `${cell.x},${cell.z}`);
	}
	expect(countAllStarts(await readProbe(page))).toBe(startsBeforeHover);

	// A rejected placement is silent too, and the accepted selection tick still plays once.
	await selectCard('tao');
	const afterSelectForReject = await readStarts(page, 'ui-select');
	const startsBeforeReject = countAllStarts(await readProbe(page));
	await clickDeploymentCell(page, { x: 4, z: 4 });
	await pacer.advanceFrame(page);
	await expect(page.getByTestId('deployment-prompt')).toHaveText('Choose a jade starting cell');
	await expect(page.getByTestId('deployment-prompt')).toHaveAttribute('data-rejected', 'true');
	snapshot = await readProbe(page);
	expect(countAllStarts(snapshot), 'rejected placement stays silent').toBe(startsBeforeReject);
	expect(await readStarts(page, 'ui-select')).toBe(afterSelectForReject);
	const beforeCancel = await readStarts(page, 'ui-cancel');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame(page);
	await expect(deployment).toHaveAttribute('data-selected', '');
	await pollFrames(page, pacer, () => readStarts(page, 'ui-cancel')).toBe(beforeCancel + 1);
	await assertExactlyOnce(page, pacer, 'ui-cancel', beforeCancel);
	snapshot = await readProbe(page);
	expect(await readStarts(page, 'ui-select')).toBe(afterSelectForReject);
	expect(await readStarts(page, 'ui-confirm')).toBe(beforeConfirm + 1);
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
	await pacer.advanceFrame(page);
	await pacer.advanceFrame(page);
	const hud = page.getByTestId('battle-hud');
	await expect(deployment).toHaveCount(0);
	await expect(hud).toBeVisible();
	await pollFrames(page, pacer, () => readActiveIds(page)).toContain('music-battle-loop');
	await assertUninterruptedLoopSource(page, 'music-battle-loop', deploymentSeq);
	snapshot = await readProbe(page);
	// Everything from here on is combat: the ordered-chain events are sliced at this offset so
	// earlier deployment ui ticks can never satisfy the combat cue ordering.
	const combatStartIdx = snapshot.events.length;

	// The opening combat frame chimes once for the hero's squad turn.
	await pollFrames(page, pacer, () => readStarts(page, 'turn-chime')).toBe(1);

	// Reduced-motion combat ordering, round 1: the hero's real move + technique attack must play
	// the complete ordered cue chain — mode select, confirm, footstep, attack select, confirm,
	// strike, guarded damage — each exactly once under reduced motion. The engine's own geometry
	// grounds the attack: piercing_thrust is a length-2 line, so stepping to (4,3) puts the
	// posted practice senior at (6,3) on the +x ray.
	const beforeFootstep = await readStarts(page, 'footstep-stone');
	const beforeTechnique = await readStarts(page, 'sword-thrust');
	await page.keyboard.press('m');
	await pollFrames(page, pacer, () => hud.getAttribute('data-selection-mode')).toBe('move');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await pollFrames(page, pacer, () => hud.getAttribute('data-hero-cell')).toBe('4,3');
	await pollFrames(page, pacer, () => readStarts(page, 'footstep-stone')).toBe(beforeFootstep + 1);
	// The 4-cell walk presentation must finish draining before the attack key, or the busy
	// early-return would silently drop it.
	await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('select');
	await page.keyboard.press('k');
	await pollFrames(page, pacer, () => hud.getAttribute('data-selection-mode')).toBe('aim');
	await page.keyboard.press('Enter');
	await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('facing');
	await pollFrames(page, pacer, () => readStarts(page, 'sword-thrust')).toBe(beforeTechnique + 1);
	// An unguarded hit is silent by design (guard-block only sounds against a guarding target),
	// so the strike itself is the last cue of the attack; the guarded-damage ordering lives in
	// the spar's guard turn. Assert the strike exactly once and end the turn.
	await assertExactlyOnce(page, pacer, 'footstep-stone', beforeFootstep);
	await assertExactlyOnce(page, pacer, 'sword-thrust', beforeTechnique);
	await page.keyboard.press('Enter');

	// The first companion squad turn chimes: opening chime plus every squad turn through it.
	// Mei acts immediately after the hero in the engine's own opening initiative order, so her
	// turn is the last one this journey opens: no enemy ever acts against the advanced hero.
	await pollFrames(page, pacer, () => hud.getAttribute('data-active'), ROUND_TIMEOUT).toBe(
		companionId
	);
	await pollFrames(page, pacer, () => readStarts(page, 'turn-chime')).toBe(companionChimes);
	// The companion guards through the real keyboard; the guarded cue presents exactly once.
	const beforeGuard = await readStarts(page, 'guard-up');
	await page.keyboard.press('g');
	await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('facing');
	await pollFrames(page, pacer, () => readStarts(page, 'guard-up')).toBe(beforeGuard + 1);
	// Post-drain recheck: past the presentation/turn boundary plus a two-frame drain, guard-up
	// must STILL be exactly once — a duplicate on any later presentation frame fails here.
	await assertExactlyOnce(page, pacer, 'guard-up', beforeGuard);

	// Assert the complete ordered combat cue chain under reduced motion: move select, confirm,
	// footstep, attack select, confirm, strike, the companion's squad chime, then her guard
	// confirm and guard-up. The events are sliced from the combat start, so the earlier
	// deployment ui ticks can never satisfy the combat ordering.
	await assertOrderedCueSubsequence(
		page,
		[
			'ui-select',
			'ui-confirm',
			'footstep-stone',
			'ui-select',
			'ui-confirm',
			'sword-thrust',
			'turn-chime',
			'ui-confirm',
			'guard-up'
		],
		combatStartIdx
	);

	// Pause and resume with no replay at all: no new source record, no music restart, and no
	// effect or turn-chime sounding a second time across the pause+resume gap. The battle stays
	// parked on the companion's open facing turn.
	const beforePause = await readProbe(page);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame(page);
	await expect(page.getByTestId('pause-panel')).toBeVisible();
	await pacer.advanceFrame(page);
	// While paused, the original music source must still be active on a running context —
	// a suspend()-on-pause regression would keep the source record active yet stop playback.
	const pausedMusic = (await readProbe(page)).sources.find(
		(source) => source.id === 'music-battle-loop' && source.seq === deploymentSeq
	);
	expect(pausedMusic?.active, 'music source stays active while paused').toBe(true);
	expect(pausedMusic?.contextState, 'music context stays running while paused').toBe('running');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame(page);
	await expect(page.getByTestId('pause-panel')).toBeHidden();
	await assertNoNewSources(page, beforePause);
	await assertUninterruptedLoopSource(page, 'music-battle-loop', deploymentSeq);
	// The companion's guard-up also stays exactly once across the pause/resume gap.
	expect(await readStarts(page, 'guard-up')).toBe(beforeGuard + 1);
}

/**
 * Scenario 4 — pause-panel audio controls: 35% / mute / 50% while muted, reload persistence,
 * unmute and zero, real unforced pointer input at 960x640 in paused deployment and combat,
 * slider keyboard isolation, panel stacking and the viewport-fallback precedence.
 */
export async function runPausePanelJourney(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await installProbe(page);
	await seedProgress(page, squadProgress());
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
	await pacer.advanceFrame(page);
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
	await pacer.advanceFrame(page);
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
	await pacer.advanceFrame(page);
	await expect(panel).toBeHidden();

	// Paused deployment at 960x640: checkbox and slider with real, unforced pointer input.
	await openDeployment(page, pacer);
	const deployment = page.getByTestId('deployment-hud');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame(page);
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
	await pacer.advanceFrame(page);
	await expect(volumeValue).toHaveText('65%');
	await expectGain(0);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame(page);
	await expect(panel).toBeHidden();
	await expect(deployment).toBeVisible();
	await pollFrames(page, pacer, () => deployment.getAttribute('data-cursor')).toBe(
		deploymentCursor
	);

	// Paused combat at 960x640: the same real-pointer controls over the combat chrome.
	await page.getByTestId('deployment-begin').click();
	await pacer.advanceFrame(page);
	await pacer.advanceFrame(page);
	const hud = page.getByTestId('battle-hud');
	await expect(deployment).toHaveCount(0);
	await expect(hud).toBeVisible();
	const combatCursor = await hud.getAttribute('data-cursor');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame(page);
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
	await pacer.advanceFrame(page);
	await expect(volumeValue).toHaveText('35%');
	await expectGain(0.35);

	// Below the supported 960x640 the viewport fallback takes precedence over the paused panel.
	// The layout's own floor is a 752 px combat width, so 720 px is below both.
	await page.setViewportSize({ width: 720, height: 600 });
	await pacer.advanceFrame(page);
	await expectFallbackAbovePausePanel(page);
	await page.setViewportSize(VIEWPORT);
	await pacer.advanceFrame(page);
	await expect(page.getByTestId('battle-viewport-fallback')).toHaveCount(0);
	await expect(panel).toBeVisible();

	// Resuming keeps the combat cursor exactly where the slider arrows left the board.
	await page.keyboard.press('Escape');
	await pacer.advanceFrame(page);
	await expect(panel).toBeHidden();
	await expect(hud).toBeVisible();
	await pollFrames(page, pacer, () => hud.getAttribute('data-cursor')).toBe(combatCursor);
}
