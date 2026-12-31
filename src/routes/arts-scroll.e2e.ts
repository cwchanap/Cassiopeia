import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { FULL_ROSTER, cloneRoster } from '$lib/game/simulation/battle';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import { QUEST_STEPS } from '$lib/game/simulation/villageContent';
import { holdKeys } from '$lib/test-harness/heldKeys';
import { cellClick, waitAssetsSettled } from './journeyHelpers';

// A DOM-only village flow, but every frame still renders software WebGL; keep the budget generous.
const TEST_TIMEOUT = 600_000;
const VIEWPORT = { width: 1180, height: 720 };
const REFERENCE_SIZES = [
	{ width: 1600, height: 900 },
	{ width: 1180, height: 720 }
];
const SEED_GUARD_KEY = 'arts-scroll-seeded';

// The actual post-victory progress from the practice journey: one first-win manual sits in the
// bag, practice_spar is claimed, Stone Palm is neither learned nor seen, and the saved roster is
// legal and catalog-known, with Lan's internal art as the practice test saved it.
function postPracticeProgress() {
	const items = createStarterItemProgress();
	items.inventory.manual_stone_palm = 1;
	const roster = cloneRoster(FULL_ROSTER).map((entry) =>
		entry.discipleId === 'lan' ? { ...entry, internalArtId: 'iron_body' as const } : entry
	);
	return {
		items,
		quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
		// The full roster unlocks the bandits line, so its errand is seeded complete.
		questLines: {
			...createInitialQuestLines(),
			bandits_at_the_gate: { stepIndex: 1, stepProgress: 0 }
		},
		roster,
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		cultivation: 25,
		artMastery: {},
		firstWinsClaimed: ['practice_spar']
	};
}

async function attachHudShot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	const shotPath = testInfo.outputPath(`${name}.png`);
	await page.screenshot({ path: shotPath });
	await testInfo.attach(name, { path: shotPath, contentType: 'image/png' });
}

function readProgress(page: Page) {
	return page.evaluate(() =>
		JSON.parse(localStorage.getItem('cassiopeia.gameProgress.v6') ?? 'null')
	);
}

test.use({ viewport: VIEWPORT });

