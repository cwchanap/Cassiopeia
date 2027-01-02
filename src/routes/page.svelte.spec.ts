import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createInitialGameState } from '$lib/game/simulation/state';
import { grantItem } from '$lib/game/simulation/items';
import { GAME_SAVE_KEY, progressOf } from '$lib/game/runtime/save';
import Page from './+page.svelte';

describe('Wuxia MVP route', () => {
	it('renders the game shell and HUD regions', async () => {
		render(Page);

		await expect.element(page.getByTestId('game-shell')).toBeInTheDocument();
		await expect.element(page.getByTestId('objective-chip')).toBeInTheDocument();
		await expect.element(page.getByTestId('status-cluster')).toBeInTheDocument();
	});

	it('derives the initial objective from the first HUD snapshot', async () => {
		render(Page);

		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent('Pay Respects');
		await expect
			.element(page.getByTestId('objective-chip'))
			.toHaveTextContent('Pay respects to Elder Shen in the courtyard');
	});

	it('shows the exploration minimap and no game-prompt without an interact target', async () => {
		render(Page);

		await expect.element(page.getByTestId('mini-map')).toBeInTheDocument();
		expect(page.getByTestId('game-prompt').all()).toHaveLength(0);
	});

	it('keeps the dialogue scroll, rival meter and damage numbers out of plain explore', async () => {
		render(Page);

		expect(page.getByTestId('dialogue-scroll').all()).toHaveLength(0);
		expect(page.getByRole('meter', { name: 'Rival health' }).all()).toHaveLength(0);
		expect(page.getByTestId('damage-number').all()).toHaveLength(0);
	});

	it('shows no arrival banner while the spawn region is unnamed', async () => {
		render(Page);

		await expect.element(page.getByTestId('objective-chip')).toBeInTheDocument();
		expect(page.getByTestId('place-banner').all()).toHaveLength(0);
	});

	it(
		'lists carried coin under a Coin section drawn through the item art map',
		{ timeout: 60_000 },
		async () => {
			const state = createInitialGameState();
			grantItem(state.items, 'jade_coin', 7);
			localStorage.setItem(GAME_SAVE_KEY, JSON.stringify(progressOf(state)));
			const view = render(Page);
			try {
				await expect.element(page.getByTestId('game-shell')).toBeInTheDocument();
				await page.getByTestId('bag-toggle').click();
				await expect.element(page.getByTestId('bag-panel')).toBeVisible();
				const coin = page.getByTestId('bag-currency');
				await expect.element(coin).toHaveTextContent('Jade Coin');
				await expect.element(coin).toHaveTextContent('x7');
				const medallion = document.querySelector<HTMLElement>(
					'[data-testid="bag-currency"] .item-medallion'
				);
				expect(medallion?.querySelector('[data-icon="coin"]')).not.toBeNull();
			} finally {
				await view.unmount();
				localStorage.removeItem(GAME_SAVE_KEY);
			}
		}
	);
});
