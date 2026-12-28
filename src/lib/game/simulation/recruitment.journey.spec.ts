import { english } from '$lib/i18n/testing';
import { describe, expect, it } from 'vitest';
import { loadGameProgress, progressOf, saveGameProgress } from '$lib/game/runtime/save';
import { createInitialGameState, stepGame, toHudSnapshot } from './state';
import { isQuestLineOpen, lineStepFor, trackedQuest } from './quest';
import { QUEST_LINES, QUEST_STEPS, getVillager } from './villageContent';
import { DEFAULT_HERO_ROSTER, DISCIPLES, cloneRoster, getTurnOrder, joinDisciple } from './battle';
import type {
	BattleIntent,
	BattleSession,
	GameState,
	InputSnapshot,
	VillagerId,
	Vec2
} from './types';
import type { RosterEntry } from './battle';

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

function battleInput(intents: BattleIntent[]): InputSnapshot {
	return {
		...idleInput,
		battleIntents: intents.map((intent, index) => ({ sequence: index + 1, intent }))
	};
}

/** Seeded post-first-day state: the quest is done and Lu is the only companion. */
function firstDayComplete(): GameState {
	const state = createInitialGameState();
	state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
	state.roster = joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'lu');
	return state;
}

function companionRoster(count: number): RosterEntry[] {
	const order = ['lu', 'mei', 'shi', 'lan', 'tao'] as const;
	let roster = cloneRoster(DEFAULT_HERO_ROSTER);
	for (const id of order.slice(0, count)) {
		roster = joinDisciple(roster, id);
	}
	return roster;
}

function combat(state: GameState): BattleSession {
	if (state.mode.kind !== 'battle' || state.mode.session.phase !== 'combat') {
		throw new Error('expected a combat session');
	}
	return state.mode.session;
}

function deployment(state: GameState): void {
	if (state.mode.kind !== 'battle' || state.mode.session.phase !== 'deployment') {
		throw new Error('expected a deployment session');
	}
}

function talkTo(state: GameState, villagerId: VillagerId): void {
	const villager = getVillager(villagerId);
	state.player.position = { x: villager.position.x + 0.5, z: villager.position.z };
	stepGame(state, idleInput, frame);
	expect(state.interactTarget?.id).toBe(villager.id);
	stepGame(state, { ...idleInput, interact: true }, frame);
	expect(state.mode).toMatchObject({ kind: 'dialogue', villagerId: villager.id });
}

function finishDialogue(state: GameState, lineCount: number): void {
	for (let index = 0; index < lineCount; index += 1) {
		stepGame(state, { ...idleInput, interact: true }, frame);
	}
}

/** The villager's currently spoken lines, engaged through the open line step. */
function engagedLines(state: GameState, villagerId: VillagerId): readonly string[] {
	const lineStep = lineStepFor(state, villagerId)!;
	return lineStep.step.lines ?? getVillager(villagerId).questLines;
}

function heroActive(state: GameState): boolean {
	const session = combat(state);
	return getTurnOrder(session.battle).activeId === session.battle.heroId;
}

function heroTurn(state: GameState, groups: BattleIntent[][]): void {
	for (let tick = 0; tick < 300 && !heroActive(state); tick += 1) {
		stepGame(state, idleInput, frame);
	}
	expect(heroActive(state)).toBe(true);
	for (const group of groups) {
		stepGame(state, battleInput(group), frame);
	}
}

/**
 * Leave one adjacent foe standing, then land the hero's basic attack to win — the same forced
 * finish the state specs use; Task 2 owns the legal recorded wins.
 */
function forceWin(state: GameState, adjacent: Vec2): void {
	const session = combat(state);
	const enemies = session.battle.fighters.filter((fighter) => fighter.side === 'enemy');
	for (const enemy of enemies.slice(1)) enemy.health = 0;
	enemies[0].cell = { x: adjacent.x, z: adjacent.z };
	enemies[0].health = 1;
	heroTurn(state, [[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]]);
	expect(combat(state).result?.outcome).toBe('victory');
}