test('reads the practice manual, equips Stone Palm on Lan alone, and persists it across a reload', async ({
	page
}, testInfo) => {
	test.setTimeout(TEST_TIMEOUT);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	const progress = postPracticeProgress();
	await page.addInitScript(
		(seed) => {
			// One-shot across reloads: a reappearing fixture must never repair the save the game
			// itself wrote, so a lost learn/inspect/equip still fails the post-reload assertions.
			if (sessionStorage.getItem(seed.guard) === '1') return;
			sessionStorage.setItem(seed.guard, '1');
			localStorage.setItem('cassiopeia.gameProgress.v6', JSON.stringify(seed.progress));
		},
		{ guard: SEED_GUARD_KEY, progress }
	);
	await page.goto('/');

	const bag = page.getByTestId('bag-panel');
	const arts = page.getByTestId('arts-overlay');
	const preview = page.getByTestId('arts-preview');
	const externalCard = page.getByTestId('arts-external-card');
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expect(page.getByTestId('objective-chip')).toContainText('free roam');
	await waitAssetsSettled(page);

	// Pace real RAF/render frames from here on; every documented wait advances one game frame.
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000);
	const advanceFrame = () => page.clock.fastForward(50);

	// The minimap polygons are a pure projection of the player position; comparing them before
	// and after each overlay session proves no held movement leaked through or past the modal.
	const mapSignature = () =>
		page.evaluate(() =>
			Array.from(document.querySelectorAll('[data-testid="mini-map"] .map-region'))
				.map((region) => region.getAttribute('points'))
				.join('|')
		);
	const atRest = await mapSignature();
	expect(atRest.length).toBeGreaterThan(0);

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
		await advanceFrame();
	};

	// Bag: the earned manual is still readable, and reading consumes its only copy.
	await page.getByTestId('bag-toggle').click();
	await advanceFrame();
	await expect(bag).toBeVisible();
	await expect(page.getByTestId('bag-close')).toBeFocused();
	const manualRow = page.getByTestId('bag-manual-manual_stone_palm');
	await expect(manualRow).toContainText('Manual: Stone Palm');
	await expect(manualRow.locator('small')).toHaveText('x1');
	await expect(page.getByTestId('bag-read-manual_stone_palm')).toBeEnabled();
	await page.getByTestId('bag-read-manual_stone_palm').click();
	await advanceFrame();
	await expect(page.getByTestId('item-feedback')).toHaveText('Learned Stone Palm');
	await expect(manualRow).toHaveCount(0);
	await page.getByTestId('bag-close').click();
	await advanceFrame();
	await expect(bag).toHaveCount(0);

	// Arts by U: focus enters the scroll, and Escape closes it without pausing the village.
	await page.getByTestId('scene-host').focus();
	await page.keyboard.press('u');
	await advanceFrame();
	await expect(arts).toBeVisible();
	await expect(page.getByTestId('arts-tab-arts')).toBeFocused();
	await page.keyboard.press('Escape');
	await advanceFrame();
	await expect(arts).toHaveCount(0);
	await expect(page.getByTestId('pause-panel')).toHaveCount(0);
	await expect(page.getByTestId('scene-host')).toBeFocused();
	expect(await mapSignature()).toBe(atRest);

	// The passive Qinggong medallion is visual only: a click at its pixels reaches the scene.
	await page.getByTestId('arts-toggle').focus();
	const qinggongBox = await page.locator('.technique:not(.arts-button)').boundingBox();
	expect(qinggongBox).not.toBeNull();
	await page.mouse.click(
		qinggongBox!.x + qinggongBox!.width / 2,
		qinggongBox!.y + qinggongBox!.height / 2
	);
	await expect(page.getByTestId('scene-host')).toBeFocused();

	// Arts by button: the HUD opener works too and owns focus on close.
	await page.getByTestId('arts-toggle').click();
	await advanceFrame();
	await expect(arts).toBeVisible();
	await expect(page.getByTestId('arts-tab-arts')).toBeFocused();
	await expect(page.getByTestId('mini-map')).toHaveCount(0);

	// New flags the learned-but-uninspected Stone Palm; the equipped art is shown until selection.
	const stoneRow = page.getByTestId('arts-library-stone_palm');
	await expect(stoneRow).toBeVisible();
	await expect(stoneRow).toContainText('Stone Palm');
	await expect(page.getByTestId('arts-new-stone_palm')).toHaveText('New');
	await expect(preview).toHaveAttribute('data-art-id', 'sect_sword_form');
	await expect(externalCard).toHaveAttribute('data-art-id', 'sect_sword_form');
	await expect(externalCard).toContainText('Sect Sword Form');

	// Capture the uninspected scroll at both reference sizes before any selection.
	for (const size of REFERENCE_SIZES) {
		await page.setViewportSize(size);
		await settleCanvas(size);
		await page.evaluate(() => document.fonts.ready);
		await advanceFrame();
		await attachHudShot(page, testInfo, `arts-scroll-unselected-${size.width}x${size.height}`);
	}
	await page.setViewportSize(VIEWPORT);
	await settleCanvas(VIEWPORT);
	await page.evaluate(() => document.fonts.ready);

	// Selecting the library row inspects it (New clears) and previews it without equipping:
	// the current sword art stays in its slot.
	await stoneRow.click();
	await advanceFrame();
	await expect(page.getByTestId('arts-new-stone_palm')).toHaveCount(0);
	await expect(preview).toHaveAttribute('data-art-id', 'stone_palm');
	await expect(preview).toContainText('Stone Palm');
	await expect(stoneRow).toContainText('Palm, for Sister Lan');
	await expect(externalCard).toHaveAttribute('data-art-id', 'sect_sword_form');
	// The hero carries a sword: a palm art can be read here but never equipped.
	await expect(preview).toContainText('Only Sister Lan can use this art.');
	await expect(page.getByTestId('arts-equip')).toHaveCount(0);

	// Lan's own sheet offers the same art, which is no longer New.
	await page.getByTestId('arts-disciple-lan').click();
	await advanceFrame();
	await expect(page.getByTestId('arts-weapon')).toHaveText('Weapon: Palm');
	await expect(externalCard).toHaveAttribute('data-art-id', 'cotton_palm');
	await expect(stoneRow).toContainText('Select');
	await stoneRow.click();
	await advanceFrame();
	await expect(page.getByTestId('arts-equip')).toHaveAccessibleName('Equip Stone Palm');
	await expect(externalCard).toHaveAttribute('data-art-id', 'cotton_palm');

	// The ordinary selection itself reveals the preview and its Equip fully inside the
	// visible sheet — partial intersection is not enough.
	const expectInsideSheet = async (testId: string) => {
		const sheetBox = await page.getByTestId('arts-sheet').boundingBox();
		const box = await page.getByTestId(testId).boundingBox();
		expect(sheetBox, `${testId} sheet box`).not.toBeNull();
		expect(box, `${testId} box`).not.toBeNull();
		expect(box!.x, `${testId} left`).toBeGreaterThanOrEqual(sheetBox!.x - 1);
		expect(box!.y, `${testId} top`).toBeGreaterThanOrEqual(sheetBox!.y - 1);
		expect(box!.x + box!.width, `${testId} right`).toBeLessThanOrEqual(
			sheetBox!.x + sheetBox!.width + 1
		);
		expect(box!.y + box!.height, `${testId} bottom`).toBeLessThanOrEqual(
			sheetBox!.y + sheetBox!.height + 1
		);
	};
	await expectInsideSheet('arts-preview');
	await expectInsideSheet('arts-equip');

	// Capture the scroll with its candidate preview at both reference sizes without
	// repositioning it; the reveal above is the behaviour under test.
	for (const size of REFERENCE_SIZES) {
		await page.setViewportSize(size);
		await settleCanvas(size);
		await page.evaluate(() => document.fonts.ready);
		await advanceFrame();
		await expectInsideSheet('arts-preview');
		await expectInsideSheet('arts-equip');
		await attachHudShot(page, testInfo, `arts-scroll-${size.width}x${size.height}`);
	}
	await page.setViewportSize(VIEWPORT);
	await settleCanvas(VIEWPORT);
	await page.evaluate(() => document.fonts.ready);
	await advanceFrame();
	await expect(preview).toHaveAttribute('data-art-id', 'stone_palm');
	await expectInsideSheet('arts-preview');
	await expectInsideSheet('arts-equip');
	await expect(externalCard).toHaveAttribute('data-art-id', 'cotton_palm');

	// Behind the scroll: held movement stays out, and the bag shortcut is refused rather than
	// opening a second overlay.
	await page.keyboard.down('d');
	await advanceFrame();
	await page.keyboard.up('d');
	await page.keyboard.press('i');
	await advanceFrame();
	await expect(page.getByTestId('bag-overlay')).toHaveCount(0);
	await expect(page.getByTestId('item-feedback')).toHaveText(
		'Cannot open the bag while the arts scroll is open'
	);
	await expect(arts).toBeVisible();

	// Raise it twice: the track, the tile and the damage bonus follow each level.
	const levels = preview.locator('.level');
	const raise = page.getByTestId('arts-raise');
	await expect(levels).toHaveCount(10);
	await expect(stoneRow).toContainText('Level 1 Novice');
	for (const { level, cost, bonus } of [
		{ level: 2, cost: 10, bonus: '+5%' },
		{ level: 3, cost: 15, bonus: '+10%' }
	]) {
		await expect(raise).toHaveAccessibleName(`Raise to level ${level} for ${cost}`);
		await raise.click();
		await advanceFrame();
		await expect(preview.locator('.level[data-status="reached"]')).toHaveCount(level);
		await expect(levels.nth(level)).toHaveAttribute('data-status', 'next');
		await expect(stoneRow).toContainText(`Level ${level} Novice`);
		await expect(preview.locator('[data-stat="baseDamage"]').first()).toContainText(bonus);
	}
	await expect(page.getByTestId('arts-cultivation')).toHaveText('0');
	await expect(raise).toHaveAccessibleName('Level 4 needs 20, the sect has 0');
	await attachHudShot(page, testInfo, 'arts-scroll-raised');

	// Equip the previewed art: the external slot changes only now.
	await page.getByTestId('arts-equip').click();
	await advanceFrame();
	await expect(externalCard).toHaveAttribute('data-art-id', 'stone_palm');
	await expect(externalCard).toContainText('Stone Palm');
	await expect(stoneRow).toContainText('Equipped');

	await page.keyboard.press('Escape');
	await advanceFrame();
	await expect(arts).toHaveCount(0);
	await expect(page.getByTestId('pause-panel')).toHaveCount(0);
	await expect(page.getByTestId('arts-toggle')).toBeFocused();
	expect(await mapSignature()).toBe(atRest);

	// The game itself persisted the read, inspection, equip and claim before the reload.
	const earned = await readProgress(page);
	expect(earned?.items.inventory.manual_stone_palm).toBeUndefined();
	expect(earned?.items.inventory.lesser_healing_pill).toBe(3);
	expect(earned?.items.inventory.lesser_qi_pill).toBe(2);
	expect(earned?.learnedArtIds).toEqual(['stone_palm']);
	expect(earned?.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing', 'stone_palm']);
	expect(earned?.firstWinsClaimed).toEqual(['practice_spar']);
	expect(earned?.artMastery).toEqual({ stone_palm: 3 });
	expect(earned?.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	expect(earned?.roster).toEqual(
		progress.roster.map((entry) =>
			entry.discipleId === 'lan' ? { ...entry, externalArtId: 'stone_palm' } : entry
		)
	);

	await page.clock.resume();
	await page.reload();
	await expect(page.getByTestId('game-shell')).toBeVisible();
	await expect(page.getByTestId('objective-chip')).toContainText('free roam');
	await waitAssetsSettled(page);

	// The one-shot fixture did not reapply: the reloaded save still carries the game's own
	// learning and consumed manual rather than the seed's empty learned list and one copy.
	const reloaded = await readProgress(page);
	expect(reloaded?.items.inventory.manual_stone_palm).toBeUndefined();
	expect(reloaded?.learnedArtIds).toEqual(['stone_palm']);

	// The reloaded library is derived from the learned arts and the saved loadout; Stone Palm
	// stays inspected and equipped on Lan.
	await page.getByTestId('arts-toggle').click();
	await expect(arts).toBeVisible({ timeout: 30_000 });
	await expect(page.getByTestId('arts-library-stone_palm')).toBeVisible();
	await expect(page.getByTestId('arts-new-stone_palm')).toHaveCount(0);
	await page.getByTestId('arts-disciple-lan').click();
	await expect(page.getByTestId('arts-external-card')).toHaveAttribute('data-art-id', 'stone_palm');
	await expect(page.getByTestId('arts-library-stone_palm')).toContainText('Equipped');
	await expect(page.getByTestId('arts-library-stone_palm')).toContainText('Level 3 Novice');

	// A real progress change after reload rewrites the save from the loaded state. Inspecting a
	// still-unseen known art triggers that write, so a claim lost in memory would persist empty.
	await expect(page.getByTestId('arts-new-monk_staff')).toHaveText('New');
	await page.getByTestId('arts-library-monk_staff').click();
	await expect(page.getByTestId('arts-new-monk_staff')).toHaveCount(0, { timeout: 30_000 });
	const savedAfterReload = () =>
		page.evaluate(() => {
			const saved = JSON.parse(localStorage.getItem('cassiopeia.gameProgress.v6') ?? 'null');
			const sorted = (ids: string[] | undefined) => [...(ids ?? [])].sort();
			return {
				claimed: sorted(saved?.firstWinsClaimed),
				seen: sorted(saved?.seenArtIds)
			};
		});
	await expect.poll(savedAfterReload, { timeout: 60_000 }).toEqual({
		claimed: ['practice_spar'],
		seen: ['monk_staff', 'sect_breathing', 'sect_sword_form', 'stone_palm']
	});
	const rewritten = await readProgress(page);
	expect(rewritten?.learnedArtIds).toEqual(['stone_palm']);
	expect(rewritten?.firstWinsClaimed).toEqual(['practice_spar']);
	expect(rewritten?.items.inventory.manual_stone_palm).toBeUndefined();
	// The rewrite keeps the seeded quest lines verbatim, bandits completion included.
	expect(rewritten?.questLines).toEqual(progress.questLines);
	expect(rewritten?.roster).toEqual(
		progress.roster.map((entry) =>
			entry.discipleId === 'lan' ? { ...entry, externalArtId: 'stone_palm' } : entry
		)
	);
	await page.keyboard.press('Escape');
	await expect(arts).toHaveCount(0, { timeout: 30_000 });
	await expect(page.getByTestId('pause-panel')).toHaveCount(0);

	// The read manual is gone from the reloaded bag, and the untouched pills stay untouched.
	await page.getByTestId('bag-toggle').click();
	await expect(bag).toBeVisible({ timeout: 30_000 });
	await expect(page.getByTestId('bag-manual-manual_stone_palm')).toHaveCount(0);
	await expect(page.getByTestId('bag-item-lesser_healing_pill')).toContainText('x3');
	await expect(page.getByTestId('bag-item-lesser_qi_pill')).toContainText('x2');
	await page.getByTestId('bag-close').click();
	await expect(bag).toHaveCount(0, { timeout: 30_000 });
	await expect(page.getByTestId('deployment-hud')).toHaveCount(0);

	// The reloaded free roam still reaches Lu. Start practice through the real village dialogue.
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000);
	const battleHud = page.getByTestId('battle-hud');
	const deployment = page.getByTestId('deployment-hud');
	const prompt = page.getByTestId('game-prompt');
	await expect(page.locator('.hud-layer')).toHaveAttribute('data-mode', 'explore');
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
	await expect(deployment).toBeVisible();
	// The saved loadout reaches the deployment card: Lan now fields Stone Palm.
	await expect(page.getByTestId('deployment-card-lan')).toContainText('Stone Palm');
	await expect(page.getByTestId('deployment-card-lan')).not.toContainText('Cotton Palm');
	await page.getByTestId('deployment-select-lan').click();
	await advanceFrame();
	await cellClick(page, advanceFrame, { x: 2, z: 3 });
	await expect(page.getByTestId('deployment-count')).toContainText('2 / 5');

	// The hero guards first; on Lan's turn the bar carries all three Stone Palm moves and costs.
	await page.getByTestId('deployment-begin').click();
	await advanceFrame();
	await advanceFrame();
	await expect(battleHud).toBeVisible();
	await expect(deployment).toHaveCount(0);
	await page.getByTestId('scene-host').focus();
	await expect(battleHud).toHaveAttribute('data-active', 'hero');
	await page.keyboard.press('g');
	await advanceFrame();
	await page.keyboard.press('Enter');
	await expect
		.poll(
			async () => {
				await advanceFrame();
				return battleHud.getAttribute('data-active');
			},
			{ timeout: 60_000, intervals: [0] }
		)
		.toBe('lan');
	await expect(page.getByTestId('battle-controls')).toContainText('Stone Palm');
	const basicMove = page.getByTestId('battle-move-basic');
	const techniqueMove = page.getByTestId('battle-move-technique');
	const finisherMove = page.getByTestId('battle-move-finisher');
	await expect(basicMove).toContainText('Palm Strike');
	await expect(basicMove).toContainText('0 qi');
	await expect(techniqueMove).toContainText('Iron Palm');
	await expect(techniqueMove).toContainText('12 qi');
	await expect(finisherMove).toContainText('Stone Breaker');
	await expect(finisherMove).toContainText('35 qi');

	// Step next to the middle palm; the free Palm Strike is the strike we will land.
	const enemyHealth = () =>
		page
			.getByTestId('battle-plate-card-practice_palm_2')
			.locator('meter')
			.evaluate((meter) => (meter as HTMLMeterElement).value);
	const healthBefore = await enemyHealth();
	await page.keyboard.press('m');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await expect
		.poll(
			async () => {
				await advanceFrame();
				return battleHud.getAttribute('data-active-cell');
			},
			{ timeout: 60_000, intervals: [0] }
		)
		.toBe('4,3');

	// K still only selects the technique now that the target is adjacent; Arts never opens.
	await page.keyboard.press('k');
	await advanceFrame();
	await expect(techniqueMove).toHaveAttribute('data-selected', 'true');
	await expect(arts).toHaveCount(0);
	await page.keyboard.press('Escape');
	await advanceFrame();
	await expect(battleHud).toHaveAttribute('data-paused', 'false');
	await expect(page.getByTestId('pause-panel')).toHaveCount(0);
	await expect(techniqueMove).toHaveAttribute('data-selected', 'false');

	await page.keyboard.press('j');
	await page.keyboard.press('Enter');
	await advanceFrame();
	await expect
		.poll(
			async () => {
				await advanceFrame();
				return battleHud.getAttribute('data-step');
			},
			{ timeout: 60_000, intervals: [0] }
		)
		.toBe('face');
	expect(await enemyHealth()).toBeLessThan(healthBefore);
	await expect(page.getByTestId('battle-prompt')).toContainText('Enter ends turn');
	await expect(page.getByTestId('battle-round')).toHaveText('Round 1');
	await expect(page.getByTestId('battle-result')).toHaveCount(0);
	await expect(arts).toHaveCount(0);
});
