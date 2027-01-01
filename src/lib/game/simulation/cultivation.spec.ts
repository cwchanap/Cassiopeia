import { english } from '$lib/i18n/testing';
import { describe, expect, it } from 'vitest';
import {
	GAME_SAVE_KEY,
	loadGameProgress,
	progressOf,
	saveGameProgress
} from '$lib/game/runtime/save';
import {
	cloneRoster,
	createBattle,
	createEncounterSetup,
	FULL_ROSTER,
	joinDisciple,
	PRACTICE_GRADES,
	projectAllySheet
} from './battle';
import type { DiscipleId, EncounterId, MasteryLevel, MeridianId, PracticeGradeId } from './battle';
import { createBattleSession } from './battleSession';
import { CULTIVATION_REWARDS } from './cultivation';
import { createDeploymentSession } from './deployment';
import { createInitialGameState, stepGame, toHudSnapshot } from './state';
import { QUEST_STEPS } from './villageContent';
import type { ArtId, GameCommand, GameState, InputSnapshot } from './types';

const idleInput: InputSnapshot = {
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

const frame = 1 / 60;

function send(state: GameState, ...commands: GameCommand[]): void {
	stepGame(state, idleInput, frame, commands);
}

function open(state: GameState, discipleId: DiscipleId, meridianId: MeridianId, point: number) {
	send(state, { type: 'openPoint', discipleId, meridianId, point });
}

function raise(state: GameState, artId: ArtId, level: MasteryLevel) {
	send(state, { type: 'raiseArt', artId, level });
}

/** After the first day with every disciple joined; no battle won yet. */
function squad(cultivation = 0): GameState {
	const state = createInitialGameState();
	state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
	state.roster = cloneRoster(FULL_ROSTER);
	state.cultivation = cultivation;
	return state;
}

/** Drops the state into a finished battle and lets the next frame pay it out. */
function finish(
	state: GameState,
	encounterId: EncounterId,
	outcome: 'victory' | 'defeat' = 'victory',
	grade: PracticeGradeId = 1
): number | undefined {
	const session = createBattleSession(
		createBattle(
			createEncounterSetup(encounterId, {}, state.roster, state.items, state.artMastery, grade)
		).state,
		encounterId,
		grade
	);
	session.result = { outcome, rewards: [], questAdvanced: false, rounds: 1 };
	state.mode = { kind: 'battle', session };
	stepGame(state, idleInput, frame);
	return session.result.cultivation;
}

describe('earning cultivation', () => {
	it('starts at none', () => {
		expect(createInitialGameState().cultivation).toBe(0);
	});

	it.each<[EncounterId, number]>([
		['first_day_spar', 20],
		['practice_spar', 30],
		['shi_spar', 30],
		['tao_pair_spar', 30],
		['bandits_at_the_gate', 80]
	])('pays the first %s win %i and every repeat 5', (encounterId, amount) => {
		const state = squad();

		expect(finish(state, encounterId)).toBe(amount);
		expect(state.cultivation).toBe(amount);

		expect(finish(state, encounterId)).toBe(5);
		expect(finish(state, encounterId)).toBe(5);
		expect(state.cultivation).toBe(amount + 10);
	});

	it.each<[PracticeGradeId, number, number]>([
		[1, 30, 5],
		[2, 60, 15],
		[3, 90, 25],
		[4, 120, 40],
		[5, 160, 60]
	])('pays the first grade %i practice win %i and every repeat %i', (grade, first, repeat) => {
		const state = squad();

		expect(finish(state, 'practice_spar', 'defeat', grade)).toBeUndefined();
		expect(finish(state, 'practice_spar', 'victory', grade)).toBe(first);
		expect(finish(state, 'practice_spar', 'victory', grade)).toBe(repeat);
		expect(finish(state, 'practice_spar', 'victory', grade)).toBe(repeat);
		expect(state.cultivation).toBe(first + 2 * repeat);
	});

	it('pays each practice grade its own first win, and the manual with grade 1 only', () => {
		const state = squad();
		for (const { grade, firstWin } of PRACTICE_GRADES) {
			expect(finish(state, 'practice_spar', 'victory', grade)).toBe(firstWin);
			expect(state.items.inventory.manual_stone_palm).toBe(1);
		}
		expect(state.firstWinsClaimed).toEqual([
			'practice_spar',
			'practice_spar_2',
			'practice_spar_3',
			'practice_spar_4',
			'practice_spar_5'
		]);
	});

	it('pays a battle once and a defeat nothing', () => {
		const state = squad();
		expect(finish(state, 'practice_spar', 'defeat')).toBeUndefined();
		expect(state.cultivation).toBe(0);

		finish(state, 'practice_spar');
		stepGame(state, idleInput, frame);
		expect(state.cultivation).toBe(30);
	});

	it('is worth 230 for every first win and errand', () => {
		const { firstWin, questLine } = CULTIVATION_REWARDS;
		const total = [
			...Object.values(firstWin),
			...Object.values(questLine),
			PRACTICE_GRADES[0].firstWin
		];
		expect(total.reduce((sum, amount) => sum + amount, 0)).toBe(230);
	});

	it('shows the earned amount on the result', () => {
		const state = squad();
		finish(state, 'shi_spar');
		expect(toHudSnapshot(state).battle?.result?.cultivation).toBe(30);
	});
});

describe('raising arts', () => {
	it('buys one level at a time and names the milestones it reaches', () => {
		const state = squad(335);
		const costs = [10, 15, 20, 25, 30, 40, 50, 60, 80];
		let left = 335;
		for (const [index, cost] of costs.entries()) {
			const level = (index + 2) as MasteryLevel;
			raise(state, 'iron_body', level);
			left -= cost;
			expect(state.cultivation).toBe(left);
			expect(state.artMastery).toEqual({ iron_body: level });
			const milestone = { 4: ', Adept', 7: ', Master', 10: ', Perfected' }[level as 4 | 7 | 10];
			expect(english(state.itemFeedback)).toBe(
				`The sect raised Iron Body to level ${level}${milestone ?? ''}`
			);
		}
		expect(left).toBe(5);
	});

	it.each<[string, number, ArtId, MasteryLevel, string]>([
		['too little', 9, 'iron_body', 2, 'Level 2 needs 10 cultivation'],
		['a skipped level', 400, 'iron_body', 3, 'Raise Iron Body to level 2 first'],
		[
			'an art nobody knows',
			400,
			'still_lake_method',
			2,
			'The sect has not learned Still Lake Method'
		],
		['no such art', 400, 'unknown' as ArtId, 2, 'Unknown art'],
		['the starting level', 400, 'iron_body', 1, 'Iron Body is already at level 1']
	])('refuses %s and changes nothing', (_, cultivation, artId, level, message) => {
		const state = squad(cultivation);
		raise(state, artId, level);
		expect(state.cultivation).toBe(cultivation);
		expect(state.artMastery).toEqual({});
		expect(state.itemFeedbackIsRejection).toBe(true);
		expect(english(state.itemFeedback)).toBe(message);
	});

	it('never buys the next level with a repeated click', () => {
		const state = squad(500);
		raise(state, 'iron_body', 2);
		raise(state, 'iron_body', 2);
		expect(state.cultivation).toBe(490);
		expect(state.artMastery).toEqual({ iron_body: 2 });
	});

	it('is not given back by a reset of the meridians', () => {
		const state = squad(20);
		raise(state, 'iron_body', 2);
		open(state, 'lu', 'governing', 0);
		send(state, { type: 'resetPoints', discipleId: 'lu' });
		expect(state.cultivation).toBe(10);
		expect(state.artMastery).toEqual({ iron_body: 2 });
	});

	it('waits until the battle is over', () => {
		const state = squad(40);
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, state.roster, state.items)).state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		raise(state, 'iron_body', 2);
		expect(state.artMastery).toEqual({});
		expect(english(state.itemFeedback)).toBe('Cannot raise arts right now');
	});

	it('clears the New mark of an art it raises, and only of that one', () => {
		const state = squad(25);
		state.seenArtIds = [];
		raise(state, 'flowing_water_sabre', 3);
		expect(state.seenArtIds).toEqual([]);

		raise(state, 'flowing_water_sabre', 2);
		expect(state.seenArtIds).toEqual(['flowing_water_sabre']);

		raise(state, 'flowing_water_sabre', 3);
		expect(state.seenArtIds).toEqual(['flowing_water_sabre']);
	});

	it('changes the next battle for everyone who equips the art, never for the opponents', () => {
		const state = squad(40);
		raise(state, 'iron_body', 2);
		state.mode = { kind: 'battle', session: createDeploymentSession('practice_spar') };
		const { session } = state.mode;
		if (session.phase !== 'deployment') throw new Error('expected a deployment');
		session.placements = { hero: { x: 1, z: 3 }, lu: { x: 1, z: 2 }, shi: { x: 2, z: 3 } };
		stepGame(
			state,
			{ ...idleInput, battleIntents: [{ sequence: 1, intent: { type: 'beginBattle' } }] },
			frame
		);
		if (state.mode.session.phase !== 'combat') throw new Error('expected combat');
		const maxQi = Object.fromEntries(
			state.mode.session.battle.fighters.map((fighter) => [fighter.id, fighter.maxQi])
		);
		expect(maxQi).toMatchObject({ hero: 100, lu: 73, shi: 73, practice_senior: 70 });
	});
});

