import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import {
	DEFAULT_HERO_ROSTER,
	FULL_ROSTER,
	cloneRoster
} from '$lib/game/simulation/battle/squadContent';
import { QUEST_STEPS } from '$lib/game/simulation/villageContent';
import type { GameProgress } from './save';
import { createGameRuntime } from './createGameRuntime';

const saveAdapter = vi.hoisted(() => ({
	loadGameProgress: vi.fn(),
	saveGameProgress: vi.fn()
}));

const browserMocks = vi.hoisted(() => ({
	getSnapshot: vi.fn(),
	clear: vi.fn(),
	disposeInput: vi.fn(),
	render: vi.fn(() => null),
	disposeScene: vi.fn(),
	raf: null as FrameRequestCallback | null
}));

vi.mock('$lib/game/runtime/save', () => saveAdapter);

vi.mock('$lib/game/input/createInputController', () => ({
	createInputController: () => ({
		getSnapshot: browserMocks.getSnapshot,
		setBattleActive: vi.fn(),
		clear: browserMocks.clear,
		dispose: browserMocks.disposeInput
	})
}));

vi.mock('$lib/game/render/createWuxiaScene', () => ({
	createWuxiaScene: () => ({
		render: browserMocks.render,
		dispose: browserMocks.disposeScene
	})
}));

function freshProgress(): GameProgress {
	return {
		items: createStarterItemProgress(),
		quest: { stepIndex: 0, stepProgress: 0 },
		roster: cloneRoster(DEFAULT_HERO_ROSTER)
	};
}

function createRuntime(onHudUpdate = vi.fn()) {
	const runtime = createGameRuntime({
		host: {} as HTMLElement,
		onHudUpdate,
		onError: vi.fn()
	});
	runtime.start();
	return runtime;
}

function frame(now = 1000): void {
	const callback = browserMocks.raf;
	if (!callback) throw new Error('runtime did not request an animation frame');
	browserMocks.raf = null;
	callback(now);
}

describe('game runtime progress persistence', () => {
	beforeEach(() => {
		vi.stubGlobal('window', {
			requestAnimationFrame: vi.fn((callback: FrameRequestCallback) => {
				browserMocks.raf = callback;
				return 1;
			}),
			cancelAnimationFrame: vi.fn()
		});
		browserMocks.getSnapshot.mockReset();
		browserMocks.getSnapshot.mockReturnValue({
			moveX: 0,
			moveZ: 0,
			dash: false,
			interact: false,
			pause: false,
			toggleInventory: false,
			battleIntents: [],
			reducedMotion: true
		});
		saveAdapter.loadGameProgress.mockReturnValue(freshProgress());
		saveAdapter.saveGameProgress.mockReset();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('loads saved items and quest into the initial state', () => {
		saveAdapter.loadGameProgress.mockReturnValue({
			items: createStarterItemProgress(),
			quest: { stepIndex: 1, stepProgress: 0 }
		});
		const onHudUpdate = vi.fn();

		createRuntime(onHudUpdate);

		expect(onHudUpdate).toHaveBeenCalled();
		expect(onHudUpdate.mock.calls[0][0].objective).toBe(QUEST_STEPS[1].instruction);
		expect(onHudUpdate.mock.calls[0][0].mode).toBe('explore');
	});

	it('publishes initial and queued HUD updates without a projection frame', () => {
		const onHudUpdate = vi.fn();
		const runtime = createRuntime(onHudUpdate);

		expect(onHudUpdate.mock.calls[0]).toHaveLength(1);
		runtime.closeInventory();
		frame();

		expect(onHudUpdate.mock.calls.at(-1)).toHaveLength(1);
	});

	it('skips writes while items and quest are unchanged', () => {
		const runtime = createRuntime();

		frame();
		runtime.closeInventory();
		frame(2000);

		expect(saveAdapter.saveGameProgress).not.toHaveBeenCalled();
	});

	it('loads the saved roster and writes it with changed progress', () => {
		const roster = cloneRoster(FULL_ROSTER);
		roster[1] = { ...roster[1], externalArtId: 'willow_darts' };
		saveAdapter.loadGameProgress.mockReturnValue({
			items: createStarterItemProgress(),
			quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
			roster
		});
		const runtime = createRuntime();

		runtime.assignQuickSlot(3, 'lesser_qi_pill');
		frame();

		expect(saveAdapter.saveGameProgress).toHaveBeenCalledTimes(1);
		const saved = saveAdapter.saveGameProgress.mock.calls[0][0];
		expect(Object.keys(saved).sort()).toEqual(['items', 'quest', 'roster']);
		expect(saved.roster).toEqual(roster);
		expect(saved.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	});

	it('retries changed item progress after a failed save', () => {
		saveAdapter.saveGameProgress.mockReturnValueOnce(false).mockReturnValueOnce(true);

		const runtime = createRuntime();

		runtime.assignQuickSlot(3, 'lesser_qi_pill');
		frame();
		expect(saveAdapter.saveGameProgress).toHaveBeenCalledTimes(1);
		expect(saveAdapter.saveGameProgress.mock.calls[0][0].quest).toEqual({
			stepIndex: 0,
			stepProgress: 0
		});

		runtime.closeInventory();
		frame(2000);
		expect(saveAdapter.saveGameProgress).toHaveBeenCalledTimes(2);
		expect(saveAdapter.saveGameProgress.mock.calls[1][0].items.quickSlots[3]).toBe(
			'lesser_qi_pill'
		);
	});
});
