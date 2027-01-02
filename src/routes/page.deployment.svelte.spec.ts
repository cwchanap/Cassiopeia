import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
import { computeWuxiaCameraPose, type BattlePhase } from '$lib/game/render/camera';
import { createInputController } from '$lib/game/input/createInputController';
import { getBattleInsets } from '$lib/hud/layout';
import { createDeploymentSnapshot, createSquadBattleSnapshot } from '$lib/hud/battleFixture';
import type { HudSnapshot } from '$lib/game/simulation/types';
import type { GameRuntime } from '$lib/game/runtime/createGameRuntime';
import Page from './+page.svelte';
import '$lib/hud/hud.css';

const holder = vi.hoisted(() => ({
	snapshot: null as HudSnapshot | null,
	frame: null as WuxiaProjectionFrame | null,
	publish: null as null | ((snapshot: HudSnapshot, frame?: WuxiaProjectionFrame) => void),
	battleIntent: vi.fn(),
	togglePause: vi.fn()
}));

vi.mock('$lib/game/runtime/createGameRuntime', () => ({
	createGameRuntime: (options: {
		onHudUpdate: (snapshot: HudSnapshot, frame?: WuxiaProjectionFrame) => void;
	}): GameRuntime => {
		holder.publish = (snapshot, frame) => options.onHudUpdate(snapshot, frame);
		return {
			start: () => options.onHudUpdate(holder.snapshot!, holder.frame!),
			dispose: () => {},
			battleIntent: holder.battleIntent,
			togglePause: holder.togglePause,
			setAudioSettings: () => {},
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
			assignQuickSlot: () => {}
		};
	}
}));

function frameAt(width: number, height: number, phase: BattlePhase): WuxiaProjectionFrame {
	const viewport = { width, height };
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: { x: 0, z: 0 },
			active: { x: 0, z: 0 },
			width: 12,
			depth: 12,
			insets: getBattleInsets(viewport, phase)
		}
	});
	return { pose, viewport };
}

function publish(
	snapshot: HudSnapshot,
	width: number,
	height: number,
	phase: BattlePhase = snapshot.deployment ? 'deployment' : 'combat'
): void {
	holder.snapshot = snapshot;
	holder.frame = frameAt(width, height, phase);
	holder.publish?.(snapshot, holder.frame);
}

