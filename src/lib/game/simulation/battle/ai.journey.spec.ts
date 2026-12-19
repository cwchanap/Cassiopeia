import { describe, expect, it } from 'vitest';
import { createStarterItemProgress } from '../items';
import {
	applyBattleCommand,
	createBattle,
	createEncounterSetup,
	ENCOUNTERS,
	getTurnOrder,
	planBattleTurn,
	SECT_HERO_TEMPLATE,
	SENIOR_BROTHER_LU_TEMPLATE,
	STARTER_BATTLE_TERRAIN,
	type BattleAiProfile,
	type BattleCommand,
	type BattleCommandResult,
	type BattleEvent,
	type BattleOutcome,
	type BattleSetup,
	type BattleState,
	type EncounterPlacements,
	type FighterTemplate,
	type RosterEntry
} from './index';
import { DISCIPLES } from './squadContent';

const PLANNED_TURN_LIMIT = 200;

type AiJourneyTranscript = {
	commands: BattleCommand[];
	events: BattleEvent[];
	finalState: BattleState;
	plannedTurns: number;
	initialTotalHealth: number;
	endRoundFourTotalHealth: number | null;
	startedWithFullResources: boolean;
};

function accept(result: BattleCommandResult): { state: BattleState; events: BattleEvent[] } {
	if (!result.accepted) {
		throw new Error(`expected an accepted command, got ${result.reason}`);
	}
	return result;
}

function roundTripState(state: BattleState): BattleState {
	return JSON.parse(JSON.stringify(state));
}

function totalHealth(state: BattleState): number {
	return state.fighters.reduce((total, fighter) => total + fighter.health, 0);
}

function eventsOfType<T extends BattleEvent['type']>(
	events: BattleEvent[],
	type: T
): Extract<BattleEvent, { type: T }>[] {
	return events.filter((event): event is Extract<BattleEvent, { type: T }> => event.type === type);
}

function marksmanTemplate(base: FighterTemplate): FighterTemplate {
	return {
		...base,
		externalArtId: 'willow_darts',
		internalArtId: 'flowing_cloud_steps'
	};
}

function openTerrain(size: number): string[] {
	return Array.from({ length: size }, () => '.'.repeat(size));
}

/**
 * Starter-stat hero and Lu begin four cells apart. Either combatant can close to a legal attack
 * adjacent in one movement phase, so neither fixture depends on forced damage or scripted input.
 */
function mutualReachDuelSetup(): BattleSetup {
	return {
		terrain: openTerrain(7),
		fighters: [
			{
				id: 'hero',
				side: 'squad',
				template: SECT_HERO_TEMPLATE,
				cell: { x: 1, z: 3 },
				facing: 'E'
			},
			{
				id: 'lu',
				side: 'enemy',
				template: SENIOR_BROTHER_LU_TEMPLATE,
				cell: { x: 5, z: 3 },
				facing: 'W'
			}
		],
		heroId: 'hero',
		squadBag: {}
	};
}

/** A short wall touches the map edge, so the only attack route is a multi-turn detour. */
function walledAggressorDuelSetup(): BattleSetup {
	return {
		terrain: ['...#...', '...#...', '...#...', '.......', '.......'],
		fighters: [
			{
				id: 'hero',
				side: 'squad',
				template: SECT_HERO_TEMPLATE,
				cell: { x: 2, z: 0 },
				facing: 'E'
			},
			{
				id: 'lu',
				side: 'enemy',
				template: SENIOR_BROTHER_LU_TEMPLATE,
				cell: { x: 4, z: 0 },
				facing: 'W'
			}
		],
		heroId: 'hero',
		squadBag: {}
	};
}

/** Willow Darts fighters start on the starter map's obstacle row with a wall directly between them. */
function willowObstacleDuelSetup(): BattleSetup {
	return {
		terrain: STARTER_BATTLE_TERRAIN,
		fighters: [
			{
				id: 'hero',
				side: 'squad',
				template: marksmanTemplate(SECT_HERO_TEMPLATE),
				cell: { x: 1, z: 8 },
				facing: 'E'
			},
			{
				id: 'lu',
				side: 'enemy',
				template: marksmanTemplate(SENIOR_BROTHER_LU_TEMPLATE),
				cell: { x: 9, z: 8 },
				facing: 'W'
			}
		],
		heroId: 'hero',
		squadBag: {}
	};
}

