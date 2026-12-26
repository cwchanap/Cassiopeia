import { english } from '$lib/i18n/testing';
import { describe, expect, it } from 'vitest';
import { loadGameProgress, progressOf, saveGameProgress } from '$lib/game/runtime/save';
import {
	cloneRoster,
	FULL_ROSTER,
	getTurnOrder,
	type BattleFighter,
	type EncounterPlacements
} from './index';
import { PRACTICE_DEPLOYMENT, PRACTICE_TACTIC } from '../practiceTactic';
import { createInitialGameState, stepGame, toHudSnapshot } from '../state';
import { createStarterItemProgress } from '../items';
import { getVillager, QUEST_STEPS } from '../villageContent';
import type { BattleIntent, BattleSession, GameState, InputSnapshot } from '../types';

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

/** One ordered UI-ish frame, then drain reduced-motion playback with idle frames. */
function send(state: GameState, battleIntents: BattleIntent[] = []): void {
	stepGame(state, battleInput(battleIntents), frame);
	for (let tick = 0; tick < 200 && pendingPlayback(state) > 0; tick += 1) {
		stepGame(state, idleInput, frame);
	}
}

function fighter(state: GameState, id: string): BattleFighter {
	return combat(state).battle.fighters.find((entry) => entry.id === id)!;
}

function practiceState(): GameState {
	const state = createInitialGameState(
		createStarterItemProgress(),
		{ stepIndex: QUEST_STEPS.length, stepProgress: 0 },
		cloneRoster(FULL_ROSTER)
	);
	state.player.position = { x: lu.position.x - 0.5, z: lu.position.z };
	return state;
}

function enterPractice(state: GameState): void {
	stepGame(state, { ...idleInput, interact: true }, frame);
	expect(state.mode).toMatchObject({ kind: 'dialogue', villagerId: 'senior_brother_lu' });
	for (let line = 0; line < lu.practiceLines!.length; line += 1) {
		stepGame(state, { ...idleInput, interact: true }, frame);
	}
	expect(state.mode.kind).toBe('battle');
	if (state.mode.kind !== 'battle') throw new Error('expected battle mode');
	expect(state.mode.session.phase).toBe('deployment');
}

function deploySquad(state: GameState): void {
	const placements = PRACTICE_DEPLOYMENT as Required<EncounterPlacements>;
	expect(toHudSnapshot(state).deployment?.placements).toEqual([
		{ discipleId: 'hero', cell: { x: 1, z: 3 } }
	]);
	for (const discipleId of ['lu', 'mei', 'shi', 'tao'] as const) {
		// The same selection click and board click the deployment HUD sends.
		send(state, [
			{ type: 'selectDisciple', discipleId },
			{ type: 'clickCell', cell: placements[discipleId] }
		]);
	}
	const deployment = toHudSnapshot(state).deployment!;
	expect(deployment.count).toBe(5);
	expect(deployment.placements).toEqual(
		(['hero', 'lu', 'mei', 'shi', 'tao'] as const).map((discipleId) => ({
			discipleId,
			cell: placements[discipleId]
		}))
	);
	// Lan is the sixth roster member and stays in reserve at the five-fighter cap.
	send(state, [{ type: 'selectDisciple', discipleId: 'lan' }]);
	expect(english(state.itemFeedback)).toMatch(/squad is full/i);
	expect(
		toHudSnapshot(state).deployment?.roster.find((card) => card.discipleId === 'lan')
	).toMatchObject({
		placed: false,
		canSelect: false
	});
}

function advanceToTurn(state: GameState, round: number, actor: string): void {
	for (let tick = 0; tick < 500; tick += 1) {
		const session = combat(state);
		expect(session.result).toBeNull();
		if (session.pending.length === 0) {
			const turn = getTurnOrder(session.battle);
			if (turn.activeId === actor && session.battle.round === round) {
				expect(session.shown.activeId).toBe(actor);
				return;
			}
		}
		stepGame(state, idleInput, frame);
	}
	throw new Error(`${actor} never became active in round ${round}`);
}