function overlap(a: DOMRect, b: DOMRect): boolean {
	return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function deployedSnapshot(): HudSnapshot {
	return createDeploymentSnapshot((session) => {
		session.placements.lu = { x: 2, z: 2 };
		session.selectedDiscipleId = 'lu';
	});
}

describe('Wuxia MVP deployment route', () => {
	it('routes the deployment phase to its own HUD and hides village and combat chrome', async () => {
		holder.battleIntent.mockClear();
		publish(deployedSnapshot(), 1180, 720);
		const view = render(Page);
		try {
			await expect.element(page.getByTestId('deployment-hud')).toBeInTheDocument();
			expect(holder.snapshot?.battle).toBeNull();
			expect(document.querySelectorAll('[data-testid^="deployment-enemy-health-"]')).toHaveLength(
				5
			);
			expect(page.getByTestId('battle-hud').all()).toHaveLength(0);
			expect(page.getByTestId('battle-turn-order').all()).toHaveLength(0);
			expect(page.getByTestId('battle-controls').all()).toHaveLength(0);
			expect(page.getByTestId('status-cluster').all()).toHaveLength(0);
			expect(page.getByTestId('quick-slots').all()).toHaveLength(0);
			expect(page.getByTestId('objective-chip').all()).toHaveLength(0);
			expect(page.getByTestId('mini-map').all()).toHaveLength(0);

			const hud = document.querySelector<HTMLElement>('.hud-layer')!;
			expect(hud.dataset.battlePhase).toBe('deployment');
			expect(hud.getAttribute('style')).toContain('--deployment-tray-height');
			expect(hud.getAttribute('style')).toContain('--battle-clear-top');
			expect(hud.getAttribute('style')).not.toContain('--battle-forecast-lane');

			await expect.element(page.getByTestId('deployment-state-lu')).toHaveTextContent('Placing');
			await expect.element(page.getByTestId('deployment-begin')).not.toBeDisabled();
			await page.getByTestId('deployment-begin').click();
			expect(holder.battleIntent).toHaveBeenLastCalledWith({ type: 'beginBattle' });
			await page.getByTestId('deployment-reserve-lu').click();
			expect(holder.battleIntent).toHaveBeenLastCalledWith({
				type: 'reserveDisciple',
				discipleId: 'lu'
			});
			await page.getByTestId('deployment-return').click();
			expect(holder.battleIntent).toHaveBeenLastCalledWith({ type: 'return' });
		} finally {
			await view.unmount();
		}
	});

	it('focuses the scene host from pointer and keyboard card activation', async () => {
		publish(createDeploymentSnapshot(), 1180, 720);
		const view = render(Page);
		try {
			await expect.element(page.getByTestId('deployment-hud')).toBeInTheDocument();
			const sceneHost = document.querySelector<HTMLElement>('[data-testid="scene-host"]')!;
			// The real runtime gives the host tabIndex when it creates the input controller.
			sceneHost.tabIndex = 0;
			await page.getByTestId('deployment-select-mei').click();
			expect(document.activeElement).toBe(sceneHost);

			(page.getByTestId('deployment-select-lu').element() as HTMLButtonElement).focus();
			await userEvent.keyboard('{Enter}');
			expect(document.activeElement).toBe(sceneHost);
		} finally {
			await view.unmount();
		}
	});

	it('switches between deployment and the ten-fighter combat HUD', async () => {
		publish(createDeploymentSnapshot(), 1180, 720);
		const view = render(Page);
		try {
			await expect.element(page.getByTestId('deployment-hud')).toBeInTheDocument();

			publish(createSquadBattleSnapshot(), 1180, 720, 'combat');
			await expect.element(page.getByTestId('battle-hud')).toBeInTheDocument();
			await expect
				.poll(() => document.querySelectorAll('[data-testid="deployment-hud"]').length)
				.toBe(0);
			expect(
				document.querySelectorAll(
					'[data-testid="battle-turn-order"] .initiative.current [data-fighter-id]'
				)
			).toHaveLength(10);
			expect(document.querySelector<HTMLElement>('.hud-layer')!.dataset.battlePhase).toBe('combat');

			publish(createDeploymentSnapshot(), 1180, 720);
			await expect.element(page.getByTestId('deployment-hud')).toBeInTheDocument();
			await expect
				.poll(() => document.querySelectorAll('[data-testid="battle-hud"]').length)
				.toBe(0);
		} finally {
			await view.unmount();
		}
	});

	it('shows exactly one viewport fallback for either phase below the supported size', async () => {
		const deployment = createDeploymentSnapshot();
		publish(deployment, 375, 640, 'deployment');
		const view = render(Page);
		try {
			await expect.element(page.getByTestId('battle-viewport-fallback')).toBeInTheDocument();
			expect(document.querySelectorAll('[data-testid="battle-viewport-fallback"]')).toHaveLength(1);
			expect(page.getByTestId('deployment-hud').all()).toHaveLength(0);
			expect(page.getByTestId('battle-hud').all()).toHaveLength(0);
			const fallback = document.querySelector<HTMLElement>(
				'[data-testid="battle-viewport-fallback"]'
			)!;
			expect(fallback.getAttribute('role')).toBe('alert');
			expect(fallback.textContent).toContain('960 × 640');
			expect(fallback.querySelector('.eyebrow')?.textContent).toBe('Squad Practice');

			publish(createSquadBattleSnapshot(), 375, 640, 'combat');
			await expect.element(page.getByTestId('battle-viewport-fallback')).toBeInTheDocument();
			expect(document.querySelectorAll('[data-testid="battle-viewport-fallback"]')).toHaveLength(1);
			expect(page.getByTestId('battle-hud').all()).toHaveLength(0);
			expect(
				document.querySelector('[data-testid="battle-viewport-fallback"] strong')?.textContent
			).toBe('The battle needs more room');

			publish(deployment, 960, 640, 'deployment');
			await expect.element(page.getByTestId('deployment-hud')).toBeInTheDocument();
			await expect
				.poll(() => document.querySelectorAll('[data-testid="battle-viewport-fallback"]').length)
				.toBe(0);
		} finally {
			await view.unmount();
		}
	});

	it('shows an invalid placement rejection in the prompt slot with no duplicate toast', async () => {
		const base = createDeploymentSnapshot();
		const snapshot = {
			...base,
			inventory: {
				...base.inventory,
				feedback: 'That starting cell is taken',
				feedbackIsRejection: true
			}
		};
		publish(snapshot, 1180, 720);
		const view = render(Page);
		try {
			const prompt = page.getByTestId('deployment-prompt');
			await expect.element(prompt).toHaveTextContent('That starting cell is taken');
			await expect.element(prompt).toHaveAttribute('role', 'alert');
			await expect.element(prompt).toHaveAttribute('data-rejected', 'true');
			expect(document.querySelectorAll('[data-testid="item-feedback"]')).toHaveLength(0);
			expect(document.querySelectorAll('[data-testid="deployment-prompt"]')).toHaveLength(1);
			expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
		} finally {
			await view.unmount();
		}
	});

	it('activates Reserve, Begin, Cancel and Return through native Tab controls', async () => {
		holder.battleIntent.mockClear();
		publish(deployedSnapshot(), 1180, 720);
		const view = render(Page);
		let input: ReturnType<typeof createInputController> | null = null;
		try {
			await expect.element(page.getByTestId('deployment-hud')).toBeInTheDocument();
			const sceneHost = document.querySelector<HTMLElement>('[data-testid="scene-host"]')!;
			// The real board key listener would flag a duplicate confirm on any native control.
			input = createInputController(sceneHost);
			sceneHost.focus();
			// Past the four locked grade dots, which stay focusable.
			for (let tab = 0; tab < 4 + 3; tab += 1) await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(page.getByTestId('deployment-reserve-lu').element());
			await userEvent.keyboard('{Enter}');
			expect(holder.battleIntent).toHaveBeenLastCalledWith({
				type: 'reserveDisciple',
				discipleId: 'lu'
			});
			expect(input.getSnapshot().battleIntents).toEqual([]);

			// The remaining companions' Reserve buttons are disabled and skipped; four cards
			// then Begin are the enabled native controls on the way.
			for (let tab = 0; tab < 5; tab += 1) await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(page.getByTestId('deployment-begin').element());
			await userEvent.keyboard('{Enter}');
			expect(holder.battleIntent).toHaveBeenLastCalledWith({ type: 'beginBattle' });
			expect(input.getSnapshot().battleIntents).toEqual([]);

			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(page.getByTestId('deployment-cancel').element());
			await userEvent.keyboard('{Enter}');
			expect(holder.battleIntent).toHaveBeenLastCalledWith({ type: 'cancel' });
			expect(input.getSnapshot().battleIntents).toEqual([]);

			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(page.getByTestId('deployment-return').element());
			await userEvent.keyboard(' ');
			expect(holder.battleIntent).toHaveBeenLastCalledWith({ type: 'return' });
			expect(input.getSnapshot().battleIntents).toEqual([]);

			expect(holder.battleIntent.mock.calls.flat()).not.toContainEqual({ type: 'confirm' });
		} finally {
			input?.dispose();
			await view.unmount();
		}
	});

	it.each([
		{ width: 1180, height: 720 },
		{ width: 960, height: 640 }
	])(
		'keeps non-rejection Retry feedback in its own lane above the prompt at $width x $height',
		async ({ width, height }) => {
			const viewport = { width: window.innerWidth, height: window.innerHeight };
			await page.viewport(width, height);
			const base = createDeploymentSnapshot();
			const snapshot = {
				...base,
				inventory: {
					...base.inventory,
					feedback: 'Deployment reopened',
					feedbackIsRejection: false
				}
			};
			publish(snapshot, width, height);
			const view = render(Page);
			try {
				await expect
					.element(page.getByTestId('item-feedback'))
					.toHaveTextContent('Deployment reopened');
				await expect.element(page.getByTestId('deployment-hud')).toBeInTheDocument();
				await expect
					.element(page.getByTestId('deployment-prompt'))
					.toHaveTextContent('Select an ally');
				const toast = document.querySelector<HTMLElement>('[data-testid="item-feedback"]')!;
				const prompt = document.querySelector<HTMLElement>('[data-testid="deployment-prompt"]')!;
				const toastBox = toast.getBoundingClientRect();
				const promptBox = prompt.getBoundingClientRect();
				expect(overlap(toastBox, promptBox)).toBe(false);
				expect(toastBox.bottom).toBeLessThanOrEqual(promptBox.top - 1);
				expect(toastBox.top).toBeGreaterThanOrEqual(0);
				expect(toastBox.left).toBeGreaterThanOrEqual(0);
				expect(toastBox.right).toBeLessThanOrEqual(width);
				const box = toastBox;
				const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
				expect(hit === toast || toast.contains(hit as Node)).toBe(true);
			} finally {
				await view.unmount();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);

	it('shows an active rejection inside the fallback panel so the overlay cannot cover it', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(375, 480);
		const base = createDeploymentSnapshot();
		const snapshot = {
			...base,
			inventory: {
				...base.inventory,
				feedback: 'That starting cell is taken',
				feedbackIsRejection: true
			}
		};
		publish(snapshot, 375, 480, 'deployment');
		const view = render(Page);
		try {
			await expect.element(page.getByTestId('battle-viewport-fallback')).toBeInTheDocument();
			expect(page.getByTestId('deployment-hud').all()).toHaveLength(0);
			expect(document.querySelectorAll('[data-testid="item-feedback"]')).toHaveLength(0);
			const feedback = document.querySelector<HTMLElement>(
				'[data-testid="battle-viewport-feedback"]'
			)!;
			await expect
				.element(page.getByTestId('battle-viewport-feedback'))
				.toHaveTextContent('That starting cell is taken');
			const panel = document.querySelector<HTMLElement>(
				'[data-testid="battle-viewport-fallback"] .paper-panel'
			)!;
			const feedbackBox = feedback.getBoundingClientRect();
			const panelBox = panel.getBoundingClientRect();
			expect(feedbackBox.left).toBeGreaterThanOrEqual(panelBox.left);
			expect(feedbackBox.right).toBeLessThanOrEqual(panelBox.right);
			expect(feedbackBox.top).toBeGreaterThanOrEqual(panelBox.top);
			expect(feedbackBox.bottom).toBeLessThanOrEqual(panelBox.bottom);
			const hit = document.elementFromPoint(
				feedbackBox.left + feedbackBox.width / 2,
				feedbackBox.top + feedbackBox.height / 2
			);
			expect(hit === feedback || feedback.contains(hit as Node)).toBe(true);
		} finally {
			await view.unmount();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('keeps the pause panel over deployment and disables its controls', async () => {
		publish({ ...createDeploymentSnapshot(), isPaused: true }, 1180, 720);
		const view = render(Page);
		try {
			await expect.element(page.getByTestId('pause-panel')).toBeInTheDocument();
			await expect.element(page.getByTestId('deployment-hud')).toBeInTheDocument();
			await expect.element(page.getByTestId('deployment-begin')).toBeDisabled();
			await expect.element(page.getByTestId('deployment-return')).toBeDisabled();
		} finally {
			await view.unmount();
		}
	});
});
