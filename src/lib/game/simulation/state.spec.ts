import { english } from '$lib/i18n/testing';
import { describe, expect, it } from 'vitest';
import { createInitialGameState, ITEM_FEEDBACK_DURATION, stepGame, toHudSnapshot } from './state';
import { createStarterItemProgress, grantItem, ITEM_CATALOG } from './items';
import { isNewArt, knownArts, readManual } from './arts';
import {
	DASH_MARKERS,
	getVillager,
	PLAYER_SPAWN,
	QUEST_LINES,
	QUEST_STEPS,
	SHRINE_BELL,
	VILLAGERS
} from './villageContent';
import { createInitialQuestLines, lineStepFor } from './quest';
import {
	BAMBOO_SHRINE_GROVE_BOARD,
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	DISCIPLES,
	FULL_ROSTER,
	cloneRoster,
	forecastMove,
	getTurnOrder,
	joinDisciple,
	INTERNAL_ARTS,
	sectTrainingYardCellCentre,
	type DiscipleId,
	type FirstWinId
} from './battle';
import { resolveFighter } from './battle/fighter';
import { createBattleSession } from './battleSession';
import { createDeploymentSession } from './deployment';
import { PRACTICE_DEPLOYMENT } from './practiceTactic';
import { loadGameProgress, progressOf, saveGameProgress } from '$lib/game/runtime/save';
import type {
	BattleIntent,
	BattlePresentationNotice,
	BattleSession,
	DeploymentSession,
	GameCommand,
	GameState,
	InputSnapshot,
	Vec2
} from './types';
import {
	canStandAt,
	DASH_COOLDOWN,
	DASH_DISTANCE,
	distance,
	INTERACT_RANGE,
	moveThroughWorld
} from './world';

const elder = getVillager('elder_shen');
const lu = getVillager('senior_brother_lu');
const qin = getVillager('auntie_qin');
const zhu = getVillager('old_zhu');
const wei = getVillager('peddler_wei');

/** First-day victory joins only Lu; every full-roster expectation becomes hero + Lu. */
function heroLuRoster() {
	return joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'lu');
}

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

function battleInput(battleIntents: BattleIntent[]): InputSnapshot {
	return {
		...idleInput,
		battleIntents: battleIntents.map((intent, index) => ({ sequence: index + 1, intent }))
	};
}

function advance(state: GameState, seconds: number): void {
	let remaining = seconds;
	while (remaining > 0) {
		const dt = Math.min(frame, remaining);
		stepGame(state, idleInput, dt);
		remaining -= dt;
	}
}

function finishDialogue(state: GameState, lineCount: number): void {
	for (let i = 0; i < lineCount; i++) {
		stepGame(state, { ...idleInput, interact: true }, frame);
	}
}

function battleState(state: GameState): BattleSession {
	if (state.mode.kind !== 'battle' || state.mode.session.phase !== 'combat') {
		throw new Error('expected a combat session');
	}
	return state.mode.session;
}

function deploymentState(state: GameState): DeploymentSession {
	if (state.mode.kind !== 'battle' || state.mode.session.phase !== 'deployment') {
		throw new Error('expected a deployment session');
	}
	return state.mode.session;
}

function atSpar(): GameState {
	const state = createInitialGameState();
	state.quest = { stepIndex: 4, stepProgress: 0 };
	state.player.position = { x: lu.position.x - 0.5, z: lu.position.z };
	return state;
}

function enterSpar(state: GameState): void {
	stepGame(state, { ...idleInput, interact: true }, frame);
	expect(state.mode.kind).toBe('dialogue');
	finishDialogue(state, lu.questLines.length);
	expect(state.mode.kind).toBe('battle');
}

function heroActive(state: GameState): boolean {
	const session = battleState(state);
	return getTurnOrder(session.battle).activeId === session.battle.heroId;
}

function waitForHeroTurn(state: GameState): void {
	for (let index = 0; index < 300; index += 1) {
		if (heroActive(state)) return;
		stepGame(state, idleInput, frame);
	}
	throw new Error('hero never became active');
}

function heroTurn(state: GameState, groups: BattleIntent[][]): void {
	waitForHeroTurn(state);
	for (const group of groups) {
		stepGame(state, battleInput(group), frame);
	}
}

function cursor(dx: number, dz: number): BattleIntent {
	return { type: 'cursor', dx, dz };
}

function moveTo(state: GameState, x: number, z: number): BattleIntent[] {
	const hero = battleState(state).battle.fighters.find(
		(fighter) => fighter.id === battleState(state).battle.heroId
	)!;
	return [
		{ type: 'moveMode' },
		...Array.from({ length: Math.abs(x - hero.cell.x) }, () =>
			cursor(Math.sign(x - hero.cell.x), 0)
		),
		...Array.from({ length: Math.abs(z - hero.cell.z) }, () =>
			cursor(0, Math.sign(z - hero.cell.z))
		),
		{ type: 'confirm' }
	];
}

