import type { DiscipleId, EncounterPlacements, MoveSlot } from './battle';
import type { BattleIntent } from './types';

/**
 * Deterministic five-discipline practice deployment and winning tactic (HPA-1317).
 *
 * The roster deploys hero, Lu, Mei, Shi and Tao; Sister Lan stays as the sixth reserve at the
 * five-fighter cap. Re-authored for HPA-1319: Iron Palm now costs 12 and Stone Breaker 35, so the
 * enemy Stone Palm users act more often and the recorded public-control steps were replayed until
 * the squad wins in six rounds. The plan is authored from a stepGame journey and replayed verbatim
 * by the browser victory journey: it is data, not combat AI.
 */
export const PRACTICE_DEPLOYMENT: EncounterPlacements = {
	hero: { x: 1, z: 3 },
	lu: { x: 2, z: 2 },
	mei: { x: 1, z: 2 },
	shi: { x: 2, z: 4 },
	tao: { x: 2, z: 3 }
};

export type PracticeTacticStep = {
	round: number;
	actor: DiscipleId;
	intents: BattleIntent[];
};

const act = (slot: MoveSlot, ...steps: [number, number][]): BattleIntent[] => [
	{ type: 'selectMove', slot },
	...steps.map(([dx, dz]): BattleIntent => ({ type: 'cursor', dx, dz })),
	{ type: 'confirm' }
];
const guard: BattleIntent[] = [{ type: 'guard' }];
const gatherQi: BattleIntent[] = [{ type: 'gatherQi' }];
const endTurn: BattleIntent[] = [{ type: 'confirm' }];
const endFacing = (dx: number, dz: number): BattleIntent[] => [
	{ type: 'cursor', dx, dz },
	{ type: 'confirm' }
];
const cursor = (dx: number, dz: number): [number, number] => [dx, dz];
const move = (...steps: [number, number][]): BattleIntent[] => [
	{ type: 'moveMode' },
	...steps.map(([dx, dz]): BattleIntent => ({ type: 'cursor', dx, dz })),
	{ type: 'confirm' }
];
const step = (round: number, actor: DiscipleId, intents: BattleIntent[]): PracticeTacticStep => ({
	round,
	actor,
	intents
});

export const PRACTICE_TACTIC: readonly PracticeTacticStep[] = [
	step(1, 'hero', guard),
	step(1, 'hero', endTurn),
	step(1, 'mei', act('finisher')),
	step(1, 'mei', endTurn),
	step(1, 'tao', act('finisher')),
	step(1, 'tao', endTurn),
	step(1, 'lu', act('finisher')),
	step(1, 'lu', endTurn),
	step(1, 'shi', act('finisher', cursor(1, 0), cursor(0, 1))),
	step(1, 'shi', endTurn),
	step(2, 'hero', move(cursor(0, 1), cursor(0, 1), cursor(1, 0), cursor(1, 0))),
	step(2, 'hero', act('technique')),
	step(2, 'hero', endTurn),
	step(2, 'mei', move(cursor(0, 1), cursor(0, 1), cursor(-1, 0))),
	step(2, 'mei', act('finisher')),
	step(2, 'mei', endTurn),
	step(2, 'tao', move(cursor(1, 0), cursor(1, 0), cursor(0, 1))),
	step(2, 'tao', act('technique')),
	step(2, 'tao', endTurn),
	step(2, 'lu', move(cursor(1, 0), cursor(0, 1))),
	step(2, 'lu', act('technique')),
	step(2, 'lu', endTurn),
	step(2, 'shi', move(cursor(0, -1))),
	step(2, 'shi', act('technique')),
	step(2, 'shi', endTurn),
	step(3, 'hero', move(cursor(1, 0), cursor(1, 0), cursor(1, 0), cursor(0, 1))),
	step(3, 'hero', act('finisher')),
	step(3, 'hero', endFacing(0, -1)),
	step(3, 'mei', move(cursor(0, -1), cursor(1, 0))),
	step(3, 'mei', act('technique')),
	step(3, 'mei', endTurn),
	step(3, 'lu', move(cursor(0, -1), cursor(1, 0), cursor(1, 0))),
	step(3, 'lu', act('basic')),
	step(3, 'lu', endFacing(0, 1)),
	step(3, 'shi', move(cursor(0, 1))),
	step(3, 'shi', guard),
	step(3, 'shi', endTurn),
	step(4, 'hero', move(cursor(0, -1), cursor(0, -1), cursor(-1, 0))),
	step(4, 'hero', act('finisher')),
	step(4, 'hero', endFacing(0, 1)),
	step(4, 'mei', move(cursor(0, 1), cursor(0, 1), cursor(1, 0))),
	step(4, 'mei', act('technique')),
	step(4, 'mei', endTurn),
	step(4, 'lu', move(cursor(0, 1))),
	step(4, 'lu', gatherQi),
	step(4, 'lu', endTurn),
	step(4, 'shi', gatherQi),
	step(4, 'shi', endTurn),
	step(5, 'hero', move(cursor(1, 0), cursor(1, 0), cursor(0, -1))),
	step(5, 'hero', act('basic')),
	step(5, 'hero', endFacing(-1, 0)),
	step(5, 'mei', move(cursor(1, 0), cursor(0, -1), cursor(0, -1))),
	step(5, 'mei', act('basic')),
	step(5, 'mei', endTurn),
	step(5, 'lu', move(cursor(0, -1), cursor(1, 0))),
	step(5, 'lu', act('finisher')),
	step(5, 'lu', endTurn),
	step(5, 'shi', gatherQi),
	step(5, 'shi', endTurn),
	step(6, 'hero', act('technique')),
	step(6, 'hero', endTurn),
	step(6, 'mei', move(cursor(1, 0), cursor(1, 0), cursor(0, 1), cursor(1, 0))),
	step(6, 'mei', act('technique'))
];
