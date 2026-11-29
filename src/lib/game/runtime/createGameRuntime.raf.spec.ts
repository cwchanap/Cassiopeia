import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState, HudSnapshot } from '$lib/game/simulation/types';
import type { GameProgress } from './save';

const runtimeMocks = vi.hoisted(() => ({
	stepGame: vi.fn(),
	toHudSnapshot: vi.fn(() => ({}) as HudSnapshot),
	getSnapshot: vi.fn(),
	clear: vi.fn(),
	disposeInput: vi.fn(),
	render: vi.fn(() => null),
	disposeScene: vi.fn(),
	saveGameProgress: vi.fn(),
	loadGameProgress: vi.fn(),
	raf: null as FrameRequestCallback | null
}));

vi.mock('$lib/game/runtime/save', () => ({
	loadGameProgress: runtimeMocks.loadGameProgress,
	saveGameProgress: runtimeMocks.saveGameProgress
}));

vi.mock('$lib/game/simulation/state', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/simulation/state')>();
	return {
		...actual,
		stepGame: runtimeMocks.stepGame,
		toHudSnapshot: runtimeMocks.toHudSnapshot
	};
});

vi.mock('$lib/game/input/createInputController', () => ({
	createInputController: () => ({
		getSnapshot: runtimeMocks.getSnapshot,
		clear: runtimeMocks.clear,
		dispose: runtimeMocks.disposeInput
	})
}));

vi.mock('$lib/game/render/createWuxiaScene', () => ({
	createWuxiaScene: () => ({
		render: runtimeMocks.render,
		dispose: runtimeMocks.disposeScene
	})
}));

import { createGameRuntime } from './createGameRuntime';

const idleInput = {
	moveX: 0,
	moveZ: 0,
	dash: false,
	interact: false,
	pause: false,
	toggleInventory: false,
	battleIntents: [],
	reducedMotion: true
};

function freshProgress(): GameProgress {
	return {
		items: {
			version: 1,
			inventory: {},
			equipment: { weapon: null, robe: null, accessory: null },
			quickSlots: { 1: null, 2: null, 3: null },
			rewardSeed: 7,
			lastReward: null
		},
		quest: { stepIndex: 0, stepProgress: 0 }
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
	const callback = runtimeMocks.raf;
	if (!callback) throw new Error('runtime did not request an animation frame');
	runtimeMocks.raf = null;
	callback(now);
}

describe('game runtime frame ordering', () => {
	beforeEach(() => {
		vi.stubGlobal('window', {
			requestAnimationFrame: vi.fn((callback: FrameRequestCallback) => {
				runtimeMocks.raf = callback;
				return 1;
			}),
			cancelAnimationFrame: vi.fn()
		});
		runtimeMocks.stepGame.mockReset();
		runtimeMocks.toHudSnapshot.mockClear();
		runtimeMocks.getSnapshot.mockReset();
		runtimeMocks.getSnapshot.mockReturnValue(idleInput);
		runtimeMocks.clear.mockReset();
		runtimeMocks.render.mockClear();
		runtimeMocks.saveGameProgress.mockReset();
		runtimeMocks.loadGameProgress.mockReturnValue(freshProgress());
	});

	it('queues HUD commands into the same RAF step with a shared arrival sequence', () => {
		const runtime = createRuntime();
		const snapshot = {
			...idleInput,
			moveX: 1,
			battleIntents: [{ sequence: 2, intent: { type: 'cursor', dx: 1, dz: 0 } }]
		};
		runtimeMocks.getSnapshot.mockReturnValue(snapshot);

		runtime.battleIntent({ type: 'moveMode' });
		expect(runtimeMocks.stepGame).not.toHaveBeenCalled();

		frame();

		expect(runtimeMocks.stepGame).toHaveBeenCalledTimes(1);
		const [, input, , commands] = runtimeMocks.stepGame.mock.calls[0] as [
			GameState,
			typeof snapshot,
			number,
			unknown[]
		];
		expect(input).toBe(snapshot);
		expect(commands).toEqual([{ type: 'battleIntent', intent: { type: 'moveMode' }, sequence: 1 }]);
		expect(runtimeMocks.render).toHaveBeenCalledTimes(1);
		runtime.dispose();
	});

	it('clears input on battle enter, Retry and Return', () => {
		const runtime = createRuntime();
		const sessionA = { battle: {}, shown: {} } as never;
		const sessionB = { battle: {}, shown: {} } as never;

		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session: sessionA };
		});
		frame(1000);
		expect(runtimeMocks.clear).toHaveBeenCalledTimes(1);

		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session: sessionB };
		});
		frame(2000);
		expect(runtimeMocks.clear).toHaveBeenCalledTimes(2);

		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'explore' };
		});
		frame(3000);
		expect(runtimeMocks.clear).toHaveBeenCalledTimes(3);

		runtime.dispose();
	});

	it('does not clear input on an ordinary battle frame', () => {
		const runtime = createRuntime();
		const session = { battle: {}, shown: {} } as never;
		runtimeMocks.stepGame.mockImplementation((state: GameState) => {
			if (state.mode.kind !== 'battle') state.mode = { kind: 'battle', session };
		});

		frame(1000);
		expect(runtimeMocks.clear).toHaveBeenCalledTimes(1);
		frame(2000);
		expect(runtimeMocks.clear).toHaveBeenCalledTimes(1);

		runtime.dispose();
	});
});
