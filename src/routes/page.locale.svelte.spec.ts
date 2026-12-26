import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { GameRuntime } from '$lib/game/runtime/createGameRuntime';
import { LOCALE_KEY } from '$lib/game/runtime/save';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { HudSnapshot } from '$lib/game/simulation/types';
import Page from './+page.svelte';

const holder = vi.hoisted(() => ({
	publish: null as ((snapshot: HudSnapshot) => void) | null,
	createCount: 0
}));

vi.mock('$lib/game/runtime/createGameRuntime', () => ({
	createGameRuntime: (options: { onHudUpdate: (snapshot: HudSnapshot) => void }) => {
		holder.publish = options.onHudUpdate;
		holder.createCount += 1;
		return { start: () => {}, dispose: () => {} } as unknown as GameRuntime;
	}
}));

function renderPaused(): void {
	render(Page);
	holder.publish?.({
		...toHudSnapshot(createInitialGameState()),
		mode: 'dialogue',
		dialogue: {
			villagerId: 'elder_shen',
			speaker: 'Elder Shen',
			line: 'The mountain rewards those who keep climbing.',
			lineIndex: 0,
			lineCount: 1
		},
		isPaused: true
	});
}

describe('language setting', () => {
	beforeEach(() => {
		localStorage.removeItem(LOCALE_KEY);
		holder.createCount = 0;
	});
	afterEach(() => localStorage.removeItem(LOCALE_KEY));

	it('switches the whole screen at once, remembers the choice and keeps the game running', async () => {
		renderPaused();
		const pause = page.getByTestId('pause-panel');
		await expect.element(pause.getByText('Volume')).toBeVisible();

		await pause.getByText('繁體中文').click();
		await expect.element(pause.getByText('音量')).toBeVisible();
		expect(document.documentElement.lang).toBe('zh-Hant');
		expect(document.title).toBe('Cassiopeia - 山門新弟子');
		expect(localStorage.getItem(LOCALE_KEY)).toBe('zh');

		await pause.getByText('日本語').click();
		await expect.element(pause.getByText('言語', { exact: true })).toBeVisible();
		expect(document.documentElement.lang).toBe('ja');
		expect(localStorage.getItem(LOCALE_KEY)).toBe('ja');
		expect(holder.createCount).toBe(1);
	});

	it('starts in the saved language', async () => {
		localStorage.setItem(LOCALE_KEY, 'ja');
		renderPaused();
		await expect.element(page.getByTestId('locale-ja')).toBeChecked();
		await expect.element(page.getByTestId('pause-panel')).toHaveTextContent('一時停止');
	});
});
