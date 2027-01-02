import { expect, type Page } from '@playwright/test';
import {
	computeWuxiaCameraPose,
	projectWorldToScreen,
	screenDirectionToWorld,
	type WuxiaScreenPoint,
	type WuxiaViewport
} from '$lib/game/render/camera';
import {
	ENCOUNTERS,
	SECT_TRAINING_YARD_CELL_SIZE,
	SECT_TRAINING_YARD_ORIGIN,
	sectTrainingYardCellCentre,
	sectTrainingYardDimensions,
	type Cell
} from '$lib/game/simulation/battle';
import { getBattleInsets } from '$lib/hud/layout';
import type { Vec2 } from '$lib/game/simulation/types';
import type { Locale } from '$lib/i18n/translate';

/**
 * Helpers shared by the Playwright journey specs (HPA-1320 task 7 review): the minimap position
 * read from the first-day journey, the deployment-board projection shared by squad-practice and
 * the battle-audio journey, and the deployment placement click/expect helpers. Moved, not
 * rewritten — the bodies keep their behaviour, and `deploymentPoint` deliberately keeps the
 * stricter out-of-view throw below (the originals differed; squad-practice passes green).
 * The boot wait, the console/page error check and the frame pacing (moved from
 * battleAudioJourney.ts) are shared by the journeys too (HPA-908).
 */

/**
 * Waits for the village pack and then the character models, so no body swaps in after the caller
 * pauses the clock. `data-characters` may settle as `fallback`; assert `ready` where it matters.
 */
export async function waitAssetsSettled(page: Page): Promise<void> {
	await expect(page.getByTestId('game-shell')).toBeVisible();
	const canvas = page.locator('canvas.wuxia-canvas');
	await expect(canvas).not.toHaveAttribute('data-assets', 'loading', { timeout: 120_000 });
	await expect(canvas).toHaveAttribute('data-assets', 'ready');
	await expect(canvas).not.toHaveAttribute('data-characters', 'loading', { timeout: 120_000 });
}

/**
 * A broken shader only logs in Three.js and the mesh goes missing, so a journey that draws fails
 * on any console or page error. Call before navigating; call the result at the end.
 */
export function watchPageErrors(page: Page): () => void {
	const errors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});
	page.on('pageerror', (error) => errors.push(error.message));
	return () => expect(errors, 'console and page errors').toEqual([]);
}

/**
 * Every text, tooltip and screen-reader name on the page is in the chosen language: no Chinese or
 * Japanese character in English, no Latin word but a key name in the other two. The language
 * picker is left out, because it names each language in its own script.
 */
export async function expectOneLanguage(page: Page, locale: Locale, screen: string): Promise<void> {
	const shown = await page.evaluate(() => {
		const texts: string[] = [document.title.replace('Cassiopeia', '')];
		const skipped = '[data-testid="locale-setting"], kbd, script, style';
		for (const element of document.body.querySelectorAll('*')) {
			if (element.closest(skipped)) continue;
			for (const name of ['title', 'aria-label', 'aria-valuetext', 'alt']) {
				texts.push(element.getAttribute(name) ?? '');
			}
			for (const node of element.childNodes) {
				if (node.nodeType === Node.TEXT_NODE) texts.push(node.textContent ?? '');
			}
		}
		return texts.map((text) => text.trim()).filter(Boolean);
	});
	expect(shown.length, `${screen} shows text`).toBeGreaterThan(5);
	const foreign =
		locale === 'en'
			? /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
			: /(?!\b(?:Enter|Esc|Shift|Space)\b)\b[A-Za-z]{2,}/;
	expect(
		shown.filter((text) => foreign.test(text)),
		`${screen} in ${locale}`
	).toEqual([]);
}

/**
 * Screenshot style for pose captures: name tags, battle plates, the cell tag and prompts sit right
 * over the character being captured. Damage numbers stay.
 */
export const HIDE_WORLD_ANCHORS =
	'[data-testid="world-anchors"], [data-testid="battle-world-anchors"] { visibility: hidden }';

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
	timeout = 30_000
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

/**
 * The active quest target is the quest marker; its live minimap offset (on-map translate or rim
 * pointer plus metre label) inverts through the fixed screen basis to the player's position.
 */