function playTactic(state: GameState): void {
	for (const step of PRACTICE_TACTIC) {
		advanceToTurn(state, step.round, step.actor);
		send(state, step.intents);
	}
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

describe('five-discipline practice journey (stepGame + real BattleIntents)', () => {
	it('deploys five, wins the authored tactic, replays and returns with persistence', () => {
		const state = practiceState();
		const rosterBefore = structuredClone(state.roster);
		const questBefore = { ...state.quest };
		const itemsBefore = structuredClone(state.items);

		enterPractice(state);
		deploySquad(state);
		send(state, [{ type: 'beginBattle' }]);

		const session = combat(state);
		expect(session.encounterId).toBe('practice_spar');
		expect(session.battle.fighters).toHaveLength(10);
		expect(session.battle.fighters.filter((entry) => entry.side === 'squad')).toHaveLength(5);
		expect(session.battle.fighters.filter((entry) => entry.side === 'enemy')).toHaveLength(5);
		expect(new Set(session.battle.turnOrder).size).toBe(10);

		playTactic(state);

		const won = combat(state);
		expect(won.battle.outcome).toBe('victory');
		expect(won.result).toMatchObject({
			outcome: 'victory',
			rewards: [{ itemId: 'manual_stone_palm', count: 1 }],
			questAdvanced: false,
			rounds: 4
		});
		expect(fighter(state, 'hero').health).toBeGreaterThan(0);
		for (const enemy of won.battle.fighters.filter((entry) => entry.side === 'enemy')) {
			expect(enemy.health).toBe(0);
		}
		// The practice first win pays the manual and never advances or rewrites the quest.
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.firstWinsClaimed).toEqual(['practice_spar']);
		expect(state.quest).toEqual(questBefore);
		expect(state.roster).toEqual(rosterBefore);
		expect(state.items.lastReward).toEqual(itemsBefore.lastReward);

		// Practice again: a fresh deployment with only the default hero, no formation kept.
		send(state, [{ type: 'retry' }]);
		expect(state.mode.kind).toBe('battle');
		if (state.mode.kind !== 'battle') throw new Error('expected battle mode');
		expect(state.mode.session.phase).toBe('deployment');
		expect(toHudSnapshot(state).deployment).toMatchObject({
			encounterId: 'practice_spar',
			count: 1,
			placements: [{ discipleId: 'hero', cell: { x: 1, z: 3 } }],
			selectedDiscipleId: null
		});

		send(state, [{ type: 'return' }]);
		expect(state.mode).toEqual({ kind: 'explore' });

		const storage = memoryStorage();
		expect(saveGameProgress(progressOf(state), storage)).toBe(true);
		const progress = loadGameProgress(storage);
		expect(progress.quest).toEqual(questBefore);
		expect(progress.roster).toEqual(rosterBefore);
		expect(progress.items.lastReward).toEqual(itemsBefore.lastReward);
		expect(progress.items.inventory.manual_stone_palm).toBe(1);
		expect(progress.firstWinsClaimed).toEqual(['practice_spar']);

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
		expect(reloaded.roster).toEqual(rosterBefore);
		// The persisted claim survives the reload, so a rebuilt session never pays twice.
		expect(reloaded.firstWinsClaimed).toEqual(['practice_spar']);
	}, 30000);

	it('keeps the tactic deterministic across two identical runs', () => {
		const play = () => {
			const state = practiceState();
			enterPractice(state);
			deploySquad(state);
			send(state, [{ type: 'beginBattle' }]);
			playTactic(state);
			const session = combat(state);
			return {
				round: session.battle.round,
				hero: fighter(state, 'hero').health,
				allies: session.battle.fighters
					.filter((entry) => entry.side === 'squad')
					.map((entry) => [entry.id, entry.health, entry.cell]),
				enemies: session.battle.fighters
					.filter((entry) => entry.side === 'enemy')
					.map((entry) => [entry.id, entry.health, entry.cell])
			};
		};
		expect(play()).toEqual(play());
	}, 30000);
});
