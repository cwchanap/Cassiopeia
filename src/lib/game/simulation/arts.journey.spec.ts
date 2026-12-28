import { msg } from '$lib/i18n/message';
import { describe, expect, it } from 'vitest';
import { loadGameProgress, progressOf, saveGameProgress } from '$lib/game/runtime/save';
import { equipArt, inspectArt, isNewArt, knownArts, readManual } from './arts';
import {
	applyBattleCommand,
	allyTemplate,
	cloneRoster,
	createBattle,
	DEFAULT_HERO_ROSTER,
	FULL_ROSTER,
	getTurnOrder,
	joinDisciple,
	MOVES,
	SENIOR_BROTHER_LU_TEMPLATE,
	type BattleCommand,
	type BattleEvent,
	type BattleFighter,
	type BattleSetup,
	type BattleState
} from './battle';
import { PRACTICE_DEPLOYMENT, PRACTICE_TACTIC } from './practiceTactic';
import { createInitialGameState, stepGame, toHudSnapshot } from './state';
import type { BattleIntent, BattleSession, GameState, InputSnapshot } from './types';
import { getVillager, QUEST_STEPS } from './villageContent';

const frame = 1 / 60;
const lu = getVillager('senior_brother_lu');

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

function battleInput(battleIntents: BattleIntent[]): InputSnapshot {
	return {
		...idleInput,
		battleIntents: battleIntents.map((intent, index) => ({ sequence: index + 1, intent }))
	};
}

function combat(state: GameState): BattleSession {
	if (state.mode.kind !== 'battle' || state.mode.session.phase !== 'combat') {
		throw new Error('expected a combat session');
	}
	return state.mode.session;
}

function pendingPlayback(state: GameState): number {
	if (state.mode.kind !== 'battle' || state.mode.session.phase !== 'combat') return 0;
	return state.mode.session.pending.length;
}

function drain(state: GameState): void {
	for (let tick = 0; tick < 200 && pendingPlayback(state) > 0; tick += 1) {
		stepGame(state, idleInput, frame);
	}
}

/** One ordered UI-ish frame, then drain reduced-motion playback with idle frames. */
function send(state: GameState, battleIntents: BattleIntent[] = []): void {
	stepGame(state, battleInput(battleIntents), frame);
	drain(state);
}

function fighter(state: GameState, id: string): BattleFighter {
	return combat(state).battle.fighters.find((entry) => entry.id === id)!;
}

function cursor(dx: number, dz: number): BattleIntent {
	return { type: 'cursor', dx, dz };
}

function moveTo(state: GameState, x: number, z: number): BattleIntent[] {
	const { cell } = fighter(state, getTurnOrder(combat(state).battle).activeId!);
	return [
		{ type: 'moveMode' },
		...Array.from({ length: Math.abs(x - cell.x) }, () => cursor(Math.sign(x - cell.x), 0)),
		...Array.from({ length: Math.abs(z - cell.z) }, () => cursor(0, Math.sign(z - cell.z))),
		{ type: 'confirm' }
	];
}

/** The recorded first-day victory line, driven only through real stepGame input. */
function firstDayState(): GameState {
	const state = createInitialGameState();
	state.quest = { stepIndex: 4, stepProgress: 0 };
	state.player.position = { x: lu.position.x - 0.5, z: lu.position.z };
	return state;
}

