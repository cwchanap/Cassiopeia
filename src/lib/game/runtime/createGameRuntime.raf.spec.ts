import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState, HudSnapshot } from '$lib/game/simulation/types';
import {
	computeWuxiaCameraPose,
	projectWorldToScreen,
	unprojectToGround
} from '$lib/game/render/camera';
import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
import {
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	FULL_ROSTER,
	cloneRoster,
	BAMBOO_SHRINE_GROVE_BOARD,
	boardFrame,
	joinDisciple,
	sectTrainingYardCellAt,
	sectTrainingYardCellCentre,
	SECT_TRAINING_YARD_BOARD
} from '$lib/game/simulation/battle';
import { createBattleSession } from '$lib/game/simulation/battleSession';
import { createDeploymentSession } from '$lib/game/simulation/deployment';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import { equipArt, inspectArt } from '$lib/game/simulation/arts';
import type { GameProgress } from '$lib/game/simulation/types';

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

vi.mock('$lib/game/runtime/save', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/runtime/save')>();
	return {
		...actual,
		loadGameProgress: runtimeMocks.loadGameProgress,
		saveGameProgress: runtimeMocks.saveGameProgress
	};
});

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
	toggleArts: false,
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
		questLines: createInitialQuestLines(),
		roster: cloneRoster(DEFAULT_HERO_ROSTER),
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		cultivation: 0,
		artMastery: {},
		firstWinsClaimed: []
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

function createMemoryStorage(): Storage {
	const values = new Map<string, string>();
	return {
		get length() {
			return values.size;
		},
		clear() {
			values.clear();
		},
		getItem(key: string) {
			return values.get(key) ?? null;
		},
		key(index: number) {
			return Array.from(values.keys())[index] ?? null;
		},
		removeItem(key: string) {
			values.delete(key);
		},
		setItem(key: string, value: string) {
			values.set(key, value);
		}
	};
}