/** The recorded task-1 victory line, driven only through real stepGame input. */
function winSpar(state: GameState): void {
	heroTurn(state, [
		moveTo(state, 4, 3),
		[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
		[{ type: 'confirm' }]
	]);
	heroTurn(state, [
		[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
		[cursor(0, -1), { type: 'confirm' }]
	]);
	heroTurn(state, [
		[{ type: 'selectMove', slot: 'technique' }, { type: 'confirm' }],
		[cursor(1, 0), { type: 'confirm' }]
	]);
	heroTurn(state, [
		[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
		[cursor(0, -1), { type: 'confirm' }]
	]);
	heroTurn(state, [[{ type: 'selectMove', slot: 'technique' }, { type: 'confirm' }]]);
}

function manualBattle(): GameState {
	const state = createInitialGameState();
	state.mode = {
		kind: 'battle',
		session: createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		)
	};
	return state;
}

/** A practice session with the full saved roster but only the hero deployed. */
function manualPracticeBattle(): GameState {
	const state = createInitialGameState();
	state.roster = cloneRoster(FULL_ROSTER);
	state.mode = {
		kind: 'battle',
		session: createBattleSession(
			createBattle(createEncounterSetup('practice_spar', {}, state.roster, state.items)).state,
			'practice_spar'
		)
	};
	return state;
}

/** Leave one adjacent foe standing, then land the hero's basic attack to win. */
function winPractice(state: GameState): void {
	const enemies = battleState(state).battle.fighters.filter((fighter) => fighter.side === 'enemy');
	for (const enemy of enemies.slice(1)) enemy.health = 0;
	enemies[0].cell = { x: 2, z: 3 };
	enemies[0].health = 1;
	heroTurn(state, [[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]]);
}

/** A practice session with the full saved roster and the five-discipline deployment. */
function manualSquadPracticeBattle(): GameState {
	const state = createInitialGameState();
	state.roster = cloneRoster(FULL_ROSTER);
	state.mode = {
		kind: 'battle',
		session: createBattleSession(
			createBattle(
				createEncounterSetup('practice_spar', PRACTICE_DEPLOYMENT, state.roster, state.items)
			).state,
			'practice_spar'
		)
	};
	return state;
}

/** The five-dart squad deployed on the grove against the seven bandits. */
function manualBanditsBattle(): GameState {
	const state = createInitialGameState();
	state.roster = cloneRoster(FULL_ROSTER);
	state.mode = {
		kind: 'battle',
		session: createBattleSession(
			createBattle(
				createEncounterSetup(
					'bandits_at_the_gate',
					{
						hero: { x: 4, z: 1 },
						lu: { x: 3, z: 1 },
						mei: { x: 5, z: 1 },
						shi: { x: 6, z: 1 },
						tao: { x: 4, z: 2 }
					},
					state.roster,
					state.items
				)
			).state,
			'bandits_at_the_gate'
		)
	};
	return state;
}

function chooseBasicFacing(state: GameState): void {
	const session = battleState(state);
	const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
	const rival = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
	hero.cell = { x: 4, z: 3 };
	rival.cell = { x: 5, z: 3 };

	stepGame(state, battleInput([{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]), frame);
	expect(session.selection.mode).toBe('facing');
}

describe('wuxia simulation state', () => {
	it('dashes along the last movement heading when stationary', () => {
		const state = createInitialGameState();
		stepGame(state, { ...idleInput, moveX: 1 }, frame);
		const beforeDash = { ...state.player.position };

		stepGame(state, { ...idleInput, dash: true }, frame);

		expect(state.player.heading).toBeCloseTo(Math.PI / 2);
		expect(state.player.position.x - beforeDash.x).toBeCloseTo(DASH_DISTANCE);
		expect(state.player.position.z).toBeCloseTo(beforeDash.z);
	});

	it('starts exploring the first quest step with villagers at their authored posts', () => {
		const state = createInitialGameState();
		const hud = toHudSnapshot(state);

		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.paused).toBe(false);
		expect(state.quest).toEqual({ stepIndex: 0, stepProgress: 0 });
		expect(hud.objective).toBe(QUEST_STEPS[0].instruction);
		expect(state.player.health).toBe(110);
		expect(state.player.qi).toBe(100);
		expect(hud.villagers.find((villager) => villager.id === 'senior_brother_lu')?.position).toEqual(
			lu.position
		);
		expect(hud.battle).toBeNull();
	});

	it('keeps the spawn outside every interact range so the first prompt points at the quest', () => {
		for (const villager of VILLAGERS) {
			expect(distance(PLAYER_SPAWN, villager.position)).toBeGreaterThan(INTERACT_RANGE);
		}

		const state = createInitialGameState();
		expect(state.interactTarget).toBeNull();
		expect(english(state.prompt)).toBe(QUEST_STEPS[0].instruction);

		stepGame(state, idleInput, frame);
		expect(toHudSnapshot(state).interactTarget).toBeNull();
		expect(english(toHudSnapshot(state).prompt)).toBe(QUEST_STEPS[0].instruction);
	});

	it('exposes an interact target only while exploring', () => {
		const state = createInitialGameState();
		state.player.position = { x: elder.position.x + 0.5, z: elder.position.z };
		stepGame(state, idleInput, frame);
		expect(toHudSnapshot(state).interactTarget).toEqual({
			id: 'elder_shen',
			name: elder.name,
			position: { x: elder.position.x + 0, z: elder.position.z }
		});

		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBe('bag');
		expect(toHudSnapshot(state).interactTarget).toBeNull();
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode.kind).toBe('dialogue');
		expect(toHudSnapshot(state).interactTarget).toBeNull();
		finishDialogue(state, elder.questLines.length);

		const sparr = atSpar();
		enterSpar(sparr);
		expect(toHudSnapshot(sparr).interactTarget).toBeNull();
		stepGame(sparr, { ...idleInput, pause: true }, frame);
		expect(toHudSnapshot(sparr).interactTarget).toBeNull();
	});

	it('runs the Elder dialogue one E edge per line and completes the step on the last line', () => {
		const state = createInitialGameState();
		state.player.position = { x: elder.position.x + 0.5, z: elder.position.z };

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({ kind: 'dialogue', villagerId: 'elder_shen', lineIndex: 0 });
		expect(english(state.prompt)).toBe(`${elder.name}: ${elder.questLines[0]} (E)`);
		expect(state.quest.stepIndex).toBe(0);

		for (let index = 1; index < elder.questLines.length; index++) {
			stepGame(state, { ...idleInput, interact: true }, frame);
			expect(state.mode).toEqual({
				kind: 'dialogue',
				villagerId: 'elder_shen',
				lineIndex: index
			});
			expect(english(state.prompt)).toBe(`${elder.name}: ${elder.questLines[index]} (E)`);
			expect(state.quest.stepIndex).toBe(0);
		}

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.quest.stepIndex).toBe(1);
		expect(toHudSnapshot(state).objective).toBe(QUEST_STEPS[1].instruction);
	});

	it('offers only ambient lines outside the active step and never advances the quest', () => {
		const state = createInitialGameState();
		state.player.position = { x: lu.position.x + 0.5, z: lu.position.z };

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({ kind: 'dialogue', villagerId: 'senior_brother_lu', lineIndex: 0 });
		expect(english(state.prompt)).toBe(`${lu.name}: ${lu.ambientLines[0]} (E)`);

		finishDialogue(state, lu.ambientLines.length);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.quest.stepIndex).toBe(0);
	});

	it('keeps Peddler Wei ambient at every step so market chatter never advances the quest', () => {
		const state = createInitialGameState();

		for (const stepIndex of [0, 2, 4, QUEST_STEPS.length]) {
			state.quest = { stepIndex, stepProgress: 0 };
			state.player.position = { x: wei.position.x + 0.5, z: wei.position.z };

			stepGame(state, { ...idleInput, interact: true }, frame);
			expect(state.mode).toEqual({ kind: 'dialogue', villagerId: 'peddler_wei', lineIndex: 0 });
			expect(english(state.prompt)).toBe(`${wei.name}: ${wei.ambientLines[0]} (E)`);

			finishDialogue(state, wei.ambientLines.length);
			expect(state.mode).toEqual({ kind: 'explore' });
			expect(state.quest).toEqual({ stepIndex, stepProgress: 0 });
		}
	});

	it('ignores interact presses with no villager in range', () => {
		const state = createInitialGameState();
		state.player.position = { x: 20, z: 20 };

		stepGame(state, { ...idleInput, interact: true }, frame);

		expect(state.mode).toEqual({ kind: 'explore' });
	});

	it('freezes dialogue while paused and resumes on the next escape', () => {
		const state = createInitialGameState();
		state.player.position = { x: elder.position.x + 0.5, z: elder.position.z };
		stepGame(state, { ...idleInput, interact: true }, frame);

		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(true);
		expect(state.mode.kind).toBe('dialogue');
		expect(english(state.prompt)).toBe('Paused');

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({ kind: 'dialogue', villagerId: 'elder_shen', lineIndex: 0 });

		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({ kind: 'dialogue', villagerId: 'elder_shen', lineIndex: 1 });
	});

	it('blocks both bag-open paths during dialogue and pause but still closes an open bag', () => {
		const state = createInitialGameState();
		state.player.position = { x: elder.position.x + 0.5, z: elder.position.z };
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode.kind).toBe('dialogue');

		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBeNull();
		expect(english(state.itemFeedback)).toBe('Cannot open the bag right now');
		expect(toHudSnapshot(state).inventory.feedbackIsRejection).toBe(true);
		stepGame(state, idleInput, 0, [{ type: 'toggleInventory' }]);
		expect(state.overlay).toBeNull();

		state.mode = { kind: 'explore' };
		state.overlay = 'bag';
		state.paused = true;
		stepGame(state, idleInput, 0, [{ type: 'toggleInventory' }]);
		expect(state.overlay).toBeNull();

		state.overlay = 'bag';
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBeNull();

		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBeNull();
		expect(english(state.itemFeedback)).toBe('Cannot open the bag right now');
		expect(toHudSnapshot(state).inventory.feedbackIsRejection).toBe(true);
		stepGame(state, idleInput, 0, [{ type: 'toggleInventory' }]);
		expect(state.overlay).toBeNull();

		state.paused = false;
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBe('bag');
		expect(toHudSnapshot(state).inventory.feedbackIsRejection).toBe(false);
	});

	it('starts a fresh turn-based spar on the last line of Lu’s dialogue', () => {
		const state = atSpar();
		state.player.health = 40;
		state.player.qi = 10;
		state.player.dashCooldown = 0.8;
		state.player.heading = 1.25;

		enterSpar(state);

		const session = battleState(state);
		expect(session.battle.outcome).toBe('ongoing');
		expect(getTurnOrder(session.battle)).toMatchObject({ round: 1, activeId: 'hero' });
		expect(session.pending).toEqual([]);
		expect(session.result).toBeNull();
		expect(session.shown.fighters.hero).toMatchObject({
			health: 110,
			maxHealth: 110,
			qi: 100,
			maxQi: 100,
			cell: { x: 1, z: 3 },
			facing: 'E'
		});
		expect(session.shown.bag).toEqual({ lesser_healing_pill: 3, lesser_qi_pill: 2 });

		// Village pose, health and heading stay frozen for the whole fight.
		expect(state.player.position).toEqual({ x: lu.position.x - 0.5, z: lu.position.z });
		expect(state.player.heading).toBe(1.25);
		expect(state.player.health).toBe(40);
		expect(state.player.qi).toBe(10);
		expect(session.battle.heroId).toBe('hero');
	});

	it('routes battle before village movement, dash, interaction and cooldowns', () => {
		const state = atSpar();
		enterSpar(state);
		const before = {
			position: { ...state.player.position },
			heading: state.player.heading,
			health: state.player.health,
			qi: state.player.qi,
			quest: { ...state.quest }
		};
		const session = battleState(state);

		stepGame(state, { ...idleInput, moveX: 1, moveZ: 1 }, frame);
		stepGame(state, { ...idleInput, dash: true }, frame);
		stepGame(state, { ...idleInput, interact: true }, frame);

		expect(state.player.position).toEqual(before.position);
		expect(state.player.heading).toBe(before.heading);
		expect(state.player.health).toBe(before.health);
		expect(state.player.qi).toBe(before.qi);
		expect(state.quest).toEqual(before.quest);
		expect(battleState(state)).toBe(session);
		expect(session.battle.hasMoved).toBe(false);
	});

	it('starts with the hero-only roster and keeps an explicitly restored roster', () => {
		const fresh = createInitialGameState();
		expect(fresh.roster).toEqual(cloneRoster(DEFAULT_HERO_ROSTER));
		expect(fresh.roster).not.toBe(DEFAULT_HERO_ROSTER);

		const saved = cloneRoster(FULL_ROSTER);
		const state = createInitialGameState({ roster: saved });
		expect(state.roster).toEqual(saved);
		expect(state.roster).not.toBe(saved);
	});

	it('starts with no learned arts, the hero starting arts seen and no first wins claimed', () => {
		const state = createInitialGameState();

		expect(state.learnedArtIds).toEqual([]);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
		expect(state.firstWinsClaimed).toEqual([]);
	});

	it('keeps explicitly restored library, seen arts and claims', () => {
		const state = createInitialGameState({
			learnedArtIds: ['stone_palm'],
			seenArtIds: ['sect_sword_form', 'stone_palm'],
			firstWinsClaimed: ['practice_spar']
		});

		expect(state.learnedArtIds).toEqual(['stone_palm']);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'stone_palm']);
		expect(state.firstWinsClaimed).toEqual(['practice_spar']);
	});

	it('derives the fresh hero scroll before the first day completes', () => {
		const state = createInitialGameState();
		const known = knownArts(state.roster, state.learnedArtIds);

		expect(state.quest).toEqual({ stepIndex: 0, stepProgress: 0 });
		expect([...known]).toEqual(['sect_sword_form', 'pine_wind_sword', 'sect_breathing']);
		expect([...known].filter((artId) => isNewArt(artId, known, state.seenArtIds))).toEqual([
			'pine_wind_sword'
		]);
		expect(known.has('stone_palm')).toBe(false);
	});

	it('joins Lu on first-day victory without writing arts', () => {
		const state = atSpar();
		enterSpar(state);
		const learnedBefore = [...state.learnedArtIds];
		const seenBefore = [...state.seenArtIds];

		winSpar(state);

		expect(state.roster).toEqual(heroLuRoster());
		expect(state.learnedArtIds).toEqual(learnedBefore);
		expect(state.seenArtIds).toEqual(seenBefore);

		const known = knownArts(state.roster, state.learnedArtIds);
		expect([...known]).toEqual([
			'sect_sword_form',
			'pine_wind_sword',
			'flowing_water_sabre',
			'breaking_sabre',
			'sect_breathing',
			'iron_body'
		]);
		expect(known.has('monk_staff')).toBe(false);
		expect(isNewArt('iron_body', known, state.seenArtIds)).toBe(true);
		expect(isNewArt('sect_sword_form', known, state.seenArtIds)).toBe(false);
	});

	it('preserves equipped entries when first-day victory expands the roster', () => {
		const state = atSpar();
		enterSpar(state);

		// The spar captured the catalog hero at setup; the persistent entries field learned,
		// non-default arts by the time the victory finalizes.
		state.learnedArtIds.push('still_lake_method');
		state.roster = [
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'still_lake_method' },
			{ discipleId: 'lu', externalArtId: 'flowing_water_sabre', internalArtId: 'still_lake_method' }
		];
		winSpar(state);

		expect(state.roster).toEqual([
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'still_lake_method' },
			{ discipleId: 'lu', externalArtId: 'flowing_water_sabre', internalArtId: 'still_lake_method' }
		]);
	});

	it('keeps Stone Palm unknown and unequipped until a granted manual is read', () => {
		const state = atSpar();
		enterSpar(state);
		winSpar(state);
		grantItem(state.items, 'manual_stone_palm', 2);

		let known = knownArts(state.roster, state.learnedArtIds);
		expect(known.has('stone_palm')).toBe(false);
		expect(toHudSnapshot(state).inventory.manuals).toEqual([
			{
				itemId: 'manual_stone_palm',
				name: 'Manual: Stone Palm',
				description: 'Teaches the Stone Palm external art.',
				count: 2,
				known: false
			}
		]);

		expect(readManual(state, 'manual_stone_palm').accepted).toBe(true);

		known = knownArts(state.roster, state.learnedArtIds);
		expect(known.has('stone_palm')).toBe(true);
		expect(isNewArt('stone_palm', known, state.seenArtIds)).toBe(true);
		expect(state.roster).toEqual(heroLuRoster());
		expect(toHudSnapshot(state).inventory.manuals[0]).toMatchObject({
			count: 1,
			known: true
		});
	});

	it('wins with the recorded real-AI line, finalizes once and returns without a second reward', () => {
		const state = atSpar();
		enterSpar(state);
		const itemsBefore = structuredClone(state.items);

		winSpar(state);

		const session = battleState(state);
		expect(session.battle.outcome).toBe('victory');
		expect(session.battle.round).toBe(5);
		expect(session.shown.fighters.hero.health).toBe(23);
		expect(session.shown.fighters.lu.health).toBe(0);
		expect(session.result?.outcome).toBe('victory');
		expect(session.result?.rewards).toEqual([{ itemId: 'reinforced_training_robe', count: 1 }]);
		expect(state.firstWinsClaimed).toEqual(['first_day_spar']);
		expect(session.result?.questAdvanced).toBe(true);
		expect(session.result?.rounds).toBe(5);
		expect(toHudSnapshot(state).battle?.remainingFoes).toBe(0);
		// The result scroll suppresses the board panels, so final HP lives at the snapshot boundary.
		expect(toHudSnapshot(state).battle?.fighters.hero).toMatchObject({
			health: 23,
			maxHealth: 110
		});
		expect(toHudSnapshot(state).battle?.fighters.lu).toMatchObject({ health: 0, maxHealth: 100 });
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(state.roster).toEqual(heroLuRoster());
		expect(english(state.itemFeedback)).toMatch(/^Won: /);
		expect(state.items.inventory.lesser_healing_pill).toBe(
			itemsBefore.inventory.lesser_healing_pill
		);
		expect(state.items.inventory.lesser_qi_pill).toBe(itemsBefore.inventory.lesser_qi_pill);

		const rewardItem = state.items.lastReward!;
		const inventoryAfterWin = structuredClone(state.items.inventory);

		stepGame(state, battleInput([]), frame);
		stepGame(state, battleInput([]), frame);
		expect(state.items.inventory).toEqual(inventoryAfterWin);
		expect(state.items.lastReward).toEqual(rewardItem);

		expect(toHudSnapshot(state).damageNumbers.length).toBeGreaterThan(0);
		const damageAtPause = toHudSnapshot(state).damageNumbers;
		stepGame(state, { ...idleInput, pause: true }, frame);
		advance(state, ITEM_FEEDBACK_DURATION + frame);
		expect(toHudSnapshot(state).damageNumbers).toEqual(damageAtPause);
		expect(english(state.itemFeedback)).toMatch(/^Won: /);
		stepGame(state, { ...idleInput, pause: true }, frame);
		advance(state, ITEM_FEEDBACK_DURATION + frame);
		expect(toHudSnapshot(state).damageNumbers).toEqual([]);
		expect(english(state.itemFeedback)).toBeNull();
		expect(session.result?.rewards).toEqual([rewardItem]);

		stepGame(state, battleInput([{ type: 'return' }]), frame);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.player.position).toEqual({ x: lu.position.x - 0.5, z: lu.position.z });
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(state.items.lastReward).toEqual(rewardItem);
		expect(toHudSnapshot(state).battle).toBeNull();
	});

	it('grants once across two wins, reconciles replay pills and starts one fresh replay', () => {
		const state = atSpar();
		enterSpar(state);
		winSpar(state);

		const firstSession = battleState(state);
		const firstReward = structuredClone(state.items.lastReward);
		const inventoryAfterFirstWin = structuredClone(state.items.inventory);
		expect(firstSession.result).toMatchObject({
			outcome: 'victory',
			questAdvanced: true,
			rounds: 5
		});
		expect(firstSession.result?.rewards).toEqual([firstReward]);

		// Two retry edges in one frame start exactly one fresh session on the winning scroll.
		stepGame(state, battleInput([{ type: 'retry' }, { type: 'retry' }]), frame);
		const replay = battleState(state);
		expect(replay).not.toBe(firstSession);
		expect(replay.result).toBeNull();
		expect(replay.pending).toEqual([]);
		expect(replay.encounterId).toBe('first_day_spar');
		expect(getTurnOrder(replay.battle)).toMatchObject({ round: 1, activeId: 'hero' });
		expect(replay.shown.fighters.hero).toMatchObject({ health: 110, qi: 100 });

		// A replay that spends a pill reconciles the village count but pays no second reward.
		replay.battle.squadBag.lesser_healing_pill = 1;
		state.items.inventory.lesser_healing_pill = 3;
		winSpar(state);

		const replaySession = battleState(state);
		expect(replaySession.result).toMatchObject({
			outcome: 'victory',
			rewards: [],
			questAdvanced: false,
			rounds: 5
		});
		expect(state.items.inventory.lesser_healing_pill).toBe(1);
		expect(state.items.inventory.lesser_qi_pill).toBe(inventoryAfterFirstWin.lesser_qi_pill);
		expect(state.items.lastReward).toEqual(firstReward);
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	});

	it('grants the practice manual once, keeps pills reconciled and never joins the roster', () => {
		const state = manualPracticeBattle();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const rosterBefore = structuredClone(state.roster);
		const rewardBefore = structuredClone(state.items.lastReward);
		const session = battleState(state);
		const enemies = session.battle.fighters.filter((fighter) => fighter.side === 'enemy');
		// Leave one adjacent foe to finish; the rest already fell in earlier rounds.
		for (const enemy of enemies.slice(1)) {
			enemy.health = 0;
		}
		enemies[0].cell = { x: 2, z: 3 };
		enemies[0].health = 1;
		session.battle.squadBag = { lesser_healing_pill: 1, lesser_qi_pill: 2 };
		state.items.inventory.lesser_healing_pill = 3;
		state.items.inventory.lesser_qi_pill = 2;

		heroTurn(state, [[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]]);

		expect(battleState(state).result).toMatchObject({
			outcome: 'victory',
			rewards: [{ itemId: 'manual_stone_palm', count: 1 }],
			questAdvanced: false
		});
		expect(state.items.inventory.lesser_healing_pill).toBe(1);
		expect(state.items.inventory.lesser_qi_pill).toBe(2);
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.items.lastReward).toEqual(rewardBefore);
		expect(state.firstWinsClaimed).toEqual(['practice_spar']);
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(state.roster).toEqual(rosterBefore);

		// Retry keeps the same encounter and reopens deployment with only the default hero.
		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		const deployment = deploymentState(state);
		expect(deployment.encounterId).toBe('practice_spar');
		expect(deployment.placements).toEqual({ hero: { x: 1, z: 3 } });
		expect(deployment.selectedDiscipleId).toBeNull();
		expect(english(state.itemFeedback)).toBe('Deployment reopened');
	});

	it('replays a solo win solo without rejoining or rewarding the roster again', () => {
		const state = atSpar();
		enterSpar(state);
		winSpar(state);
		const heroLu = heroLuRoster();
		expect(state.roster).toEqual(heroLu);
		const reward = structuredClone(state.items.lastReward);

		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		expect(battleState(state).encounterId).toBe('first_day_spar');
		expect(battleState(state).battle.fighters.map((fighter) => fighter.id)).toEqual(['hero', 'lu']);

		// Persisted arts are never overwritten by a replay win.
		state.roster = [{ ...heroLu[0], externalArtId: 'willow_darts' }];
		const persistedRoster = structuredClone(state.roster);
		winSpar(state);

		expect(battleState(state).result).toMatchObject({
			outcome: 'victory',
			rewards: [],
			questAdvanced: false
		});
		expect(state.roster).toEqual(persistedRoster);
		expect(state.items.lastReward).toEqual(reward);
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	});

	it('starts practice from Lu only after the first-day quest is complete', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.roster = cloneRoster(FULL_ROSTER);
		state.player.position = { x: lu.position.x - 0.5, z: lu.position.z };
		const rosterBefore = structuredClone(state.roster);

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({
			kind: 'dialogue',
			villagerId: 'senior_brother_lu',
			lineIndex: 0
		});
		expect(english(state.prompt)).toBe(`${lu.name}: ${lu.practiceLines![0]} (E)`);
		finishDialogue(state, lu.practiceLines!.length);

		expect(state.mode.kind).toBe('battle');
		const deployment = deploymentState(state);
		expect(deployment.encounterId).toBe('practice_spar');
		expect(deployment.placements).toEqual({ hero: { x: 1, z: 3 } });
		expect(deployment.selectedDiscipleId).toBeNull();
		// All five companions are reserves; the hero is the only committed fighter.
		expect(toHudSnapshot(state).deployment?.count).toBe(1);
		expect(toHudSnapshot(state).deployment?.roster.filter((card) => !card.placed)).toHaveLength(5);
		// Practice starts on the roster screen: no engine state, turn or AI before Begin.
		expect(toHudSnapshot(state).battle).toBeNull();
		expect(state.roster).toEqual(rosterBefore);
	});

	it('reconciles spent battle pills and depleted slots exactly on victory', () => {
		const state = manualBattle();
		state.quest = { stepIndex: 4, stepProgress: 0 };
		const session = battleState(state);
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		const rival = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		hero.cell = { x: 4, z: 3 };
		rival.cell = { x: 5, z: 3 };
		rival.health = 1;
		session.battle.squadBag = { lesser_healing_pill: 1 };
		state.items.inventory.lesser_healing_pill = 1;
		state.items.quickSlots[2] = 'lesser_qi_pill';
		state.items.quickSlots[3] = 'lesser_healing_pill';

		heroTurn(state, [[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]]);

		expect(battleState(state).result?.outcome).toBe('victory');
		expect(state.items.inventory.lesser_healing_pill).toBe(1);
		expect(state.items.inventory.lesser_qi_pill).toBeUndefined();
		expect(state.items.quickSlots[1]).toBe('lesser_healing_pill');
		expect(state.items.quickSlots[2]).toBeNull();
		expect(state.items.quickSlots[3]).toBe('lesser_healing_pill');
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	});

	it('defeats, retries fresh, then returns with items and quest unchanged', () => {
		const state = atSpar();
		state.player.heading = 0.6;
		enterSpar(state);
		const itemsBefore = structuredClone(state.items);
		const rosterBefore = structuredClone(state.roster);
		const questBefore = { ...state.quest };
		const lose = () => {
			for (let tick = 0; tick < 80 && !battleState(state).result; tick++) {
				const { selection, battle } = battleState(state);
				if (!heroActive(state)) {
					stepGame(state, idleInput, frame);
				} else if (selection.mode === 'facing') {
					stepGame(state, battleInput([{ type: 'confirm' }]), frame);
				} else {
					const usePill = battle.round === 2 && battle.squadBag.lesser_healing_pill === 3;
					stepGame(
						state,
						battleInput([usePill ? { type: 'useQuickSlot', slot: 1 } : { type: 'gatherQi' }]),
						frame
					);
				}
			}
			expect(battleState(state).result?.outcome).toBe('defeat');
			expect(battleState(state).result).toMatchObject({
				rewards: [],
				questAdvanced: false
			});
			expect(battleState(state).result?.rounds).toBeGreaterThan(0);
			expect(battleState(state).battle.squadBag.lesser_healing_pill).toBe(2);
			expect(state.items).toEqual(itemsBefore);
			expect(state.quest).toEqual(questBefore);
			expect(state.roster).toEqual(rosterBefore);
		};

		lose();
		const defeatedSession = battleState(state);
		stepGame(state, battleInput([{ type: 'retry' }, { type: 'retry' }]), frame);
		const retried = battleState(state);
		expect(retried).not.toBe(defeatedSession);
		expect(retried.encounterId).toBe('first_day_spar');
		expect(retried.result).toBeNull();
		expect(retried.pending).toEqual([]);
		expect(retried.effects).toEqual([]);
		expect(retried.shown.fighters.hero.health).toBe(110);
		expect(getTurnOrder(retried.battle)).toMatchObject({ round: 1, activeId: 'hero' });
		expect(retried.battle.squadBag.lesser_healing_pill).toBe(3);

		lose();
		stepGame(state, battleInput([{ type: 'return' }, { type: 'return' }]), frame);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.player.position).toEqual({ x: lu.position.x - 0.5, z: lu.position.z });
		expect(state.player.heading).toBe(0.6);
		expect(toHudSnapshot(state).damageNumbers).toEqual([]);
		enterSpar(state);
		expect(battleState(state).battle.squadBag.lesser_healing_pill).toBe(3);
	});

	it('shows the result panel only after playback drains', () => {
		const state = manualBattle();
		const session = battleState(state);
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		const rival = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		hero.cell = { x: 4, z: 3 };
		rival.cell = { x: 5, z: 3 };
		rival.health = 1;

		stepGame(
			state,
			{
				...battleInput([{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]),
				reducedMotion: false
			},
			frame
		);
		expect(session.pending.length).toBeGreaterThan(0);
		expect(session.result).toBeNull();
		expect(toHudSnapshot(state).battle).toMatchObject({ phase: 'busy', moveCost: null });

		for (let index = 0; index < 300 && session.pending.length > 0; index += 1) {
			stepGame(state, idleInput, frame);
		}
		expect(session.result?.outcome).toBe('victory');
		expect(toHudSnapshot(state).battle).toMatchObject({
			phase: 'result',
			activeId: '',
			activeName: 'Complete',
			moveCost: null,
			result: { rewards: [], questAdvanced: false, rounds: 1 }
		});
	});

	it('uses quick-slot pills from the shared battle bag without touching village items', () => {
		const state = manualBattle();
		const session = battleState(state);
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		state.items.quickSlots[3] = 'lesser_healing_pill';
		const villageItems = structuredClone(state.items);
		hero.health = 50;
		const healingSlots = () =>
			toHudSnapshot(state).battle?.quickSlots.filter(
				(slot) => slot.pillId === 'lesser_healing_pill'
			);
		const pill: BattleIntent = { type: 'useQuickSlot', slot: 1 };
		const duplicate: BattleIntent = { type: 'useQuickSlot', slot: 3 };

		expect(healingSlots()).toMatchObject([
			{ slot: 1, count: 3, usable: true },
			{ slot: 3, count: 3, usable: true }
		]);
		stepGame(state, { ...battleInput([pill]), pause: true }, frame);
		stepGame(state, battleInput([duplicate]), frame);
		expect(session.battle.squadBag.lesser_healing_pill).toBe(3);
		stepGame(state, { ...idleInput, pause: true }, frame);
		stepGame(state, battleInput([pill, duplicate]), frame);

		expect(
			battleState(state).battle.fighters.find((fighter) => fighter.id === 'hero')!.health
		).toBe(85);
		expect(battleState(state).battle.squadBag.lesser_healing_pill).toBe(2);
		expect(battleState(state).shown.bag.lesser_healing_pill).toBe(2);
		expect(state.items.inventory).toEqual(villageItems.inventory);
		expect(battleState(state).selection.mode).toBe('facing');
		expect(healingSlots()).toMatchObject([
			{ slot: 1, count: 2, usable: false },
			{ slot: 3, count: 2, usable: false }
		]);
		stepGame(state, battleInput([duplicate]), frame);
		stepGame(state, battleInput([{ type: 'confirm' }]), frame);
		expect(heroActive(state)).toBe(false);
		stepGame(state, battleInput([duplicate]), frame);
		expect(session.battle.squadBag.lesser_healing_pill).toBe(2);
	});

	it('publishes rejected battle input as feedback and clears it after the feedback duration', () => {
		const state = manualBattle();
		const session = battleState(state);
		const battle = session.battle;

		stepGame(state, battleInput([{ type: 'confirm' }]), frame);

		expect(toHudSnapshot(state).inventory).toMatchObject({
			feedback: 'Choose a move, Guard or Gather',
			feedbackIsRejection: true
		});
		expect(session.battle).toBe(battle);
		expect(session.pending).toEqual([]);
		advance(state, ITEM_FEEDBACK_DURATION + frame);
		expect(english(toHudSnapshot(state).inventory.feedback)).toBeNull();
	});

	it('never activates a pill from exploration quick-slot keys', () => {
		const state = createInitialGameState();
		state.player.health = 40;
		const itemsBefore = structuredClone(state.items);

		stepGame(state, battleInput([{ type: 'useQuickSlot', slot: 1 }]), frame);

		expect(state.player.health).toBe(40);
		expect(state.items.inventory).toEqual(itemsBefore.inventory);
		expect(english(state.itemFeedback)).toBeNull();
	});

	it('gates HUD loadout commands while the spar owns the items', () => {
		const state = atSpar();
		enterSpar(state);
		const itemsBefore = structuredClone(state.items);

		stepGame(state, idleInput, 0, [
			{ type: 'equipItem', itemId: 'tempered_practice_sword' },
			{ type: 'assignQuickSlot', slot: 3, itemId: 'lesser_qi_pill' }
		]);

		expect(state.items.equipment).toEqual(itemsBefore.equipment);
		expect(state.items.quickSlots).toEqual(itemsBefore.quickSlots);
		expect(english(state.itemFeedback)).toBe('Cannot assign quick slots right now');

		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBeNull();
		expect(english(state.itemFeedback)).toBe('Cannot open the bag right now');
	});

	it('applies exact Escape precedence: resume, close bag, cancel selection, then pause', () => {
		const state = createInitialGameState();
		state.player.position = { x: elder.position.x + 0.5, z: elder.position.z };
		stepGame(state, { ...idleInput, interact: true }, frame);
		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(true);
		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);
		expect(state.mode.kind).toBe('dialogue');

		state.mode = { kind: 'explore' };
		state.player.position = { ...PLAYER_SPAWN };
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBe('bag');
		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.overlay).toBeNull();
		expect(state.paused).toBe(false);

		const sparr = atSpar();
		enterSpar(sparr);
		stepGame(sparr, battleInput([{ type: 'moveMode' }]), frame);
		expect(battleState(sparr).selection.mode).toBe('move');
		stepGame(sparr, { ...idleInput, pause: true }, frame);
		expect(sparr.paused).toBe(false);
		expect(battleState(sparr).selection.mode).toBe('idle');
		stepGame(sparr, { ...idleInput, pause: true }, frame);
		expect(sparr.paused).toBe(true);
		stepGame(sparr, { ...idleInput, pause: true }, frame);
		expect(sparr.paused).toBe(false);
	});

	it('reduces a same-frame HUD move click before a later keyboard cursor edge', () => {
		const state = manualBattle();
		const notices: BattlePresentationNotice[] = [];

		stepGame(
			state,
			{ ...idleInput, battleIntents: [{ sequence: 2, intent: cursor(1, 0) }] },
			frame,
			[{ type: 'battleIntent', intent: { type: 'moveMode' }, sequence: 1 }],
			notices
		);

		const session = battleState(state);
		expect(session.selection.mode).toBe('move');
		expect(session.selection.cursor).toEqual({ x: 2, z: 3 });
		expect(session.selection.aim).toBeNull();
		// Both accepted intents tick in arrival order: HUD mode first, keyboard cursor second.
		expect(notices.map((notice) => notice.type)).toEqual(['uiSelect', 'uiSelect']);
	});

	it('reduces an earlier keyboard cursor edge before a later HUD Confirm', () => {
		const state = manualBattle();
		const notices: BattlePresentationNotice[] = [];
		stepGame(
			state,
			idleInput,
			frame,
			[{ type: 'battleIntent', intent: { type: 'moveMode' }, sequence: 1 }],
			notices
		);
		expect(battleState(state).selection.mode).toBe('move');

		stepGame(
			state,
			{ ...idleInput, battleIntents: [{ sequence: 1, intent: cursor(1, 1) }] },
			frame,
			[{ type: 'battleIntent', intent: { type: 'confirm' }, sequence: 2 }],
			notices
		);

		const session = battleState(state);
		expect(session.battle.hasMoved).toBe(true);
		expect(session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell).toEqual({
			x: 2,
			z: 4
		});
		// Frame one ticks the HUD mode select; frame two ticks the cursor, the move confirm,
		// then the applied move's own presentation notice at the drain boundary.
		expect(notices.map((notice) => notice.type)).toEqual([
			'uiSelect',
			'uiSelect',
			'uiConfirm',
			'moved'
		]);
	});

	it('does not drop a battle intent when explicit pause arrives in the same frame', () => {
		const state = manualBattle();
		const notices: BattlePresentationNotice[] = [];
		stepGame(
			state,
			{ ...battleInput([{ type: 'moveMode' }]), reducedMotion: true },
			0,
			[{ type: 'togglePause' }],
			notices
		);

		expect(state.paused).toBe(true);
		expect(battleState(state).selection.mode).toBe('idle');
		// The pause edge itself is silent; the accepted earlier intent is queued, not lost.
		expect(notices).toEqual([]);

		stepGame(state, { ...idleInput, pause: true }, frame, [], notices);
		expect(state.paused).toBe(false);
		// The Escape resume edge stays silent too.
		expect(notices).toEqual([]);

		stepGame(state, idleInput, frame, [], notices);
		expect(state.paused).toBe(false);
		expect(battleState(state).selection.mode).toBe('move');
		// The queued intent accepted before the pause is still audible once it replays.
		expect(notices.map((notice) => notice.type)).toEqual(['uiSelect']);
	});

	it('discards a paused hero confirm on the Escape resume frame', () => {
		const state = manualBattle();
		chooseBasicFacing(state);
		const session = battleState(state);
		const notices: BattlePresentationNotice[] = [];
		stepGame(state, { ...idleInput, pause: true }, frame, [], notices);
		expect(state.paused).toBe(true);

		const battleBefore = structuredClone(session.battle);
		const selectionBefore = structuredClone(session.selection);
		const turnBefore = getTurnOrder(session.battle);
		stepGame(state, { ...battleInput([{ type: 'confirm' }]), pause: true }, frame, [], notices);
		expect(state.paused).toBe(false);
		stepGame(state, idleInput, frame, [], notices);
		// The pause edges and the discarded confirm are all silent.
		expect(notices).toEqual([]);

		expect(session.battle).toEqual(battleBefore);
		expect(session.selection).toEqual(selectionBefore);
		expect(getTurnOrder(session.battle)).toEqual(turnBefore);
		expect(session.queuedIntents).toEqual([]);
	});

	it('discards a paused HUD battle command on the explicit resume frame', () => {
		const state = manualBattle();
		chooseBasicFacing(state);
		const session = battleState(state);
		const notices: BattlePresentationNotice[] = [];
		stepGame(state, idleInput, 0, [{ type: 'togglePause' }], notices);
		expect(state.paused).toBe(true);

		const battleBefore = structuredClone(session.battle);
		const selectionBefore = structuredClone(session.selection);
		const turnBefore = getTurnOrder(session.battle);
		stepGame(
			state,
			idleInput,
			frame,
			[{ type: 'battleIntent', intent: { type: 'confirm' }, sequence: 1 }, { type: 'togglePause' }],
			notices
		);
		expect(state.paused).toBe(false);
		stepGame(state, idleInput, frame, [], notices);
		// The resume edge and the dropped command tick nothing.
		expect(notices).toEqual([]);

		expect(session.battle).toEqual(battleBefore);
		expect(session.selection).toEqual(selectionBefore);
		expect(getTurnOrder(session.battle)).toEqual(turnBefore);
		expect(session.queuedIntents).toEqual([]);
	});

	it('pauses on Escape during playback instead of cancelling the stale selection', () => {
		const state = manualBattle();
		stepGame(state, battleInput([{ type: 'moveMode' }]), frame);
		stepGame(
			state,
			{
				...battleInput([cursor(1, 0), cursor(1, 0), cursor(1, 0), { type: 'confirm' }]),
				reducedMotion: false
			},
			frame
		);
		const session = battleState(state);
		expect(session.pending.length).toBeGreaterThan(0);
		expect(session.selection.mode).toBe('move');

		stepGame(state, { ...idleInput, pause: true }, frame);

		expect(state.paused).toBe(true);
		expect(session.selection.mode).toBe('move');
		const shownAtPause = structuredClone(session.shown);
		advance(state, 1);
		expect(session.shown).toEqual(shownAtPause);
		expect(session.pending.length).toBeGreaterThan(0);
	});

	it('disables Confirm without a legal destination or aim and Cancel during playback', () => {
		const state = manualBattle();
		stepGame(state, battleInput([{ type: 'moveMode' }]), frame);
		let hud = toHudSnapshot(state).battle!;
		expect(hud.confirmEnabled).toBe(false);
		expect(hud.cancelEnabled).toBe(true);
		expect(hud.forecast).toBeNull();

		const session = battleState(state);
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };
		stepGame(state, battleInput([{ type: 'selectMove', slot: 'finisher' }]), frame);
		hud = toHudSnapshot(state).battle!;
		expect(hud.selection.aim).toEqual({ x: 5, z: 3 });
		expect(hud.confirmEnabled).toBe(true);

		stepGame(state, battleInput([cursor(1, 1)]), frame);
		hud = toHudSnapshot(state).battle!;
		expect(hud.selection.aim).toBeNull();
		expect(hud.confirmEnabled).toBe(false);
		expect(hud.forecast).toBeNull();

		stepGame(
			state,
			{
				...battleInput([{ type: 'moveMode' }, cursor(1, 1), { type: 'confirm' }]),
				reducedMotion: false
			},
			frame
		);
		expect(battleState(state).pending.length).toBeGreaterThan(0);
		expect(toHudSnapshot(state).battle!.cancelEnabled).toBe(false);
		expect(toHudSnapshot(state).battle!.forecast).toBeNull();
	});

	it('does not cancel facing when Escape pauses', () => {
		const state = manualBattle();
		const session = battleState(state);
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		const rival = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		hero.cell = { x: 4, z: 3 };
		rival.cell = { x: 5, z: 3 };

		stepGame(
			state,
			battleInput([{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]),
			frame
		);
		expect(battleState(state).selection.mode).toBe('facing');

		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(true);
		expect(battleState(state).selection.mode).toBe('facing');
	});

	it('pauses battle playback and AI, and an explicit HUD pause bypasses selection cancel', () => {
		const state = manualBattle();
		stepGame(state, battleInput([{ type: 'moveMode' }]), frame);
		expect(battleState(state).selection.mode).toBe('move');

		stepGame(state, idleInput, 0, [{ type: 'togglePause' }]);
		expect(state.paused).toBe(true);
		expect(battleState(state).selection.mode).toBe('move');

		const before = structuredClone(battleState(state).battle);
		advance(state, 1);
		expect(battleState(state).battle).toEqual(before);

		stepGame(state, idleInput, 0, [{ type: 'togglePause' }]);
		expect(state.paused).toBe(false);
		expect(battleState(state).selection.mode).toBe('move');
	});

	it('advances elapsed battle presentation time only while unpaused', () => {
		const state = manualBattle();
		const started = state.elapsed;

		stepGame(state, idleInput, frame);
		expect(state.elapsed).toBeGreaterThan(started);

		stepGame(state, idleInput, 0, [{ type: 'togglePause' }]);
		const pausedAt = state.elapsed;
		advance(state, 1);
		expect(state.elapsed).toBe(pausedAt);
	});

	it('expires item feedback after its duration without aging while paused or in the bag', () => {
		const state = createInitialGameState();

		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(english(state.itemFeedback)).toBe('Bag opened');
		advance(state, ITEM_FEEDBACK_DURATION + 1);
		expect(english(state.itemFeedback)).toBe('Bag opened');

		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(english(state.itemFeedback)).toBe('Bag closed');

		stepGame(state, { ...idleInput, pause: true }, frame);
		advance(state, ITEM_FEEDBACK_DURATION + 1);
		expect(english(state.itemFeedback)).toBe('Bag closed');

		stepGame(state, { ...idleInput, pause: true }, frame);
		advance(state, ITEM_FEEDBACK_DURATION - 0.5);
		expect(english(state.itemFeedback)).toBe('Bag closed');

		advance(state, 0.6);
		expect(english(state.itemFeedback)).toBeNull();
	});

	it('starts from equipment-derived exploration stats and reads the charm as a preview only', () => {
		const state = createInitialGameState();
		const hud = toHudSnapshot(state);

		expect(state.player.maxHealth).toBe(110);
		expect(state.player.health).toBe(110);
		expect(state.player.maxQi).toBe(100);
		expect(state.player.qi).toBe(100);
		expect(hud.playerHealth).toBe(110);
		expect(hud.playerMaxHealth).toBe(110);
		expect(hud.playerQi).toBe(100);
		expect(hud.playerMaxQi).toBe(100);
		expect(hud.inventory.quickSlots[0]).toMatchObject({
			slot: 1,
			itemId: 'lesser_healing_pill',
			count: 3,
			usable: false
		});

		state.items.inventory.jade_breathing_charm = 1;
		state.items.equipment.accessory = 'jade_breathing_charm';
		const fresh = createInitialGameState({ items: state.items });
		expect(fresh.player.maxQi).toBe(120);
		expect(fresh.player.qi).toBe(120);

		const creation = createBattle(
			createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items)
		);
		const hero = creation.state.fighters.find((fighter) => fighter.id === 'hero')!;
		expect(hero.maxQi).toBe(100);
		expect(hero.qi).toBe(100);
	});

	it('keeps bag equip and quick-slot assignment working in exploration', () => {
		const state = createInitialGameState();
		state.items.inventory.tempered_practice_sword = 1;

		stepGame(state, idleInput, 0, [{ type: 'equipItem', itemId: 'tempered_practice_sword' }]);
		expect(state.items.equipment.weapon).toBe('tempered_practice_sword');
		expect(english(state.itemFeedback)).toBe('Equipped Tempered Practice Sword');

		stepGame(state, idleInput, 0, [
			{ type: 'assignQuickSlot', slot: 3, itemId: 'lesser_healing_pill' }
		]);
		expect(state.items.quickSlots[3]).toBe('lesser_healing_pill');
		expect(toHudSnapshot(state).inventory.quickSlots[2].usable).toBe(false);
	});

	it('does not drop an equip command when Escape pauses in the same frame', () => {
		const state = createInitialGameState();
		state.items.inventory.tempered_practice_sword = 1;

		stepGame(state, { ...idleInput, pause: true }, frame, [
			{ type: 'equipItem', itemId: 'tempered_practice_sword' }
		]);

		expect(state.paused).toBe(true);
		expect(state.items.equipment.weapon).toBe('tempered_practice_sword');
		expect(english(state.itemFeedback)).toBe('Equipped Tempered Practice Sword');
	});

	it('rejects loadout commands while paused', () => {
		const state = createInitialGameState();
		state.items.inventory.tempered_practice_sword = 1;
		stepGame(state, { ...idleInput, pause: true }, frame);

		stepGame(state, idleInput, 0, [
			{ type: 'equipItem', itemId: 'tempered_practice_sword' },
			{ type: 'assignQuickSlot', slot: 3, itemId: 'lesser_healing_pill' }
		]);

		expect(state.paused).toBe(true);
		expect(state.items.equipment.weapon).toBe('training_sword');
		expect(state.items.quickSlots[3]).toBeNull();
		expect(english(state.itemFeedback)).toBe('Cannot assign quick slots right now');
		expect(toHudSnapshot(state).inventory.feedbackIsRejection).toBe(true);
	});
});