describe('recruitment journey', () => {
	it('walks Mei: talk, three ordered pickups, return, join, then ambient lines', () => {
		const state = firstDayComplete();
		const meiId: VillagerId = 'junior_sister_mei';
		const darts = QUEST_LINES[0].steps[1].points!;

		talkTo(state, meiId);
		const intro = engagedLines(state, meiId);
		finishDialogue(state, intro.length);
		expect(state.questLines.mei_darts).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu']);

		// Out of range of the current dart, pressing E does nothing.
		state.player.position = { x: darts[0].x, z: darts[0].z + 4 };
		stepGame(state, idleInput, frame);
		expect(state.interactTarget?.id).not.toBe('practice_dart');
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(english(state.itemFeedback)).toBeNull();
		expect(state.questLines.mei_darts).toEqual({ stepIndex: 1, stepProgress: 0 });

		for (const [index, dart] of darts.entries()) {
			state.player.position = { x: dart.x - 0.3, z: dart.z };
			stepGame(state, { ...idleInput, interact: true }, frame);
			expect(english(state.itemFeedback)).toBe(`Picked up a practice dart (${index + 1}/3)`);
		}
		expect(state.questLines.mei_darts).toEqual({ stepIndex: 2, stepProgress: 0 });
		// Collecting alone never joins; the return talk completes the errand.
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu']);

		talkTo(state, meiId);
		finishDialogue(state, engagedLines(state, meiId).length);
		expect(state.questLines.mei_darts).toEqual({ stepIndex: 3, stepProgress: 0 });
		expect(english(state.itemFeedback)).toBe(
			'Junior Sister Mei joined the squad · +20 cultivation'
		);
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu', 'mei']);
		expect(state.roster[2]).toEqual({
			discipleId: 'mei',
			externalArtId: DISCIPLES.mei.template.externalArtId,
			internalArtId: DISCIPLES.mei.template.internalArtId
		});

		// The finished errand leaves only ambient lines at her post.
		talkTo(state, meiId);
		const mei = getVillager(meiId);
		expect(english(state.prompt)).toBe(`${mei.name}: ${mei.ambientLines[0]} (E)`);
		finishDialogue(state, mei.ambientLines.length);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.roster).toHaveLength(3);
	});

	it('walks Shi: lose and stay open, retry, then win and join with the name on the result', () => {
		const state = firstDayComplete();
		const shiId: VillagerId = 'brother_shi';

		talkTo(state, shiId);
		finishDialogue(state, engagedLines(state, shiId).length);
		expect(combat(state).encounterId).toBe('shi_spar');
		expect(combat(state).battle.fighters.map((fighter) => fighter.id)).toEqual(['hero', 'shi']);

		// A forced defeat changes no progress: the errand stays open and nobody joins.
		combat(state).result = { outcome: 'defeat', rewards: [], questAdvanced: false, rounds: 2 };
		stepGame(state, idleInput, frame);
		expect(isQuestLineOpen(QUEST_LINES[1], state)).toBe(true);
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu']);

		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		expect(combat(state).encounterId).toBe('shi_spar');
		expect(combat(state).result).toBeNull();

		forceWin(state, { x: 2, z: 3 });
		expect(combat(state).result?.joinedName).toBe('Brother Shi');
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu', 'shi']);
		expect(state.questLines.shi_spar).toEqual({ stepIndex: 1, stepProgress: 0 });
	});

	it('walks Lan through Auntie Qin and joins her at the shrine', () => {
		const state = firstDayComplete();

		talkTo(state, 'auntie_qin');
		finishDialogue(state, engagedLines(state, 'auntie_qin').length);
		expect(state.questLines.lan_medicine).toEqual({ stepIndex: 1, stepProgress: 0 });

		talkTo(state, 'sister_lan');
		finishDialogue(state, engagedLines(state, 'sister_lan').length);
		expect(state.questLines.lan_medicine).toEqual({ stepIndex: 2, stepProgress: 0 });
		expect(english(state.itemFeedback)).toBe('Sister Lan joined the squad · +20 cultivation');
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu', 'lan']);
	});

	it('walks Tao: hero and Lu fight the pair spar and Tao joins on the result', () => {
		const state = firstDayComplete();

		talkTo(state, 'brother_tao');
		finishDialogue(state, engagedLines(state, 'brother_tao').length);
		expect(combat(state).encounterId).toBe('tao_pair_spar');
		expect(
			combat(state)
				.battle.fighters.filter((fighter) => fighter.side === 'squad')
				.map((fighter) => fighter.id)
		).toEqual(['hero', 'lu']);

		forceWin(state, { x: 2, z: 3 });
		expect(combat(state).result?.joinedName).toBe('Brother Tao');
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu', 'tao']);
	});

	it('grows the roster only when an errand completes', () => {
		const state = firstDayComplete();

		// Ambient talk at Zhu's and Wei's posts never joins anyone.
		for (const id of ['old_zhu', 'peddler_wei'] as const) {
			const villager = getVillager(id);
			state.player.position = { x: villager.position.x + 0.5, z: villager.position.z };
			stepGame(state, idleInput, frame);
			stepGame(state, { ...idleInput, interact: true }, frame);
			finishDialogue(state, villager.ambientLines.length);
			expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu']);
		}

		// A battle win for the wrong encounter (practice) joins nobody either.
		talkTo(state, 'senior_brother_lu');
		const lu = getVillager('senior_brother_lu');
		finishDialogue(state, lu.practiceLines!.length);
		deployment(state);
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		forceWin(state, { x: 2, z: 3 });
		expect(combat(state).result?.joinedName).toBeUndefined();
		expect(combat(state).result?.questAdvanced).toBe(false);
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu']);
	});
});