describe('game runtime frame ordering', () => {
	beforeEach(() => {
		vi.stubGlobal('window', {
			requestAnimationFrame: vi.fn((callback: FrameRequestCallback) => {
				runtimeMocks.raf = callback;
				return 1;
			}),
			cancelAnimationFrame: vi.fn(),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn()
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

	it('loads persisted library, seen arts and claims without rewriting them', () => {
		runtimeMocks.loadGameProgress.mockReturnValue({
			...freshProgress(),
			learnedArtIds: ['stone_palm'],
			seenArtIds: ['sect_sword_form', 'sect_breathing', 'stone_palm'],
			firstWinsClaimed: ['practice_spar']
		});
		const runtime = createRuntime();

		frame();

		const state = runtimeMocks.stepGame.mock.calls[0][0] as GameState;
		expect(state.learnedArtIds).toEqual(['stone_palm']);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing', 'stone_palm']);
		expect(state.firstWinsClaimed).toEqual(['practice_spar']);
		expect(runtimeMocks.saveGameProgress).not.toHaveBeenCalled();
		runtime.dispose();
	});

	it('writes learned, seen, claimed and quick-slot changes in one progress write', () => {
		const runtime = createRuntime();
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.learnedArtIds.push('stone_palm');
			state.seenArtIds.push('stone_palm');
			state.firstWinsClaimed.push('practice_spar');
			state.items.quickSlots[2] = 'lesser_qi_pill';
		});

		frame();

		expect(runtimeMocks.saveGameProgress).toHaveBeenCalledTimes(1);
		const saved = runtimeMocks.saveGameProgress.mock.calls[0][0];
		expect(saved.learnedArtIds).toEqual(['stone_palm']);
		expect(saved.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing', 'stone_palm']);
		expect(saved.firstWinsClaimed).toEqual(['practice_spar']);
		expect(saved.items.quickSlots[2]).toBe('lesser_qi_pill');
		for (const key of ['overlay', 'mode', 'paused', 'itemFeedback', 'encounterId', 'session']) {
			expect(saved).not.toHaveProperty(key);
		}
		runtime.dispose();
	});

	it('persists an accepted art loadout change once and round-trips the library', async () => {
		const actualSave =
			await vi.importActual<typeof import('$lib/game/runtime/save')>('$lib/game/runtime/save');
		const storage = createMemoryStorage();
		runtimeMocks.saveGameProgress.mockImplementation((progress: GameProgress) =>
			actualSave.saveGameProgress(progress, storage)
		);
		const runtime = createRuntime();
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.learnedArtIds.push('stone_palm');
			state.roster = joinDisciple(state.roster, 'lan');
			expect(equipArt(state, 'lan', 'stone_palm').accepted).toBe(true);
			expect(inspectArt(state, 'stone_palm').accepted).toBe(true);
		});

		frame();

		expect(runtimeMocks.saveGameProgress).toHaveBeenCalledTimes(1);
		const saved = runtimeMocks.saveGameProgress.mock.calls[0][0] as GameProgress;
		expect(saved.learnedArtIds).toEqual(['stone_palm']);
		expect(saved.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing', 'stone_palm']);
		expect(saved.roster.find((entry) => entry.discipleId === 'lan')).toMatchObject({
			externalArtId: 'stone_palm',
			internalArtId: 'flowing_cloud_steps'
		});

		const reloaded = actualSave.loadGameProgress(storage);
		expect(reloaded.learnedArtIds).toEqual(['stone_palm']);
		// The save preserves live order; loading normalizes to catalog order.
		expect(reloaded.seenArtIds).toEqual(['sect_sword_form', 'stone_palm', 'sect_breathing']);
		expect(reloaded.roster).toEqual(saved.roster);
		runtime.dispose();
	});

	it('does not write when arts commands are rejected', () => {
		const runtime = createRuntime();
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			const rosterBefore = structuredClone(state.roster);
			expect(equipArt(state, 'hero', 'stone_palm').accepted).toBe(false);
			expect(inspectArt(state, 'willow_darts').accepted).toBe(false);
			expect(state.roster).toEqual(rosterBefore);
			expect(state.learnedArtIds).toEqual([]);
			expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
		});

		frame();

		expect(runtimeMocks.saveGameProgress).not.toHaveBeenCalled();
		runtime.dispose();
	});

	it('does not write for transient overlay, feedback or battle-mode changes', () => {
		const runtime = createRuntime();
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.overlay = 'arts';
			state.itemFeedback = 'Cannot equip items right now';
			state.itemFeedbackRemaining = 2;
			state.paused = true;
			state.mode = {
				kind: 'battle',
				session: { phase: 'deployment', encounterId: 'practice_spar' } as never
			};
		});

		frame();

		expect(runtimeMocks.saveGameProgress).not.toHaveBeenCalled();
		runtime.dispose();
	});

	it('clamps a zero-sized host before asking whether the battle viewport is supported', () => {
		const host = {
			clientWidth: 0,
			clientHeight: 0,
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 })
		} as HTMLElement;
		const seen: { width: number; height: number }[] = [];
		const runtime = createGameRuntime({
			host,
			onHudUpdate: vi.fn(),
			onError: vi.fn(),
			isBattleViewportSupported: (viewport) => {
				seen.push(viewport);
				return true;
			}
		});
		runtime.start();
		runtimeMocks.stepGame.mockImplementation((state: GameState) => {
			state.mode = {
				kind: 'battle',
				session: { phase: 'deployment', encounterId: 'practice_spar' } as never
			};
		});

		frame();
		frame(2000);
		expect(seen).toContainEqual({ width: 1, height: 1 });
		runtime.dispose();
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
			state.mode = {
				kind: 'battle',
				session: { phase: 'deployment', encounterId: 'practice_spar' } as never
			};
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

	it('maps a pointer onto the grove board while the bandits battle is active', () => {
		const viewport = { width: 960, height: 640 };
		const centre = boardFrame(BAMBOO_SHRINE_GROVE_BOARD).centre;
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre, active: centre, width: 15, depth: 12 }
		});
		const host = {
			clientWidth: viewport.width,
			clientHeight: viewport.height,
			getBoundingClientRect: () => ({
				left: 25,
				top: 40,
				width: viewport.width,
				height: viewport.height
			})
		} as HTMLElement;
		const runtime = createRuntime(vi.fn(), host);
		const pointer = runtimeMocks.pointer!;
		const world = sectTrainingYardCellCentre({ x: 5, z: 5 }, BAMBOO_SHRINE_GROVE_BOARD);
		const screen = projectWorldToScreen({ x: world.x, y: 0, z: world.z }, pose, viewport);
		pointer('click', 25 + screen.x, 40 + screen.y);
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = {
				kind: 'battle',
				session: { phase: 'deployment', encounterId: 'bandits_at_the_gate' } as never
			};
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame(1000);
		expect(runtimeMocks.stepGame.mock.calls[0][3]).toEqual([]);

		pointer('click', 25 + screen.x, 40 + screen.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 5, z: 5 } }, sequence: 1 }
		]);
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
			state.mode = {
				kind: 'battle',
				session: { phase: 'deployment', encounterId: 'practice_spar' } as never
			};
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
			state.mode = {
				kind: 'battle',
				session: { phase: 'deployment', encounterId: 'practice_spar' } as never
			};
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
		const position = sectTrainingYardCellCentre(
			session.shown.fighters.lu.cell,
			SECT_TRAINING_YARD_BOARD
		);
		const body = projectWorldToScreen({ ...position, y: 1.1 }, pose, viewport);
		const groundCell = sectTrainingYardCellAt(
			unprojectToGround(body, pose, viewport)!,
			SECT_TRAINING_YARD_BOARD
		);
		expect(groundCell).not.toEqual({ x: 4, z: 3 });

		session.shown.fighters.lu.health = 0;
		runtimeMocks.pointer!('click', body.x, body.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: groundCell }, sequence: 1 }
		]);

		session.shown.fighters.lu.health = 100;
		runtimeMocks.pointer!('click', body.x, body.y);
		frame(3000);
		expect(runtimeMocks.stepGame.mock.calls[2][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 4, z: 3 } }, sequence: 2 }
		]);
		runtime.dispose();
	});

	it('keeps an exact legal ground aim when another fighter body projects closer', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const runtime = createRuntime(vi.fn(), battleHost(viewport));
		const battle = createBattle(
			createEncounterSetup(
				'practice_spar',
				{ hero: { x: 4, z: 3 } },
				FULL_ROSTER,
				createStarterItemProgress()
			)
		).state;
		battle.fighters.find((fighter) => fighter.id === 'practice_palm_1')!.cell = { x: 4, z: 2 };
		battle.turnOrder = ['hero', ...battle.turnOrder.filter((id) => id !== 'hero')];
		battle.turnIndex = 0;
		battle.hasMoved = false;
		battle.hasActed = false;
		const session = createBattleSession(battle, 'practice_spar');
		session.selection = {
			...session.selection,
			mode: 'aim',
			cursor: { x: 4, z: 2 },
			moveId: 'sword_cut',
			aim: { x: 4, z: 2 }
		};
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();

		const clickedGround = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre({ x: 4, z: 2 }, SECT_TRAINING_YARD_BOARD), y: 0 },
			pose,
			viewport
		);
		const palmOneBody = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre({ x: 4, z: 2 }, SECT_TRAINING_YARD_BOARD), y: 1.1 },
			pose,
			viewport
		);
		const palmTwoBody = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre({ x: 5, z: 3 }, SECT_TRAINING_YARD_BOARD), y: 1.1 },
			pose,
			viewport
		);
		const snapRadius = (0.65 * viewport.height) / pose.viewHeight;
		expect(
			sectTrainingYardCellAt(
				unprojectToGround(clickedGround, pose, viewport)!,
				SECT_TRAINING_YARD_BOARD
			)
		).toEqual({
			x: 4,
			z: 2
		});
		expect(
			Math.hypot(clickedGround.x - palmTwoBody.x, clickedGround.y - palmTwoBody.y)
		).toBeLessThan(snapRadius);
		expect(
			Math.hypot(clickedGround.x - palmOneBody.x, clickedGround.y - palmOneBody.y)
		).toBeGreaterThan(snapRadius);

		runtimeMocks.pointer!('hover', clickedGround.x, clickedGround.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'hoverCell', cell: { x: 4, z: 2 } }, sequence: 1 }
		]);
		runtimeMocks.pointer!('click', clickedGround.x, clickedGround.y);
		frame(3000);
		expect(runtimeMocks.stepGame.mock.calls[2][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 4, z: 2 } }, sequence: 2 }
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
		const position = sectTrainingYardCellCentre(
			session.shown.fighters.hero.cell,
			SECT_TRAINING_YARD_BOARD
		);
		const body = projectWorldToScreen({ ...position, y: 1.1 }, pose, viewport);
		runtimeMocks.pointer!('click', body.x, body.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 2, z: 2 } }, sequence: 1 }
		]);
		runtime.dispose();
	});

	// A squad practice fixture where the hero acts first from (1,3), Lu is an ally directly in
	// front at (2,3) and one enemy waits behind him at (3,3).
	function createCrowdedAimSession() {
		const battle = createBattle(
			createEncounterSetup(
				'practice_spar',
				{ hero: { x: 1, z: 3 }, lu: { x: 2, z: 3 } },
				FULL_ROSTER,
				createStarterItemProgress()
			)
		).state;
		const senior = battle.fighters.find((fighter) => fighter.id === 'practice_senior')!;
		senior.cell = { x: 3, z: 3 };
		battle.turnOrder = ['hero', ...battle.turnOrder.filter((id) => id !== 'hero')];
		battle.turnIndex = 0;
		battle.hasMoved = false;
		battle.hasActed = false;
		const session = createBattleSession(battle, 'practice_spar');
		session.selection = {
			...session.selection,
			mode: 'aim',
			cursor: { x: 2, z: 3 },
			moveId: 'piercing_thrust',
			aim: { x: 2, z: 3 }
		};
		return session;
	}

	function battleHost(viewport: { width: number; height: number }) {
		return {
			clientWidth: viewport.width,
			clientHeight: viewport.height,
			getBoundingClientRect: () => ({ left: 0, top: 0, ...viewport })
		} as HTMLElement;
	}

	it('snaps past a nearer ineligible ally to the legal aim that includes the enemy', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const runtime = createRuntime(vi.fn(), battleHost(viewport));
		const session = createCrowdedAimSession();
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();

		const ally = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		const enemy = session.battle.fighters.find((fighter) => fighter.id === 'practice_senior')!;
		const allyBody = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre(ally.cell, SECT_TRAINING_YARD_BOARD), y: 1.1 },
			pose,
			viewport
		);
		const enemyBody = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre(enemy.cell, SECT_TRAINING_YARD_BOARD), y: 1.1 },
			pose,
			viewport
		);
		// The click sits between the two bodies, so the nearer ally would consume the closest
		// body budget if it were measured before its legal aim lookup.
		const click = { x: (allyBody.x + enemyBody.x) / 2, y: (allyBody.y + enemyBody.y) / 2 };
		const ground = unprojectToGround(click, pose, viewport)!;
		expect(sectTrainingYardCellAt(ground, SECT_TRAINING_YARD_BOARD)).not.toEqual({ x: 2, z: 3 });
		runtimeMocks.pointer!('click', click.x, click.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'clickCell', cell: { x: 2, z: 3 } }, sequence: 1 }
		]);
		runtime.dispose();
	});

	it('ignores an ally body with no legal aim and falls back to the ground cell', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const runtime = createRuntime(vi.fn(), battleHost(viewport));
		const session = createCrowdedAimSession();
		// Move the sole line target out of every aim so the clicked ally matches nothing.
		session.battle.fighters.find((fighter) => fighter.id === 'practice_senior')!.cell = {
			x: 7,
			z: 7
		};
		const ally = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();

		const allyBody = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre(ally.cell, SECT_TRAINING_YARD_BOARD), y: 1.1 },
			pose,
			viewport
		);
		const ground = unprojectToGround(allyBody, pose, viewport)!;
		const groundCell = sectTrainingYardCellAt(ground, SECT_TRAINING_YARD_BOARD);
		runtimeMocks.pointer!('click', allyBody.x, allyBody.y);
		frame(2000);
		expect(groundCell).not.toBeNull();
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{
				type: 'battleIntent',
				intent: { type: 'clickCell', cell: groundCell! },
				sequence: 1
			}
		]);
		runtime.dispose();
	});

	it('picks deployment cells from the last rendered frame', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const runtime = createRuntime(vi.fn(), battleHost(viewport));
		const session = createDeploymentSession('practice_spar');
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();

		const target = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre({ x: 2, z: 2 }, SECT_TRAINING_YARD_BOARD), y: 0 },
			pose,
			viewport
		);
		runtimeMocks.pointer!('hover', target.x, target.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([
			{ type: 'battleIntent', intent: { type: 'hoverCell', cell: { x: 2, z: 2 } }, sequence: 1 }
		]);
		runtime.dispose();
	});

	it('drops pointer picks once the last battle frame is stale or missing', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const runtime = createRuntime(vi.fn(), battleHost(viewport));
		const deployment = createDeploymentSession('practice_spar');
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session: deployment };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();

		// Return clears the battle frame; a pointer event between frames must not replay it.
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'explore' };
		});
		runtimeMocks.render.mockReturnValue(null);
		frame(2000);

		const target = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre({ x: 2, z: 2 }, SECT_TRAINING_YARD_BOARD), y: 0 },
			pose,
			viewport
		);
		runtimeMocks.pointer!('click', target.x, target.y);
		frame(3000);
		expect(runtimeMocks.stepGame.mock.calls[2][3]).toEqual([]);
		runtime.dispose();
	});

	it('drops pointer picks while the battle viewport is unsupported', () => {
		const viewport = { width: 960, height: 640 };
		const pose = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			battle: { centre: { x: 0, z: 0 }, active: { x: 0, z: 0 }, width: 12, depth: 12 }
		});
		const isBattleViewportSupported = vi.fn(() => false);
		const host = battleHost(viewport);
		const runtime = createGameRuntime({
			host,
			onHudUpdate: vi.fn(),
			onError: vi.fn(),
			isBattleViewportSupported
		});
		runtime.start();
		const session = createDeploymentSession('practice_spar');
		runtimeMocks.stepGame.mockImplementationOnce((state: GameState) => {
			state.mode = { kind: 'battle', session };
		});
		runtimeMocks.render.mockReturnValue({ pose, viewport });
		frame();

		const target = projectWorldToScreen(
			{ ...sectTrainingYardCellCentre({ x: 2, z: 2 }, SECT_TRAINING_YARD_BOARD), y: 0 },
			pose,
			viewport
		);
		runtimeMocks.pointer!('click', target.x, target.y);
		frame(2000);
		expect(runtimeMocks.stepGame.mock.calls[1][3]).toEqual([]);
		expect(isBattleViewportSupported).toHaveBeenCalledWith(viewport, 'deployment');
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

	it('queues the arts HUD commands into the same RAF step', () => {
		const runtime = createRuntime();

		runtime.toggleArts();
		runtime.closeArts();
		runtime.readManual('manual_stone_palm');
		runtime.equipArt('hero', 'stone_palm');
		runtime.inspectArt('stone_palm');
		frame();

		expect(runtimeMocks.stepGame.mock.calls[0][3]).toEqual([
			{ type: 'toggleArts' },
			{ type: 'closeArts' },
			{ type: 'readManual', itemId: 'manual_stone_palm' },
			{ type: 'equipArt', discipleId: 'hero', artId: 'stone_palm' },
			{ type: 'inspectArt', artId: 'stone_palm' }
		]);
		runtime.dispose();
	});

	it('clears held input when stepGame reports an overlay transition', () => {
		const runtime = createRuntime();

		runtimeMocks.stepGame.mockImplementationOnce(() => true);
		frame(1000);
		expect(runtimeMocks.clear).toHaveBeenCalledTimes(1);

		runtimeMocks.stepGame.mockImplementationOnce(() => false);
		frame(2000);
		expect(runtimeMocks.clear).toHaveBeenCalledTimes(1);

		runtime.dispose();
	});

	it('clears input on battle enter, Retry and Return', () => {
		const runtime = createRuntime();
		const sessionA = { phase: 'combat', battle: {}, shown: {} } as never;
		const sessionB = { phase: 'combat', battle: {}, shown: {} } as never;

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
		const session = { phase: 'combat', battle: {}, shown: {} } as never;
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
			state.mode = { kind: 'battle', session: { phase: 'combat' } as never };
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

		const [, input] = runtimeMocks.stepGame.mock.calls[1] as [
			GameState,
			typeof snapshot,
			number,
			unknown[]
		];
		expect(isBattleViewportSupported).toHaveBeenCalledWith(viewport, 'combat');
		expect(input).toEqual({ ...snapshot, pause: false, battleIntents: [] });
		expect(input.toggleInventory).toBe(true);

		// HUD gameplay commands are shared with keyboard edges and must be dropped too.
		runtime.battleIntent({ type: 'guard' });
		frame(3000);
		expect(runtimeMocks.stepGame.mock.calls[2][3]).toEqual([]);

		isBattleViewportSupported.mockReturnValue(true);
		frame(4000);
		expect(runtimeMocks.stepGame.mock.calls[3][1]).toBe(snapshot);
		expect(snapshot.pause).toBe(true);
		expect(snapshot.battleIntents).toHaveLength(1);
		runtime.dispose();
	});
});
