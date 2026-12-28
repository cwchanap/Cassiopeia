import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { computeWuxiaCameraPose } from '$lib/game/render/camera';
import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
import { getBattleInsets } from '$lib/hud/layout';
import {
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER
} from '$lib/game/simulation/battle';
import { createBattleSession } from '$lib/game/simulation/battleSession';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { HudSnapshot } from '$lib/game/simulation/types';
import type { GameRuntime } from '$lib/game/runtime/createGameRuntime';
import Page from './+page.svelte';
import '$lib/hud/hud.css';

const holder = vi.hoisted(() => ({
	snapshot: null as HudSnapshot | null,
	frame: null as WuxiaProjectionFrame | null
}));

vi.mock('$lib/game/runtime/createGameRuntime', () => ({
	createGameRuntime: (options: {
		onHudUpdate: (snapshot: HudSnapshot, frame: WuxiaProjectionFrame) => void;
	}): GameRuntime => ({
		start: () => {
			options.onHudUpdate(holder.snapshot!, holder.frame!);
		},
		dispose: () => {},
		battleIntent: () => {},
		togglePause: () => {},
		setAudioSettings: () => {},
		toggleInventory: () => {},
		closeInventory: () => {},
		toggleArts: () => {},
		closeArts: () => {},
		readManual: () => {},
		equipArt: () => {},
		inspectArt: () => {},
		openPoint: () => {},
		resetPoints: () => {},
		equipItem: () => {},
		assignQuickSlot: () => {}
	})
}));

function battleHarness(width = 1180, height = 720) {
	const state = createInitialGameState(createStarterItemProgress());
	state.mode = {
		kind: 'battle',
		session: createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		)
	};
	const snapshot = toHudSnapshot(state);
	const viewport = { width, height };
	const pose = computeWuxiaCameraPose({
		mode: 'battle',
		playerPosition: { x: 0, z: 0 },
		viewport,
		battle: {
			centre: { x: 0, z: 0 },
			active: snapshot.battle!.fighters[snapshot.battle!.heroId].position,
			width: 12,
			depth: 12,
			insets: getBattleInsets(viewport)
		}
	});
	holder.snapshot = snapshot;
	holder.frame = { pose, viewport };
	return snapshot;
}

describe('Wuxia MVP battle route', () => {
	it('applies the shared battle layout variables and renders the battle HUD', async () => {
		battleHarness();
		const view = render(Page);
		try {
			const hud = document.querySelector<HTMLElement>('.hud-layer')!;
			expect(hud.dataset.mode).toBe('battle');
			expect(hud.getAttribute('style')).toContain('--battle-forecast-lane');
			expect(hud.getAttribute('style')).toContain(';');
			expect(document.querySelector('[data-testid="battle-hud"]')).not.toBeNull();
			expect(document.querySelector('[data-testid="battle-round"]')?.textContent).toBe('Round 1');
		} finally {
			await view.unmount();
		}
	});

	it('keeps long battle feedback clear of the battle prompt', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1180, 720);
		const snapshot = battleHarness();
		holder.snapshot = {
			...snapshot,
			inventory: {
				...snapshot.inventory,
				feedback:
					'You cannot reach that cell because Lu is standing in the way and your remaining movement is not enough to circle around him this turn',
				feedbackIsRejection: true
			}
		};
		const view = render(Page);
		try {
			const feedbackElement = document.querySelector<HTMLElement>('[data-testid="item-feedback"]')!;
			const feedback = feedbackElement.getBoundingClientRect();
			const prompt = document
				.querySelector('[data-testid="battle-prompt"]')!
				.getBoundingClientRect();
			expect(feedback.top).toBeGreaterThanOrEqual(prompt.bottom - 0.5);
			expect(feedbackElement.scrollHeight).toBeGreaterThan(feedbackElement.clientHeight);
			expect(getComputedStyle(feedbackElement).overflowY).toBe('auto');
			expect(getComputedStyle(feedbackElement).pointerEvents).toBe('auto');
		} finally {
			await view.unmount();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it.each([752, 900, 959])(
		'keeps narrow battle feedback visible above the prompt at %i px',
		async (width) => {
			const viewport = { width: window.innerWidth, height: window.innerHeight };
			await page.viewport(width, 640);
			const snapshot = battleHarness(width, 640);
			holder.snapshot = {
				...snapshot,
				inventory: {
					...snapshot.inventory,
					feedback:
						'You cannot reach that cell because Lu is standing in the way and your remaining movement is not enough to circle around him this turn',
					feedbackIsRejection: true
				}
			};
			const view = render(Page);
			try {
				const feedback = document
					.querySelector<HTMLElement>('[data-testid="item-feedback"]')!
					.getBoundingClientRect();
				const prompt = document
					.querySelector<HTMLElement>('[data-testid="battle-prompt"]')!
					.getBoundingClientRect();
				expect(feedback.width).toBeGreaterThan(300);
				expect(feedback.left).toBeGreaterThanOrEqual(0);
				expect(feedback.right).toBeLessThanOrEqual(width);
				expect(feedback.bottom).toBeLessThanOrEqual(prompt.top + 0.5);
			} finally {
				await view.unmount();
				await page.viewport(viewport.width, viewport.height);
			}
		}
	);

	it('shows result rejection feedback inside the result scroll', async () => {
		const snapshot = battleHarness();
		holder.snapshot = {
			...snapshot,
			battle: {
				...snapshot.battle!,
				phase: 'result',
				step: null,
				result: { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 5 }
			},
			inventory: {
				...snapshot.inventory,
				feedback: 'Cannot use that now',
				feedbackIsRejection: true
			}
		};
		const view = render(Page);
		try {
			expect(document.querySelector('[data-testid="battle-result-feedback"]')?.textContent).toBe(
				'Cannot use that now'
			);
		} finally {
			await view.unmount();
		}
	});

	it('hides non-rejection feedback and shows the pause panel while paused in battle', async () => {
		const snapshot = battleHarness();
		holder.snapshot = {
			...snapshot,
			isPaused: true,
			inventory: { ...snapshot.inventory, feedback: 'Won: a prize', feedbackIsRejection: false }
		};
		const view = render(Page);
		try {
			expect(document.querySelector('[data-testid="battle-result-feedback"]')).toBeNull();
			const pause = document.querySelector('[data-testid="pause-panel"]');
			expect(pause).not.toBeNull();
			expect(pause?.textContent).toContain('Paused');
		} finally {
			await view.unmount();
		}
	});
});