/** A Willow Darts Marksman starts beside the starter-map pool while Guardian Lu holds its far side. */
function willowPoolDuelSetup(): BattleSetup {
	return {
		terrain: STARTER_BATTLE_TERRAIN,
		fighters: [
			{
				id: 'hero',
				side: 'squad',
				template: { ...SECT_HERO_TEMPLATE, externalArtId: 'willow_darts' },
				cell: { x: 3, z: 1 },
				facing: 'E'
			},
			{
				id: 'lu',
				side: 'enemy',
				template: SENIOR_BROTHER_LU_TEMPLATE,
				cell: { x: 2, z: 3 },
				facing: 'W'
			}
		],
		heroId: 'hero',
		squadBag: {}
	};
}

function aggressorDuelProfiles(): Map<string, BattleAiProfile> {
	const profiles = new Map<string, BattleAiProfile>();
	profiles.set('hero', { archetype: 'aggressor' });
	profiles.set('lu', { archetype: 'aggressor' });
	return profiles;
}

function marksmanDuelProfiles(): Map<string, BattleAiProfile> {
	const profiles = new Map<string, BattleAiProfile>();
	profiles.set('hero', { archetype: 'marksman' });
	profiles.set('lu', { archetype: 'marksman' });
	return profiles;
}

function marksmanGuardianDuelProfiles(): Map<string, BattleAiProfile> {
	const profiles = new Map<string, BattleAiProfile>();
	profiles.set('hero', { archetype: 'marksman' });
	profiles.set('lu', { archetype: 'guardian', post: { x: 2, z: 3 } });
	return profiles;
}

function guardianDuelProfiles(): Map<string, BattleAiProfile> {
	const profiles = new Map<string, BattleAiProfile>();
	profiles.set('hero', { archetype: 'aggressor' });
	profiles.set('lu', { archetype: 'guardian', post: { x: 5, z: 3 } });
	return profiles;
}

/**
 * Two squad fighters face two enemies across the authored 12 x 12 mixed-terrain map. The melee
 * fighters begin on the obstacle row, so reaching one another requires a short legal detour; the
 * willow-dart fighters exercise Marksman positioning. The squad bag is deliberately empty.
 */
function mixedBattleSetup(): BattleSetup {
	return {
		terrain: STARTER_BATTLE_TERRAIN,
		fighters: [
			{
				id: 'hero',
				side: 'squad',
				template: SECT_HERO_TEMPLATE,
				cell: { x: 1, z: 8 },
				facing: 'E'
			},
			{
				id: 'ally-darts',
				side: 'squad',
				template: marksmanTemplate(SECT_HERO_TEMPLATE),
				cell: { x: 1, z: 9 },
				facing: 'E'
			},
			{
				id: 'lu',
				side: 'enemy',
				template: SENIOR_BROTHER_LU_TEMPLATE,
				cell: { x: 9, z: 8 },
				facing: 'W'
			},
			{
				id: 'enemy-darts',
				side: 'enemy',
				template: marksmanTemplate(SENIOR_BROTHER_LU_TEMPLATE),
				cell: { x: 9, z: 9 },
				facing: 'W'
			}
		],
		heroId: 'hero',
		squadBag: {}
	};
}

function mixedBattleProfiles(): Map<string, BattleAiProfile> {
	const profiles = new Map<string, BattleAiProfile>();
	profiles.set('hero', { archetype: 'aggressor' });
	profiles.set('ally-darts', { archetype: 'marksman' });
	profiles.set('lu', { archetype: 'guardian', post: { x: 9, z: 8 } });
	profiles.set('enemy-darts', { archetype: 'marksman' });
	return profiles;
}

function expectPlanShape(commands: BattleCommand[], actorId: string): void {
	const moveIndexes: number[] = [];
	const actionIndexes: number[] = [];
	const endIndexes: number[] = [];
	for (const [index, command] of commands.entries()) {
		expect(command.actorId).toBe(actorId);
		if (command.type === 'move') {
			moveIndexes.push(index);
		}
		if (
			command.type === 'useMove' ||
			command.type === 'useItem' ||
			command.type === 'guard' ||
			command.type === 'gatherQi'
		) {
			actionIndexes.push(index);
		}
		if (command.type === 'endTurn') {
			endIndexes.push(index);
		}
	}

	expect(moveIndexes.length, 'at most one planned move').toBeLessThanOrEqual(1);
	expect(actionIndexes.length, 'at most one planned action').toBeLessThanOrEqual(1);
	expect(endIndexes.length, 'at most one planned endTurn').toBeLessThanOrEqual(1);
	if (moveIndexes.length === 1 && actionIndexes.length === 1) {
		expect(actionIndexes[0]).toBeGreaterThan(moveIndexes[0]);
	}
	if (actionIndexes.length === 1 && endIndexes.length === 1) {
		expect(endIndexes[0]).toBeGreaterThan(actionIndexes[0]);
	}
}

