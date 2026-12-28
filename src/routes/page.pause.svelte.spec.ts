import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { HudSnapshot } from '$lib/game/simulation/types';
import type { GameRuntime } from '$lib/game/runtime/createGameRuntime';
import type { AudioSettings } from '$lib/game/runtime/save';
import Page from './+page.svelte';

const holder = vi.hoisted(() => ({
	publish: null as ((snapshot: HudSnapshot) => void) | null,
	runtimeOptions: null as { audioSettings?: AudioSettings } | null,
	createCount: 0,
	disposeCount: 0,
	setCalls: [] as AudioSettings[]
}));

const saveHolder = vi.hoisted(() => ({
	loaded: { muted: false, volume: 0.7 } as AudioSettings,
	saved: [] as AudioSettings[]
}));

vi.mock('$lib/game/runtime/save', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/runtime/save')>();
	return {
		...actual,
		loadAudioSettings: (): AudioSettings => ({ ...saveHolder.loaded }),
		saveAudioSettings: (settings: AudioSettings): boolean => {
			saveHolder.saved.push({ ...settings });
			return true;
		}
	};
});

vi.mock('$lib/game/runtime/createGameRuntime', () => ({
	createGameRuntime: (options: {
		onHudUpdate: (snapshot: HudSnapshot) => void;
		audioSettings?: AudioSettings;
	}): GameRuntime => {
		holder.publish = (snapshot) => options.onHudUpdate(snapshot);
		holder.runtimeOptions = options;
		holder.createCount += 1;
		return {
			start: () => {},
			dispose: () => {
				holder.disposeCount += 1;
			},
			toggleInventory: () => {},
			closeInventory: () => {},
			toggleArts: () => {},
			closeArts: () => {},
			readManual: () => {},
			equipArt: () => {},
			inspectArt: () => {},
			openPoint: () => {},
			raiseArt: () => {},
			resetPoints: () => {},
			equipItem: () => {},
			assignQuickSlot: () => {},
			battleIntent: () => {},
			togglePause: () => {},
			setAudioSettings: (settings: AudioSettings) => {
				holder.setCalls.push({ ...settings });
			}
		};
	}
}));

function renderPaused(): ReturnType<typeof render> {
	const view = render(Page);
	holder.publish?.({ ...toHudSnapshot(createInitialGameState()), isPaused: true });
	return view;
}

function muteInput(): HTMLInputElement {
	return page.getByTestId('audio-mute').element() as HTMLInputElement;
}

function volumeInput(): HTMLInputElement {
	return page.getByTestId('audio-volume').element() as HTMLInputElement;
}

function setSliderValue(value: string): void {
	const slider = volumeInput();
	slider.value = value;
	slider.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('pause panel audio settings', () => {
	beforeEach(() => {
		holder.publish = null;
		holder.runtimeOptions = null;
		holder.createCount = 0;
		holder.disposeCount = 0;
		holder.setCalls.length = 0;
		saveHolder.loaded = { muted: false, volume: 0.7 };
		saveHolder.saved.length = 0;
	});

	it('loads saved settings into the controls and hands them to the runtime on mount', async () => {
		saveHolder.loaded = { muted: true, volume: 0.35 };
		const view = renderPaused();
		try {
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();
			expect(muteInput().checked).toBe(true);
			expect(volumeInput().value).toBe('35');
			expect(volumeInput().disabled).toBe(false);
			expect(page.getByTestId('audio-volume-value').element().textContent).toBe('35%');
			// The readout is hidden from the accessible name (still "Volume"); the
			// percentage rides on aria-valuetext instead of renaming the slider.
			expect(page.getByTestId('audio-volume-value').element().getAttribute('aria-hidden')).toBe(
				'true'
			);
			expect(volumeInput().getAttribute('aria-valuetext')).toBe('35%');
			expect(holder.runtimeOptions?.audioSettings).toEqual({ muted: true, volume: 0.35 });
		} finally {
			await view.unmount();
		}
	});

	it('falls back to the defaults without any saved settings', async () => {
		const view = renderPaused();
		try {
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();
			expect(muteInput().checked).toBe(false);
			expect(volumeInput().value).toBe('70');
			expect(page.getByTestId('audio-volume-value').element().textContent).toBe('70%');
			expect(holder.runtimeOptions?.audioSettings).toEqual({ muted: false, volume: 0.7 });
		} finally {
			await view.unmount();
		}
	});

	it('forwards the full settings and saves on each control change', async () => {
		const view = renderPaused();
		try {
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();

			await page.getByTestId('audio-mute').click();
			expect(holder.setCalls.at(-1)).toEqual({ muted: true, volume: 0.7 });
			expect(saveHolder.saved.at(-1)).toEqual({ muted: true, volume: 0.7 });
			expect(muteInput().checked).toBe(true);

			setSliderValue('50');
			expect(holder.setCalls.at(-1)).toEqual({ muted: true, volume: 0.5 });
			expect(saveHolder.saved.at(-1)).toEqual({ muted: true, volume: 0.5 });
			await expect.element(page.getByTestId('audio-volume-value')).toHaveTextContent('50%');
			expect(volumeInput().getAttribute('aria-valuetext')).toBe('50%');
		} finally {
			await view.unmount();
		}
	});

	it('keeps zero volume and mute independent and the slider usable while muted', async () => {
		const view = renderPaused();
		try {
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();

			await page.getByTestId('audio-mute').click();
			expect(volumeInput().disabled).toBe(false);

			setSliderValue('0');
			expect(holder.setCalls.at(-1)).toEqual({ muted: true, volume: 0 });
			expect(volumeInput().value).toBe('0');

			await page.getByTestId('audio-mute').click();
			// Unmuting never resets the chosen volume back to the default.
			expect(holder.setCalls.at(-1)).toEqual({ muted: false, volume: 0 });
			expect(volumeInput().value).toBe('0');
			expect(saveHolder.saved.at(-1)).toEqual({ muted: false, volume: 0 });
		} finally {
			await view.unmount();
		}
	});

	it('never remounts the runtime when settings change', async () => {
		const view = renderPaused();
		try {
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();
			await page.getByTestId('audio-mute').click();
			setSliderValue('25');
			await page.getByTestId('audio-mute').click();
			setSliderValue('100');

			expect(holder.setCalls).toHaveLength(4);
			expect(holder.createCount).toBe(1);
			expect(holder.disposeCount).toBe(0);
		} finally {
			await view.unmount();
		}
	});

	it('stacks the panel above battle chrome and keeps the controls hit-testable at 960×640', async () => {
		const original = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(960, 640);
		const view = renderPaused();
		try {
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();
			const panel = page.getByTestId('pause-panel').element();
			expect(getComputedStyle(panel).zIndex).toBe('3');
			expect(getComputedStyle(panel).pointerEvents).toBe('auto');

			const muteBox = muteInput().getBoundingClientRect();
			const hit = document.elementFromPoint(
				muteBox.left + muteBox.width / 2,
				muteBox.top + muteBox.height / 2
			);
			expect(hit).toBe(muteInput());

			await page.getByTestId('audio-mute').click();
			expect(holder.setCalls).toHaveLength(1);
		} finally {
			await page.viewport(original.width, original.height);
			await view.unmount();
		}
	});
});
