import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { cloneRoster, FULL_ROSTER } from '$lib/game/simulation/battle';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import { grantItem } from '$lib/game/simulation/items';
import type { GameOverlay, GameState, HudSnapshot } from '$lib/game/simulation/types';
import type { GameRuntime } from '$lib/game/runtime/createGameRuntime';
import { setLocale } from '$lib/i18n/locale.svelte';
import Page from './+page.svelte';

const holder = vi.hoisted(() => ({
	publish: null as ((snapshot: HudSnapshot) => void) | null,
	calls: [] as string[]
}));

vi.mock('$lib/game/runtime/createGameRuntime', () => ({
	createGameRuntime: (options: { onHudUpdate: (snapshot: HudSnapshot) => void }): GameRuntime => {
		holder.publish = (snapshot) => options.onHudUpdate(snapshot);
		return {
			start: () => {},
			dispose: () => {},
			battleIntent: () => {},
			togglePause: () => {},
			setAudioSettings: () => {},
			toggleInventory: () => {},
			closeInventory: () => {},
			toggleArts: () => holder.calls.push('toggleArts'),
			closeArts: () => holder.calls.push('closeArts'),
			readManual: (itemId: string) => holder.calls.push(`readManual:${itemId}`),
			equipArt: (discipleId, artId) => holder.calls.push(`equipArt:${discipleId}:${artId}`),
			inspectArt: (artId) => holder.calls.push(`inspectArt:${artId}`),
			openPoint: (discipleId, meridianId, point) =>
				holder.calls.push(`openPoint:${discipleId}:${meridianId}:${point}`),
			raiseArt: (artId, level) => holder.calls.push(`raiseArt:${artId}:${level}`),
			resetPoints: (discipleId) => holder.calls.push(`resetPoints:${discipleId}`),
			equipItem: () => {},
			assignQuickSlot: () => {}
		};
	}
}));