describe('opening points', () => {
	it('spends the shared pool on one disciple and leaves the others alone', () => {
		const state = squad(35);
		open(state, 'lu', 'governing', 0);
		expect(state.cultivation).toBe(25);
		expect(english(state.itemFeedback)).toBe('Senior Brother Lu opened Gate of Life');

		open(state, 'hero', 'governing', 0);
		expect(state.cultivation).toBe(15);
		expect(state.roster.map((entry) => entry.openPoints)).toEqual([
			{ governing: 1 },
			{ governing: 1 },
			undefined,
			undefined,
			undefined,
			undefined
		]);
	});

	it('refuses a point out of order, a point already open and a missing price', () => {
		const state = squad(29);
		open(state, 'hero', 'kidney', 1);
		expect(state.itemFeedbackIsRejection).toBe(true);
		expect(english(state.itemFeedback)).toBe('Open Bubbling Spring first');

		open(state, 'hero', 'kidney', 0);
		open(state, 'hero', 'kidney', 0);
		expect(english(state.itemFeedback)).toBe('Bubbling Spring is already open');

		open(state, 'hero', 'kidney', 1);
		expect(english(state.itemFeedback)).toBe('Great Ravine needs 20 cultivation');

		expect(state.cultivation).toBe(19);
		expect(state.roster[0].openPoints).toEqual({ kidney: 1 });
	});

	it('refuses a fourth point and a disciple who has not joined', () => {
		const state = createInitialGameState();
		state.cultivation = 500;
		for (const point of [0, 1, 2, 3]) {
			open(state, 'hero', 'conception', point);
		}
		expect(state.roster[0].openPoints).toEqual({ conception: 3 });
		expect(state.cultivation).toBe(430);

		open(state, 'lan', 'conception', 0);
		expect(english(state.itemFeedback)).toBe('Sister Lan has not joined the sect');
		expect(state.cultivation).toBe(430);
	});

	it('is refused outside free roam', () => {
		const state = squad(10);
		state.paused = true;
		open(state, 'hero', 'kidney', 0);
		expect(state.cultivation).toBe(10);
		expect(state.roster[0].openPoints).toBeUndefined();
	});

	it("refills the village bars only when the hero's own points change", () => {
		const state = squad(20);
		state.player.health = 50;
		state.player.qi = 40;
		open(state, 'hero', 'governing', 2);
		open(state, 'lu', 'governing', 0);
		send(state, { type: 'resetPoints', discipleId: 'lu' });
		send(state, { type: 'resetPoints', discipleId: 'hero' });
		expect(state.player).toMatchObject({ health: 50, qi: 40 });

		open(state, 'hero', 'governing', 0);
		expect(state.player).toMatchObject({ health: 120, maxHealth: 120 });
	});

	it('raises the next battle, its sheets and the village bars the same way', () => {
		const state = squad(70);
		for (const point of [0, 1, 2]) {
			open(state, 'hero', 'governing', point);
		}
		// 100 of their own and 10 from the starter robe, plus three points.
		expect(state.player).toMatchObject({ health: 140, maxHealth: 140 });
		expect(projectAllySheet(state.roster[0], state.items)).toMatchObject({
			maxHealth: 140,
			passives: { damageTakenPercent: 90 }
		});
		const [hero] = createBattle(
			createEncounterSetup('first_day_spar', {}, state.roster, state.items)
		).state.fighters;
		expect(hero).toMatchObject({ health: 140, passives: { damageTakenPercent: 90 } });
	});

	it('keeps the points when an art changes or another disciple joins', () => {
		const state = createInitialGameState();
		state.cultivation = 10;
		open(state, 'hero', 'pericardium', 0);
		send(state, { type: 'equipArt', discipleId: 'hero', artId: 'pine_wind_sword' });
		state.roster = joinDisciple(state.roster, 'lu');
		expect(state.roster[0]).toMatchObject({
			externalArtId: 'pine_wind_sword',
			openPoints: { pericardium: 1 }
		});
	});
});