describe('practice deployment', () => {
	function enterPracticeDeployment(state: GameState): void {
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.roster = cloneRoster(FULL_ROSTER);
		state.player.position = { x: lu.position.x - 0.5, z: lu.position.z };
		stepGame(state, { ...idleInput, interact: true }, frame);
		finishDialogue(state, lu.practiceLines!.length);
		expect(state.mode.kind).toBe('battle');
	}

	function placeThroughStepGame(state: GameState, discipleId: DiscipleId, cell: Vec2): void {
		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId },
				{ type: 'clickCell', cell: { x: cell.x, z: cell.z } }
			]),
			frame
		);
	}

	it('holds practice on the deployment screen with no movement, turn or AI', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		const session = deploymentState(state);
		expect(session.encounterId).toBe('practice_spar');
		expect(toHudSnapshot(state).battle).toBeNull();
		expect(toHudSnapshot(state).deployment?.count).toBe(1);

		const position = { ...state.player.position };
		for (let frameIndex = 0; frameIndex < 30; frameIndex++) {
			stepGame(
				state,
				{
					...idleInput,
					moveX: 1,
					moveZ: 1,
					battleIntents: [
						{ sequence: 1, intent: { type: 'moveMode' } },
						{ sequence: 2, intent: { type: 'guard' } },
						{ sequence: 3, intent: { type: 'selectMove', slot: 'basic' } }
					]
				},
				frame
			);
		}

		expect(state.mode.kind).toBe('battle');
		expect(state.mode.kind === 'battle' && state.mode.session).toBe(session);
		expect(state.player.position).toEqual(position);
		expect(deploymentState(state).placements).toEqual({ hero: { x: 1, z: 3 } });
		expect(toHudSnapshot(state).battle).toBeNull();
	});

	it('places with the scene confirm, then begins with the committed squad', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'hoverCell', cell: { x: 2, z: 2 } },
				{ type: 'confirm' }
			]),
			frame
		);
		expect(deploymentState(state).placements.lu).toEqual({ x: 2, z: 2 });
		expect(deploymentState(state).selectedDiscipleId).toBeNull();

		const deployment = deploymentState(state);
		stepGame(state, battleInput([{ type: 'confirm' }]), frame);
		const session = battleState(state);
		expect(state.mode.kind === 'battle' && state.mode.session).not.toBe(deployment);
		expect(session.battle.fighters.filter((fighter) => fighter.side === 'squad')).toHaveLength(2);
		expect(session.battle.fighters.find((fighter) => fighter.id === 'lu')?.cell).toEqual({
			x: 2,
			z: 2
		});
		expect(session.selection.mode).toBe('idle');
		expect(toHudSnapshot(state).deployment).toBeNull();
	});

	it('clears placement rejection feedback when Begin starts combat', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'hero' },
				{ type: 'clickCell', cell: { x: 4, z: 4 } }
			]),
			frame
		);
		expect(english(state.itemFeedback)).toBe('Choose a jade starting cell');

		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);

		expect(toHudSnapshot(state).battle).not.toBeNull();
		expect(english(state.itemFeedback)).toBeNull();
	});

	it('clears placement rejection feedback when Return leaves deployment', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'hero' },
				{ type: 'clickCell', cell: { x: 4, z: 4 } }
			]),
			frame
		);
		expect(english(state.itemFeedback)).toBe('Choose a jade starting cell');

		stepGame(state, battleInput([{ type: 'return' }]), frame);

		expect(state.mode).toEqual({ kind: 'explore' });
		expect(english(state.itemFeedback)).toBeNull();
	});

	it('begins from committed placements and discards same-frame combat edges', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		placeThroughStepGame(state, 'lu', { x: 2, z: 2 });
		placeThroughStepGame(state, 'mei', { x: 2, z: 3 });
		// An uncommitted third selection is discarded by Begin, and the trailing combat edge
		// must not act for the freshly created session in the same frame.
		stepGame(state, battleInput([{ type: 'selectDisciple', discipleId: 'shi' }]), frame);
		stepGame(
			state,
			battleInput([{ type: 'beginBattle' }, { type: 'selectMove', slot: 'basic' }]),
			frame
		);

		const session = battleState(state);
		expect(session.battle.fighters.filter((fighter) => fighter.side === 'squad')).toHaveLength(3);
		expect(session.battle.fighters.map((fighter) => fighter.side)).toEqual([
			'squad',
			'squad',
			'squad',
			'enemy',
			'enemy',
			'enemy',
			'enemy',
			'enemy'
		]);
		expect(session.selection.mode).toBe('idle');
		expect(session.battle.hasActed).toBe(false);
		expect(session.pending).toEqual([]);
	});

	it('cancels selection on Escape before pausing and drops Begin while paused', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(state, battleInput([{ type: 'selectDisciple', discipleId: 'lu' }]), frame);

		// Escape clears the uncommitted selection instead of pausing.
		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);
		expect(deploymentState(state).selectedDiscipleId).toBeNull();
		expect(deploymentState(state).placements).toEqual({ hero: { x: 1, z: 3 } });

		// With nothing selected Escape pauses; Begin edges are dropped until resumed.
		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(true);
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		expect(state.mode.kind).toBe('battle');
		expect(deploymentState(state).placements).toEqual({ hero: { x: 1, z: 3 } });

		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		expect(
			battleState(state).battle.fighters.filter((fighter) => fighter.side === 'squad')
		).toHaveLength(1);
	});

	it('replays deployment edges queued with a pause edge after resume', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'hoverCell', cell: { x: 2, z: 2 } },
				{ type: 'confirm' }
			]),
			frame,
			[{ type: 'togglePause' }]
		);
		expect(state.paused).toBe(true);
		expect(deploymentState(state).placements.lu).toBeUndefined();

		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);
		stepGame(state, idleInput, frame);
		expect(deploymentState(state).placements.lu).toEqual({ x: 2, z: 2 });
	});

	it('does not turn a placement confirm into Begin when Escape cancels it', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'hoverCell', cell: { x: 2, z: 2 } }
			]),
			frame
		);

		// Enter and Escape arrive in the same frame: Escape clears the selection first, and the
		// pending contextual confirm must be discarded instead of starting combat.
		stepGame(
			state,
			{
				...idleInput,
				pause: true,
				battleIntents: [{ sequence: 1, intent: { type: 'confirm' } }]
			},
			frame
		);

		expect(state.paused).toBe(false);
		expect(state.mode.kind).toBe('battle');
		expect(deploymentState(state).selectedDiscipleId).toBeNull();
		expect(deploymentState(state).placements.lu).toBeUndefined();
		expect(toHudSnapshot(state).battle).toBeNull();

		// A later Enter with no selection still begins normally.
		stepGame(state, battleInput([{ type: 'confirm' }]), frame);
		expect(
			battleState(state).battle.fighters.filter((fighter) => fighter.side === 'squad')
		).toHaveLength(1);
	});

	it('does not begin from a queued placement confirm after Escape clears the selection', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'hoverCell', cell: { x: 2, z: 2 } }
			]),
			frame
		);
		expect(deploymentState(state).selectedDiscipleId).toBe('lu');

		// The explicit pause queues Enter before it can commit the selected placement.
		stepGame(state, battleInput([{ type: 'confirm' }]), frame, [{ type: 'togglePause' }]);
		expect(state.paused).toBe(true);
		expect(deploymentState(state).placements.lu).toBeUndefined();

		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);

		// Escape reaches the cancellation before the stale queued confirm replays; that confirm
		// was contextual to the cleared selection and must neither place nor become Begin.
		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);
		expect(deploymentState(state).selectedDiscipleId).toBeNull();
		expect(deploymentState(state).placements.lu).toBeUndefined();
		expect(toHudSnapshot(state).battle).toBeNull();
	});

	it('pauses on explicit cancel with no selection, matching Escape', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(state, battleInput([{ type: 'selectDisciple', discipleId: 'lu' }]), frame);

		// With a selection, explicit cancel clears it and keeps the frame running.
		stepGame(state, battleInput([{ type: 'cancel' }]), frame);
		expect(state.paused).toBe(false);
		expect(deploymentState(state).selectedDiscipleId).toBeNull();

		// With nothing selected, explicit cancel pauses exactly like Escape.
		stepGame(state, battleInput([{ type: 'cancel' }]), frame);
		expect(state.paused).toBe(true);
		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);
	});

	it('replays later same-frame intents after explicit cancel pauses', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);

		// No selection: explicit cancel pauses, and the later selection must survive for resume.
		stepGame(
			state,
			battleInput([{ type: 'cancel' }, { type: 'selectDisciple', discipleId: 'lu' }]),
			frame
		);
		expect(state.paused).toBe(true);
		expect(deploymentState(state).selectedDiscipleId).toBeNull();
		expect(toHudSnapshot(state).battle).toBeNull();

		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.paused).toBe(false);
		stepGame(state, idleInput, frame);
		expect(deploymentState(state).selectedDiscipleId).toBe('lu');
		expect(state.paused).toBe(false);
	});

	it('keeps the deployment session identity stable across placement edits', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		const session = deploymentState(state);

		placeThroughStepGame(state, 'lu', { x: 2, z: 2 });
		expect(state.mode.kind === 'battle' && state.mode.session).toBe(session);
		stepGame(state, battleInput([{ type: 'reserveDisciple', discipleId: 'lu' }]), frame);
		expect(state.mode.kind === 'battle' && state.mode.session).toBe(session);
		expect(session.placements.lu).toBeUndefined();

		// Begin is the transition that replaces the session object.
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		expect(state.mode.kind === 'battle' && state.mode.session).not.toBe(session);
	});

	it('returns to the village from deployment without starting a battle', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		stepGame(state, battleInput([{ type: 'return' }]), frame);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(toHudSnapshot(state).battle).toBeNull();
		expect(toHudSnapshot(state).deployment).toBeNull();
	});

	it('reopens a fresh hero-only deployment on retry', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		placeThroughStepGame(state, 'lu', { x: 2, z: 2 });
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		const session = battleState(state);
		expect(session.battle.fighters.filter((fighter) => fighter.side === 'squad')).toHaveLength(2);

		session.result = { outcome: 'defeat', rewards: [], questAdvanced: false, rounds: 1 };
		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		const fresh = deploymentState(state);
		expect(fresh.encounterId).toBe('practice_spar');
		expect(fresh.placements).toEqual({ hero: { x: 1, z: 3 } });
		expect(fresh.selectedDiscipleId).toBeNull();
		expect(toHudSnapshot(state).battle).toBeNull();
		expect(toHudSnapshot(state).deployment?.count).toBe(1);
	});

	describe('practice grades', () => {
		function practiceAt(...wins: FirstWinId[]): GameState {
			const state = createInitialGameState();
			state.firstWinsClaimed = wins;
			enterPracticeDeployment(state);
			return state;
		}

		const stepGrade = (by: -1 | 1) => battleInput([{ type: 'stepGrade', by }]);

		it('opens on the highest open grade', () => {
			expect(deploymentState(practiceAt()).grade).toBe(1);
			expect(deploymentState(practiceAt('practice_spar')).grade).toBe(2);
			expect(deploymentState(practiceAt('practice_spar', 'practice_spar_2')).grade).toBe(3);
		});

		it('fights the picked grade and names it on the result', () => {
			const state = practiceAt('practice_spar', 'practice_spar_2');
			const session = deploymentState(state);
			stepGame(state, stepGrade(-1), frame);
			expect(deploymentState(state)).toBe(session);
			expect(session.grade).toBe(2);

			stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
			const combat = battleState(state);
			expect(combat.grade).toBe(2);
			expect(
				combat.battle.fighters
					.filter((fighter) => fighter.side === 'enemy')
					.map((fighter) => fighter.maxHealth)
			).toEqual([120, 90, 90, 90, 84]);

			winPractice(state);
			while (!combat.finalized) stepGame(state, idleInput, frame);
			expect(toHudSnapshot(state).battle?.result).toMatchObject({
				outcome: 'victory',
				practiceGrade: 2,
				cultivation: 15
			});
		});

		it('keeps the grade on retry and on Practice again', () => {
			const state = practiceAt('practice_spar');
			stepGame(state, stepGrade(-1), frame);
			stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
			battleState(state).result = {
				outcome: 'defeat',
				rewards: [],
				questAdvanced: false,
				rounds: 1
			};
			stepGame(state, battleInput([{ type: 'retry' }]), frame);
			expect(deploymentState(state).grade).toBe(1);
		});

		it('rejects a locked grade with the reason', () => {
			const state = practiceAt();
			stepGame(state, stepGrade(1), frame);
			expect(deploymentState(state).grade).toBe(1);
			expect(english(state.itemFeedback)).toBe('Win grade 1 to open the next one');
			expect(state.itemFeedbackIsRejection).toBe(true);
		});

		it('names no grade on other battles', () => {
			const state = manualBattle();
			battleState(state).result = {
				outcome: 'victory',
				rewards: [],
				questAdvanced: false,
				rounds: 1
			};
			expect(toHudSnapshot(state).battle?.result).not.toHaveProperty('practiceGrade');
		});
	});

	it('ticks deployment placement and Begin once each with no duplicate from the new session', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		const notices: BattlePresentationNotice[] = [];

		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'clickCell', cell: { x: 2, z: 2 } }
			]),
			frame,
			[],
			notices
		);
		expect(deploymentState(state).placements.lu).toEqual({ x: 2, z: 2 });
		expect(notices.map((notice) => notice.type)).toEqual(['uiSelect', 'uiConfirm']);

		const deployment = deploymentState(state);
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame, [], notices);
		expect(state.mode.kind === 'battle' && state.mode.session).not.toBe(deployment);
		// The Begin confirm rides the same frame that replaces the session, exactly once.
		expect(notices.map((notice) => notice.type)).toEqual(['uiSelect', 'uiConfirm', 'uiConfirm']);
	});

	it('confirms Return out of deployment once and keeps a pausing Escape silent', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		const notices: BattlePresentationNotice[] = [];

		stepGame(state, battleInput([{ type: 'return' }]), frame, [], notices);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(notices).toEqual([{ type: 'uiConfirm' }]);

		const paused = createInitialGameState();
		enterPracticeDeployment(paused);
		const pauseNotices: BattlePresentationNotice[] = [];
		stepGame(paused, { ...idleInput, pause: true }, frame, [], pauseNotices);
		expect(paused.paused).toBe(true);
		expect(pauseNotices).toEqual([]);
	});

	it('ticks uiCancel only for an Escape that clears a deployment selection', () => {
		const state = createInitialGameState();
		enterPracticeDeployment(state);
		const notices: BattlePresentationNotice[] = [];

		stepGame(
			state,
			battleInput([{ type: 'selectDisciple', discipleId: 'lu' }]),
			frame,
			[],
			notices
		);
		stepGame(state, { ...idleInput, pause: true }, frame, [], notices);

		expect(state.paused).toBe(false);
		expect(deploymentState(state).selectedDiscipleId).toBeNull();
		expect(notices.map((notice) => notice.type)).toEqual(['uiSelect', 'uiCancel']);
	});
});

