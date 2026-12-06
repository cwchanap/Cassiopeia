import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState, HudSnapshot } from '$lib/game/simulation/types';
import { computeWuxiaCameraPose, projectWorldToScreen } from '$lib/game/render/camera';
import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
import {
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	cloneRoster,
	sectTrainingYardCellCentre
} from '$lib/game/simulation/battle';
import { createBattleSession } from '$lib/game/simulation/battleSession';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import type { GameProgress } from './save';

const runtimeMocks = vi.hoisted(() => ({
	stepGame: vi.fn(),
	toHudSnapshot: vi.fn(() => ({}) as HudSnapshot),
	getSnapshot: vi.fn(),
	clear: vi.fn(),
	disposeInput: vi.fn(),
	render: vi.fn<() => WuxiaProjectionFrame | null>(() => null),
	disposeScene: vi.fn(),
	saveGameProgress: vi.fn(),
	loadGameProgress: vi.fn(),
	raf: null as FrameRequestCallback | null,
	pointer: null as ((kind: 'hover' | 'click' | 'exit', x: number, y: number) => void) | null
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
	createInputController: (
		_target: HTMLElement,
		_sequence: () => number,
		pointer: (kind: 'hover' | 'click' | 'exit', x: number, y: number) => void
	) => {
		runtimeMocks.pointer = pointer;
		return {
			getSnapshot: runtimeMocks.getSnapshot,
			setBattleActive: vi.fn(),
			clear: runtimeMocks.clear,
			dispose: runtimeMocks.disposeInput
		};
	}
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
		quest: { stepIndex: 0, stepProgress: 0 },
		roster: cloneRoster(DEFAULT_HERO_ROSTER)
	};
}

function createRuntime(onHudUpdate = vi.fn(), host = {} as HTMLElement) {
	const runtime = createGameRuntime({
		host,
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
		runtimeMocks.render.mockReset();
		runtimeMocks.render.mockReturnValue(null);
		runtimeMocks.pointer = null;
		runtimeMocks.saveGameProgress.mockReset();
		runtimeMocks.loadGameProgress.mockReturnValue(freshProgress());
	});

	it('maps a pointer through the last matching rendered battle frame', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: -5, z: -5 }, width: 12, depth: 12 }
		});
		let width = viewport.width;
		const host = {
			get clientWidth() {
				return width;
			},
			clientHeight: viewport.height,
			getBoundingClientRect: () => ({ left: 25, top: 40, width, height: viewport.height })
		} as HTMLElement;
		const runtime = createRuntime(vi.fn(), host);
		const pointer = runtimeMocks.pointer!;
		const screen = projectWorldToScreen({ x: 0.75, y: 0, z: -0.75 }, pose, viewport);
		pointer('click', 25 + screen.x, 40 + screen.y);
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session: {} as never };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame(1000);
		expect(runtimeMocks.stepGame.mock.calls[0][3]).toEqual([]);

		const outside = projectWorldToScreen({ x: 7.5, y: 0, z: 0 }, pose, viewport);
		expect(outside.inView).toBe(true);
		pointer('click', 25 + outside.x, 40 + outside.y);
		pointer('click', 24, 40 + screen.y);
		pointer('hover', 25 + screen.x, 40 + screen.y);
		pointer('click', 25 + screen.x, 40 + screen.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'hoverCell', cell: { x: 4, z: 3 } }, sequence: 1 },
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 4, z: 3 } }, sequence: 2 }
		]);

		width++;
		pointer('click', 25 + screen.x, 40 + screen.y);
		frame(3000);
		expect(runtimeMocks.stepGame.mock.calls[2][3]).toEqual([]);
		runtime.dispose();
	});

	it('emits pointerExit once when the pointer leaves the board or scene', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: -5, z: -5 }, width: 12, depth: 12 }
		});
		const host = {
			clientWidth: viewport.width,
			clientHeight: viewport.height,
			getBoundingClientRect: () => ({ left: 0, top: 0, ...viewport })
		} as HTMLElement;
		const runtime = createRuntime(vi.fn(), host);
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session: {} as never };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame(1000);

		const inside = projectWorldToScreen({ x: 0.75, y: 0, z: -0.75 }, pose, viewport);
		const outside = projectWorldToScreen({ x: 7.5, y: 0, z: 0 }, pose, viewport);
		expect(outside.inView).toBe(true);
		runtimeMocks.pointer!('hover', inside.x, inside.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'hoverCell', cell: { x: 4, z: 3 } }, sequence: 1 }
		]);

		runtimeMocks.pointer!('hover', outside.x, outside.y);
		frame(3000);
		expect(runtimeMocks.stepGame.mock.calls[2][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'pointerExit' }, sequence: 2 }
		]);
		runtimeMocks.pointer!('hover', outside.x, outside.y);
		frame(4000);
		expect(runtimeMocks.stepGame.mock.calls[3][3]).toEqual([]);

		runtimeMocks.pointer!('hover', inside.x, inside.y);
		frame(5000);
		runtimeMocks.pointer!('exit', outside.x, outside.y);
		frame(6000);
		expect(runtimeMocks.stepGame.mock.calls[5][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'pointerExit' }, sequence: 4 }
		]);
		runtime.dispose();
	});

	it('picks cells when the host has a fractional CSS bounding width', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const rect = { left: 0, top: 0, width: 959.6, height: 640 };
		const host = {
			clientWidth: viewport.width,
			clientHeight: viewport.height,
			getBoundingClientRect: () => rect
		} as HTMLElement;
		const runtime = createRuntime(vi.fn(), host);
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session: {} as never };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();
		const screen = projectWorldToScreen({ x: 0.75, y: 0, z: -0.75 }, pose, viewport);
		runtimeMocks.pointer!('click', (screen.x * rect.width) / viewport.width, screen.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 4, z: 3 } }, sequence: 1 }
		]);
		runtime.dispose();
	});

	it('maps a fighter body click to the legal line aim that includes the fighter', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const host = {
			clientWidth: viewport.width,
			clientHeight: viewport.height,
			getBoundingClientRect: () => ({ left: 0, top: 0, ...viewport })
		} as HTMLElement;
		const runtime = createRuntime(vi.fn(), host);
		const session = createBattleSession(
			createBattle(
				createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, createStarterItemProgress())
			).state,
			'first_day_spar'
		);
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.cell = { x: 3, z: 3 };
		session.shown.fighters.hero.cell = { ...hero.cell };
		session.selection = {
			...session.selection,
			mode: 'aim',
			cursor: { x: 4, z: 3 },
			moveId: 'piercing_thrust',
			aim: { x: 4, z: 3 }
		};
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();
		const position = sectTrainingYardCellCentre(session.shown.fighters.lu.cell);
		const body = projectWorldToScreen({ ...position, y: 1.1 }, pose, viewport);
		runtimeMocks.pointer!('click', body.x, body.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 4, z: 3 } }, sequence: 1 }
		]);
		runtime.dispose();
	});

	it('does not snap a hero body click to the hero cell in aim mode', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const host = {
			clientWidth: viewport.width,
			clientHeight: viewport.height,
			getBoundingClientRect: () => ({ left: 0, top: 0, ...viewport })
		} as HTMLElement;
		const runtime = createRuntime(vi.fn(), host);
		const session = createBattleSession(
			createBattle(
				createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, createStarterItemProgress())
			).state,
			'first_day_spar'
		);
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.cell = { x: 3, z: 3 };
		session.shown.fighters.hero.cell = { ...hero.cell };
		session.selection = { ...session.selection, mode: 'aim', moveId: 'piercing_thrust' };
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();
		const position = sectTrainingYardCellCentre(session.shown.fighters.hero.cell);
		const body = projectWorldToScreen({ ...position, y: 1.1 }, pose, viewport);
		runtimeMocks.pointer!('click', body.x, body.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 2, z: 2 } }, sequence: 1 }
		]);
		runtime.dispose();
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

	it('drops battle pause and keyboard edges while the HUD viewport is unsupported', () => {
		const viewport = { width: 1280, height: 360 };
		const host = {
			clientWidth: viewport.width,
			clientHeight: viewport.height,
			getBoundingClientRect: () => ({ left: 0, top: 0, ...viewport })
		} as HTMLElement;
		const isBattleViewportSupported = vi.fn(() => false);
		const runtime = createGameRuntime({
			host,
			onHudUpdate: vi.fn(),
			onError: vi.fn(),
			isBattleViewportSupported
		});
		runtime.start();
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session: {} as never };
		});
		frame(1000);
		expect(isBattleViewportSupported).not.toHaveBeenCalled();

		const snapshot = {
			...idleInput,
			pause: true,
			toggleInventory: true,
			battleIntents: [{ sequence: 4, intent: { type: 'guard' as const } }]
		};
		runtimeMocks.getSnapshot.mockReturnValue(snapshot);
		frame(2000);

		const [, input] = runtimeMocks.stepGame.mock.calls[1] as [GameState, typeof snapshot, number];
		expect(isBattleViewportSupported).toHaveBeenCalledWith(viewport);
		expect(input).toEqual({ ...snapshot, pause: false, battleIntents: [] });
		expect(input.toggleInventory).toBe(true);

		isBattleViewportSupported.mockReturnValue(true);
		frame(3000);
		expect(runtimeMocks.stepGame.mock.calls[2][1]).toBe(snapshot);
		expect(snapshot.pause).toBe(true);
		expect(snapshot.battleIntents).toHaveLength(1);
		runtime.dispose();
	});
});