describe('resetting a disciple', () => {
	it('returns exactly what was spent on that disciple', () => {
		const state = squad(100);
		open(state, 'hero', 'conception', 0);
		open(state, 'hero', 'conception', 1);
		open(state, 'hero', 'kidney', 0);
		open(state, 'lu', 'kidney', 0);
		expect(state.cultivation).toBe(50);

		send(state, { type: 'resetPoints', discipleId: 'hero' });
		expect(state.cultivation).toBe(90);
		expect(state.roster[0]).toStrictEqual(FULL_ROSTER[0]);
		expect(state.roster[1].openPoints).toEqual({ kidney: 1 });
		expect(state.player.maxQi).toBe(createInitialGameState().player.maxQi);
		expect(english(state.itemFeedback)).toBe('Initiate got 40 cultivation back');
	});

	it('says when the disciple has not joined', () => {
		const state = createInitialGameState();
		send(state, { type: 'resetPoints', discipleId: 'lan' });
		expect(english(state.itemFeedback)).toBe('Sister Lan has not joined the sect');
	});

	it('has nothing to do without open points', () => {
		const state = squad(10);
		send(state, { type: 'resetPoints', discipleId: 'hero' });
		expect(state.itemFeedbackIsRejection).toBe(true);
		expect(state.cultivation).toBe(10);
	});
});