describe('squad practice lifecycle', () => {
	/** Fate of the squad once the engine sees a spectral, one-hit-kill opponent beside the hero. */
	function lethalPalm(state: GameState): void {
		const session = battleState(state);
		const palm = session.battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!;
		palm.cell = { x: 2, z: 3 };
		palm.health = 100;
		for (const enemy of session.battle.fighters.filter((fighter) => fighter.side === 'enemy')) {
			if (enemy.id !== 'practice_palm_2') enemy.health = 0;
		}
	}

	it('loses with the hero down while allies stand and restores every fighter on retry', () => {
		const state = manualSquadPracticeBattle();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const itemsBefore = structuredClone(state.items);
		const questBefore = { ...state.quest };
		const rosterBefore = structuredClone(state.roster);
		const session = battleState(state);
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.health = 20;
		session.shown.fighters.hero.health = 20;
		// Mei already fell; the other three companions stay standing to prove the hero decides.
		session.battle.fighters.find((fighter) => fighter.id === 'mei')!.health = 0;
		lethalPalm(state);
		// The surviving palm takes its turn right after the hero, before the other allies.
		session.battle.turnOrder = ['hero', 'practice_palm_2', 'lu', 'shi', 'tao'];
		session.battle.turnIndex = 0;
		state.items.inventory.lesser_healing_pill = 3;

		// Spend the shared pill, then force the lethal hit on the same turn. Each command copies
		// the battle state, so re-read the authoritative hero after the pill frame.
		stepGame(state, battleInput([{ type: 'useQuickSlot', slot: 1 }]), frame);
		expect(battleState(state).battle.squadBag.lesser_healing_pill).toBe(2);
		expect(state.items.inventory.lesser_healing_pill).toBe(3);
		const weakened = battleState(state);
		weakened.battle.fighters.find((fighter) => fighter.id === 'hero')!.health = 1;
		weakened.shown.fighters.hero.health = 1;
		stepGame(state, battleInput([{ type: 'confirm' }]), frame);
		for (let tick = 0; tick < 40 && !battleState(state).result; tick++) {
			stepGame(state, idleInput, frame);
		}

		expect(battleState(state).result).toMatchObject({
			outcome: 'defeat',
			rewards: [],
			questAdvanced: false
		});
		const lost = battleState(state);
		// Hero defeat wins over the three living companions.
		expect(lost.battle.fighters.find((fighter) => fighter.id === 'hero')!.health).toBe(0);
		expect(
			lost.battle.fighters
				.filter((fighter) => fighter.side === 'squad' && fighter.health > 0)
				.map((fighter) => fighter.id)
		).toEqual(['lu', 'shi', 'tao']);
		// A defeat never commits the shared bag: village items stay exactly as they were.
		expect(state.items).toEqual(itemsBefore);
		expect(state.quest).toEqual(questBefore);
		expect(state.roster).toEqual(rosterBefore);
		// Defeat must not spend the first-win claim; the retried victory still pays the manual.
		expect(state.firstWinsClaimed).toEqual([]);

		// Retry reopens deployment; the fallen companion returns with full catalog stats.
		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		expect(deploymentState(state).placements).toEqual({ hero: { x: 1, z: 3 } });
		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'mei' },
				{ type: 'clickCell', cell: { x: 1, z: 2 } }
			]),
			frame
		);
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		const retried = battleState(state);
		const mei = retried.battle.fighters.find((fighter) => fighter.id === 'mei')!;
		expect(mei).toMatchObject({ health: 80, maxHealth: 80 });
		expect(mei.qi).toBe(mei.maxQi);
		expect(mei.maxQi).toBe(maxQiFor('mei'));
		expect(retried.battle.fighters.find((fighter) => fighter.id === 'hero')!.health).toBe(110);
		// Retry refills the shared bag from the untouched village stock.
		expect(retried.battle.squadBag.lesser_healing_pill).toBe(3);

		winPractice(state);
		expect(battleState(state).result).toMatchObject({
			outcome: 'victory',
			rewards: [{ itemId: 'manual_stone_palm', count: 1 }],
			questAdvanced: false
		});
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.firstWinsClaimed).toEqual(['practice_spar']);
	});

	it('reconciles the shared bag once and never grants again after a practice victory', () => {
		const state = manualSquadPracticeBattle();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const rewardBefore = structuredClone(state.items.lastReward);
		const rosterBefore = structuredClone(state.roster);
		const session = battleState(state);
		session.battle.squadBag = { lesser_healing_pill: 1 };
		state.items.inventory.lesser_healing_pill = 3;

		winPractice(state);
		expect(battleState(state).result).toMatchObject({
			outcome: 'victory',
			rewards: [{ itemId: 'manual_stone_palm', count: 1 }],
			questAdvanced: false
		});
		expect(state.items.inventory.lesser_healing_pill).toBe(1);
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.firstWinsClaimed).toEqual(['practice_spar']);
		expect(session.finalized).toBe(true);

		// Repeated result frames are inert: no second reconcile, claim or manual grant.
		for (let tick = 0; tick < 12; tick++) stepGame(state, idleInput, frame);
		expect(session.result).toMatchObject({
			outcome: 'victory',
			rewards: [{ itemId: 'manual_stone_palm', count: 1 }]
		});
		expect(state.items.inventory.lesser_healing_pill).toBe(1);
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.firstWinsClaimed).toEqual(['practice_spar']);
		expect(state.items.lastReward).toEqual(rewardBefore);
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(state.roster).toEqual(rosterBefore);

		// A repeat win before reading the manual pays nothing and keeps the first copy.
		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		expect(deploymentState(state).encounterId).toBe('practice_spar');
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		winPractice(state);
		expect(battleState(state).result).toMatchObject({
			outcome: 'victory',
			rewards: [],
			questAdvanced: false
		});
		expect(state.items.inventory.manual_stone_palm).toBe(1);

		// Reading the manual and winning again must not reopen the claim.
		expect(readManual(state, 'manual_stone_palm').accepted).toBe(true);
		stepGame(state, battleInput([{ type: 'retry' }]), frame);
		expect(deploymentState(state).encounterId).toBe('practice_spar');
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);
		winPractice(state);
		expect(battleState(state).result).toMatchObject({
			outcome: 'victory',
			rewards: [],
			questAdvanced: false
		});
		expect(state.items.inventory.manual_stone_palm).toBeUndefined();
		expect(state.firstWinsClaimed).toEqual(['practice_spar']);

		// A reload carries the persistent claim, so even a rebuilt session never regrants.
		const reloaded = createInitialGameState({
			quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
			roster: cloneRoster(FULL_ROSTER),
			learnedArtIds: [],
			seenArtIds: ['sect_sword_form', 'sect_breathing'],
			firstWinsClaimed: ['practice_spar']
		});
		expect(reloaded.firstWinsClaimed).toEqual(['practice_spar']);
		reloaded.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('practice_spar', {}, reloaded.roster, reloaded.items))
					.state,
				'practice_spar'
			)
		};
		winPractice(reloaded);
		expect(reloaded.items.inventory.manual_stone_palm).toBeUndefined();
		expect(reloaded.firstWinsClaimed).toEqual(['practice_spar']);
	});

	it('begins a smaller squad than the five-fighter cap', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.roster = cloneRoster(FULL_ROSTER);
		state.player.position = { x: lu.position.x - 0.5, z: lu.position.z };
		stepGame(state, { ...idleInput, interact: true }, frame);
		finishDialogue(state, lu.practiceLines!.length);

		stepGame(
			state,
			battleInput([
				{ type: 'selectDisciple', discipleId: 'mei' },
				{ type: 'clickCell', cell: { x: 1, z: 2 } }
			]),
			frame
		);
		expect(toHudSnapshot(state).deployment?.count).toBe(2);
		stepGame(state, battleInput([{ type: 'beginBattle' }]), frame);

		const session = battleState(state);
		expect(session.battle.fighters.filter((fighter) => fighter.side === 'squad')).toHaveLength(2);
		expect(session.battle.fighters.filter((fighter) => fighter.side === 'enemy')).toHaveLength(5);
		expect(new Set(session.battle.turnOrder).size).toBe(7);
		expect(toHudSnapshot(state).deployment).toBeNull();
	});
});