/**
 * Runs only the public battle API. Every command in every turn comes from planBattleTurn; the
 * harness applies each one unchanged through applyBattleCommand and requires a real handoff.
 */
function playAiBattle(
	setup: BattleSetup,
	profiles: Map<string, BattleAiProfile>,
	jsonRoundTrip: boolean
): AiJourneyTranscript {
	const created = createBattle(setup);
	let state = jsonRoundTrip ? roundTripState(created.state) : created.state;
	const transcript: AiJourneyTranscript = {
		commands: [],
		events: [...created.events],
		finalState: state,
		plannedTurns: 0,
		initialTotalHealth: totalHealth(state),
		endRoundFourTotalHealth: null,
		startedWithFullResources: state.fighters.every(
			(fighter) => fighter.health === fighter.maxHealth && fighter.qi === fighter.maxQi
		)
	};

	const captureRoundFourCheckpoint = (): void => {
		if (
			transcript.endRoundFourTotalHealth === null &&
			(state.round >= 5 || state.outcome !== 'ongoing')
		) {
			transcript.endRoundFourTotalHealth = totalHealth(state);
		}
	};

	while (state.outcome === 'ongoing') {
		if (transcript.plannedTurns >= PLANNED_TURN_LIMIT) {
			throw new Error(`AI battle remained ongoing after ${PLANNED_TURN_LIMIT} planned turns`);
		}
		const activeId = getTurnOrder(state).activeId;
		if (!activeId) {
			throw new Error('ongoing battle has no active actor');
		}
		const profile = profiles.get(activeId);
		if (!profile) {
			throw new Error(`missing AI profile for ${activeId}`);
		}
		const planned = planBattleTurn(state, activeId, profile);
		if (planned.length === 0) {
			throw new Error(`planner returned no commands for active actor ${activeId}`);
		}
		expectPlanShape(planned, activeId);
		transcript.plannedTurns += 1;

		const turnEvents: BattleEvent[] = [];
		for (const command of planned) {
			const accepted = accept(applyBattleCommand(state, command));
			state = jsonRoundTrip ? roundTripState(accepted.state) : accepted.state;
			turnEvents.push(...accepted.events);
			transcript.events.push(...accepted.events);
			transcript.commands.push(command);
			captureRoundFourCheckpoint();
		}

		const after = getTurnOrder(state);
		if (state.outcome === 'ongoing') {
			expect(after.activeId, `handoff after ${activeId}`).not.toBe(activeId);
			const turnStarts = eventsOfType(turnEvents, 'turnStarted');
			const lastStart = turnStarts.at(-1);
			if (!lastStart) {
				throw new Error(`handoff after ${activeId} emitted no turnStarted event`);
			}
			expect(lastStart.actorId).toBe(after.activeId);
		}
	}

	transcript.finalState = state;
	return transcript;
}

function expectTerminalBattle(transcript: AiJourneyTranscript): void {
	expect(transcript.plannedTurns).toBeLessThanOrEqual(PLANNED_TURN_LIMIT);
	expect(transcript.finalState.outcome).not.toBe('ongoing');
	expect(['victory', 'defeat']).toContain(transcript.finalState.outcome);
	const endings = eventsOfType(transcript.events, 'battleEnded');
	expect(endings).toHaveLength(1);
	const ending = endings[0];
	if (!ending) {
		throw new Error('terminal transcript emitted no battleEnded event');
	}
	expect(ending.outcome).toBe(transcript.finalState.outcome);
	expect(getTurnOrder(transcript.finalState).activeId).toBeNull();
	expect(getTurnOrder(transcript.finalState).nextRound).toEqual([]);
}

function expectRoundFourDamage(transcript: AiJourneyTranscript): void {
	expect(transcript.startedWithFullResources).toBe(true);
	if (transcript.endRoundFourTotalHealth === null) {
		throw new Error('battle never reached an end-of-round-four checkpoint');
	}
	expect(transcript.endRoundFourTotalHealth).toBeLessThan(transcript.initialTotalHealth);
}

/**
 * Bandits-at-the-gate journeys follow the battleSession enemy loop exactly: the active fighter
 * plans one complete turn, only the plan's first command is applied, and the next plan is built
 * from the resulting state. Every planner call is a real turn boundary, never a replayed opening.
 */
const BANDITS_FIRST_TURN_LIMIT = 600;
const BANDITS_TERMINAL_LIMIT = 2500;

