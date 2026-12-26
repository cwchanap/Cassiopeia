import type { DiscipleId, EncounterPlacements, MoveSlot } from './battle';
import type { BattleIntent } from './types';

/**
 * Deterministic five-discipline practice deployment and winning tactic (HPA-1317).
 *
 * The roster deploys hero, Lu, Mei, Shi and Tao; Sister Lan stays as the sixth reserve at the
 * five-fighter cap. Re-recorded for CASSIO-40, where every disciple fights with their own weapon:
 * the squad wins in four rounds on starting arts and no pills. The plan is recorded from the public
 * controls and replayed verbatim by the browser victory journey: it is data, not combat AI.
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
	step(1, 'mei', move(cursor(1, 0), cursor(1, 0))),
	step(1, 'mei', act('finisher')),
	step(1, 'mei', endTurn),
	step(1, 'tao', move(cursor(1, 0), cursor(1, 0), cursor(0, -1))),
	step(1, 'tao', act('finisher')),
	step(1, 'tao', endTurn),
	step(1, 'lu', move(cursor(0, 1))),
	step(1, 'lu', act('finisher')),
	step(1, 'lu', endTurn),
	step(1, 'shi', move(cursor(1, 0), cursor(1, 0))),
	step(1, 'shi', act('finisher')),
	step(1, 'shi', endFacing(0, -1)),
	step(2, 'hero', move(cursor(1, 0), cursor(1, 0), cursor(0, -1))),
	step(2, 'hero', act('finisher', cursor(0, 1), cursor(0, 1))),
	step(2, 'hero', endTurn),
	step(2, 'tao', move(cursor(1, 0), cursor(1, 0), cursor(0, -1))),
	step(2, 'tao', act('finisher')),
	step(2, 'tao', endFacing(-1, 0)),
	step(2, 'lu', move(cursor(1, 0), cursor(1, 0), cursor(0, -1))),
	step(2, 'lu', act('technique', cursor(1, 0), cursor(0, 1))),
	step(2, 'lu', endTurn),
	step(2, 'shi', act('technique')),
	step(2, 'shi', endTurn),
	step(3, 'hero', move(cursor(1, 0), cursor(0, -1))),
	step(3, 'hero', act('basic', cursor(1, 0), cursor(0, 1))),
	step(3, 'hero', endFacing(0, -1)),
	step(3, 'lu', move(cursor(1, 0), cursor(0, -1))),
	step(3, 'lu', gatherQi),
	step(3, 'lu', endFacing(0, 1)),
	step(3, 'shi', move(cursor(1, 0), cursor(0, -1))),
	step(3, 'shi', act('basic')),
	step(3, 'shi', endTurn),
	step(4, 'hero', move(cursor(-1, 0))),
	step(4, 'hero', act('finisher')),
	step(4, 'hero', endFacing(0, 1)),
	step(4, 'lu', act('technique', cursor(-1, 0), cursor(0, -1))),
	step(4, 'lu', endTurn),
	step(4, 'shi', act('basic'))
];