/** The internal art's full qi for a disciple, read from the authored catalog. */
function maxQiFor(discipleId: DiscipleId): number {
	return INTERNAL_ARTS[DISCIPLES[discipleId].template.internalArtId].maxQi;
}

describe('qinggong dash markers', () => {
	function setupMarkers(stepProgress = 0): GameState {
		const state = createInitialGameState();
		state.quest = { stepIndex: 1, stepProgress };
		state.player.position = { x: 0, z: 0 };
		state.player.heading = Math.PI;
		return state;
	}

	it('seeds three standable markers on the northbound gate corridor', () => {
		expect(DASH_MARKERS).toHaveLength(3);
		let position = { x: 0, z: 0 };
		for (const marker of DASH_MARKERS) {
			expect(canStandAt(marker), JSON.stringify(marker)).toBe(true);
			expect(marker.z).toBeLessThan(0);
			position = moveThroughWorld(position, marker);
			expect(position.x).toBeCloseTo(marker.x);
			expect(position.z).toBeCloseTo(marker.z);
		}
	});

	it('launches a north dash from the persisted heading after movement keys are released', () => {
		const state = setupMarkers();
		state.player.heading = 0;
		state.player.position = { x: 0, z: -1 };

		stepGame(state, { ...idleInput, moveZ: -1 }, frame);
		expect(state.player.heading).toBeCloseTo(Math.PI);

		stepGame(state, { ...idleInput, dash: true }, frame);
		expect(state.quest.stepProgress).toBe(1);
	});

	it('advances stepProgress once when a real dash crosses the next marker', () => {
		const state = setupMarkers();
		state.player.position = { x: 0, z: -1 };
		expect(toHudSnapshot(state).markerProgress).toEqual({ current: 0, total: 3 });

		stepGame(state, { ...idleInput, dash: true }, frame);

		expect(state.quest).toEqual({ stepIndex: 1, stepProgress: 1 });
		expect(toHudSnapshot(state).markerProgress).toEqual({ current: 1, total: 3 });

		advance(state, 1);
		expect(state.quest).toEqual({ stepIndex: 1, stepProgress: 1 });
	});

	it('completes the step only after three ordered dash crossings', () => {
		const state = setupMarkers();

		for (let i = 0; i < 600 && state.quest.stepIndex === 1; i++) {
			stepGame(state, { ...idleInput, dash: true }, frame);
		}

		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 0 });
		expect(toHudSnapshot(state).markerProgress).toBeNull();
		expect(toHudSnapshot(state).objective).toBe(QUEST_STEPS[2].instruction);
	});

	it('ignores walking, cooling, blocked and out-of-order segments', () => {
		const state = setupMarkers();
		state.player.position = { x: 0, z: -1 };

		for (let i = 0; i < 60; i++) {
			stepGame(state, { ...idleInput, moveZ: -1 }, frame);
		}
		expect(state.player.position.z).toBeLessThan(-4);
		expect(state.quest.stepProgress).toBe(0);

		state.player.position = { x: 0, z: -1.6 };
		state.player.dashCooldown = 0.5;
		stepGame(state, { ...idleInput, moveZ: -1, dash: true }, frame);
		expect(state.quest.stepProgress).toBe(0);

		state.player.dashCooldown = 0;
		state.player.position = { x: 0, z: -5 };
		stepGame(state, { ...idleInput, dash: true }, frame);
		expect(state.quest.stepProgress).toBe(0);

		state.player.dashCooldown = 0;
		state.player.position = { x: 5, z: -6.5 };
		stepGame(state, { ...idleInput, dash: true }, frame);
		expect(state.player.position).toEqual({ x: 5, z: -6.5 });
		expect(state.quest.stepProgress).toBe(0);
	});

	it('exposes the dash cooldown maximum for the HUD sweep', () => {
		expect(toHudSnapshot(createInitialGameState()).dashCooldownMax).toBe(DASH_COOLDOWN);
	});
});

describe('fetch medicine', () => {
	function setupMedicine(stepProgress = 0): GameState {
		const state = createInitialGameState();
		state.quest = { stepIndex: 2, stepProgress };
		state.player.position = { x: qin.position.x - 0.5, z: qin.position.z };
		return state;
	}

	it('seeds Auntie Qin on reachable walkable street outside the Herbalist footprint', () => {
		expect(canStandAt(qin.position)).toBe(true);
		expect(canStandAt({ x: 5, z: -10 })).toBe(false);

		let position = { x: 0, z: 0 };
		for (const waypoint of [{ x: 0, z: -9 }, qin.position]) {
			position = moveThroughWorld(position, waypoint);
		}
		expect(position.x).toBeCloseTo(qin.position.x);
		expect(position.z).toBeCloseTo(qin.position.z);
	});

	it('grants two healing pills once when Qin’s dialogue finishes', () => {
		const state = setupMedicine();
		expect(state.items.inventory.lesser_healing_pill).toBe(3);

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({ kind: 'dialogue', villagerId: 'auntie_qin', lineIndex: 0 });
		expect(english(state.prompt)).toBe(`${qin.name}: ${qin.questLines[0]} (E)`);

		finishDialogue(state, qin.questLines.length);

		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });
		expect(state.items.inventory.lesser_healing_pill).toBe(5);
		expect(toHudSnapshot(state).objective).toBe(QUEST_STEPS[2].instruction);
	});

	it('plays ambient lines on later visits without granting again', () => {
		const state = setupMedicine(1);
		state.items.inventory.lesser_healing_pill = 5;

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(english(state.prompt)).toBe(`${qin.name}: ${qin.ambientLines[0]} (E)`);

		finishDialogue(state, qin.ambientLines.length);

		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });
		expect(state.items.inventory.lesser_healing_pill).toBe(5);
	});

	it('completes the step on a deliberate pill assignment while the bag is open at zero dt', () => {
		const state = setupMedicine(1);
		state.overlay = 'bag';

		stepGame(state, idleInput, 0, [
			{ type: 'assignQuickSlot', slot: 1, itemId: 'lesser_healing_pill' }
		]);

		expect(state.overlay).toBe('bag');
		expect(english(state.itemFeedback)).toBe('Assigned Lesser Healing Pill to slot 1');
		expect(state.quest).toEqual({ stepIndex: 3, stepProgress: 0 });
		expect(toHudSnapshot(state).objective).toBe(QUEST_STEPS[3].instruction);
	});

	it('ignores assignments of other items and any assignment before the grant', () => {
		const state = setupMedicine(1);
		state.overlay = 'bag';

		stepGame(state, idleInput, 0, [{ type: 'assignQuickSlot', slot: 3, itemId: 'lesser_qi_pill' }]);
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });

		stepGame(state, idleInput, 0, [{ type: 'assignQuickSlot', slot: 3, itemId: null }]);
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });

		const beforeGrant = setupMedicine();
		expect(beforeGrant.items.quickSlots[1]).toBe('lesser_healing_pill');
		stepGame(beforeGrant, idleInput, 0, [
			{ type: 'assignQuickSlot', slot: 1, itemId: 'lesser_healing_pill' }
		]);
		expect(beforeGrant.quest).toEqual({ stepIndex: 2, stepProgress: 0 });
	});

	it('advances the step only when the pill assignment actually lands in the slot', () => {
		const state = setupMedicine(1);
		state.overlay = 'bag';

		state.items.inventory.lesser_healing_pill = 0;
		stepGame(state, idleInput, 0, [
			{ type: 'assignQuickSlot', slot: 3, itemId: 'lesser_healing_pill' }
		]);
		expect(state.items.quickSlots[3]).toBeNull();
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });

		state.items.inventory.lesser_healing_pill = 2;
		stepGame(state, idleInput, 0, [{ type: 'assignQuickSlot', slot: 3, itemId: 'training_sword' }]);
		expect(state.items.quickSlots[3]).toBeNull();
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });

		stepGame(state, idleInput, 0, [
			{ type: 'assignQuickSlot', slot: 3, itemId: 'lesser_healing_pill' }
		]);
		expect(state.items.quickSlots[3]).toBe('lesser_healing_pill');
		expect(state.quest).toEqual({ stepIndex: 3, stepProgress: 0 });
	});

	it('restores a granted pill count and pending assignment from a reload', () => {
		const items = createStarterItemProgress();
		items.inventory.lesser_healing_pill = 5;
		const state = createInitialGameState({ items, quest: { stepIndex: 2, stepProgress: 1 } });

		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });
		expect(state.items.inventory.lesser_healing_pill).toBe(5);

		state.player.position = { x: qin.position.x - 0.5, z: qin.position.z };
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(english(state.prompt)).toBe(`${qin.name}: ${qin.ambientLines[0]} (E)`);
		finishDialogue(state, qin.ambientLines.length);
		expect(state.items.inventory.lesser_healing_pill).toBe(5);

		state.overlay = 'bag';
		stepGame(state, idleInput, 0, [
			{ type: 'assignQuickSlot', slot: 1, itemId: 'lesser_healing_pill' }
		]);
		expect(state.quest).toEqual({ stepIndex: 3, stepProgress: 0 });
		expect(state.items.inventory.lesser_healing_pill).toBe(5);
	});
});

describe('shrine bell', () => {
	function atShrine(): GameState {
		const state = createInitialGameState();
		state.quest = { stepIndex: 3, stepProgress: 0 };
		state.player.position = { ...SHRINE_BELL.position };
		return state;
	}

	it('advertises the bell inside its step and completes it with a single E press', () => {
		const state = atShrine();
		stepGame(state, idleInput, frame);

		expect(english(state.prompt)).toBe('Press E to ring the shrine bell');
		const hud = toHudSnapshot(state);
		expect(hud.interactTarget).toEqual({
			id: 'shrine_bell',
			name: 'Shrine Bell',
			position: SHRINE_BELL.position
		});
		expect(hud.region).toBe('Whispering Bamboo Shrine');

		stepGame(state, { ...idleInput, interact: true }, frame);

		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.quest).toEqual({ stepIndex: 4, stepProgress: 0 });
		expect(toHudSnapshot(state).objective).toBe(QUEST_STEPS[4].instruction);
	});

	it('ignores the bell outside its step and keeps Old Zhu ambient', () => {
		const wrongStep = createInitialGameState();
		wrongStep.player.position = { ...SHRINE_BELL.position };
		stepGame(wrongStep, { ...idleInput, interact: true }, frame);
		expect(wrongStep.mode).toEqual({ kind: 'explore' });
		expect(wrongStep.quest).toEqual({ stepIndex: 0, stepProgress: 0 });

		const atZhu = createInitialGameState();
		atZhu.quest = { stepIndex: 3, stepProgress: 0 };
		atZhu.player.position = { x: zhu.position.x + 0.6, z: zhu.position.z };
		stepGame(atZhu, { ...idleInput, interact: true }, frame);
		expect(atZhu.mode).toEqual({ kind: 'dialogue', villagerId: 'old_zhu', lineIndex: 0 });
		expect(english(atZhu.prompt)).toBe(`${zhu.name}: ${zhu.ambientLines[0]} (E)`);

		finishDialogue(atZhu, zhu.ambientLines.length);
		expect(atZhu.mode).toEqual({ kind: 'explore' });
		expect(atZhu.quest).toEqual({ stepIndex: 3, stepProgress: 0 });
	});
});

describe('hud quest target and player position', () => {
	function atStep(stepIndex: number, stepProgress = 0): GameState {
		const state = createInitialGameState();
		state.quest = { stepIndex, stepProgress };
		return state;
	}

	it('exposes the player position on the snapshot', () => {
		const state = createInitialGameState();
		state.player.position = { x: 3.5, z: -7.25 };

		const hud = toHudSnapshot(state);
		expect(hud.playerPosition).toEqual({ x: 3.5, z: -7.25 });

		state.player.position.x = 99;
		expect(hud.playerPosition.x).toBe(3.5);
	});

	it('points at each stage target through all five quest steps', () => {
		expect(toHudSnapshot(atStep(0)).questTarget).toEqual({
			id: 'elder_shen',
			position: elder.position
		});
		expect(toHudSnapshot(atStep(1, 0)).questTarget).toEqual({
			id: 'gate_markers',
			position: DASH_MARKERS[0]
		});
		expect(toHudSnapshot(atStep(1, 2)).questTarget).toEqual({
			id: 'gate_markers',
			position: DASH_MARKERS[2]
		});
		expect(toHudSnapshot(atStep(2)).questTarget).toEqual({
			id: 'auntie_qin',
			position: qin.position
		});
		expect(toHudSnapshot(atStep(3)).questTarget).toEqual({
			id: 'shrine_bell',
			position: SHRINE_BELL.position
		});
		expect(toHudSnapshot(atStep(4)).questTarget).toEqual({
			id: 'senior_brother_lu',
			position: lu.position
		});
	});

	it('keeps Senior Brother Lu at his authored post for the quest marker', () => {
		const state = atStep(4);
		expect(toHudSnapshot(state).questTarget).toEqual({
			id: 'senior_brother_lu',
			position: lu.position
		});
	});

	it('points at the tracked errand target once the quest is complete', () => {
		const state = atStep(QUEST_STEPS.length);
		expect(toHudSnapshot(state).questTarget).toEqual({
			id: 'junior_sister_mei',
			position: getVillager('junior_sister_mei').position
		});
	});

	it('returns no quest target once every quest line is closed', () => {
		const state = atStep(QUEST_STEPS.length);
		state.roster = cloneRoster(FULL_ROSTER);
		state.questLines = {
			...createInitialQuestLines(),
			bandits_at_the_gate: { stepIndex: QUEST_LINES[4].steps.length, stepProgress: 0 }
		};
		expect(toHudSnapshot(state).questTarget).toBeNull();
	});
});

describe('recruitment errands', () => {
	it('covers the dart in prompts and snapshots and counts pickups', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 1, stepProgress: 0 }
		};
		const darts = QUEST_LINES[0].steps[1].points!;
		state.player.position = { x: darts[0].x - 0.3, z: darts[0].z };
		stepGame(state, idleInput, frame);

		expect(state.interactTarget).toMatchObject({ id: 'practice_dart', position: darts[0] });
		expect(toHudSnapshot(state).interactTarget?.name).toBe('Practice Dart');
		expect(english(state.prompt)).toBe('Press E to pick up the practice dart');

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(english(state.itemFeedback)).toBe('Picked up a practice dart (1/3)');
		expect(state.questLines.mei_darts).toEqual({ stepIndex: 1, stepProgress: 1 });
		expect(state.interactTarget).toBeNull();
		expect(toHudSnapshot(state).interactTarget).toBeNull();
		expect(english(state.prompt)).toBe(QUEST_LINES[0].steps[1].instruction);

		state.player.position = { x: darts[1].x - 0.3, z: darts[1].z };
		stepGame(state, idleInput, frame);
		expect(state.interactTarget?.position).toEqual(darts[1]);
	});

	it('falls back to the tracked errand instruction once the first day is complete', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };

		stepGame(state, idleInput, frame);

		expect(english(state.prompt)).toBe(QUEST_LINES[0].steps[0].instruction);
	});

	it('opens the shi spar from his errand dialogue while Lu keeps practice', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const shi = getVillager('brother_shi');
		state.player.position = { x: shi.position.x + 0.5, z: shi.position.z };

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toMatchObject({ kind: 'dialogue', villagerId: 'brother_shi' });
		const lineStep = lineStepFor(state, shi.id)!;
		expect(english(state.prompt)).toBe(`${shi.name}: ${lineStep.step.lines![0]} (E)`);
		finishDialogue(state, lineStep.step.lines!.length);

		expect(state.mode.kind).toBe('battle');
		expect(battleState(state).encounterId).toBe('shi_spar');
	});

	it('keeps Elder Shen ambient once the bandits line is complete, even on a full roster', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.roster = cloneRoster(FULL_ROSTER);
		state.questLines = {
			...createInitialQuestLines(),
			bandits_at_the_gate: { stepIndex: QUEST_LINES[4].steps.length, stepProgress: 0 }
		};
		state.player.position = { x: elder.position.x + 0.5, z: elder.position.z };

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toMatchObject({ kind: 'dialogue', villagerId: 'elder_shen' });
		finishDialogue(state, elder.ambientLines.length);

		expect(state.mode).toEqual({ kind: 'explore' });
	});
});