const BANDIT_PLACEMENTS: EncounterPlacements = {
	hero: { x: 4, z: 1 },
	lu: { x: 3, z: 1 },
	mei: { x: 5, z: 1 },
	shi: { x: 6, z: 1 },
	tao: { x: 4, z: 2 }
};

const BANDIT_IDS = ENCOUNTERS.bandits_at_the_gate.enemies.map((enemy) => enemy.id);

/** Starter equipment with an empty bag: the win journey fields the squad without pills. */
function starterGearNoPills() {
	const items = createStarterItemProgress();
	items.inventory = {};
	items.quickSlots = { 1: null, 2: null, 3: null };
	return items;
}

function rosterWithArts(
	picks: Partial<
		Record<
			RosterEntry['discipleId'],
			{
				externalArtId?: RosterEntry['externalArtId'];
				internalArtId?: RosterEntry['internalArtId'];
			}
		>
	>
): RosterEntry[] {
	const ids: RosterEntry['discipleId'][] = ['hero', 'lu', 'mei', 'shi', 'tao'];
	return ids.map((discipleId) => {
		const template = DISCIPLES[discipleId].template;
		return {
			discipleId,
			externalArtId: picks[discipleId]?.externalArtId ?? template.externalArtId,
			internalArtId: picks[discipleId]?.internalArtId ?? template.internalArtId
		};
	});
}

function banditsSetup(
	roster: RosterEntry[],
	items: ReturnType<typeof createStarterItemProgress>
): BattleSetup {
	return createEncounterSetup('bandits_at_the_gate', BANDIT_PLACEMENTS, roster, items);
}

/** Authored bandit profiles joined by the caller-owned squad profiles of one journey. */
function banditProfiles(): Map<string, BattleAiProfile> {
	const profiles = new Map<string, BattleAiProfile>();
	for (const enemy of ENCOUNTERS.bandits_at_the_gate.enemies) {
		profiles.set(enemy.id, enemy.profile);
	}
	return profiles;
}

function issueFirstCommand(
	state: BattleState,
	profiles: Map<string, BattleAiProfile>
): { state: BattleState; accepted: boolean; plannedCount: number; activeId: string } {
	const activeId = getTurnOrder(state).activeId;
	if (!activeId) {
		throw new Error('ongoing battle has no active actor');
	}
	const profile = profiles.get(activeId);
	if (!profile) {
		throw new Error(`missing AI profile for ${activeId}`);
	}
	const planned = planBattleTurn(state, activeId, profile);
	if (planned.length === 0) {
		throw new Error(`planner returned no commands for active actor ${activeId}`);
	}
	const result = applyBattleCommand(state, planned[0]);
	return {
		state: accept(result).state,
		accepted: result.accepted,
		plannedCount: planned.length,
		activeId
	};
}

type TerminalJourney = {
	outcome: BattleOutcome;
	endRound: number;
	plannedTurns: number;
};

/** Drives the whole battle one planned first-command at a time until a terminal outcome. */
function playBanditsToTerminal(
	setup: BattleSetup,
	profiles: Map<string, BattleAiProfile>
): TerminalJourney {
	let state = createBattle(setup).state;
	let plannedTurns = 0;
	while (state.outcome === 'ongoing') {
		if (plannedTurns >= BANDITS_TERMINAL_LIMIT) {
			throw new Error(
				`bandits battle remained ongoing after ${BANDITS_TERMINAL_LIMIT} planned commands`
			);
		}
		state = issueFirstCommand(state, profiles).state;
		plannedTurns += 1;
	}
	return { outcome: state.outcome, endRound: state.round, plannedTurns };
}

