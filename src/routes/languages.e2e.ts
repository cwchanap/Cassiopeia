import { expect, test } from '@playwright/test';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import { practiceSquadProgress } from '$lib/test-harness/practiceSquads';
import { LOCALES } from '$lib/i18n/translate';
import { expectOneLanguage, waitAssetsSettled, watchPageErrors } from './journeyHelpers';

test('switches every visible label at once, draws the same icons and keeps the choice after a reload', async ({
	page
}) => {
	test.setTimeout(300_000);
	const expectNoErrors = watchPageErrors(page);
	const items = createStarterItemProgress();
	items.inventory.jade_coin = 7;
	await page.addInitScript(
		(seed) => {
			if (localStorage.getItem('cassiopeia.gameProgress.v6')) return;
			localStorage.setItem('cassiopeia.gameProgress.v6', JSON.stringify(seed));
		},
		{
			items,
			quest: { stepIndex: 1, stepProgress: 0 },
			questLines: createInitialQuestLines(),
			...practiceSquadProgress(2),
			learnedArtIds: [],
			seenArtIds: [],
			cultivation: 30,
			firstWinsClaimed: []
		}
	);
	await page.goto('/');
	await waitAssetsSettled(page);

	const icons = () =>
		page
			.locator('.hud-layer [data-icon]')
			.evaluateAll((all) => all.map((icon) => (icon as SVGElement).dataset.icon));
	const seen: string[][] = [];
	for (const { id } of LOCALES) {
		await page.keyboard.press('Escape');
		await page
			.getByTestId('pause-panel')
			.locator('label', { has: page.getByTestId(`locale-${id}`) })
			.click();
		await expectOneLanguage(page, id, 'pause menu');
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('pause-panel')).toHaveCount(0);
		await expectOneLanguage(page, id, 'village HUD');
		const drawn = [...(await icons()), '|'];

		await page.keyboard.press('i');
		await expect(page.getByTestId('bag-currency')).toBeVisible();
		await expectOneLanguage(page, id, 'bag');
		drawn.push(...(await icons()), '|');
		await page.keyboard.press('i');
		await expect(page.getByTestId('bag-panel')).toHaveCount(0);

		await page.keyboard.press('u');
		await expect(page.getByTestId('arts-preview')).toBeVisible();
		await expectOneLanguage(page, id, 'arts');
		drawn.push(...(await icons()), '|');
		await page.getByTestId('arts-tab-meridians').click();
		await expect(page.getByTestId('meridian-chart')).toBeVisible();
		await expectOneLanguage(page, id, 'meridians');
		drawn.push(...(await icons()));
		await page.keyboard.press('u');
		await expect(page.getByTestId('arts-scroll')).toHaveCount(0);
		seen.push(drawn as string[]);
	}
	expect(seen[1]).toEqual(seen[0]);
	expect(seen[2]).toEqual(seen[0]);

	const last = LOCALES[LOCALES.length - 1].id;
	await page.reload();
	await expect(page.getByTestId('objective-chip')).toBeVisible();
	await expectOneLanguage(page, last, 'village HUD after a reload');
	expectNoErrors();
});
