import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { openDeployment, seedProgress, walkToLu } from './battleAudioJourney';
import { sparProgress } from './battleAudioProbe';
import {
	paceFrames,
	pollFrames,
	waitAssetsSettled,
	watchPageErrors,
	type FramePacer
} from './journeyHelpers';

test.use({ viewport: { width: 1280, height: 720 } });

function readSave(page: Page) {
	return page.evaluate(() =>
		JSON.parse(localStorage.getItem('cassiopeia.gameProgress.v5') ?? 'null')
	);
}

async function attachHudShot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	const shotPath = testInfo.outputPath(`${name}.png`);
	await page.screenshot({ path: shotPath });
	await testInfo.attach(name, { path: shotPath, contentType: 'image/png' });
}

/** Opens the first spar from Lu's dialogue. */
async function openFirstSpar(page: Page, pacer: FramePacer): Promise<void> {
	await walkToLu(page, pacer);
	for (let line = 0; line < 3; line += 1) {
		await page.keyboard.press('e');
		await pacer.advanceFrame(page);
	}
	await expect(page.getByTestId('battle-hud')).toBeVisible();
}

/** Plays the recorded five-turn victory line. */
async function winFirstSpar(page: Page, pacer: FramePacer): Promise<void> {
	const hud = page.getByTestId('battle-hud');
	const result = page.getByTestId('battle-result');
	await openFirstSpar(page, pacer);
	await expect(page.getByTestId('battle-active-health')).toHaveText('110/110');

	for (const key of ['m', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter']) {
		await page.keyboard.press(key);
	}
	await pollFrames(page, pacer, () => hud.getAttribute('data-hero-cell')).toBe('4,3');
	const turns = [
		{ move: 'l', facing: null },
		{ move: 'l', facing: 'ArrowUp' },
		{ move: 'k', facing: 'ArrowRight' },
		{ move: 'j', facing: 'ArrowUp' },
		{ move: 'k', facing: null }
	];
	for (const [index, { move, facing }] of turns.entries()) {
		await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('select');
		await page.keyboard.press(move);
		await pollFrames(page, pacer, () => hud.getAttribute('data-selection-mode')).toBe('aim');
		await page.keyboard.press('Enter');
		if (index === turns.length - 1) break;
		await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('facing');
		if (facing) await page.keyboard.press(facing);
		await page.keyboard.press('Enter');
		await pollFrames(page, pacer, () => page.getByTestId('battle-round').textContent()).toBe(
			`Round ${index + 2}`
		);
	}
	await pollFrames(page, pacer, () => result.count()).toBe(1);
	await expect(result).toHaveAttribute('data-outcome', 'victory');
}

test('earns cultivation, opens a point, keeps it through a reload and fights with it', async ({
	page
}, testInfo) => {
	test.setTimeout(300_000);
	const expectNoPageErrors = watchPageErrors(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	await seedProgress(page, sparProgress());
	await page.goto('/');
	await waitAssetsSettled(page);

	let pacer = await paceFrames(page);
	await winFirstSpar(page, pacer);
	await expect(page.getByTestId('battle-result-cultivation')).toContainText('Cultivation +20');
	await attachHudShot(page, testInfo, 'cultivation-result');
	await page.getByTestId('battle-return').click();
	await pollFrames(page, pacer, () => page.getByTestId('battle-result').count()).toBe(0);

	// The first Governing point costs 10 of the 20 and raises the Initiate's health by 10.
	const openMeridians = async () => {
		await page.getByTestId('arts-toggle').click();
		await pollFrames(page, pacer, () => page.getByTestId('arts-scroll').count()).toBe(1);
		await page.getByTestId('arts-tab-meridians').click();
	};
	const amount = page.getByTestId('arts-cultivation');
	const health = page.getByTestId('meridian-stat-maxHealth');
	const open = page.getByTestId('meridian-open');
	await openMeridians();
	await expect(amount).toHaveText('20');
	// The third point is locked until the two before it are open.
	await page.getByTestId('meridian-point-governing-2').click();
	await expect(open).toBeDisabled();
	await page.getByTestId('meridian-point-governing-0').click();
	await expect(health).toHaveText('Health 110 → 120');
	await attachHudShot(page, testInfo, 'cultivation-before-opening');
	await open.click();
	await pollFrames(page, pacer, () => amount.textContent()).toBe('10');
	// The scroll moves on to the second point, which costs 20 with only 10 left.
	await expect(health).toHaveText('Health 120 → 130');
	await expect(open).toHaveText('Needs 20 cultivation');
	await expect(open).toBeDisabled();
	await attachHudShot(page, testInfo, 'cultivation-point-open');
	expect(await readSave(page)).toMatchObject({ cultivation: 10 });

	await pacer.resumeClock();
	await page.reload();
	await waitAssetsSettled(page);
	pacer = await paceFrames(page);
	await openMeridians();
	await expect(amount).toHaveText('10');
	await expect(page.getByTestId('meridian-point-governing-0')).toHaveAttribute(
		'data-status',
		'open'
	);
	await page.keyboard.press('Escape');
	await pollFrames(page, pacer, () => page.getByTestId('arts-scroll').count()).toBe(0);

	// The next battle fields the higher health.
	await openDeployment(page, pacer);
	await page.getByTestId('deployment-begin').click();
	await pollFrames(page, pacer, () => page.getByTestId('battle-hud').count()).toBe(1);
	await pollFrames(page, pacer, () =>
		page.getByTestId('battle-hud').getAttribute('data-active')
	).toBe('hero');
	await expect(page.getByTestId('battle-active-health')).toContainText('/120');
	await attachHudShot(page, testInfo, 'cultivation-next-battle');
	expectNoPageErrors();
});

test('raises an art to Master, keeps it through a reload and strikes one cell further', async ({
	page
}, testInfo) => {
	test.setTimeout(300_000);
	const expectNoPageErrors = watchPageErrors(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.clock.install();
	await seedProgress(page, { ...sparProgress(), cultivation: 150 });
	await page.goto('/');
	await waitAssetsSettled(page);
	let pacer = await paceFrames(page);

	const amount = page.getByTestId('arts-cultivation');
	const swordForm = page.getByTestId('arts-library-sect_sword_form');
	const preview = page.getByTestId('arts-preview');
	const raise = page.getByTestId('arts-raise');
	const openArts = async () => {
		await page.getByTestId('arts-toggle').click();
		await pollFrames(page, pacer, () => page.getByTestId('arts-scroll').count()).toBe(1);
	};
	await openArts();
	await expect(swordForm).toContainText('Novice');
	await swordForm.click();
	await expect(raise).toHaveAccessibleName('Raise to Adept for 40');
	await raise.click();
	await pollFrames(page, pacer, () => amount.textContent()).toBe('110');
	await expect(swordForm).toContainText('Adept');
	await expect(preview).toContainText('17 base damage +10%');
	await expect(preview.locator('[data-mark="added"]')).toHaveCount(1);
	await expect(raise).toHaveAccessibleName('Raise to Master for 100');
	await attachHudShot(page, testInfo, 'mastery-adept');
	await raise.click();
	await pollFrames(page, pacer, () => amount.textContent()).toBe('10');
	await expect(raise).toHaveCount(0);
	await expect(preview.locator('[data-mark="added"]')).toHaveCount(0);
	await attachHudShot(page, testInfo, 'mastery-master');
	expect(await readSave(page)).toMatchObject({
		cultivation: 10,
		artMastery: { sect_sword_form: 2 }
	});

	await pacer.resumeClock();
	await page.reload();
	await waitAssetsSettled(page);
	pacer = await paceFrames(page);
	await openArts();
	await expect(swordForm).toContainText('Master');
	await expect(amount).toHaveText('10');
	await page.keyboard.press('Escape');
	await pollFrames(page, pacer, () => page.getByTestId('arts-scroll').count()).toBe(0);

	// One step in, Lu stands three cells away: only the Master Piercing Thrust reaches that far.
	await openFirstSpar(page, pacer);
	const hud = page.getByTestId('battle-hud');
	for (const key of ['m', 'ArrowRight', 'Enter']) {
		await page.keyboard.press(key);
	}
	await pollFrames(page, pacer, () => hud.getAttribute('data-hero-cell')).toBe('2,3');
	await pollFrames(page, pacer, () => hud.getAttribute('data-phase')).toBe('select');
	await page.keyboard.press('k');
	await pollFrames(page, pacer, () => hud.getAttribute('data-selection-mode')).toBe('aim');
	const hit = page.getByTestId('battle-forecast-hit');
	await pollFrames(page, pacer, () => hit.count()).toBe(1);
	await expect(hit).toContainText('Senior Brother Lu');
	await expect(hit).toContainText('Mastery +10%');
	await attachHudShot(page, testInfo, 'mastery-forecast');
	expectNoPageErrors();
});