describe('bandits at the gate AI journeys', () => {
	it('opens with the hero active, plans nothing for inactive actors, and lands every bandit a first accepted command', () => {
		const profiles = banditProfiles();
		profiles.set('hero', { archetype: 'guardian', post: { x: 4, z: 1 } });
		for (const id of ['lu', 'mei', 'shi', 'tao'] as const) {
			profiles.set(id, { archetype: 'marksman' });
		}

		let state = createBattle(banditsSetup(rosterWithArts({}), starterGearNoPills())).state;
		expect(getTurnOrder(state).activeId).toBe('hero');
		for (const fighter of state.fighters) {
			if (fighter.id === 'hero') continue;
			const profile = profiles.get(fighter.id);
			if (!profile) throw new Error(`missing profile for ${fighter.id}`);
			expect(planBattleTurn(state, fighter.id, profile), fighter.id).toEqual([]);
		}

		const actedBandits = new Set<string>();
		let plannedTurns = 0;
		while (actedBandits.size < BANDIT_IDS.length) {
			if (plannedTurns >= BANDITS_FIRST_TURN_LIMIT) {
				throw new Error('not every bandit took a first turn within the planned-turn limit');
			}
			const step = issueFirstCommand(state, profiles);
			expect(step.accepted).toBe(true);
			if (BANDIT_IDS.includes(step.activeId) && !actedBandits.has(step.activeId)) {
				actedBandits.add(step.activeId);
			}
			state = step.state;
			plannedTurns += 1;
		}
		expect([...actedBandits].sort()).toEqual([...BANDIT_IDS].sort());
	});

	it('fights the five-marksman darts squad to a legal victory', () => {
		const profiles = banditProfiles();
		profiles.set('hero', { archetype: 'guardian', post: { x: 4, z: 1 } });
		for (const id of ['lu', 'mei', 'shi', 'tao'] as const) {
			profiles.set(id, { archetype: 'marksman' });
		}

		const journey = playBanditsToTerminal(
			banditsSetup(
				rosterWithArts({
					hero: { externalArtId: 'willow_darts', internalArtId: 'iron_body' },
					lu: { externalArtId: 'willow_darts', internalArtId: 'iron_body' },
					mei: { externalArtId: 'willow_darts', internalArtId: 'iron_body' },
					shi: { externalArtId: 'willow_darts', internalArtId: 'iron_body' }
				}),
				starterGearNoPills()
			),
			profiles
		);

		expect(journey.outcome).toBe('victory');
		expect(journey.plannedTurns).toBeLessThanOrEqual(BANDITS_TERMINAL_LIMIT);
	});

	it('fights the catalog-arts squad to a legal defeat', () => {
		const profiles = banditProfiles();
		profiles.set('hero', { archetype: 'aggressor' });
		profiles.set('lu', { archetype: 'aggressor' });
		profiles.set('shi', { archetype: 'aggressor' });
		profiles.set('mei', { archetype: 'marksman' });
		profiles.set('tao', { archetype: 'marksman' });

		const journey = playBanditsToTerminal(
			banditsSetup(rosterWithArts({}), starterGearNoPills()),
			profiles
		);

		expect(journey.outcome).toBe('defeat');
		expect(journey.plannedTurns).toBeLessThanOrEqual(BANDITS_TERMINAL_LIMIT);
	});
});

describe('enemy AI public-API journeys', () => {
	it('fights an Aggressor hero versus Aggressor Lu mutual-reach duel to a real outcome', () => {
		const transcript = playAiBattle(mutualReachDuelSetup(), aggressorDuelProfiles(), false);

		expectTerminalBattle(transcript);
		expectRoundFourDamage(transcript);
	});

	it('fights an Aggressor duel around a short wall to a real outcome', () => {
		const transcript = playAiBattle(walledAggressorDuelSetup(), aggressorDuelProfiles(), false);

		expectTerminalBattle(transcript);
		expectRoundFourDamage(transcript);
	});

	it('fights a Willow Darts duel across the starter-map obstacle to a real outcome', () => {
		const transcript = playAiBattle(willowObstacleDuelSetup(), marksmanDuelProfiles(), false);

		expectTerminalBattle(transcript);
		expectRoundFourDamage(transcript);
	});

	it('fights a Willow Darts Marksman across the starter-map pool against Guardian Lu to a real outcome', () => {
		const transcript = playAiBattle(willowPoolDuelSetup(), marksmanGuardianDuelProfiles(), false);

		expectTerminalBattle(transcript);
		expectRoundFourDamage(transcript);
	});

	it('fights an Aggressor hero versus Guardian Lu at his post to a real outcome', () => {
		const transcript = playAiBattle(mutualReachDuelSetup(), guardianDuelProfiles(), false);

		expectTerminalBattle(transcript);
		expectRoundFourDamage(transcript);
	});

	it('fights the mixed-archetype 12 x 12 battle deterministically through JSON round trips', () => {
		const fresh = playAiBattle(mixedBattleSetup(), mixedBattleProfiles(), false);
		const roundTripped = playAiBattle(mixedBattleSetup(), mixedBattleProfiles(), true);

		expectTerminalBattle(fresh);
		expect(roundTripped.commands).toStrictEqual(fresh.commands);
		expect(roundTripped.events).toStrictEqual(fresh.events);
		expect(roundTripped.finalState).toStrictEqual(fresh.finalState);
		expect(roundTripped.plannedTurns).toBe(fresh.plannedTurns);
	});
});