function publishOverlay(overlay: GameOverlay | null, progress: Partial<GameState> = {}): void {
	const state = { ...createInitialGameState(), ...progress };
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
		holder.calls.length = 0;
	});

	it('lets pointer input reach the Arts button through the HUD pointer-events gate', async () => {
		const view = render(Page);
		try {
			const arts = page.getByTestId('arts-toggle').element();
			expect(getComputedStyle(arts).pointerEvents).toBe('auto');
			await page.getByTestId('arts-toggle').click();
			expect(holder.calls).toEqual(['toggleArts']);
		} finally {
			await view.unmount();
		}
	});

	it('shares the action bar proportionally at 320px without labels spilling', async () => {
		const original = { width: window.innerWidth, height: window.innerHeight };
		const view = render(Page);
		try {
			await page.viewport(320, 640);
			const techniques = document.querySelector<HTMLElement>('.techniques')!;
			const quickSlots = document.querySelector<HTMLElement>('.quick-slots')!;
			const techniqueBox = techniques.getBoundingClientRect();
			const quickBox = quickSlots.getBoundingClientRect();
			expect(techniqueBox.width / (techniqueBox.width + quickBox.width)).toBeGreaterThanOrEqual(
				0.3
			);
			expect(techniqueBox.right).toBeLessThanOrEqual(quickBox.left + 0.5);

			const controls = [...techniques.querySelectorAll<HTMLElement>('.technique')];
			expect(controls).toHaveLength(2);
			for (const control of controls) {
				const controlBox = control.getBoundingClientRect();
				expect(controlBox.width).toBeGreaterThan(30);
				const label = control.querySelector<HTMLElement>('strong')!;
				const labelBox = label.getBoundingClientRect();
				expect(labelBox.left).toBeGreaterThanOrEqual(controlBox.left - 0.5);
				expect(labelBox.right).toBeLessThanOrEqual(controlBox.right + 0.5);
				expect(getComputedStyle(label).overflow).toBe('hidden');
			}
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
		} finally {
			await page.viewport(original.width, original.height);
			await view.unmount();
		}
	});

	it('dims the scene and keeps the background chrome inert behind both overlays', async () => {
		const view = render(Page);
		try {
			for (const [overlay, scrimId, panelId, childId] of [
				['bag', 'bag-overlay', 'bag-panel', 'bag-close'],
				['arts', 'arts-overlay', 'arts-panel', 'arts-mount']
			] as const) {
				publishOverlay(overlay);
				await expect.element(page.getByTestId(panelId)).toBeInTheDocument();
				expect(page.getByTestId('objective-chip').all()).toHaveLength(0);
				expect(page.getByTestId('mini-map').all()).toHaveLength(0);
				expect(page.getByTestId('status-cluster').all()).toHaveLength(0);
				expect(document.querySelector('.bottom-hud')?.hasAttribute('inert')).toBe(true);

				const scrim = page.getByTestId(scrimId).element();
				expect(getComputedStyle(scrim).pointerEvents).toBe('auto');
				const scrimPress = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
				scrim.dispatchEvent(scrimPress);
				expect(scrimPress.defaultPrevented).toBe(true);

				// A press on a panel child still reaches the control.
				const childPress = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
				page.getByTestId(childId).element().dispatchEvent(childPress);
				expect(childPress.defaultPrevented).toBe(false);
			}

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

	it('focuses the first arts control inside the mounted scroll and traps Tab there', async () => {
		const view = render(Page);
		try {
			publishOverlay('arts');
			await expect.element(page.getByTestId('arts-panel')).toBeInTheDocument();
			await expect.element(page.getByTestId('arts-scroll')).toBeInTheDocument();
			await expect
				.poll(() => document.activeElement?.getAttribute('data-testid'))
				.toBe('arts-tab-arts');

			for (const next of ['arts-tab-meridians', 'arts-close', 'arts-disciple-hero']) {
				await userEvent.keyboard('{Tab}');
				expect(document.activeElement?.getAttribute('data-testid')).toBe(next);
			}
		} finally {
			await view.unmount();
		}
	});

	it('sends close, inspect and equip through the runtime', async () => {
		const view = render(Page);
		try {
			publishOverlay('arts');
			await expect.element(page.getByTestId('arts-scroll')).toBeInTheDocument();

			await page.getByTestId('arts-close').click();
			await page.getByTestId('arts-library-pine_wind_sword').click();
			await expect.element(page.getByTestId('arts-equip')).toBeInTheDocument();
			await page.getByTestId('arts-equip').click();

			expect(holder.calls).toEqual([
				'closeArts',
				'inspectArt:pine_wind_sword',
				'equipArt:hero:pine_wind_sword'
			]);
		} finally {
			await view.unmount();
		}
	});

	it('sends an opened point and a reset through the runtime', async () => {
		const view = render(Page);
		try {
			const [hero] = createInitialGameState().roster;
			publishOverlay('arts', {
				cultivation: 20,
				roster: [{ ...hero, openPoints: { conception: 1 } }]
			});
			await page.getByTestId('arts-tab-meridians').click();
			await page.getByTestId('meridian-point-kidney-0').click();
			await page.getByTestId('meridian-open').click();
			await page.getByTestId('meridian-reset').click();

			expect(holder.calls).toEqual(['openPoint:hero:kidney:0', 'resetPoints:hero']);
		} finally {
			await view.unmount();
		}
	});

	it('sends a raised art through the runtime', async () => {
		const view = render(Page);
		try {
			publishOverlay('arts', { cultivation: 10, seenArtIds: ['sect_sword_form'] });
			await page.getByTestId('arts-library-sect_sword_form').click();
			await page.getByTestId('arts-raise').click();

			expect(holder.calls).toEqual(['inspectArt:sect_sword_form', 'raiseArt:sect_sword_form:2']);
		} finally {
			await view.unmount();
		}
	});

	it('keeps the mounted modal reachable at narrow and both reference sizes', async () => {
		const original = { width: window.innerWidth, height: window.innerHeight };
		const view = render(Page);
		const panel = () => page.getByTestId('arts-panel').element() as HTMLElement;
		const columns = () =>
			document.querySelector<HTMLElement>('[data-testid="arts-scroll"] .arts-columns')!;
		const expectInside = (width: number) => {
			const rect = panel().getBoundingClientRect();
			expect(rect.left).toBeGreaterThanOrEqual(-0.5);
			expect(rect.right).toBeLessThanOrEqual(width + 0.5);
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
		};
		try {
			publishOverlay('arts');
			await expect.element(page.getByTestId('arts-scroll')).toBeInTheDocument();

			// Narrow: one stacked column inside the panel, every section below the previous one.
			await page.viewport(414, 896);
			await expect
				.poll(() => getComputedStyle(columns()).gridTemplateColumns.split(' ').length)
				.toBe(1);
			expectInside(414);
			const [roster, sheet, library] = [...columns().children] as HTMLElement[];
			expect(sheet.getBoundingClientRect().top).toBeGreaterThanOrEqual(
				roster.getBoundingClientRect().bottom - 1
			);
			expect(library.getBoundingClientRect().top).toBeGreaterThanOrEqual(
				sheet.getBoundingClientRect().bottom - 1
			);
			expect(columns().scrollWidth).toBeLessThanOrEqual(columns().clientWidth);

			// The library and its Equip control stay pointer-reachable after stacking.
			await page.getByTestId('arts-library-pine_wind_sword').click();
			await expect.element(page.getByTestId('arts-equip')).toBeInTheDocument();
			await page.getByTestId('arts-equip').click();
			expect(holder.calls).toContain('equipArt:hero:pine_wind_sword');

			// Both reference sizes keep the three non-overlapping, scrollable columns.
			for (const [width, height] of [
				[1600, 900],
				[1180, 720]
			] as const) {
				await page.viewport(width, height);
				await expect
					.poll(() => getComputedStyle(columns()).gridTemplateColumns.split(' ').length)
					.toBe(3);
				expectInside(width);
				const boxes = [...columns().querySelectorAll<HTMLElement>('.column')];
				for (const box of boxes) {
					expect(getComputedStyle(box).overflowY).toBe('auto');
				}
				const rects = boxes.map((box) => box.getBoundingClientRect());
				expect(rects[1].left).toBeGreaterThanOrEqual(rects[0].right - 1);
				expect(rects[2].left).toBeGreaterThanOrEqual(rects[1].right - 1);
				expect(columns().scrollWidth).toBeLessThanOrEqual(columns().clientWidth);

				await page.getByTestId('arts-library-sect_breathing').click();
				await expect
					.element(page.getByTestId('arts-preview'))
					.toHaveAttribute('data-art-id', 'sect_breathing');
			}
		} finally {
			await page.viewport(original.width, original.height);
			await view.unmount();
		}
	});

	it('keeps the arts sheet clear of overlay feedback', async () => {
		const original = { width: window.innerWidth, height: window.innerHeight };
		const view = render(Page);
		try {
			await page.viewport(1180, 720);
			const state = createInitialGameState();
			state.overlay = 'arts';
			state.itemFeedback = 'Learned Stone Palm';
			holder.publish!(toHudSnapshot(state));
			await expect.element(page.getByTestId('arts-panel')).toBeInTheDocument();
			await expect
				.element(page.getByTestId('item-feedback'))
				.toHaveTextContent('Learned Stone Palm');

			const columnsBox = document
				.querySelector<HTMLElement>('[data-testid="arts-scroll"] .arts-columns')!
				.getBoundingClientRect();
			const feedbackBox = page.getByTestId('item-feedback').element().getBoundingClientRect();
			expect(columnsBox.bottom).toBeLessThanOrEqual(feedbackBox.top + 1);
		} finally {
			await page.viewport(original.width, original.height);
			await view.unmount();
		}
	});

	it('keeps narrow arts scrolling outside overlay feedback', async () => {
		const original = { width: window.innerWidth, height: window.innerHeight };
		const view = render(Page);
		try {
			await page.viewport(320, 640);
			const state = createInitialGameState();
			state.overlay = 'arts';
			state.itemFeedback = 'Cannot open the bag while the arts scroll is open';
			holder.publish!(toHudSnapshot(state));
			await expect.element(page.getByTestId('arts-panel')).toBeInTheDocument();
			await expect
				.element(page.getByTestId('item-feedback'))
				.toHaveTextContent('Cannot open the bag while the arts scroll is open');

			const panel = page.getByTestId('arts-panel').element() as HTMLElement;
			const mount = page.getByTestId('arts-mount').element() as HTMLElement;
			const scroller = [panel, mount].find(
				(element) => element.scrollHeight > element.clientHeight
			)!;
			scroller.scrollTop = scroller.scrollHeight;
			await expect.poll(() => scroller.scrollTop).toBeGreaterThan(0);

			const feedbackBox = page.getByTestId('item-feedback').element().getBoundingClientRect();
			expect(scroller.getBoundingClientRect().bottom).toBeLessThanOrEqual(feedbackBox.top + 1);
		} finally {
			await page.viewport(original.width, original.height);
			await view.unmount();
		}
	});

	it.each(['en', 'ja'] as const)('keeps the move cards apart at 320px in %s', async (locale) => {
		const original = { width: window.innerWidth, height: window.innerHeight };
		const view = render(Page);
		try {
			await page.viewport(320, 640);
			setLocale(locale);
			const state = createInitialGameState();
			state.overlay = 'arts';
			state.artMastery = { sect_sword_form: 4 };
			holder.publish!(toHudSnapshot(state));
			await expect.element(page.getByTestId('arts-preview')).toBeInTheDocument();
			const detail = page.getByTestId('arts-preview').element();
			// The Japanese font has wider numbers, and it only loads once its text is on the page.
			detail.getBoundingClientRect();
			await document.fonts.ready;
			for (const [selector, count] of [
				['.levels .level-seal, .levels .level-dot', 10],
				['.move-diagram-board', 3],
				['.move-card', 3]
			] as const) {
				const boxes = [...detail.querySelectorAll(selector)].map((element) =>
					element.getBoundingClientRect()
				);
				expect(boxes).toHaveLength(count);
				for (const [index, box] of boxes.entries()) {
					const left = index === 0 ? detail.getBoundingClientRect().left : boxes[index - 1].right;
					expect(box.left, `${selector} ${index}`).toBeGreaterThan(left);
				}
			}
			for (const chip of detail.querySelectorAll('.move-card .stat-chip')) {
				const card = chip.closest('.move-card')!.getBoundingClientRect();
				expect(chip.getBoundingClientRect().right, chip.textContent!).toBeLessThanOrEqual(
					card.right
				);
			}
		} finally {
			setLocale('en');
			await page.viewport(original.width, original.height);
			await view.unmount();
		}
	});

	it.each([1180, 1024, 960, 901, 768, 540, 420])(
		'keeps the ten level marks and their names apart at %ipx',
		async (width) => {
			const original = { width: window.innerWidth, height: window.innerHeight };
			const view = render(Page);
			try {
				await page.viewport(width, 768);
				publishOverlay('arts', { artMastery: { sect_sword_form: 4 } });
				await expect.element(page.getByTestId('arts-preview')).toBeInTheDocument();
				const detail = page.getByTestId('arts-preview').element();
				await document.fonts.ready;
				for (const [selector, count] of [
					['.levels .level-seal, .levels .level-dot', 10],
					['.levels strong', 4]
				] as const) {
					const boxes = [...detail.querySelectorAll(selector)].map((element) =>
						element.getBoundingClientRect()
					);
					expect(boxes).toHaveLength(count);
					const { left, right } = detail.getBoundingClientRect();
					for (const [index, box] of boxes.entries()) {
						expect(box.left, `${selector} ${index}`).toBeGreaterThan(
							boxes[index - 1]?.right ?? left
						);
					}
					expect(boxes[count - 1].right, selector).toBeLessThan(right);
				}
			} finally {
				await page.viewport(original.width, original.height);
				await view.unmount();
			}
		}
	);

	it.each(['en', 'zh', 'ja'] as const)(
		'fits the whole picked art at 1180 x 720 in %s',
		async (locale) => {
			const original = { width: window.innerWidth, height: window.innerHeight };
			const view = render(Page);
			try {
				await page.viewport(1180, 720);
				setLocale(locale);
				publishOverlay('arts', {
					roster: cloneRoster(FULL_ROSTER),
					artMastery: { flying_locust_stones: 4, willow_darts: 9, cotton_palm: 6 }
				});
				const sheet = page.getByTestId('arts-sheet');
				await expect.element(sheet).toBeInTheDocument();

				// The tallest arts, whose text or numbers wrap, and one that is not equipped yet.
				for (const [disciple, artId, controls] of [
					['mei', 'flying_locust_stones', ['arts-raise', 'arts-equip']],
					['mei', 'willow_darts', ['arts-raise']],
					['lan', 'cotton_palm', ['arts-raise']]
				] as const) {
					await page.getByTestId(`arts-disciple-${disciple}`).click();
					await page.getByTestId(`arts-library-${artId}`).click();
					await expect
						.element(page.getByTestId('arts-preview'))
						.toHaveAttribute('data-art-id', artId);
					await document.fonts.ready;
					const column = sheet.element();
					expect(column.scrollHeight, artId).toBeLessThanOrEqual(column.clientHeight);
					const { top, bottom } = column.getBoundingClientRect();
					for (const id of ['arts-preview', ...controls]) {
						const box = page.getByTestId(id).element().getBoundingClientRect();
						expect(box.top, `${artId} ${id}`).toBeGreaterThanOrEqual(top - 0.5);
						expect(box.bottom, `${artId} ${id}`).toBeLessThanOrEqual(bottom + 0.5);
					}
				}
			} finally {
				setLocale('en');
				await page.viewport(original.width, original.height);
				await view.unmount();
			}
		}
	);

	it('lists manuals with Read, a disabled duplicate Read and no assign/equip controls', async () => {
		const view = render(Page);
		try {
			const owned = createInitialGameState();
			grantItem(owned.items, 'manual_stone_palm', 2);
			owned.overlay = 'bag';
			holder.publish!(toHudSnapshot(owned));
			await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();

			const manual = page.getByTestId('bag-manual-manual_stone_palm').element();
			expect(manual.textContent).toContain('Manual: Stone Palm');
			expect(manual.textContent).toContain('x2');
			expect(manual.querySelector<HTMLElement>('.item-art')?.dataset.atlas).toBe('battle');
			expect(manual.querySelector('.item-medallion')).toBeNull();
			expect(manual.querySelector('[data-testid^="bag-assign-"]')).toBeNull();
			expect(manual.querySelector('[data-testid^="bag-equip-"]')).toBeNull();
			await page.getByTestId('bag-read-manual_stone_palm').click();
			expect(holder.calls).toEqual(['readManual:manual_stone_palm']);

			// One copy left plus the newly learned art projects the duplicate Read as disabled.
			const known = createInitialGameState();
			grantItem(known.items, 'manual_stone_palm', 1);
			known.learnedArtIds.push('stone_palm');
			known.itemFeedback = 'Learned Stone Palm';
			known.overlay = 'bag';
			holder.publish!(toHudSnapshot(known));
			await expect.element(page.getByTestId('bag-read-manual_stone_palm')).toBeDisabled();
			await expect
				.element(page.getByTestId('bag-read-manual_stone_palm'))
				.toHaveTextContent('Already known');
			await expect
				.element(page.getByTestId('item-feedback'))
				.toHaveTextContent('Learned Stone Palm');
		} finally {
			await view.unmount();
		}
	});

	it('keeps keyboard focus inside the bag when Read removes or disables its control', async () => {
		const view = render(Page);
		try {
			const owned = createInitialGameState();
			grantItem(owned.items, 'manual_stone_palm', 2);
			owned.overlay = 'bag';
			holder.publish!(toHudSnapshot(owned));
			await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();
			await expect
				.poll(() => document.activeElement?.getAttribute('data-testid'))
				.toBe('bag-close');

			const read = page.getByTestId('bag-read-manual_stone_palm').element() as HTMLButtonElement;
			read.focus();
			await userEvent.keyboard('{Enter}');
			expect(holder.calls).toContain('readManual:manual_stone_palm');
			expect(document.activeElement?.getAttribute('data-testid')).toBe('bag-close');

			// The duplicate remains but its Read control is disabled by the next snapshot.
			const known = createInitialGameState();
			grantItem(known.items, 'manual_stone_palm', 1);
			known.learnedArtIds.push('stone_palm');
			known.overlay = 'bag';
			holder.publish!(toHudSnapshot(known));
			await expect.element(page.getByTestId('bag-read-manual_stone_palm')).toBeDisabled();
			expect(
				document.querySelector('[data-testid="bag-panel"]')?.contains(document.activeElement)
			).toBe(true);
			expect(document.activeElement).not.toBe(document.body);

			// The last copy disappears from the dialog entirely and focus still stays inside.
			const empty = createInitialGameState();
			empty.overlay = 'bag';
			holder.publish!(toHudSnapshot(empty));
			await expect
				.poll(() => document.querySelector('[data-testid="bag-manual-manual_stone_palm"]'))
				.toBeNull();
			expect(
				document.querySelector('[data-testid="bag-panel"]')?.contains(document.activeElement)
			).toBe(true);
			expect(document.activeElement).not.toBe(document.body);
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