describe('the meridian read model', () => {
	it('gives every disciple the same twelve points with their own progress', () => {
		const state = squad(35);
		open(state, 'hero', 'pericardium', 0);
		send(state, { type: 'toggleArts' });
		const arts = toHudSnapshot(state).arts!;

		expect(arts.cultivation).toBe(25);
		const [hero, lu] = arts.roster;
		expect(hero.cultivationSpent).toBe(10);
		expect(lu.cultivationSpent).toBe(0);
		const pericardium = hero.meridians.find((meridian) => meridian.id === 'pericardium')!;
		expect(pericardium).toMatchObject({
			hanzi: '手厥阴',
			description: 'Counters hit at 75%, not 50%',
			stat: 'power',
			openCount: 1
		});
		expect(pericardium.points).toEqual([
			{ name: 'Marsh at the Bend', hanzi: '曲泽', bonus: 1, cost: 10, status: 'open' },
			{ name: 'Inner Pass', hanzi: '内关', bonus: 1, cost: 20, status: 'next' },
			{ name: 'Palace of Toil', hanzi: '劳宫', bonus: 1, cost: 40, status: 'locked' }
		]);
		expect(hero.sheet.power).toBe(13);
		expect(pericardium.nextSheet?.power).toBe(14);
		expect(hero.meridians.map((meridian) => meridian.points.length)).toEqual([3, 3, 3, 3]);
	});

	it('has no next sheet for a whole meridian', () => {
		const state = squad();
		state.roster[0] = { ...state.roster[0], openPoints: { kidney: 3 } };
		send(state, { type: 'toggleArts' });
		const kidney = toHudSnapshot(state).arts!.roster[0].meridians.find(
			(meridian) => meridian.id === 'kidney'
		)!;
		expect(kidney.nextSheet).toBeNull();
		expect(kidney.points.map((point) => point.status)).toEqual(['open', 'open', 'open']);
	});
});