describe('first-day journey', () => {
	function walkTo(state: GameState, destination: Vec2): void {
		for (let i = 0; i < 60 * 60 && distance(state.player.position, destination) > 0.08; i++) {
			const dx = destination.x - state.player.position.x;
			const dz = destination.z - state.player.position.z;
			const length = Math.hypot(dx, dz) || 1;
			stepGame(state, { ...idleInput, moveX: dx / length, moveZ: dz / length }, frame);
		}
		expect(distance(state.player.position, destination)).toBeLessThanOrEqual(0.12);
	}

	function dashNorth(state: GameState): void {
		for (let i = 0; i < 300 && state.player.dashCooldown > 0; i++) {
			stepGame(state, idleInput, frame);
		}
		stepGame(state, { ...idleInput, moveZ: -1, dash: true }, frame);
	}

	it('completes all five steps through real movement, dashes and the turn-based spar', () => {
		const state = createInitialGameState();
		const hud = () => toHudSnapshot(state);

		walkTo(state, { x: elder.position.x + 0.8, z: elder.position.z });
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({ kind: 'dialogue', villagerId: 'elder_shen', lineIndex: 0 });
		finishDialogue(state, elder.questLines.length);
		expect(state.quest).toEqual({ stepIndex: 1, stepProgress: 0 });

		walkTo(state, { x: 0, z: -1.4 });
		dashNorth(state);
		expect(state.quest).toEqual({ stepIndex: 1, stepProgress: 1 });
		walkTo(state, { x: 0, z: -4.9 });
		dashNorth(state);
		expect(state.quest).toEqual({ stepIndex: 1, stepProgress: 2 });
		walkTo(state, { x: 0, z: -8.4 });
		dashNorth(state);
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 0 });

		walkTo(state, { x: qin.position.x - 0.7, z: qin.position.z });
		stepGame(state, { ...idleInput, interact: true }, frame);
		finishDialogue(state, qin.questLines.length);
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });
		expect(state.items.inventory.lesser_healing_pill).toBe(5);
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBe('bag');
		stepGame(state, idleInput, 0, [
			{ type: 'assignQuickSlot', slot: 1, itemId: 'lesser_healing_pill' }
		]);
		expect(state.quest).toEqual({ stepIndex: 3, stepProgress: 0 });
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBeNull();

		for (const waypoint of [
			{ x: 0, z: 8.5 },
			{ x: -17, z: 8.5 },
			{ x: -44, z: 8.5 },
			{ x: -44, z: -9 },
			SHRINE_BELL.position
		]) {
			walkTo(state, waypoint);
		}
		expect(hud().region).toBe('Whispering Bamboo Shrine');
		expect(hud().interactTarget).toEqual({
			id: 'shrine_bell',
			name: 'Shrine Bell',
			position: SHRINE_BELL.position
		});
		expect(english(state.prompt)).toBe('Press E to ring the shrine bell');
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.quest).toEqual({ stepIndex: 4, stepProgress: 0 });

		for (const waypoint of [
			{ x: -44, z: 8.5 },
			{ x: -17, z: 8.5 },
			{ x: 0, z: 8.5 },
			{ x: lu.position.x - 0.4, z: lu.position.z }
		]) {
			walkTo(state, waypoint);
		}
		const returnPosition = { ...state.player.position };
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({ kind: 'dialogue', villagerId: 'senior_brother_lu', lineIndex: 0 });
		finishDialogue(state, lu.questLines.length);
		expect(state.mode.kind).toBe('battle');

		winSpar(state);

		expect(battleState(state).result?.outcome).toBe('victory');
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(english(state.itemFeedback)).toMatch(/^Won: /);
		expect(state.items.lastReward).not.toBeNull();
		// The won spar leaves every errand open, so the chip tracks Mei's line instead of free roam.
		expect(hud().objective).toBe(QUEST_LINES[0].steps[0].instruction);

		stepGame(state, battleInput([{ type: 'return' }]), frame);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.player.position).toEqual(returnPosition);

		const inventoryAfterVictory = { ...state.items.inventory };
		walkTo(state, { x: 4, z: 4 });
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBe('bag');
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBeNull();

		walkTo(state, { x: lu.position.x - 0.4, z: lu.position.z });
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode).toEqual({
			kind: 'dialogue',
			villagerId: 'senior_brother_lu',
			lineIndex: 0
		});
		// The completed quest turns Lu's post into the practice offer; no reward is paid again.
		expect(english(state.prompt)).toBe(`${lu.name}: ${lu.practiceLines![0]} (E)`);
		finishDialogue(state, lu.practiceLines!.length);
		expect(state.mode.kind).toBe('battle');
		const deployment = deploymentState(state);
		expect(deployment.encounterId).toBe('practice_spar');
		expect(deployment.placements).toEqual({ hero: { x: 1, z: 3 } });
		expect(state.items.inventory).toEqual(inventoryAfterVictory);
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	});
});

describe('battle result reward projection', () => {
	it('projects an unread manual as a new art without changing the actual grants', () => {
		const state = manualSquadPracticeBattle();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		winPractice(state);

		// Actual grants stay plain ItemReward[]; only the HUD projection carries catalog data.
		expect(battleState(state).result?.rewards).toEqual([{ itemId: 'manual_stone_palm', count: 1 }]);
		expect(toHudSnapshot(state).battle?.result).toEqual({
			outcome: 'victory',
			rewards: [
				{
					itemId: 'manual_stone_palm',
					count: 1,
					kind: 'manual',
					description: 'Teaches the Stone Palm external art.',
					isNewArt: true
				}
			],
			questAdvanced: false,
			cultivation: 30,
			practiceGrade: 1,
			rounds: 1
		});
	});

	it('marks a manual whose art is already known as not new', () => {
		const state = manualSquadPracticeBattle();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		winPractice(state);
		state.learnedArtIds.push('stone_palm');

		expect(toHudSnapshot(state).battle?.result?.rewards[0]).toMatchObject({
			itemId: 'manual_stone_palm',
			kind: 'manual',
			isNewArt: false
		});
	});

	it('never flags a nonmanual reward even if its catalog entry names an art', () => {
		const item = ITEM_CATALOG.reinforced_training_robe;
		item.teachesArtId = 'stone_palm';
		try {
			const state = manualBattle();
			battleState(state).result = {
				outcome: 'victory',
				rewards: [{ itemId: 'reinforced_training_robe', count: 1 }],
				questAdvanced: false,
				rounds: 2
			};

			expect(toHudSnapshot(state).battle?.result?.rewards[0]).toMatchObject({
				itemId: 'reinforced_training_robe',
				kind: 'equipment',
				isNewArt: false
			});
		} finally {
			delete item.teachesArtId;
		}
	});

	it('projects nonmanuals and empty results while no overlay is open', () => {
		const state = manualBattle();
		expect(toHudSnapshot(state).battle?.result).toBeNull();

		const session = battleState(state);
		session.result = {
			outcome: 'victory',
			rewards: [{ itemId: 'reinforced_training_robe', count: 1 }],
			questAdvanced: false,
			rounds: 2
		};
		const hud = toHudSnapshot(state);
		expect(hud.battle?.result).toEqual({
			outcome: 'victory',
			rewards: [
				{
					itemId: 'reinforced_training_robe',
					count: 1,
					kind: 'equipment',
					description: 'Layered robes for harder sparring. Max health +20.',
					isNewArt: false
				}
			],
			questAdvanced: false,
			rounds: 2
		});

		session.result = { outcome: 'defeat', rewards: [], questAdvanced: false, rounds: 3 };
		expect(toHudSnapshot(state).battle?.result).toEqual({
			outcome: 'defeat',
			rewards: [],
			questAdvanced: false,
			rounds: 3
		});
	});
});

describe('hud snapshot contract', () => {
	it('exposes the tracked chain, step index, step count and instruction as plain data', () => {
		const state = createInitialGameState();

		expect(toHudSnapshot(state).quest).toEqual({
			chainId: 'first_day',
			chainTitle: 'First Day at the Sect',
			stepIndex: 0,
			stepCount: QUEST_STEPS.length,
			title: QUEST_STEPS[0].title,
			instruction: QUEST_STEPS[0].instruction
		});

		state.quest = { stepIndex: 1, stepProgress: 2 };
		expect(toHudSnapshot(state).quest).toEqual({
			chainId: 'first_day',
			chainTitle: 'First Day at the Sect',
			stepIndex: 1,
			stepCount: QUEST_STEPS.length,
			title: QUEST_STEPS[1].title,
			instruction: QUEST_STEPS[1].instruction
		});
	});

	it('tracks the first open errand once the day is complete and lists the other open lines', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.questLines = {
			...createInitialQuestLines(),
			shi_spar: { stepIndex: 0, stepProgress: 1 }
		};

		const hud = toHudSnapshot(state);
		// The in-progress Shi line outranks the untouched lines, and Mei joins the open list.
		expect(hud.quest).toEqual({
			chainId: 'shi_spar',
			chainTitle: QUEST_LINES[1].title,
			stepIndex: 0,
			stepCount: QUEST_LINES[1].steps.length,
			title: QUEST_LINES[1].steps[0].title,
			instruction: QUEST_LINES[1].steps[0].instruction
		});
		expect(hud.openQuests.map((line) => line.chainId)).toEqual([
			'mei_darts',
			'lan_medicine',
			'tao_pair_spar'
		]);
		expect(hud.openQuests.map((line) => line.chainTitle)).toEqual(
			[QUEST_LINES[0], QUEST_LINES[2], QUEST_LINES[3]].map((line) => line.title)
		);
		expect(hud.objective).toBe(QUEST_LINES[1].steps[0].instruction);
	});

	it('reports no quest step and the peace objective once every line is closed', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.roster = cloneRoster(FULL_ROSTER);
		state.questLines = {
			...createInitialQuestLines(),
			bandits_at_the_gate: { stepIndex: QUEST_LINES[4].steps.length, stepProgress: 0 }
		};

		const hud = toHudSnapshot(state);
		expect(hud.quest).toBeNull();
		expect(hud.openQuests).toEqual([]);
		expect(hud.objective).toBe('Village at peace — free roam');
	});

	it('counts collected darts in markerProgress while the tracked step is a collect', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 1, stepProgress: 2 }
		};

		expect(toHudSnapshot(state).markerProgress).toEqual({ current: 2, total: 3 });

		// A tracked talk step shows no count.
		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 0, stepProgress: 0 }
		};
		expect(toHudSnapshot(state).markerProgress).toBeNull();
	});

	it('points the quest target at the gate marker, then the next dart, then the step target', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: 1, stepProgress: 1 };
		expect(toHudSnapshot(state).questTarget).toEqual({
			id: 'gate_markers',
			position: DASH_MARKERS[1]
		});

		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 1, stepProgress: 2 }
		};
		const remaining = QUEST_LINES[0].steps[1].points!;
		expect(toHudSnapshot(state).questTarget).toEqual({
			id: 'practice_dart',
			position: remaining[2]
		});

		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 0, stepProgress: 0 }
		};
		expect(toHudSnapshot(state).questTarget?.id).toBe('junior_sister_mei');
	});

	it('projects the encounter name and hanzi beside the battle objective', () => {
		const spar = toHudSnapshot(manualBattle()).battle!;
		expect(spar.name).toBe('First-Day Spar');
		expect(spar.hanzi).toBe('切磋');
		expect(spar.objective).toBe('Win the spar');

		const bandits = createInitialGameState();
		bandits.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(
					createEncounterSetup(
						'bandits_at_the_gate',
						{
							hero: { x: 4, z: 1 },
							lu: { x: 3, z: 1 },
							mei: { x: 5, z: 1 },
							shi: { x: 6, z: 1 },
							lan: { x: 4, z: 2 },
							tao: { x: 5, z: 2 }
						},
						cloneRoster(FULL_ROSTER),
						bandits.items
					)
				).state,
				'bandits_at_the_gate'
			)
		};
		const battle = toHudSnapshot(bandits).battle!;
		expect(battle.name).toBe('Bandits at the Gate');
		expect(battle.hanzi).toBe('敌');
	});

	it('lists every villager id, name and authored position through the HUD boundary', () => {
		const state = createInitialGameState();
		const hud = toHudSnapshot(state);

		expect(hud.villagers.map((villager) => villager.id)).toEqual(
			VILLAGERS.map((villager) => villager.id)
		);
		for (const entry of hud.villagers) {
			const content = getVillager(entry.id);
			expect(entry.name).toBe(content.name);
			expect(entry.position).toEqual(content.position);
		}
	});

	it('exposes the active villager id through the dialogue snapshot', () => {
		const state = createInitialGameState();
		state.player.position = { x: elder.position.x + 0.5, z: elder.position.z };

		stepGame(state, { ...idleInput, interact: true }, frame);

		expect(toHudSnapshot(state).dialogue?.villagerId).toBe('elder_shen');
	});

	it('keeps the HUD busy while Lu is active between commands', () => {
		const state = manualBattle();
		battleState(state).shown.activeId = 'lu';

		expect(toHudSnapshot(state).battle?.phase).toBe('busy');
	});

	it('shows the active fighter art moves read-only on an enemy turn', () => {
		const state = manualBattle();
		const lu = battleState(state).battle.fighters.find((fighter) => fighter.id === 'lu')!;
		lu.externalArtId = 'stone_palm';
		lu.moves = resolveFighter({ ...lu, externalArtId: 'stone_palm' }).moves;
		battleState(state).shown.activeId = 'lu';

		const hud = toHudSnapshot(state).battle!;
		expect(hud.moves.map((move) => move.name)).toEqual([
			'Palm Strike',
			'Iron Palm',
			'Stone Breaker'
		]);
		expect(hud.moves.every((move) => !move.enabled && move.reason === null)).toBe(true);
	});

	it('exposes battle stats, moves, selection and quick slots only in battle', () => {
		const explore = toHudSnapshot(createInitialGameState());
		expect(explore.battle).toBeNull();
		expect(explore.mode).toBe('explore');

		const state = manualBattle();
		// Village resources are not overridden by battle presentation; the HUD reads the fighter list.
		state.player.health = 77;
		state.player.qi = 41;
		const hud = toHudSnapshot(state);
		expect(hud.mode).toBe('battle');
		expect(hud.battle).toMatchObject({
			round: 1,
			activeId: 'hero',
			heroId: 'hero',
			activeName: 'You',
			activeIsSquad: true,
			phase: 'select',
			order: ['hero', 'lu'],
			actedIds: [],
			nextRound: ['hero', 'lu'],
			objective: 'Win the spar',
			remainingFoes: 1,
			step: 'act',
			fighters: {
				hero: {
					id: 'hero',
					side: 'squad',
					name: 'Initiate',
					shortName: 'You',
					cell: { x: 1, z: 3 },
					health: 110,
					maxHealth: 110,
					qi: 100,
					maxQi: 100,
					facing: 'E',
					power: 12,
					agility: 20,
					moveBudget: 4,
					externalArtId: 'sect_sword_form',
					externalArtName: 'Sect Sword Form',
					internalArtId: 'sect_breathing',
					internalArtName: 'Sect Breathing Method'
				},
				lu: {
					id: 'lu',
					side: 'enemy',
					name: 'Senior Brother Lu',
					shortName: 'Lu',
					cell: { x: 5, z: 3 },
					health: 100,
					maxHealth: 100,
					qi: 100,
					maxQi: 100,
					facing: 'W',
					power: 9,
					agility: 10,
					moveBudget: 3
				}
			}
		});
		expect(hud.playerHealth).toBe(77);
		expect(hud.playerQi).toBe(41);
		expect(hud.battle?.fighters.hero).toMatchObject({ health: 110, qi: 100 });
		expect(hud.battle?.moves.map((move) => move.slot)).toEqual(['basic', 'technique', 'finisher']);
		expect(hud.battle?.moves.map((move) => move.name)).toEqual([
			'Sword Cut',
			'Piercing Thrust',
			'Cloud Sweep'
		]);
		expect(hud.battle?.moves.map((move) => move.targeting)).toEqual([
			{ shape: 'single', range: 1 },
			{ shape: 'line', length: 2 },
			{ shape: 'arc' }
		]);
		expect(
			hud.battle?.quickSlots.map((slot) => [slot.slot, slot.pillId, slot.count, slot.usable])
		).toEqual([
			[1, 'lesser_healing_pill', 3, false],
			[2, 'lesser_qi_pill', 2, false],
			[3, null, 0, false]
		]);
		expect(hud.battle?.moveEnabled).toBe(true);
		expect(hud.battle?.guardEnabled).toBe(true);
		expect(hud.battle?.gatherEnabled).toBe(true);
		expect(hud.battle?.faceEnabled).toBe(false);
		expect(hud.battle?.result).toBeNull();
	});

	it('falls back to the raw ID for a fighter missing from the encounter catalog', () => {
		const state = manualBattle();
		const session = battleState(state);
		const lu = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		session.battle.fighters.push({ ...lu, id: 'foreign_enemy' });
		session.shown.fighters.foreign_enemy = { ...session.shown.fighters.lu };

		expect(toHudSnapshot(state).battle?.fighters.foreign_enemy).toMatchObject({
			name: 'foreign_enemy',
			shortName: 'foreign_enemy'
		});
	});

	it('previews and commits a reachable board click from idle selection', () => {
		const state = manualBattle();
		const view = () => toHudSnapshot(state).battle!;

		stepGame(state, battleInput([{ type: 'hoverCell', cell: { x: 0, z: 1 } }]), frame);
		expect(battleState(state).selection).toMatchObject({
			mode: 'idle',
			cursor: { x: 0, z: 1 }
		});
		expect(view()).toMatchObject({ moveCost: 4, confirmEnabled: false });

		stepGame(state, battleInput([{ type: 'clickCell', cell: { x: 0, z: 1 } }]), frame);
		expect(
			battleState(state).battle.fighters.find((fighter) => fighter.id === 'hero')?.cell
		).toEqual({ x: 0, z: 1 });
		expect(battleState(state).selection.mode).toBe('idle');
	});

	it('puts the bandits cell tag world on the grove', () => {
		const state = manualBanditsBattle();
		stepGame(state, battleInput([{ type: 'hoverCell', cell: { x: 4, z: 2 } }]), frame);
		const cellTag = toHudSnapshot(state).battle!.cellTag;

		expect(cellTag.cell).toEqual({ x: 4, z: 2 });
		const centre = sectTrainingYardCellCentre({ x: 4, z: 2 }, BAMBOO_SHRINE_GROVE_BOARD);
		expect(cellTag.world.x).toBeCloseTo(centre.x, 10);
		expect(cellTag.world.z).toBeCloseTo(centre.z, 10);
	});

	it('exposes the weighted move cost only for a reachable destination', () => {
		const state = manualBattle();
		const view = () => toHudSnapshot(state).battle!;
		const select = (...intents: BattleIntent[]) => stepGame(state, battleInput(intents), frame);

		expect(view().moveCost).toBeNull();
		expect(view().prompt).toContain('Move (M)');
		select({ type: 'moveMode' });
		expect(view().moveCost).toBeNull(); // Hero's starting cell.
		expect(view().cellTag).toMatchObject({
			cell: { x: 1, z: 3 },
			terrain: 'ground',
			cost: null,
			budget: 4
		});
		select(cursor(1, 0));
		expect(view()).toMatchObject({ moveCost: 1, confirmEnabled: true });
		expect(view().cellTag).toMatchObject({
			cell: { x: 2, z: 3 },
			terrain: 'ground',
			cost: 1,
			budget: 4
		});
		select({ type: 'hoverCell', cell: { x: 0, z: 1 } });
		expect(view()).toMatchObject({ moveCost: 4, confirmEnabled: true }); // Bamboo costs 2 to enter.
		expect(view().cellTag).toMatchObject({ terrain: 'bamboo', cost: 4 });
		select({ type: 'hoverCell', cell: { x: 5, z: 3 } });
		expect(view()).toMatchObject({ moveCost: null, confirmEnabled: false }); // Occupied by Lu.
		expect(view().cellTag.cost).toBeNull();
		select({ type: 'hoverCell', cell: { x: 0, z: 1 } }, { type: 'cancel' });
		expect(view().moveCost).toBeNull();

		// The optional move hint disappears once the legal move has been committed.
		expect(view().moveEnabled).toBe(true);
		select({ type: 'moveMode' }, cursor(1, 0), { type: 'confirm' });
		expect(view().moveEnabled).toBe(false);
		expect(view().prompt).toContain('Gather (Q)');
		expect(view().prompt).not.toContain('Move (M)');
	});

	it('reports the AI error prompt while a planner failure stands', () => {
		const state = manualBattle();
		battleState(state).aiError = 'Lu could not act: planner failure';
		expect(english(toHudSnapshot(state).battle!.prompt)).toBe(
			'Lu could not act · R retry · Enter return'
		);
	});

	it('reports the end-turn prompt once the hero has acted but not faced', () => {
		const state = manualBattle();
		battleState(state).battle.hasActed = true;
		expect(english(toHudSnapshot(state).battle!.prompt)).toBe(
			'Face (E) then Enter ends turn · Esc pauses'
		);
	});

	it('excludes missing shown health from the remaining-foe count', () => {
		const state = manualBattle();
		const session = battleState(state);
		session.shown.fighters.lu.health = undefined as unknown as number;
		expect(toHudSnapshot(state).battle!.remainingFoes).toBe(0);
	});

	it('excludes zero-health shown fighters from the remaining-foe count', () => {
		const state = manualBattle();
		battleState(state).shown.fighters.lu.health = 0;
		expect(toHudSnapshot(state).battle!.remainingFoes).toBe(0);
	});

	it('hides a stale movement cost on the enemy turn', () => {
		const state = manualBattle();
		for (const intent of ['guard', 'confirm'] as const) {
			stepGame(state, battleInput([{ type: intent }]), frame);
		}
		const session = battleState(state);
		session.selection = { ...session.selection, mode: 'move', cursor: { x: 4, z: 3 } };
		expect(toHudSnapshot(state).battle).toMatchObject({ activeId: 'lu', moveCost: null });
	});

	it('exposes forecast data for a selected legal aim', () => {
		const state = manualBattle();
		const session = battleState(state);
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };

		stepGame(state, battleInput([{ type: 'selectMove', slot: 'finisher' }]), frame);

		const hud = toHudSnapshot(state);
		expect(hud.battle?.selection).toMatchObject({
			mode: 'aim',
			moveId: 'cloud_sweep',
			aim: { x: 5, z: 3 }
		});
		expect(hud.battle?.forecast).toMatchObject({
			moveId: 'cloud_sweep',
			actorId: 'hero',
			aim: { x: 5, z: 3 },
			qiCost: 45,
			qiBefore: 100,
			targetIds: ['lu'],
			outcome: 'ongoing',
			activeFighterId: 'hero',
			round: 1
		});
		expect(hud.battle!.forecast!.hits.length).toBeGreaterThan(0);
		expect(hud.battle!.forecast!.hits[0]).toMatchObject({
			sourceId: 'hero',
			targetId: 'lu',
			moveId: 'cloud_sweep',
			applied: expect.any(Number),
			calculated: expect.any(Number)
		});
		expect(hud.battle!.forecast!.cells.length).toBeGreaterThan(0);
		expect(hud.battle?.confirmEnabled).toBe(true);
	});

	it('passes accepted forecast hits and counters through exactly as the engine reports them', () => {
		const state = manualBattle();
		const { battle } = battleState(state);
		const hero = battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.cell = { x: 4, z: 3 };
		hero.health = 40;
		battle.fighters.find((fighter) => fighter.id === 'lu')!.guarding = true;

		stepGame(state, battleInput([{ type: 'selectMove', slot: 'finisher' }]), frame);

		const hud = toHudSnapshot(state).battle!;
		const aim = hud.selection.aim!;
		const engine = forecastMove(battle, battle.heroId, hud.selection.moveId!, aim);
		expect(engine.accepted).toBe(true);
		if (!engine.accepted) return;
		expect(hud.forecast).toMatchObject({
			moveId: engine.forecast.moveId,
			actorId: engine.forecast.actorId,
			aim: engine.forecast.aim,
			qiCost: engine.forecast.qiCost,
			qiBefore: engine.forecast.qiBefore,
			qiAfter: engine.forecast.qiAfter,
			hits: engine.forecast.hits,
			counters: engine.forecast.counters,
			actorHealthAfter: engine.forecast.actorHealthAfter,
			actorDefeated: engine.forecast.actorDefeated,
			outcome: engine.forecast.outcome,
			activeFighterId: engine.forecast.activeFighterId,
			round: engine.forecast.round
		});
	});

	it('forecasts a guarding opponent’s lethal counter without applying damage', () => {
		const state = manualBattle();
		const { battle } = battleState(state);
		const hero = battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.health = 1;
		hero.cell = { x: 4, z: 3 };
		battle.fighters.find((fighter) => fighter.id === 'lu')!.guarding = true;

		stepGame(state, battleInput([{ type: 'selectMove', slot: 'basic' }]), frame);

		const forecast = toHudSnapshot(state).battle!.forecast!;
		expect(forecast.counters).toEqual([
			expect.objectContaining({
				targetId: 'hero',
				applied: 1,
				defeated: true,
				healthBefore: 1,
				healthAfter: 0
			})
		]);
		expect(forecast.actorHealthAfter).toBe(0);
		expect(forecast.actorDefeated).toBe(true);
		expect(forecast.outcome).toBe('defeat');
		expect(hero.health).toBe(1);
		expect(battle.outcome).toBe('ongoing');
	});
});

