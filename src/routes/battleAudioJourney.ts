import { expect, type Page } from '@playwright/test';
import { SOUND_IDS } from '$lib/game/audio/battleAudioCues';
import {
	ENCOUNTERS,
	FULL_ROSTER,
	cloneRoster,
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
import { readProbe, startCount, type ProbeSnapshot } from './battleAudioProbe';

/**
 * The shared real-browser audio journey (HPA-1318 task 4): journey seeds, scenario step helpers
 * and probe assertions in one module so the automated Playwright suite and the controller's
 * browser/MCP acceptance runner use the same exported definitions instead of two journeys. The
 * instrumentation itself stays in battleAudioProbe.ts; every step here drives the production game
 * through real trusted input — keyboard, mouse and the pause panel — while the probe wraps the
 * native Web Audio seam. `FramePacer` abstracts the Playwright fake-clock frame stepping away, so
 * a real-time MCP runner passes `REAL_TIME_PACER` and reuses every helper and assertion verbatim.
 */

export const VIEWPORT = { width: 960, height: 640 };
export const BOOT_TIMEOUT = 120_000;
export const CUE_TIMEOUT = 30_000;
export const ROUND_TIMEOUT = 120_000;
// Asset preparation notes: the decoded PCM durations of the two music loops.
export const BATTLE_LOOP_SECONDS = 59.996;
export const RESULT_LOOP_SECONDS = 59.997;
export const LOOP_TOLERANCE_SECONDS = 0.005;

/** The accepted-command ticks; busy, rejected and hover input must never start them. */
export const UI_TICK_IDS = ['ui-select', 'ui-confirm', 'ui-cancel'] as const;

export type FramePacer = {
	advanceFrame: () => Promise<void>;
	resumeClock: () => Promise<void>;
};

/** For real-time runners (browser/MCP): no frame stepping, polls run on the live clock. */
export const REAL_TIME_PACER: FramePacer = {
	advanceFrame: async () => {},
	resumeClock: async () => {}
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
export function pollFrames<T>(pacer: FramePacer, read: () => Promise<T>, timeout = CUE_TIMEOUT) {
	return expect.poll(
		async () => {
			await pacer.advanceFrame();
			return read();
		},
		{ timeout, intervals: [0] }
	);
}

/** Two rendered frames of drain so a duplicate start on a later presentation frame is recorded. */
export async function drainFrames(pacer: FramePacer): Promise<void> {
	await pacer.advanceFrame();
	await pacer.advanceFrame();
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
		await pollFrames(pacer, () => prompt.count(), ROUND_TIMEOUT).toBe(1);
		await expect(prompt).toHaveText('Press E to speak with Senior Brother Lu');
	});
}

