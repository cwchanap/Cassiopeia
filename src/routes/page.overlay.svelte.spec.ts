import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { GameOverlay, HudSnapshot } from '$lib/game/simulation/types';
import type { GameRuntime } from '$lib/game/runtime/createGameRuntime';
import Page from './+page.svelte';

const holder = vi.hoisted(() => ({
	publish: null as ((snapshot: HudSnapshot) => void) | null
}));

vi.mock('$lib/game/runtime/createGameRuntime', () => ({
	createGameRuntime: (options: { onHudUpdate: (snapshot: HudSnapshot) => void }): GameRuntime => {
		holder.publish = (snapshot) => options.onHudUpdate(snapshot);
		return {
			start: () => {},
			dispose: () => {},
			battleIntent: () => {},
			togglePause: () => {},
			toggleInventory: () => {},
			closeInventory: () => {},
			toggleArts: () => {},
			closeArts: () => {},
			readManual: () => {},
			equipArt: () => {},
			inspectArt: () => {},
			equipItem: () => {},
			assignQuickSlot: () => {}
		};
	}
}));

function publishOverlay(overlay: GameOverlay | null): void {
	const state = createInitialGameState();
	state.overlay = overlay;
	holder.publish!(toHudSnapshot(state));
}

function createOpener(): HTMLButtonElement {
	const opener = document.createElement('button');
	opener.type = 'button';
	opener.textContent = 'Opener';
	document.body.append(opener);
	return opener;
}

describe('village overlay modal', () => {
	beforeEach(() => {
		holder.publish = null;
	});

	it('dims the scene and keeps the background chrome inert behind both overlays', async () => {
		const view = render(Page);
		try {
			publishOverlay('bag');
			await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();
			expect(page.getByTestId('objective-chip').all()).toHaveLength(0);
			expect(page.getByTestId('mini-map').all()).toHaveLength(0);
			expect(page.getByTestId('status-cluster').all()).toHaveLength(0);
			expect(document.querySelector('.bottom-hud')?.hasAttribute('inert')).toBe(true);

			const scrim = page.getByTestId('bag-overlay').element();
			expect(getComputedStyle(scrim).pointerEvents).toBe('auto');
			const scrimPress = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
			scrim.dispatchEvent(scrimPress);
			expect(scrimPress.defaultPrevented).toBe(true);

			// A press on a panel child still reaches the control.
			const closePress = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
			page.getByTestId('bag-close').element().dispatchEvent(closePress);
			expect(closePress.defaultPrevented).toBe(false);

			publishOverlay('arts');
			await expect.element(page.getByTestId('arts-panel')).toBeInTheDocument();
			expect(page.getByTestId('objective-chip').all()).toHaveLength(0);
			expect(document.querySelector('.bottom-hud')?.hasAttribute('inert')).toBe(true);

			publishOverlay(null);
			await expect.element(page.getByTestId('objective-chip')).toBeInTheDocument();
			expect(document.querySelector('.bottom-hud')?.hasAttribute('inert')).toBe(false);
		} finally {
			await view.unmount();
		}
	});

	it('focuses and traps Tab inside the bag, including focus that escapes to the scene', async () => {
		const view = render(Page);
		try {
			publishOverlay('bag');
			await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();
			await expect
				.poll(() => document.activeElement?.getAttribute('data-testid'))
				.toBe('bag-close');

			const panel = document.querySelector<HTMLElement>('[data-testid="bag-panel"]')!;
			const focusables = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled])'));
			const last = focusables[focusables.length - 1];
			last.focus();
			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(focusables[0]);
			await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
			expect(document.activeElement).toBe(last);

			page.getByTestId('scene-host').element().focus();
			expect(document.activeElement).toBe(focusables[0]);
		} finally {
			await view.unmount();
		}
	});

	it('focuses the arts modal shell while it has no mounted scroll content', async () => {
		const view = render(Page);
		try {
			publishOverlay('arts');
			await expect.element(page.getByTestId('arts-panel')).toBeInTheDocument();
			await expect
				.poll(() => document.activeElement?.getAttribute('data-testid'))
				.toBe('arts-panel');

			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(document.querySelector('[data-testid="arts-panel"]'));
		} finally {
			await view.unmount();
		}
	});

	it('restores a connected opener and falls back to the scene host when it is gone', async () => {
		const opener = createOpener();
		const view = render(Page);
		try {
			opener.focus();
			publishOverlay('bag');
			await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();
			await expect
				.poll(() => document.activeElement?.getAttribute('data-testid'))
				.toBe('bag-close');
			publishOverlay(null);
			await expect.poll(() => document.activeElement).toBe(opener);

			opener.focus();
			publishOverlay('bag');
			await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();
			opener.remove();
			publishOverlay(null);
			await expect
				.poll(() => document.activeElement?.getAttribute('data-testid'))
				.toBe('scene-host');

			const disabledOpener = createOpener();
			disabledOpener.focus();
			publishOverlay('bag');
			await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();
			disabledOpener.disabled = true;
			publishOverlay(null);
			await expect
				.poll(() => document.activeElement?.getAttribute('data-testid'))
				.toBe('scene-host');
			disabledOpener.remove();
		} finally {
			opener.remove();
			await view.unmount();
		}
	});
});