describe('damage number records', () => {
	it('exposes no damage numbers before a battle hit lands', () => {
		const state = manualBattle();
		expect(toHudSnapshot(state).damageNumbers).toEqual([]);
	});

	it('records battle damage with target and world position and ages it while busy', () => {
		const state = manualBattle();
		const session = battleState(state);
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };

		stepGame(
			state,
			battleInput([{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }]),
			frame
		);

		const [number] = toHudSnapshot(state).damageNumbers;
		expect(number.side).toBe('enemy');
		expect(number.damage).toBeGreaterThan(0);
		expect(number.age).toBe(0);

		advance(state, 0.7);
		expect(toHudSnapshot(state).damageNumbers).toEqual([]);
	});
});

describe('partial-progress reload', () => {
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

	function reloadFrom(state: GameState): GameState {
		const storage = createMemoryStorage();
		expect(saveGameProgress(progressOf(state), storage)).toBe(true);
		const progress = loadGameProgress(storage);
		return createInitialGameState(progress);
	}

	it('resumes saved marker substeps without losing their ordering', () => {
		for (const markerCount of [1, 2]) {
			const played = createInitialGameState();
			played.quest = { stepIndex: 1, stepProgress: 0 };
			for (let marker = 0; marker < markerCount; marker++) {
				played.player.position = { x: 0, z: DASH_MARKERS[marker].z + 1.6 };
				played.player.heading = Math.PI;
				played.player.dashCooldown = 0;
				stepGame(played, { ...idleInput, dash: true }, frame);
			}
			expect(played.quest).toEqual({ stepIndex: 1, stepProgress: markerCount });

			const state = reloadFrom(played);
			expect(state.quest).toEqual({ stepIndex: 1, stepProgress: markerCount });
			expect(state.player.position).toEqual(PLAYER_SPAWN);
			expect(state.mode).toEqual({ kind: 'explore' });
			expect(toHudSnapshot(state).markerProgress).toEqual({
				current: markerCount,
				total: DASH_MARKERS.length
			});

			state.player.position = { x: 0, z: DASH_MARKERS[0].z + 1.6 };
			state.player.heading = Math.PI;
			stepGame(state, { ...idleInput, dash: true }, frame);
			expect(state.quest).toEqual({ stepIndex: 1, stepProgress: markerCount });

			state.player.position = { x: 0, z: DASH_MARKERS[markerCount].z + 1.6 };
			state.player.heading = Math.PI;
			state.player.dashCooldown = 0;
			stepGame(state, { ...idleInput, dash: true }, frame);
			if (markerCount + 1 < DASH_MARKERS.length) {
				expect(state.quest).toEqual({ stepIndex: 1, stepProgress: markerCount + 1 });
			} else {
				expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 0 });
			}
		}
	});

	it('resumes the granted-but-unassigned medicine step without duplicating pills', () => {
		const played = createInitialGameState();
		played.quest = { stepIndex: 2, stepProgress: 0 };
		played.player.position = { x: qin.position.x - 0.5, z: qin.position.z };
		stepGame(played, { ...idleInput, interact: true }, frame);
		finishDialogue(played, qin.questLines.length);
		expect(played.quest).toEqual({ stepIndex: 2, stepProgress: 1 });
		expect(played.items.inventory.lesser_healing_pill).toBe(5);

		const state = reloadFrom(played);
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });
		expect(state.items.inventory.lesser_healing_pill).toBe(5);

		state.player.position = { x: qin.position.x - 0.5, z: qin.position.z };
		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(english(state.prompt)).toBe(`${qin.name}: ${qin.ambientLines[0]} (E)`);
		finishDialogue(state, qin.ambientLines.length);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.items.inventory.lesser_healing_pill).toBe(5);
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });

		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBe('bag');
		stepGame(state, idleInput, 0, [{ type: 'assignQuickSlot', slot: 3, itemId: 'lesser_qi_pill' }]);
		expect(state.quest).toEqual({ stepIndex: 2, stepProgress: 1 });
		stepGame(state, idleInput, 0, [
			{ type: 'assignQuickSlot', slot: 1, itemId: 'lesser_healing_pill' }
		]);
		expect(state.quest).toEqual({ stepIndex: 3, stepProgress: 0 });
		expect(state.items.inventory.lesser_healing_pill).toBe(5);
	});

	it('abandons an unfinished battle on reload while victory persistence restores the quest', () => {
		const state = atSpar();
		enterSpar(state);
		const reloaded = reloadFrom(state);
		expect(reloaded.mode).toEqual({ kind: 'explore' });
		expect(reloaded.quest).toEqual({ stepIndex: 4, stepProgress: 0 });
		expect(reloaded.items.lastReward).toBeNull();
		expect(reloaded.roster).toEqual(cloneRoster(DEFAULT_HERO_ROSTER));

		winSpar(state);
		stepGame(state, battleInput([{ type: 'return' }]), frame);
		const afterWin = reloadFrom(state);
		expect(afterWin.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(afterWin.items.lastReward).toEqual(state.items.lastReward);
		expect(afterWin.roster).toEqual(heroLuRoster());
	});

	it('matches the reloaded vitals preview after equipping the victory robe', () => {
		const state = atSpar();
		enterSpar(state);
		winSpar(state);
		stepGame(state, battleInput([{ type: 'return' }]), frame);
		expect(state.items.lastReward).toEqual({ itemId: 'reinforced_training_robe', count: 1 });

		stepGame(state, idleInput, 0, [{ type: 'equipItem', itemId: 'reinforced_training_robe' }]);

		expect(state.player).toMatchObject({
			health: 120,
			maxHealth: 120,
			qi: 100,
			maxQi: 100
		});
		const reloaded = reloadFrom(state);
		expect(reloaded.player).toMatchObject({
			health: state.player.health,
			maxHealth: state.player.maxHealth,
			qi: state.player.qi,
			maxQi: state.player.maxQi
		});
	});
});

