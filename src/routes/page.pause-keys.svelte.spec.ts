import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';

// Only the renderer is mocked: the real runtime, input controller and save adapter run so
// Escape, native slider keys and localStorage round trips are exercised end to end.
vi.mock('$lib/game/render/createWuxiaScene', () => ({
	createWuxiaScene: () => ({
		render: () => null,
		dispose: () => {}
	})
}));

const AUDIO_SETTINGS_KEY = 'cassiopeia.audioSettings.v1';
const GAME_SAVE_KEY = 'cassiopeia.gameProgress.v5';

function storedSettings(): unknown {
	const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
	return raw === null ? null : JSON.parse(raw);
}

describe('pause panel keys and persistence', () => {
	it('pauses with Escape, keeps slider arrows native and resumes with Escape again', async () => {
		localStorage.removeItem(AUDIO_SETTINGS_KEY);
		const view = render(Page);
		try {
			const host = page.getByTestId('scene-host').element() as HTMLElement;
			host.focus();
			await userEvent.keyboard('{Escape}');
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();

			await page.getByTestId('audio-mute').click();
			const mute = page.getByTestId('audio-mute').element() as HTMLInputElement;
			expect(mute.checked).toBe(true);
			expect(storedSettings()).toEqual({ muted: true, volume: 0.7 });

			const slider = page.getByTestId('audio-volume').element() as HTMLInputElement;
			expect(slider.value).toBe('70');
			slider.focus();
			await userEvent.keyboard('{ArrowRight}');
			// Arrow keys stay with the focused slider; they never move the village or pause.
			expect(slider.value).toBe('75');
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();
			expect(storedSettings()).toEqual({ muted: true, volume: 0.75 });

			await userEvent.keyboard('{Escape}');
			await expect.poll(() => document.querySelector('[data-testid="pause-panel"]')).toBeNull();

			// Pausing again shows the same settings: route state survived the resume.
			await userEvent.keyboard('{Escape}');
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();
			expect((page.getByTestId('audio-mute').element() as HTMLInputElement).checked).toBe(true);
			expect((page.getByTestId('audio-volume').element() as HTMLInputElement).value).toBe('75');
		} finally {
			localStorage.removeItem(AUDIO_SETTINGS_KEY);
			localStorage.removeItem(GAME_SAVE_KEY);
			await view.unmount();
		}
	});

	it('reloads the saved preferences into the controls on the next mount', async () => {
		localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify({ muted: true, volume: 0.4 }));
		const view = render(Page);
		try {
			const host = page.getByTestId('scene-host').element() as HTMLElement;
			host.focus();
			await userEvent.keyboard('{Escape}');
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();
			expect((page.getByTestId('audio-mute').element() as HTMLInputElement).checked).toBe(true);
			expect((page.getByTestId('audio-volume').element() as HTMLInputElement).value).toBe('40');
		} finally {
			localStorage.removeItem(AUDIO_SETTINGS_KEY);
			localStorage.removeItem(GAME_SAVE_KEY);
			await view.unmount();
		}
	});
});