describe('recruitment save round trips', () => {
	function memoryStorage(): Storage {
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

	function reloadFrom(state: GameState): GameState {
		const storage = memoryStorage();
		expect(saveGameProgress(progressOf(state), storage)).toBe(true);
		const progress = loadGameProgress(storage);
		return createInitialGameState(
			progress.items,
			progress.quest,
			progress.roster,
			progress.learnedArtIds,
			progress.seenArtIds,
			progress.firstWinsClaimed,
			progress.questLines
		);
	}

	it('round-trips a mid-errand save: Mei at two of three darts keeps the tracked quest', () => {
		const state = firstDayComplete();
		const darts = QUEST_LINES[0].steps[1].points!;

		talkTo(state, 'junior_sister_mei');
		finishDialogue(state, engagedLines(state, 'junior_sister_mei').length);
		for (const dart of darts.slice(0, 2)) {
			state.player.position = { x: dart.x - 0.3, z: dart.z };
			stepGame(state, { ...idleInput, interact: true }, frame);
		}
		expect(state.questLines.mei_darts).toEqual({ stepIndex: 1, stepProgress: 2 });

		const trackedBefore = trackedQuest(state);
		const reloaded = reloadFrom(state);

		expect(reloaded.questLines.mei_darts).toEqual({ stepIndex: 1, stepProgress: 2 });
		expect(trackedQuest(reloaded)).toEqual(trackedBefore);
	});

	it('round-trips a post-bandits save: the closed line, loot and tracked quest survive', () => {
		const state = firstDayComplete();
		state.roster = companionRoster(4);

		talkTo(state, 'elder_shen');
		finishDialogue(state, engagedLines(state, 'elder_shen').length);
		deployment(state);
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		forceWin(state, { x: 4, z: 2 });
		expect(state.questLines.bandits_at_the_gate).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(state.items.inventory.jade_coin).toBe(50);

		const trackedBefore = trackedQuest(state);
		const reloaded = reloadFrom(state);

		expect(reloaded.questLines).toEqual(state.questLines);
		expect(reloaded.firstWinsClaimed).toEqual(state.firstWinsClaimed);
		expect(reloaded.items.inventory.jade_coin).toBe(50);
		expect(trackedQuest(reloaded)).toEqual(trackedBefore);
	});
});

describe('bandits at the gate journey', () => {
	function seedAt(companions: number): GameState {
		const state = firstDayComplete();
		state.roster = companionRoster(companions);
		return state;
	}

	function talkToShenForDeployment(state: GameState): void {
		talkTo(state, 'elder_shen');
		finishDialogue(state, engagedLines(state, 'elder_shen').length);
		expect(state.mode.kind).toBe('battle');
		deployment(state);
	}

	function beginDeployment(state: GameState): void {
		expect(toHudSnapshot(state).deployment).toMatchObject({
			encounterId: 'bandits_at_the_gate',
			count: 1,
			maxCount: 5
		});
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		expect(combat(state).encounterId).toBe('bandits_at_the_gate');
	}

	it('opens at four companions: seven enemies, six cells and the cap of five', () => {
		const three = seedAt(3);
		talkTo(three, 'elder_shen');
		const shen = getVillager('elder_shen');
		expect(english(three.prompt)).toBe(`${shen.name}: ${shen.ambientLines[0]} (E)`);
		finishDialogue(three, shen.ambientLines.length);
		expect(three.mode).toEqual({ kind: 'explore' });

		const four = seedAt(4);
		talkToShenForDeployment(four);
		expect(toHudSnapshot(four).deployment?.startingCells).toHaveLength(6);
		expect(toHudSnapshot(four).deployment?.enemies).toHaveLength(7);
	});

	it('tells a full roster to choose four companions for the five-fighter march', () => {
		const state = seedAt(5);

		talkTo(state, 'elder_shen');
		expect(engagedLines(state, 'elder_shen')).toContain(
			'Choose four companions to march with you. Begin the march when the deployment is set.'
		);
		finishDialogue(state, engagedLines(state, 'elder_shen').length);
		deployment(state);
		expect(toHudSnapshot(state).deployment).toMatchObject({ count: 1, maxCount: 5 });
		expect(toHudSnapshot(state).deployment?.roster).toHaveLength(6);
	});

	it('pays nothing on defeat, stays open, and Retry reopens the deployment', () => {
		const state = seedAt(4);

		talkToShenForDeployment(state);
		beginDeployment(state);

		// The name promises the whole persistent projection: a defeat writes none of it.
		const progressBefore = JSON.stringify(progressOf(state));
		combat(state).result = { outcome: 'defeat', rewards: [], questAdvanced: false, rounds: 3 };
		stepGame(state, idleInput, frame);
		expect(JSON.stringify(progressOf(state))).toBe(progressBefore);
		expect(isQuestLineOpen(QUEST_LINES[4], state)).toBe(true);

		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		deployment(state);
		expect(state.mode.kind === 'battle' && state.mode.session.phase).toBe('deployment');
		expect(toHudSnapshot(state).deployment?.count).toBe(1);
	});

	it('wins once for coin, pills and the manual; replays pay nothing; the manual teaches', () => {
		const state = seedAt(4);
		const healingBefore = state.items.inventory.lesser_healing_pill ?? 0;
		const qiBefore = state.items.inventory.lesser_qi_pill ?? 0;

		talkToShenForDeployment(state);
		beginDeployment(state);
		forceWin(state, { x: 4, z: 2 });

		const result = combat(state).result!;
		expect(result.rewards).toEqual([
			{ itemId: 'jade_coin', count: 50 },
			{ itemId: 'lesser_healing_pill', count: 2 },
			{ itemId: 'lesser_qi_pill', count: 2 },
			{ itemId: 'manual_still_lake', count: 1 }
		]);
		expect(result.questAdvanced).toBe(true);
		expect(result.joinedName).toBeUndefined();
		expect(state.items.inventory.jade_coin).toBe(50);
		expect(state.items.inventory.lesser_healing_pill).toBe(healingBefore + 2);
		expect(state.items.inventory.lesser_qi_pill).toBe(qiBefore + 2);
		expect(state.items.inventory.manual_still_lake).toBe(1);
		expect(state.questLines.bandits_at_the_gate).toEqual({ stepIndex: 1, stepProgress: 0 });

		// The replay stays available but pays nothing again.
		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		deployment(state);
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		forceWin(state, { x: 4, z: 2 });
		expect(combat(state).result?.rewards).toEqual([]);
		expect(combat(state).result?.questAdvanced).toBe(false);
		expect(state.items.inventory.jade_coin).toBe(50);

		// Shen is back to ambient lines once the line is complete.
		stepGame(state, battleInput([{ type: 'return' }]), frame);
		expect(state.mode).toEqual({ kind: 'explore' });
		talkTo(state, 'elder_shen');
		const shen = getVillager('elder_shen');
		expect(english(state.prompt)).toBe(`${shen.name}: ${shen.ambientLines[0]} (E)`);
		finishDialogue(state, shen.ambientLines.length);

		// Reading the manual teaches the art and the scroll equips it onto Lu.
		stepGame(state, idleInput, 0, [{ type: 'readManual', itemId: 'manual_still_lake' }]);
		expect(state.items.inventory.manual_still_lake).toBeUndefined();
		expect(state.learnedArtIds).toEqual(['still_lake_method']);
		stepGame(state, idleInput, 0, [
			{ type: 'equipArt', discipleId: 'lu', artId: 'still_lake_method' }
		]);
		expect(state.roster.find((entry) => entry.discipleId === 'lu')).toMatchObject({
			internalArtId: 'still_lake_method'
		});
	});
});