export function readPlayerPosition(page: Page, mapScale: number, marker: Vec2): Promise<Vec2> {
	return page
		.evaluate((scale) => {
			const translate = (element: Element | null) => {
				const transform = element?.getAttribute('transform') ?? '';
				const match = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(transform);
				return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
			};
			const onMap = translate(document.querySelector('[data-testid="map-target"]'));
			if (onMap) return { right: onMap.x / scale, down: onMap.y / scale };
			const rim = translate(document.querySelector('[data-testid="map-rim-target"]'));
			const metresText =
				document.querySelector('[data-testid="map-rim-metres"]')?.textContent ?? '';
			const metres = Number(/([\d.]+)m/.exec(metresText)?.[1]);
			if (!rim || !metres) return null;
			const magnitude = Math.hypot(rim.x, rim.y);
			if (magnitude === 0) return null;
			return { right: (rim.x / magnitude) * metres, down: (rim.y / magnitude) * metres };
		}, mapScale)
		.then((offset) => {
			if (!offset) throw new Error('Missing dash marker minimap offset');
			const delta = screenDirectionToWorld(offset.right, offset.down);
			return { x: marker.x - delta.x, z: marker.z - delta.z };
		});
}

/** The practice-spar deployment geometry; the fixed pose centres the board, no fighter follow. */
const YARD = sectTrainingYardDimensions(ENCOUNTERS.practice_spar.board.terrain);
const BOARD_CENTRE = {
	x: SECT_TRAINING_YARD_ORIGIN.x + (YARD.columns * SECT_TRAINING_YARD_CELL_SIZE) / 2,
	z: SECT_TRAINING_YARD_ORIGIN.z + (YARD.rows * SECT_TRAINING_YARD_CELL_SIZE) / 2
};

/**
 * The deployment board projection (squad-practice reuse): the fixed pose centres the board. The
 * originals differed — squad-practice returned the projection while the battle-audio journey
 * threw when the cell was out of view — and this shared helper keeps the stricter throw, which
 * squad-practice passes green.
 */
export function deploymentPoint(cell: Cell, viewport: WuxiaViewport): WuxiaScreenPoint {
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

export type DeploymentRead = {
	count: number;
	selected: string;
	cursor: string;
	rejected: boolean;
	cards: Record<
		string,
		{ placed: boolean; cell: string; selected: boolean; disabled: boolean; state: string }
	>;
};

export function readDeployment(page: Page): Promise<DeploymentRead> {
	return page.evaluate(() => {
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
}

/** Real pointer placement on a projected board cell; pass `project` for a non-practice board. */
export async function cellClick(
	page: Page,
	advanceFrame: () => Promise<void>,
	cell: Cell,
	project: (cell: Cell, viewport: WuxiaViewport) => WuxiaScreenPoint = deploymentPoint
): Promise<void> {
	const viewport = page.viewportSize();
	if (!viewport) throw new Error('viewport is missing');
	const canvas = await page.locator('canvas.wuxia-canvas').boundingBox();
	if (!canvas) throw new Error('scene canvas is missing');
	const projected = project(cell, viewport);
	expect(projected.inView).toBe(true);
	await page.mouse.click(canvas.x + projected.x, canvas.y + projected.y);
	await advanceFrame();
}

/** The projected cell must land on the scene canvas, proving the board receives real picks. */
export async function expectCellHit(
	page: Page,
	cell: Cell,
	label: string,
	project: (cell: Cell, viewport: WuxiaViewport) => WuxiaScreenPoint = deploymentPoint
): Promise<void> {
	const viewport = page.viewportSize();
	if (!viewport) throw new Error('viewport is missing');
	const canvas = await page.locator('canvas.wuxia-canvas').boundingBox();
	if (!canvas) throw new Error('scene canvas is missing');
	const projected = project(cell, viewport);
	const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null, {
		x: canvas.x + projected.x,
		y: canvas.y + projected.y
	});
	expect(hit, `${label} at ${viewport.width}x${viewport.height}`).toBe('CANVAS');
}

export async function expectPlacement(
	page: Page,
	expected: Record<string, { placed: boolean; cell: string }>,
	count: number
): Promise<DeploymentRead> {
	const deploymentState = await readDeployment(page);
	expect(deploymentState.count).toBe(count);
	for (const [discipleId, card] of Object.entries(expected)) {
		expect(deploymentState.cards[discipleId], discipleId).toMatchObject(card);
	}
	return deploymentState;
}