describe('saving cultivation', () => {
	function memoryStorage(): Storage {
		const values = new Map<string, string>();
		return {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => void values.set(key, value)
		} as unknown as Storage;
	}

	it('keeps the pool and every open point through a reload', () => {
		const storage = memoryStorage();
		const state = squad(45);
		open(state, 'hero', 'conception', 0);
		open(state, 'tao', 'kidney', 0);
		expect(saveGameProgress(progressOf(state), storage)).toBe(true);

		const loaded = loadGameProgress(storage);
		expect(loaded.cultivation).toBe(25);
		expect(loaded.roster[0].openPoints).toEqual({ conception: 1 });
		expect(loaded.roster[5].openPoints).toEqual({ kidney: 1 });

		// The reloaded hero keeps the raised village bars too.
		const reloaded = createInitialGameState(loaded);
		expect(reloaded.cultivation).toBe(25);
		expect(reloaded.player.maxQi).toBe(createInitialGameState().player.maxQi + 10);
	});

	it('keeps every raised art through a reload', () => {
		const storage = memoryStorage();
		const state = squad(35);
		raise(state, 'sect_breathing', 2);
		raise(state, 'sect_breathing', 3);
		raise(state, 'willow_darts', 2);
		expect(saveGameProgress(progressOf(state), storage)).toBe(true);

		const reloaded = createInitialGameState(loadGameProgress(storage));
		expect(reloaded.cultivation).toBe(0);
		expect(reloaded.artMastery).toEqual({ sect_breathing: 3, willow_darts: 2 });
	});

	it.each([{ raw: undefined }, { raw: [] }, { raw: { iron_body: 11 } }, { raw: { unknown: 1 } }])(
		'starts fresh on a save with art mastery %j',
		({ raw }) => {
			const storage = memoryStorage();
			storage.setItem(GAME_SAVE_KEY, JSON.stringify({ ...progressOf(squad()), artMastery: raw }));
			expect(loadGameProgress(storage).roster).toHaveLength(1);
		}
	);

	it.each([undefined, -1, 1.5, '20'])('starts fresh on a save with cultivation %j', (raw) => {
		const storage = memoryStorage();
		const progress = { ...progressOf(squad()), cultivation: raw as number };
		saveGameProgress(progress, storage);
		expect(loadGameProgress(storage).roster).toHaveLength(1);
	});

	it('hands out a copy of the open points, like every other nested field', () => {
		const state = squad(10);
		open(state, 'hero', 'kidney', 0);
		const { roster } = progressOf(state);
		expect(roster[0].openPoints).toEqual({ kidney: 1 });
		expect(roster[0].openPoints).not.toBe(state.roster[0].openPoints);
	});

	it.each([{ kidney: 4 }, null])('starts fresh on a save with open points %j', (openPoints) => {
		const storage = memoryStorage();
		const progress = progressOf(squad());
		saveGameProgress(progress, storage);
		const raw = JSON.parse(storage.getItem(GAME_SAVE_KEY)!);
		raw.roster[1].openPoints = openPoints;
		storage.setItem(GAME_SAVE_KEY, JSON.stringify(raw));
		expect(loadGameProgress(storage).roster).toHaveLength(1);
	});
});
