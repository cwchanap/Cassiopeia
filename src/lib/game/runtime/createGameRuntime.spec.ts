import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import {
	DEFAULT_HERO_ROSTER,
	FULL_ROSTER,
	cloneRoster,
	joinDisciple
} from '$lib/game/simulation/battle';
import { getVillager, QUEST_STEPS } from '$lib/game/simulation/villageContent';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import type { BattleIntent } from '$lib/game/simulation/types';
import type { GameProgress } from '$lib/game/simulation/types';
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

vi.mock('$lib/game/runtime/save', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/runtime/save')>();
	return {
		...actual,
		loadGameProgress: saveAdapter.loadGameProgress,
		saveGameProgress: saveAdapter.saveGameProgress
	};
});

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
		questLines: createInitialQuestLines(),
		roster: cloneRoster(DEFAULT_HERO_ROSTER),
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		cultivation: 0,
		artMastery: {},
		firstWinsClaimed: []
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
			cancelAnimationFrame: vi.fn(),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn()
		});
		browserMocks.getSnapshot.mockReset();
		browserMocks.clear.mockReset();
		browserMocks.getSnapshot.mockReturnValue({
			moveX: 0,
			moveZ: 0,
			dash: false,
			interact: false,
			pause: false,
			toggleInventory: false,
			toggleArts: false,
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
			...freshProgress(),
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

	it('does not write for a rejected item command', () => {
		const runtime = createRuntime();

		runtime.equipItem('jade_breathing_charm');
		frame();

		expect(saveAdapter.saveGameProgress).not.toHaveBeenCalled();
	});

	it('opens and closes the arts scroll through the queued runtime commands', () => {
		const onHudUpdate = vi.fn();
		const runtime = createRuntime(onHudUpdate);
		const latest = () => onHudUpdate.mock.calls.at(-1)![0];

		runtime.toggleArts();
		frame();
		expect(latest().overlay).toBe('arts');

		// Re-inspecting a seen art is accepted and writes nothing, but stays silent.
		runtime.inspectArt('sect_sword_form');
		frame(2000);
		expect(latest().inventory.feedback).toBe('Arts scroll opened');

		runtime.closeArts();
		frame(3000);
		expect(latest().overlay).toBeNull();
		expect(latest().inventory.feedback).toBe('Arts scroll closed');
	});

	it('clears held movement when an overlay opens and closes in one frame', () => {
		const onHudUpdate = vi.fn();
		const runtime = createRuntime(onHudUpdate);
		const input = {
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
		browserMocks.getSnapshot.mockImplementation(() => ({ ...input }));
		browserMocks.clear.mockImplementation(() => {
			input.moveX = 0;
			input.moveZ = 0;
			input.toggleArts = false;
		});
		const latest = () => onHudUpdate.mock.calls.at(-1)![0];

		input.moveX = 1;
		runtime.toggleArts();
		input.toggleArts = true;
		frame();

		// The arts command opened and the U edge closed it again: final equals initial.
		expect(latest().overlay).toBeNull();
		expect(browserMocks.clear).toHaveBeenCalledTimes(1);

		const start = latest().playerPosition;
		frame(2000);
		expect(latest().playerPosition).toEqual(start);
	});

	it('does not write when arts commands change no progress', () => {
		const runtime = createRuntime();

		runtime.readManual('manual_stone_palm');
		runtime.inspectArt('sect_sword_form');
		runtime.equipArt('hero', 'stone_palm');
		frame();

		expect(saveAdapter.saveGameProgress).not.toHaveBeenCalled();
	});

	it('loads the saved roster, library, seen arts and claims and writes them with changed progress', () => {
		const roster = cloneRoster(FULL_ROSTER);
		roster[4] = { ...roster[4], externalArtId: 'stone_palm' };
		const learnedArtIds: GameProgress['learnedArtIds'] = ['stone_palm'];
		const seenArtIds: GameProgress['seenArtIds'] = ['sect_sword_form', 'stone_palm'];
		const firstWinsClaimed: GameProgress['firstWinsClaimed'] = ['practice_spar'];
		saveAdapter.loadGameProgress.mockReturnValue({
			items: createStarterItemProgress(),
			quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
			questLines: createInitialQuestLines(),
			roster,
			learnedArtIds: [...learnedArtIds],
			seenArtIds: [...seenArtIds],
			cultivation: 0,
			artMastery: {},
			firstWinsClaimed: [...firstWinsClaimed]
		});
		const runtime = createRuntime();

		runtime.assignQuickSlot(3, 'lesser_qi_pill');
		frame();

		expect(saveAdapter.saveGameProgress).toHaveBeenCalledTimes(1);
		const saved = saveAdapter.saveGameProgress.mock.calls[0][0];
		expect(Object.keys(saved).sort()).toEqual([
			'artMastery',
			'cultivation',
			'firstWinsClaimed',
			'items',
			'learnedArtIds',
			'quest',
			'questLines',
			'roster',
			'seenArtIds'
		]);
		expect(saved.roster).toEqual(roster);
		expect(saved.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(saved.learnedArtIds).toEqual([...learnedArtIds]);
		expect(saved.seenArtIds).toEqual([...seenArtIds]);
		expect(saved.firstWinsClaimed).toEqual([...firstWinsClaimed]);
	});

	it('writes the won quest and roster from an active battle frame without session data', () => {
		saveAdapter.loadGameProgress.mockReturnValue({
			...freshProgress(),
			quest: { stepIndex: 4, stepProgress: 0 }
		});
		const onHudUpdate = vi.fn();
		const runtime = createRuntime(onHudUpdate);
		const latest = () => onHudUpdate.mock.calls.at(-1)![0];
		const input = {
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
		browserMocks.getSnapshot.mockImplementation(() => ({ ...input }));
		let now = 1000;
		const stepFrame = () => {
			now += 16;
			frame(now);
		};

		// Walk from spawn to Lu's post, then start the spar through his dialogue.
		const lu = getVillager('senior_brother_lu');
		for (let tick = 0; tick < 2000 && latest().interactTarget?.id !== 'senior_brother_lu'; tick++) {
			const position = latest().playerPosition;
			input.moveX = Math.sign(lu.position.x - position.x);
			input.moveZ = Math.sign(lu.position.z - position.z);
			stepFrame();
		}
		expect(latest().interactTarget?.id).toBe('senior_brother_lu');
		input.moveX = 0;
		input.moveZ = 0;
		input.interact = true;
		for (let line = 0; line < lu.questLines.length + 1; line++) {
			stepFrame();
		}
		input.interact = false;
		expect(latest().mode).toBe('battle');

		const battle = () => latest().battle;
		const waitForHero = () => {
			for (let tick = 0; tick < 300; tick++) {
				if (battle()?.activeId === 'hero' && battle()?.phase !== 'result') return;
				stepFrame();
			}
			throw new Error('hero never became active');
		};
		const send = (intents: BattleIntent[]) => {
			for (const intent of intents) runtime.battleIntent(intent);
			stepFrame();
		};
		const heroTurn = (groups: BattleIntent[][]) => {
			waitForHero();
			for (const group of groups) send(group);
		};
		const cursor = (dx: number, dz: number): BattleIntent => ({ type: 'cursor', dx, dz });

		// The recorded victory line from state.spec, driven only through runtime intents.
		heroTurn([
			[{ type: 'moveMode' }, cursor(1, 0), cursor(1, 0), cursor(1, 0), { type: 'confirm' }],
			[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
			[{ type: 'confirm' }]
		]);
		heroTurn([
			[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
			[cursor(0, -1), { type: 'confirm' }]
		]);
		heroTurn([
			[{ type: 'selectMove', slot: 'technique' }, { type: 'confirm' }],
			[cursor(1, 0), { type: 'confirm' }]
		]);
		heroTurn([
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			[cursor(0, -1), { type: 'confirm' }]
		]);
		heroTurn([[{ type: 'selectMove', slot: 'technique' }, { type: 'confirm' }]]);

		for (let tick = 0; tick < 300 && battle()?.result === null; tick++) {
			stepFrame();
		}
		expect(battle()?.result?.outcome).toBe('victory');
		expect(saveAdapter.saveGameProgress).toHaveBeenCalledTimes(1);

		const firstWrite = saveAdapter.saveGameProgress.mock.calls[0][0];
		expect(Object.keys(firstWrite).sort()).toEqual([
			'artMastery',
			'cultivation',
			'firstWinsClaimed',
			'items',
			'learnedArtIds',
			'quest',
			'questLines',
			'roster',
			'seenArtIds'
		]);
		expect(firstWrite.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		// First-day victory joins only Lu now.
		expect(firstWrite.roster).toEqual(joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'lu'));
		expect(firstWrite.learnedArtIds).toEqual([]);
		expect(firstWrite.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
		expect(firstWrite.firstWinsClaimed).toEqual(['first_day_spar']);
		const reward = firstWrite.items.lastReward;
		expect(reward).not.toBeNull();
		expect(firstWrite.items.inventory[reward.itemId]).toBeGreaterThanOrEqual(reward.count);
		for (const key of ['battle', 'session', 'mode', 'player', 'deployment', 'formation']) {
			expect(firstWrite).not.toHaveProperty(key);
		}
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