function winFirstDay(state: GameState): void {
	stepGame(state, { ...idleInput, interact: true }, frame);
	expect(state.mode).toMatchObject({ kind: 'dialogue', villagerId: 'senior_brother_lu' });
	for (let line = 0; line < lu.questLines.length; line += 1) {
		stepGame(state, { ...idleInput, interact: true }, frame);
	}
	expect(combat(state).encounterId).toBe('first_day_spar');

	const heroTurn = (groups: BattleIntent[][]) => {
		for (let tick = 0; tick < 300; tick += 1) {
			if (getTurnOrder(combat(state).battle).activeId === 'hero') break;
			stepGame(state, idleInput, frame);
		}
		expect(getTurnOrder(combat(state).battle).activeId).toBe('hero');
		for (const group of groups) send(state, group);
	};

	heroTurn([
		moveTo(state, 4, 3),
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

	expect(combat(state).result?.outcome).toBe('victory');
	expect(state.roster).toEqual(joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'lu'));
	expect(state.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
	expect(state.firstWinsClaimed).toEqual(['first_day_spar']);
}

/** Open practice from the position the village returned the hero to and advance the dialogue. */
function enterPractice(state: GameState): void {
	stepGame(state, { ...idleInput, interact: true }, frame);
	expect(state.mode).toMatchObject({
		kind: 'dialogue',
		villagerId: 'senior_brother_lu'
	});
	for (let line = 0; line < lu.practiceLines!.length; line += 1) {
		stepGame(state, { ...idleInput, interact: true }, frame);
	}
	expect(state.mode.kind).toBe('battle');
	if (state.mode.kind !== 'battle') throw new Error('expected battle mode');
	expect(state.mode.session.phase).toBe('deployment');
}

function deploySquad(state: GameState): void {
	const placements = PRACTICE_DEPLOYMENT as Required<typeof PRACTICE_DEPLOYMENT>;
	for (const discipleId of ['lu', 'mei', 'shi', 'tao'] as const) {
		send(state, [
			{ type: 'selectDisciple', discipleId },
			{ type: 'clickCell', cell: placements[discipleId] }
		]);
	}
	expect(toHudSnapshot(state).deployment?.count).toBe(5);
}

function waitForActor(state: GameState, round: number, actor: string): void {
	for (let tick = 0; tick < 500; tick += 1) {
		const session = combat(state);
		expect(session.result).toBeNull();
		if (session.pending.length === 0) {
			const turn = getTurnOrder(session.battle);
			if (turn.activeId === actor && session.battle.round === round) return;
		}
		stepGame(state, idleInput, frame);
	}
	throw new Error(`${actor} never became active in round ${round}`);
}

function playTactic(state: GameState): void {
	for (const step of PRACTICE_TACTIC) {
		waitForActor(state, step.round, step.actor);
		send(state, step.intents);
	}
	expect(combat(state).result?.outcome).toBe('victory');
}

/** Retry the practice, redeploy the authored squad and replay the verified tactic. */
function replayPractice(state: GameState): void {
	send(state, [{ type: 'retry' }]);
	if (state.mode.kind !== 'battle' || state.mode.session.phase !== 'deployment') {
		throw new Error('expected a fresh practice deployment');
	}
	deploySquad(state);
	send(state, [{ type: 'beginBattle' }]);
	playTactic(state);
}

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

function apply(
	state: BattleState,
	command: BattleCommand
): { state: BattleState; events: BattleEvent[] } {
	const result = applyBattleCommand(state, command);
	if (!result.accepted) throw new Error(`command rejected: ${result.reason}`);
	return result;
}

function fighterOf(state: BattleState, id: string): BattleFighter {
	return state.fighters.find((entry) => entry.id === id)!;
}

function eventsOfType<T extends BattleEvent['type']>(
	events: BattleEvent[],
	type: T
): Extract<BattleEvent, { type: T }>[] {
	return events.filter((event): event is Extract<BattleEvent, { type: T }> => event.type === type);
}

describe('arts manual journey (award to use, replay, defeat and reload)', () => {
	it('grants once, learns Stone Palm, lets only Lan equip it and fight with it, loses without a second grant and survives reload', () => {
		const state = firstDayState();
		expect(state.roster).toEqual(cloneRoster(DEFAULT_HERO_ROSTER));
		expect([...knownArts(state.roster, state.learnedArtIds)]).toEqual([
			'sect_sword_form',
			'pine_wind_sword',
			'sect_breathing'
		]);
		expect(state.learnedArtIds).toEqual([]);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
		winFirstDay(state);
		expect(knownArts(state.roster, state.learnedArtIds).has('stone_palm')).toBe(false);
		// First-day victory joins only Lu now; recruitment growth is the errand journeys' subject.
		expect(state.roster).toEqual(joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'lu'));
		// The practice tactic is authored for the five-discipline squad, so seed the catalog
		// roster at the fixture level to keep replaying that recorded line unchanged.
		state.roster = cloneRoster(FULL_ROSTER);

		send(state, [{ type: 'return' }]);
		expect(state.mode).toEqual({ kind: 'explore' });

		// First practice victory pays exactly one manual and records the claim.
		enterPractice(state);
		deploySquad(state);
		send(state, [{ type: 'beginBattle' }]);
		playTactic(state);
		expect(combat(state).result).toMatchObject({
			outcome: 'victory',
			rewards: [{ itemId: 'manual_stone_palm', count: 1 }],
			questAdvanced: false
		});
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.learnedArtIds).toEqual([]);
		expect(state.firstWinsClaimed).toEqual(['first_day_spar', 'practice_spar']);

		// Repeated finalization on the frozen result never pays a second manual.
		for (let tick = 0; tick < 10; tick += 1) stepGame(state, idleInput, frame);
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.firstWinsClaimed).toEqual(['first_day_spar', 'practice_spar']);

		// Replay before reading: a second real victory pays nothing and keeps the claim.
		replayPractice(state);
		expect(combat(state).result).toMatchObject({ outcome: 'victory', rewards: [] });
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.firstWinsClaimed).toEqual(['first_day_spar', 'practice_spar']);

		// Read once: the art is learned, the copy is consumed, and nothing auto-equips.
		send(state, [{ type: 'return' }]);
		expect(readManual(state, 'manual_stone_palm')).toMatchObject({
			accepted: true,
			message: msg('Learned {art}', { art: 'Stone Palm' })
		});
		expect(state.items.inventory.manual_stone_palm).toBeUndefined();
		expect(state.learnedArtIds).toEqual(['stone_palm']);
		expect(state.roster).toEqual(cloneRoster(FULL_ROSTER));
		let known = knownArts(state.roster, state.learnedArtIds);
		expect(known.has('stone_palm')).toBe(true);
		expect(isNewArt('stone_palm', known, state.seenArtIds)).toBe(true);
		expect(readManual(state, 'manual_stone_palm').accepted).toBe(false);

		// Inspecting clears New; the shared library now lists the earned art.
		expect(inspectArt(state, 'stone_palm').accepted).toBe(true);
		known = knownArts(state.roster, state.learnedArtIds);
		expect(isNewArt('stone_palm', known, state.seenArtIds)).toBe(false);

		// Replay after reading: still no second grant, and the learned art stays.
		enterPractice(state);
		deploySquad(state);
		send(state, [{ type: 'beginBattle' }]);
		playTactic(state);
		expect(combat(state).result).toMatchObject({ outcome: 'victory', rewards: [] });
		expect(state.items.inventory.manual_stone_palm).toBeUndefined();
		expect(state.firstWinsClaimed).toEqual(['first_day_spar', 'practice_spar']);
		expect(state.learnedArtIds).toEqual(['stone_palm']);
		expect(state.seenArtIds).toContain('stone_palm');

		// Only Lan fights with her palms, so the hero is refused and Lan's external slot takes it.
		send(state, [{ type: 'return' }]);
		expect(equipArt(state, 'hero', 'stone_palm')).toEqual({
			accepted: false,
			message: msg('Only {name} can use {art}', { name: 'Sister Lan', art: 'Stone Palm' })
		});
		expect(equipArt(state, 'lan', 'stone_palm')).toMatchObject({
			accepted: true,
			message: msg('Equipped {item}', { item: 'Stone Palm' })
		});
		expect(state.roster.find((entry) => entry.discipleId === 'lan')).toMatchObject({
			externalArtId: 'stone_palm'
		});

		// Award-to-use: Lan's deployment card and action bar show the equipped art and costs.
		enterPractice(state);
		const lanCard = toHudSnapshot(state).deployment?.roster.find(
			(card) => card.discipleId === 'lan'
		);
		expect(lanCard).toMatchObject({
			externalArtId: 'stone_palm',
			externalArtName: 'Stone Palm'
		});
		send(state, [
			{ type: 'selectDisciple', discipleId: 'lan' },
			{ type: 'clickCell', cell: { x: 2, z: 3 } }
		]);
		send(state, [{ type: 'beginBattle' }]);
		waitForActor(state, 1, 'hero');
		send(state, [{ type: 'guard' }]);
		send(state, [{ type: 'confirm' }]);
		waitForActor(state, 1, 'lan');
		expect(toHudSnapshot(state).battle?.moves.map((move) => [move.name, move.qiCost])).toEqual([
			['Palm Strike', 0],
			['Iron Palm', 12],
			['Stone Breaker', 35]
		]);

		// Step next to the middle palm and land the free Palm Strike; the presentation drains.
		const target = fighter(state, 'practice_palm_2');
		const healthBefore = target.health;
		const qiBefore = fighter(state, 'lan').qi;
		send(state, moveTo(state, 4, 3));
		expect(fighter(state, 'lan').cell).toEqual({ x: 4, z: 3 });
		send(state, [{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }]);
		drain(state);
		expect(fighter(state, 'practice_palm_2').health).toBeLessThan(healthBefore);
		expect(fighter(state, 'lan').qi).toBe(qiBefore);
		expect(combat(state).shown.fighters.practice_palm_2.health).toBe(
			fighter(state, 'practice_palm_2').health
		);
		expect(toHudSnapshot(state).battle?.step).toBe('face');
		expect(toHudSnapshot(state).battle?.prompt).toContain('Enter ends turn');

		// Lose the practice through real inputs: gather and end the turn, never attacking.
		for (let tick = 0; tick < 2000 && !combat(state).result; tick += 1) {
			const session = combat(state);
			if (session.pending.length > 0) {
				stepGame(state, idleInput, frame);
			} else if (!['hero', 'lan'].includes(getTurnOrder(session.battle).activeId ?? '')) {
				stepGame(state, idleInput, frame);
			} else if (session.selection.mode === 'facing') {
				stepGame(state, battleInput([{ type: 'confirm' }]), frame);
			} else {
				stepGame(state, battleInput([{ type: 'gatherQi' }]), frame);
			}
		}
		expect(combat(state).result).toMatchObject({
			outcome: 'defeat',
			rewards: [],
			questAdvanced: false
		});
		expect(state.items.inventory.manual_stone_palm).toBeUndefined();
		expect(state.firstWinsClaimed).toEqual(['first_day_spar', 'practice_spar']);
		expect(state.learnedArtIds).toEqual(['stone_palm']);
		expect(state.seenArtIds).toContain('stone_palm');
		expect(state.roster.find((entry) => entry.discipleId === 'lan')).toMatchObject({
			externalArtId: 'stone_palm'
		});

		// Reload: arts knowledge, inspection, claim and loadout round-trip without a new manual.
		drain(state);
		send(state, [{ type: 'return' }]);
		expect(state.mode).toEqual({ kind: 'explore' });
		const questBefore = { ...state.quest };
		const storage = memoryStorage();
		expect(saveGameProgress(progressOf(state), storage)).toBe(true);
		const progress = loadGameProgress(storage);
		expect(progress.learnedArtIds).toEqual(['stone_palm']);
		expect(progress.seenArtIds).toContain('stone_palm');
		expect(progress.firstWinsClaimed).toEqual(['first_day_spar', 'practice_spar']);
		expect(progress.items.inventory.manual_stone_palm).toBeUndefined();
		expect(progress.roster.find((entry) => entry.discipleId === 'lan')).toMatchObject({
			externalArtId: 'stone_palm'
		});

		const reloaded = createInitialGameState(
			progress.items,
			progress.quest,
			progress.roster,
			progress.learnedArtIds,
			progress.seenArtIds,
			progress.firstWinsClaimed,
			progress.questLines
		);
		expect(reloaded.mode).toEqual({ kind: 'explore' });
		expect(reloaded.quest).toEqual(questBefore);
		expect(reloaded.firstWinsClaimed).toEqual(['first_day_spar', 'practice_spar']);
		const reloadedKnown = knownArts(reloaded.roster, reloaded.learnedArtIds);
		expect(reloadedKnown.has('stone_palm')).toBe(true);
		expect(isNewArt('stone_palm', reloadedKnown, reloaded.seenArtIds)).toBe(false);

		// The reloaded Lan spends real qi on Iron Palm and Stone Breaker bypasses Guard.
		const template = allyTemplate(
			reloaded.roster.find((entry) => entry.discipleId === 'lan')!,
			reloaded.items
		);
		expect(template.externalArtId).toBe('stone_palm');
		const setup: BattleSetup = {
			terrain: ['.....', '.....', '.....', '.....', '.....'],
			fighters: [
				{ id: 'lan', side: 'squad', template, cell: { x: 0, z: 0 }, facing: 'E' },
				{
					id: 'rival',
					side: 'enemy',
					template: { ...SENIOR_BROTHER_LU_TEMPLATE, maxHealth: 200 },
					cell: { x: 1, z: 0 },
					facing: 'W'
				}
			],
			heroId: 'lan'
		};
		let duel = createBattle(setup).state;

		// The rival guards on its own turn; a normal Iron Palm is halved by Guard.
		duel = apply(duel, { type: 'guard', actorId: 'lan' }).state;
		duel = apply(duel, { type: 'endTurn', actorId: 'lan', facing: 'E' }).state;
		expect(getTurnOrder(duel).activeId).toBe('rival');
		duel = apply(duel, { type: 'guard', actorId: 'rival' }).state;
		expect(fighterOf(duel, 'rival').guarding).toBe(true);
		duel = apply(duel, { type: 'endTurn', actorId: 'rival', facing: 'W' }).state;
		expect(getTurnOrder(duel).activeId).toBe('lan');

		const ironQi = fighterOf(duel, 'lan').qi;
		const iron = apply(duel, {
			type: 'useMove',
			actorId: 'lan',
			moveId: 'mountain_palm',
			aim: { x: 1, z: 0 }
		});
		duel = iron.state;
		const [ironHit] = eventsOfType(iron.events, 'damaged');
		expect(ironHit).toMatchObject({ targetId: 'rival', guardPercent: 50 });
		expect(fighterOf(duel, 'lan').qi).toBe(ironQi - MOVES.mountain_palm.qiCost);

		// The rival re-guards; Stone Breaker bypasses Guard's reduction and its counter.
		duel = apply(duel, { type: 'endTurn', actorId: 'lan', facing: 'E' }).state;
		duel = apply(duel, { type: 'guard', actorId: 'rival' }).state;
		duel = apply(duel, { type: 'endTurn', actorId: 'rival', facing: 'W' }).state;
		expect(fighterOf(duel, 'rival').guarding).toBe(true);
		expect(MOVES.stone_breaker).toMatchObject({ qiCost: 35, ignoreGuard: true });

		const breakerQi = fighterOf(duel, 'lan').qi;
		const breaker = apply(duel, {
			type: 'useMove',
			actorId: 'lan',
			moveId: 'stone_breaker',
			aim: { x: 1, z: 0 }
		});
		duel = breaker.state;
		const [breakerHit] = eventsOfType(breaker.events, 'damaged');
		expect(breakerHit).toMatchObject({ targetId: 'rival', guardPercent: 100 });
		expect(breakerHit.calculated).toBeGreaterThan(ironHit.calculated);
		expect(eventsOfType(breaker.events, 'countered')).toEqual([]);
		expect(fighterOf(duel, 'lan').qi).toBe(breakerQi - MOVES.stone_breaker.qiCost);
		expect(fighterOf(duel, 'rival').health).toBe(200 - ironHit.applied - breakerHit.applied);
		expect(duel.outcome).toBe('ongoing');
	}, 30000);
});