/** Opens the first-day spar through Lu's real dialogue (quest step 4 save). */
export async function openSpar(page: Page, pacer: FramePacer): Promise<void> {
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
export async function openDeployment(page: Page, pacer: FramePacer): Promise<void> {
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

// One hero plus the starter inventory, quest parked on the recorded spar step (wuxia-mvp seed).
export const sparProgress = () => {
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
export const squadProgress = () => ({
	items: createStarterItemProgress(),
	quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
	roster: cloneRoster(FULL_ROSTER).map((entry) =>
		entry.discipleId === 'lan' ? { ...entry, internalArtId: 'iron_body' as const } : entry
	),
	learnedArtIds: [],
	seenArtIds: ['sect_sword_form', 'sect_breathing'],
	firstWinsClaimed: []
});

/** Installs a progress seed before navigation; the sessionStorage guard keeps reloads intact. */
export async function seedProgress(page: Page, progress: unknown): Promise<void> {
	await page.addInitScript((seed) => {
		if (sessionStorage.getItem('battle-audio-seeded') === '1') return;
		sessionStorage.setItem('battle-audio-seeded', '1');
		localStorage.setItem('cassiopeia.gameProgress.v4', JSON.stringify(seed));
	}, progress);
}

export const readStarts = async (page: Page, id: string): Promise<number> =>
	startCount(await readProbe(page), id);

export const readActiveIds = async (page: Page): Promise<string[]> =>
	(await readProbe(page)).sources
		.filter((source) => source.active)
		.map((source) => source.id ?? '');

/** Total number of source starts of any kind — the hover/rejected-silence baseline. */
export const countAllStarts = (snapshot: ProbeSnapshot): number =>
	snapshot.events.filter((event) => event.kind === 'start').length;

/** Start counts for just the named cue ids, e.g. the tick family for a silence comparison. */
export function cueCounts(snapshot: ProbeSnapshot, ids: readonly string[]): Record<string, number> {
	return Object.fromEntries(ids.map((id) => [id, startCount(snapshot, id)]));
}

/** Every cue in `before` must keep its exact start count in `after` — nothing replayed. */
export function assertCueCountsUnchanged(
	before: Record<string, number>,
	after: ProbeSnapshot,
	label: string
): void {
	for (const [id, count] of Object.entries(before)) {
		expect(startCount(after, id), `${label}: ${id} start count must not change`).toBe(count);
	}
}

/** Waits until every named MP3 decoded natively before combat actions trigger effects. */
export async function waitDecodes(
	page: Page,
	pacer: FramePacer,
	ids: readonly string[] = SOUND_IDS
): Promise<void> {
	await pollFrames(pacer, async () => {
		const decoded = (await readProbe(page)).decoded;
		return ids.filter((id) => !(id in decoded)).length;
	}).toBe(0);
}

/**
 * Asserts the native decoded music loop identity: duration within the prepared tolerance,
 * exactly one source so far, looped over the full buffer, currently started.
 */
export async function assertMusicLoopDecoded(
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

export function assertBattleLoopDecoded(page: Page, pacer: FramePacer): Promise<void> {
	return assertMusicLoopDecoded(page, pacer, 'music-battle-loop', BATTLE_LOOP_SECONDS);
}

export function assertResultLoopDecoded(page: Page, pacer: FramePacer): Promise<void> {
	return assertMusicLoopDecoded(page, pacer, 'music-result-loop', RESULT_LOOP_SECONDS);
}

/** The desired music source never restarted: still one start, same seq, active, never stopped. */
export function assertUninterruptedLoopSource(
	snapshot: ProbeSnapshot,
	seq: number,
	id = 'music-battle-loop'
): void {
	expect(startCount(snapshot, id), `${id} must not have restarted`).toBe(1);
	const loop = snapshot.sources.find((source) => source.id === id);
	expect(loop?.seq).toBe(seq);
	expect(loop?.active).toBe(true);
	expect(loop?.stoppedAt).toBeNull();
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
	await drainFrames(pacer);
	const count = await readStarts(page, id);
	expect(count, `${id} must start exactly once (baseline ${before})`).toBe(before + 1);
}

/** Full no-replay comparison across a gap: no new source records and no cue started again. */
export function assertNoNewSources(before: ProbeSnapshot, after: ProbeSnapshot): void {
	expect(after.sources.length, 'no new source records across the gap').toBe(before.sources.length);
	const ids = new Set([...before.sources.map((source) => source.id ?? ''), ...SOUND_IDS]);
	assertCueCountsUnchanged(cueCounts(before, [...ids]), after, 'no replay');
}

/** The named cues must appear, in this order, as a subsequence of the actual source starts. */
export function assertOrderedCueSubsequence(snapshot: ProbeSnapshot, ids: readonly string[]): void {
	const starts = snapshot.events
		.filter((event) => event.kind === 'start')
		.map((event) => event.id ?? '');
	let from = 0;
	for (const id of ids) {
		const at = starts.indexOf(id, from);
		expect(
			at,
			`${id} must start after its predecessor in the ordered combat cue chain`
		).toBeGreaterThanOrEqual(0);
		from = at + 1;
	}
}

/**
 * Sends real inputs while the combat presentation is draining and proves the frame that consumed
 * them was still busy: the busy early-return discards every intent before the command loop, so no
 * tick or effect cue may start. Even at the busy→facing boundary frame the keys stay silent —
 * facing mode phase-rejects command intents — and the caller re-checks the counts after settle.
 */
export async function pressDuringBusy(
	page: Page,
	pacer: FramePacer,
	keys: readonly string[]
): Promise<void> {
	const hud = page.getByTestId('battle-hud');
	await pollFrames(pacer, () => hud.getAttribute('data-phase')).toBe('busy');
	for (const key of keys) await page.keyboard.press(key);
	await pacer.advanceFrame();
}

/** The deployment board projection (squad-practice reuse): the fixed pose centres the board. */
const YARD = sectTrainingYardDimensions(ENCOUNTERS.practice_spar.terrain);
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
		{ ...sectTrainingYardCellCentre(cell), y: 0 },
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