describe('squad HUD projection', () => {
	it('derives resources, art, movement and quick slots from the active ally, not the hero', () => {
		const state = manualSquadPracticeBattle();
		const session = battleState(state);
		state.items.quickSlots[1] = 'lesser_healing_pill';
		const mei = session.battle.fighters.find((fighter) => fighter.id === 'mei')!;
		mei.health = 33;
		mei.qi = 22;
		session.battle.turnOrder = ['mei', 'hero'];
		session.battle.turnIndex = 0;
		session.battle.hasMoved = false;
		session.battle.hasActed = false;
		session.shown.activeId = 'mei';
		session.shown.fighters.mei.health = 33;
		session.shown.fighters.mei.qi = 22;

		const hud = toHudSnapshot(state).battle!;
		expect(hud).toMatchObject({
			activeId: 'mei',
			heroId: 'hero',
			activeName: 'Junior Sister Mei',
			activeIsSquad: true,
			phase: 'select',
			step: 'act',
			objective: 'Win the squad practice'
		});
		// heroId stays the identity, not the actor; its own shown resources do not move.
		expect(hud.fighters.hero).toMatchObject({ name: 'Initiate', health: 110, qi: 100 });
		expect(hud.fighters.mei).toMatchObject({
			name: 'Junior Sister Mei',
			health: 33,
			qi: 22,
			moveBudget: 4,
			externalArtName: 'Willow Darts'
		});
		expect(hud.moves.map((move) => move.name)).toEqual([
			'Dart Toss',
			'Twin Darts',
			'Falling Willow'
		]);
		expect(hud.cellTag.budget).toBe(4);
		expect(hud.quickSlots[0]).toMatchObject({
			pillId: 'lesser_healing_pill',
			count: 3,
			usable: true
		});
	});

	it('reports an active enemy as busy with its distinct combat label and art', () => {
		const state = manualSquadPracticeBattle();
		const session = battleState(state);
		session.battle.turnOrder = ['practice_palm_2', 'hero'];
		session.battle.turnIndex = 0;
		session.shown.activeId = 'practice_palm_2';

		const hud = toHudSnapshot(state).battle!;
		expect(hud).toMatchObject({
			activeId: 'practice_palm_2',
			heroId: 'hero',
			activeName: 'Palm 2',
			activeIsSquad: false,
			phase: 'busy',
			step: null
		});
		expect(hud.fighters.practice_palm_2).toMatchObject({
			name: 'Palm 2',
			shortName: 'Palm 2',
			side: 'enemy',
			externalArtName: 'Stone Palm'
		});
		expect(hud.moves.map((move) => move.name)).toEqual([
			'Palm Strike',
			'Iron Palm',
			'Stone Breaker'
		]);
		expect(hud.moves.every((move) => !move.enabled && move.reason === null)).toBe(true);
	});

	it('forecasts and self-uses pills for the active ally', () => {
		const state = manualSquadPracticeBattle();
		const session = battleState(state);
		const mei = session.battle.fighters.find((fighter) => fighter.id === 'mei')!;
		const palm = session.battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!;
		mei.cell = { x: 4, z: 3 };
		mei.facing = 'E';
		mei.health = 30;
		palm.cell = { x: 5, z: 3 };
		for (const enemy of session.battle.fighters.filter((fighter) => fighter.side === 'enemy')) {
			if (enemy.id !== 'practice_palm_2') enemy.health = 0;
		}
		session.battle.turnOrder = ['mei', 'hero'];
		session.battle.turnIndex = 0;
		session.shown.activeId = 'mei';
		session.shown.fighters.mei.health = 30;

		stepGame(state, battleInput([{ type: 'selectMove', slot: 'finisher' }]), frame);
		const hud = toHudSnapshot(state).battle!;
		expect(hud.forecast).toMatchObject({
			actorId: 'mei',
			moveId: 'falling_willow',
			targetIds: ['practice_palm_2'],
			outcome: 'ongoing'
		});
		expect(hud.forecast!.hits[0]).toMatchObject({ sourceId: 'mei', targetId: 'practice_palm_2' });

		stepGame(state, battleInput([{ type: 'cancel' }]), frame);
		state.items.quickSlots[1] = 'lesser_healing_pill';
		stepGame(state, battleInput([{ type: 'useQuickSlot', slot: 1 }]), frame);
		expect(
			battleState(state).battle.fighters.find((fighter) => fighter.id === 'mei')!.health
		).toBeGreaterThan(30);
		expect(
			battleState(state).battle.fighters.find((fighter) => fighter.id === 'hero')!.health
		).toBe(110);
	});

	it('records damage numbers by the hit fighter side for allies and enemies', () => {
		const state = manualSquadPracticeBattle();
		const session = battleState(state);
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		const palm = session.battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!;
		hero.cell = { x: 4, z: 3 };
		hero.facing = 'N';
		palm.cell = { x: 5, z: 3 };
		palm.guarding = true;
		session.battle.turnOrder = ['hero', 'practice_palm_2'];
		session.battle.turnIndex = 0;
		session.shown.activeId = 'hero';

		stepGame(
			state,
			battleInput([{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]),
			frame
		);

		const numbers = toHudSnapshot(state).damageNumbers;
		expect(numbers.some((number) => number.side === 'enemy')).toBe(true);
		expect(numbers.some((number) => number.side === 'squad')).toBe(true);
	});

	it('rewards nothing and does not end the battle when only a companion had fallen', () => {
		const state = manualSquadPracticeBattle();
		// The first-win claim is already spent, so this win proves only the battle-end timing.
		state.firstWinsClaimed = ['practice_spar'];
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const rosterBefore = structuredClone(state.roster);
		const itemsBefore = structuredClone(state.items);
		const session = battleState(state);
		const shi = session.battle.fighters.find((fighter) => fighter.id === 'shi')!;
		shi.health = 0;
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.cell = { x: 4, z: 3 };
		for (const enemy of session.battle.fighters.filter((fighter) => fighter.side === 'enemy')) {
			enemy.health = 0;
		}
		const last = session.battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!;
		last.health = 1;
		last.cell = { x: 5, z: 3 };
		session.battle.turnOrder = ['hero', 'lu'];
		session.battle.turnIndex = 0;
		session.shown.activeId = 'hero';

		stepGame(
			state,
			{
				...battleInput([{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]),
				reducedMotion: false
			},
			frame
		);
		expect(battleState(state).result).toBeNull();
		advance(state, 1);
		expect(battleState(state).result).toMatchObject({
			outcome: 'victory',
			rewards: [],
			questAdvanced: false
		});
		expect(state.items.inventory).toEqual(itemsBefore.inventory);
		expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(state.roster).toEqual(rosterBefore);
	});

	it('names the actual failing enemy in the AI prompt', () => {
		const state = manualSquadPracticeBattle();
		battleState(state).aiError = 'Palm 1 could not act: planner failure';
		expect(english(toHudSnapshot(state).battle!.prompt)).toBe(
			'Palm 1 could not act · R retry · Enter return'
		);
	});
});

describe('village overlay state machine', () => {
	function atElder(): GameState {
		const state = createInitialGameState();
		state.player.position = { x: elder.position.x + 0.5, z: elder.position.z };
		stepGame(state, idleInput, frame);
		return state;
	}

	function armedState(): GameState {
		const items = createStarterItemProgress();
		grantItem(items, 'manual_stone_palm', 1);
		return createInitialGameState({ items });
	}

	it('keeps at most one overlay and rejects the other from keyboard and HUD alike', () => {
		const keyboard = createInitialGameState();
		stepGame(keyboard, { ...idleInput, toggleInventory: true }, frame);
		const hud = createInitialGameState();
		stepGame(hud, idleInput, 0, [{ type: 'toggleInventory' }]);

		// Keyboard and HUD bag toggles share one helper, so both open identically.
		expect({ overlay: keyboard.overlay, feedback: keyboard.itemFeedback }).toEqual({
			overlay: hud.overlay,
			feedback: hud.itemFeedback
		});
		expect(hud.overlay).toBe('bag');
		expect(english(hud.itemFeedback)).toBe('Bag opened');
		expect(hud.itemFeedbackIsRejection).toBe(false);

		stepGame(hud, idleInput, 0, [{ type: 'toggleArts' }]);
		expect(hud.overlay).toBe('bag');
		expect(english(hud.itemFeedback)).toBe('Cannot open the arts scroll while the bag is open');
		expect(hud.itemFeedbackIsRejection).toBe(true);

		stepGame(hud, idleInput, 0, [{ type: 'closeInventory' }]);
		stepGame(hud, idleInput, 0, [{ type: 'toggleArts' }]);
		expect(hud.overlay).toBe('arts');
		expect(english(hud.itemFeedback)).toBe('Arts scroll opened');

		stepGame(hud, { ...idleInput, toggleInventory: true }, frame);
		expect(hud.overlay).toBe('arts');
		expect(english(hud.itemFeedback)).toBe('Cannot open the bag while the arts scroll is open');
		expect(hud.itemFeedbackIsRejection).toBe(true);
	});

	it('keeps a same-frame arts edge visible as a rejection after the bag opens', () => {
		const state = createInitialGameState();

		stepGame(state, { ...idleInput, toggleInventory: true, toggleArts: true }, frame);

		expect(state.overlay).toBe('bag');
		expect(english(state.itemFeedback)).toBe('Cannot open the arts scroll while the bag is open');
		expect(state.itemFeedbackIsRejection).toBe(true);
	});

	it('toggles the arts scroll from the U edge in explore and never in battle', () => {
		const state = createInitialGameState();
		stepGame(state, { ...idleInput, toggleArts: true }, frame);
		expect(state.overlay).toBe('arts');
		expect(english(state.itemFeedback)).toBe('Arts scroll opened');

		stepGame(state, { ...idleInput, toggleArts: true }, frame);
		expect(state.overlay).toBeNull();
		expect(english(state.itemFeedback)).toBe('Arts scroll closed');

		const combat = manualBattle();
		battleState(combat).pending = [{ type: 'holdHit' }];
		stepGame(combat, { ...idleInput, toggleArts: true }, frame);
		expect(combat.overlay).toBeNull();
		expect(english(combat.itemFeedback)).toBe('Cannot open the arts scroll right now');
		expect(combat.itemFeedbackIsRejection).toBe(true);
	});

	it('closes only its own overlay so a stale close is a no-op', () => {
		const state = createInitialGameState();
		stepGame(state, idleInput, 0, [{ type: 'toggleArts' }]);
		const feedback = state.itemFeedback;

		stepGame(state, idleInput, 0, [{ type: 'closeInventory' }]);
		expect(state.overlay).toBe('arts');
		expect(english(state.itemFeedback)).toBe(feedback);

		stepGame(state, idleInput, 0, [{ type: 'closeArts' }]);
		expect(state.overlay).toBeNull();
		expect(english(state.itemFeedback)).toBe('Arts scroll closed');

		stepGame(state, idleInput, 0, [{ type: 'closeArts' }]);
		expect(state.overlay).toBeNull();
		expect(english(state.itemFeedback)).toBe('Arts scroll closed');
	});

	it('closes the current overlay on Escape without pausing and before an explicit pause', () => {
		const state = createInitialGameState();
		stepGame(state, idleInput, 0, [{ type: 'toggleArts' }]);

		stepGame(state, { ...idleInput, pause: true }, frame);
		expect(state.overlay).toBeNull();
		expect(state.paused).toBe(false);
		expect(english(state.itemFeedback)).toBe('Arts scroll closed');
		expect(state.itemFeedbackIsRejection).toBe(false);

		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBe('bag');
		stepGame(state, idleInput, frame, [{ type: 'togglePause' }]);
		expect(state.overlay).toBeNull();
		expect(state.paused).toBe(true);
		expect(english(state.prompt)).toBe('Paused');
		expect(english(state.itemFeedback)).toBe('Bag closed');
		expect(state.itemFeedbackIsRejection).toBe(false);

		stepGame(state, idleInput, 0, [{ type: 'toggleArts' }]);
		expect(state.overlay).toBeNull();
		expect(english(state.itemFeedback)).toBe('Cannot open the arts scroll right now');
		expect(state.itemFeedbackIsRejection).toBe(true);
	});

	it('consumes Escape as the overlay close even when a queued close already ran', () => {
		for (const overlay of ['bag', 'arts'] as const) {
			const open: GameCommand =
				overlay === 'bag' ? { type: 'toggleInventory' } : { type: 'toggleArts' };
			const closes: GameCommand[] = [
				overlay === 'bag' ? { type: 'closeInventory' } : { type: 'closeArts' },
				open
			];

			for (const close of closes) {
				const state = createInitialGameState();
				stepGame(state, idleInput, 0, [open]);
				expect(state.overlay).toBe(overlay);

				stepGame(state, { ...idleInput, pause: true }, frame, [close]);

				expect(state.overlay, `${overlay} ${close.type}`).toBeNull();
				expect(state.paused, `${overlay} ${close.type}`).toBe(false);
			}
		}
	});

	it('suppresses movement, dash and interaction while open and on both transitions', () => {
		const state = atElder();
		expect(state.interactTarget?.id).toBe('elder_shen');

		const start = { ...state.player.position };
		stepGame(state, { ...idleInput, toggleInventory: true, moveX: 1, interact: true }, frame);
		expect(state.overlay).toBe('bag');
		expect(state.player.position).toEqual(start);
		expect(state.player.dashCooldown).toBe(0);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(state.interactTarget).toBeNull();
		expect(english(state.prompt)).toBe('Bag open');

		stepGame(state, { ...idleInput, moveZ: 1, dash: true, interact: true }, frame);
		expect(state.player.position).toEqual(start);
		expect(state.mode).toEqual({ kind: 'explore' });

		// The same-frame close + interact edge belongs to the transition, not the world.
		stepGame(state, { ...idleInput, toggleInventory: true, interact: true }, frame);
		expect(state.overlay).toBeNull();
		expect(state.mode).toEqual({ kind: 'explore' });

		stepGame(state, idleInput, frame);
		expect(state.interactTarget?.id).toBe('elder_shen');
		expect(english(state.prompt)).toBe(`Press E to speak with ${elder.name}`);

		// A HUD close and an interact in one tick never leak either.
		stepGame(state, idleInput, 0, [{ type: 'toggleArts' }]);
		stepGame(state, { ...idleInput, interact: true }, frame, [{ type: 'closeArts' }]);
		expect(state.overlay).toBeNull();
		expect(state.mode).toEqual({ kind: 'explore' });

		stepGame(state, { ...idleInput, interact: true }, frame);
		expect(state.mode.kind).toBe('dialogue');
	});

	it('rejects stale loadout and arts commands in dialogue, deployment, combat, result and pause', () => {
		const cases: { name: string; state: GameState }[] = [];
		const dialogue = atElder();
		stepGame(dialogue, { ...idleInput, interact: true }, frame);
		cases.push({ name: 'dialogue', state: dialogue });

		const deployment = createInitialGameState();
		deployment.mode = {
			kind: 'battle',
			session: createDeploymentSession('practice_spar')
		};
		cases.push({ name: 'deployment', state: deployment });

		const combat = manualBattle();
		battleState(combat).pending = [{ type: 'holdHit' }];
		cases.push({ name: 'combat playback', state: combat });

		const result = manualBattle();
		battleState(result).finalized = true;
		battleState(result).result = {
			outcome: 'defeat',
			rewards: [],
			questAdvanced: false,
			rounds: 1
		};
		cases.push({ name: 'result', state: result });

		const paused = createInitialGameState();
		paused.paused = true;
		cases.push({ name: 'pause', state: paused });

		for (const { name, state } of cases) {
			// A known-unseen art and an owned item so each stale command would be legal elsewhere.
			state.learnedArtIds = ['stone_palm'];
			state.items.inventory.tempered_practice_sword = 1;
			const itemsBefore = structuredClone(state.items);
			const rosterBefore = structuredClone(state.roster);
			const seenBefore = [...state.seenArtIds];

			stepGame(state, idleInput, 0, [{ type: 'readManual', itemId: 'manual_stone_palm' }]);
			expect(english(state.itemFeedback), name).toBe('Cannot read manuals right now');
			expect(state.itemFeedbackIsRejection, name).toBe(true);
			expect(state.learnedArtIds, name).toEqual(['stone_palm']);

			stepGame(state, idleInput, 0, [{ type: 'inspectArt', artId: 'stone_palm' }]);
			expect(english(state.itemFeedback), name).toBe('Cannot inspect arts right now');
			expect(state.itemFeedbackIsRejection, name).toBe(true);
			expect(state.seenArtIds, name).toEqual(seenBefore);
			expect(state.seenArtIds, name).not.toContain('stone_palm');

			stepGame(state, idleInput, 0, [
				{ type: 'equipArt', discipleId: 'hero', artId: 'stone_palm' }
			]);
			expect(english(state.itemFeedback), name).toBe('Cannot equip arts right now');
			expect(state.itemFeedbackIsRejection, name).toBe(true);
			expect(state.roster, name).toEqual(rosterBefore);

			stepGame(state, idleInput, 0, [{ type: 'equipItem', itemId: 'tempered_practice_sword' }]);
			expect(english(state.itemFeedback), name).toBe('Cannot equip items right now');
			expect(state.itemFeedbackIsRejection, name).toBe(true);
			expect(state.items, name).toEqual(itemsBefore);

			stepGame(state, idleInput, 0, [
				{ type: 'assignQuickSlot', slot: 3, itemId: 'lesser_qi_pill' }
			]);
			expect(english(state.itemFeedback), name).toBe('Cannot assign quick slots right now');
			expect(state.itemFeedbackIsRejection, name).toBe(true);
			expect(state.items, name).toEqual(itemsBefore);

			stepGame(state, idleInput, 0, [{ type: 'toggleArts' }]);
			expect(state.overlay, name).toBeNull();
			expect(english(state.itemFeedback), name).toBe('Cannot open the arts scroll right now');
			expect(state.itemFeedbackIsRejection, name).toBe(true);

			stepGame(state, idleInput, 0, [{ type: 'toggleInventory' }]);
			expect(state.overlay, name).toBeNull();
			expect(english(state.itemFeedback), name).toBe('Cannot open the bag right now');
			expect(state.itemFeedbackIsRejection, name).toBe(true);

			expect(state.items, name).toEqual(itemsBefore);
		}
	});

	it('applies read, inspect and equip only during unpaused explore', () => {
		const state = armedState();
		stepGame(state, { ...idleInput, toggleInventory: true }, frame);
		expect(state.overlay).toBe('bag');

		stepGame(state, idleInput, 0, [{ type: 'readManual', itemId: 'manual_stone_palm' }]);
		expect(state.learnedArtIds).toEqual(['stone_palm']);
		expect(state.items.inventory.manual_stone_palm).toBeUndefined();
		expect(english(state.itemFeedback)).toBe('Learned Stone Palm');
		expect(state.itemFeedbackIsRejection).toBe(false);

		stepGame(state, idleInput, 0, [{ type: 'inspectArt', artId: 'stone_palm' }]);
		expect(state.seenArtIds).toContain('stone_palm');
		expect(english(state.itemFeedback)).toBe('Inspected Stone Palm');

		state.roster = joinDisciple(state.roster, 'lan');
		stepGame(state, idleInput, 0, [{ type: 'equipArt', discipleId: 'lan', artId: 'stone_palm' }]);
		expect(state.roster.find((entry) => entry.discipleId === 'lan')?.externalArtId).toBe(
			'stone_palm'
		);
		expect(english(state.itemFeedback)).toBe('Equipped Stone Palm');

		const missing = createInitialGameState();
		stepGame(missing, idleInput, 0, [{ type: 'readManual', itemId: 'manual_stone_palm' }]);
		expect(english(missing.itemFeedback)).toBe('Manual: Stone Palm is unavailable');
		expect(missing.itemFeedbackIsRejection).toBe(true);
	});

	it('derives the HUD discriminator from one overlay field', () => {
		const state = createInitialGameState();
		expect(toHudSnapshot(state).overlay).toBeNull();

		stepGame(state, idleInput, 0, [{ type: 'toggleArts' }]);
		expect(toHudSnapshot(state).overlay).toBe('arts');

		stepGame(state, idleInput, 0, [{ type: 'closeArts' }]);
		stepGame(state, idleInput, 0, [{ type: 'toggleInventory' }]);
		expect(toHudSnapshot(state).overlay).toBe('bag');
	});
});

describe('battle presentation notices through stepGame', () => {
	function animatedInput(intents: BattleIntent[]): InputSnapshot {
		return {
			...idleInput,
			reducedMotion: false,
			battleIntents: intents.map((intent, index) => ({ sequence: index + 1, intent }))
		};
	}

	it('freezes battle notices while paused and resumes them after', () => {
		const state = atSpar();
		enterSpar(state);
		const notices: BattlePresentationNotice[] = [];

		stepGame(state, animatedInput(moveTo(state, 2, 3)), frame, [], notices);
		expect(battleState(state).pending.length).toBeGreaterThan(0);
		// The accepted command ticked, but its engine events stay silent until applied.
		expect(notices.every((notice) => notice.type.startsWith('ui'))).toBe(true);
		const accepted = notices.length;

		stepGame(state, { ...idleInput, pause: true }, frame, [], notices);
		expect(state.paused).toBe(true);
		stepGame(state, animatedInput([]), frame, [], notices);
		stepGame(state, animatedInput([]), frame, [], notices);
		expect(notices).toHaveLength(accepted);

		stepGame(state, { ...idleInput, pause: true }, frame, [], notices);
		expect(state.paused).toBe(false);
		for (let index = 0; index < 10 && notices.length === accepted; index += 1) {
			stepGame(state, animatedInput([]), frame, [], notices);
		}
		expect(notices.map((notice) => notice.type)).toContain('moved');
	});

	it('ticks uiCancel for an Escape that cancels a battle selection, not for a pause', () => {
		const state = atSpar();
		enterSpar(state);
		const notices: BattlePresentationNotice[] = [];

		// The idle selection cannot cancel, so Escape only pauses and stays silent.
		stepGame(state, { ...idleInput, pause: true }, frame, [], notices);
		expect(state.paused).toBe(true);
		expect(notices).toEqual([]);
		stepGame(state, { ...idleInput, pause: true }, frame, [], notices);
		expect(state.paused).toBe(false);

		stepGame(state, battleInput([{ type: 'moveMode' }]), frame, [], notices);
		stepGame(state, { ...idleInput, pause: true }, frame, [], notices);
		expect(state.paused).toBe(false);
		expect(battleState(state).selection.mode).toBe('idle');
		expect(notices.map((notice) => notice.type)).toEqual(['uiSelect', 'uiCancel']);
	});

	it('confirms retry and return exactly once when replacing or leaving the session', () => {
		const state = atSpar();
		enterSpar(state);
		const notices: BattlePresentationNotice[] = [];

		const session = battleState(state);
		session.result = { outcome: 'defeat', rewards: [], questAdvanced: false, rounds: 1 };
		stepGame(state, battleInput([{ type: 'retry' }]), frame, [], notices);
		expect(state.mode.kind).toBe('battle');
		expect(state.mode.kind === 'battle' && state.mode.session).not.toBe(session);
		expect(notices).toEqual([{ type: 'uiConfirm' }]);

		const replacement = battleState(state);
		replacement.result = { outcome: 'defeat', rewards: [], questAdvanced: false, rounds: 1 };
		stepGame(state, battleInput([{ type: 'return' }]), frame, [], notices);
		expect(state.mode).toEqual({ kind: 'explore' });
		expect(notices).toEqual([{ type: 'uiConfirm' }, { type: 'uiConfirm' }]);
	});

	it('keeps busy playback frames silent while the accepted command tick stays audible', () => {
		const state = atSpar();
		enterSpar(state);
		const notices: BattlePresentationNotice[] = [];

		stepGame(state, animatedInput(moveTo(state, 2, 3)), frame, [], notices);
		expect(battleState(state).pending.length).toBeGreaterThan(0);
		const accepted = notices.length;
		expect(accepted).toBeGreaterThan(0);

		// While playback is busy the queued edge is held and no further tick is emitted.
		stepGame(state, animatedInput([{ type: 'moveMode' }]), frame, [], notices);
		expect(notices).toHaveLength(accepted);
	});
});
