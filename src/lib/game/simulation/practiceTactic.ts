import type { DiscipleId, EncounterPlacements, MoveSlot } from './battle';
import type { BattleIntent } from './types';

/**
 * Deterministic five-discipline practice deployment and winning tactic (HPA-1317).
 *
 * The roster deploys hero, Lu, Mei, Shi and Tao; Sister Lan stays as the sixth reserve at the
 * five-fighter cap. The hero holds the (1,3) cell and guards or strikes whatever reaches it,
 * while the companions advance and spend finishers. The plan is authored from a stepGame
 * journey and replayed verbatim by the browser victory journey: it is data, not combat AI.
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

const act = (slot: MoveSlot): BattleIntent[] => [{ type: 'selectMove', slot }, { type: 'confirm' }];
const guard: BattleIntent[] = [{ type: 'guard' }];
const cursor = (dx: number, dz: number): [number, number] => [dx, dz];
const endTurn: BattleIntent[] = [{ type: 'confirm' }];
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
	step(1, 'shi', act('finisher')),
	step(1, 'shi', endTurn),
	step(2, 'hero', act('technique')),
	step(2, 'hero', endTurn),
	step(2, 'mei', act('finisher')),
	step(2, 'mei', endTurn),
	step(2, 'tao', act('finisher')),
	step(2, 'tao', endTurn),
	step(2, 'lu', move(cursor(0, -1))),
	step(2, 'lu', act('basic')),
	step(2, 'lu', endTurn),
	step(2, 'shi', act('basic')),
	step(2, 'shi', endTurn),
	step(3, 'hero', act('technique')),
	step(3, 'hero', endTurn),
	step(3, 'mei', move(cursor(1, 0), cursor(1, 0), cursor(1, 0), cursor(1, 0))),
	step(3, 'mei', act('basic')),
	step(3, 'mei', endTurn),
	step(3, 'tao', act('finisher')),
	step(3, 'tao', endTurn),
	step(3, 'lu', move(cursor(-1, 0), cursor(0, 1))),
	step(3, 'lu', act('technique')),
	step(3, 'lu', endTurn),
	step(3, 'shi', act('basic')),
	step(3, 'shi', endTurn),
	step(4, 'hero', act('finisher')),
	step(4, 'hero', endTurn),
	step(4, 'mei', act('finisher')),
	step(4, 'mei', endTurn),
	step(4, 'tao', move(cursor(1, 0), cursor(1, 0), cursor(1, 0))),
	step(4, 'tao', act('basic')),
	step(4, 'tao', endTurn),
	step(4, 'lu', move(cursor(-1, 0), cursor(0, 1), cursor(0, 1))),
	step(4, 'lu', act('basic')),
	step(4, 'lu', endTurn),
	step(4, 'shi', move(cursor(1, 0), cursor(1, 0))),
	step(4, 'shi', act('finisher')),
	step(4, 'shi', endTurn),
	step(5, 'hero', guard),
	step(5, 'hero', endTurn),
	step(5, 'tao', act('basic')),
	step(5, 'tao', endTurn),
	step(5, 'lu', move(cursor(1, 0), cursor(1, 0), cursor(1, 0))),
	step(5, 'lu', guard),
	step(5, 'lu', endTurn),
	step(5, 'shi', move(cursor(1, 0), cursor(0, 1))),
	step(5, 'shi', act('basic')),
	step(5, 'shi', endTurn),
	step(6, 'hero', guard),
	step(6, 'hero', endTurn),
	step(6, 'tao', act('basic')),
	step(6, 'tao', endTurn),
	step(6, 'lu', move(cursor(1, 0), cursor(1, 0), cursor(1, 0))),
	step(6, 'lu', act('basic')),
	step(6, 'lu', endTurn),
	step(6, 'shi', move(cursor(1, 0), cursor(1, 0))),
	step(6, 'shi', guard),
	step(6, 'shi', endTurn),
	step(7, 'hero', guard),
	step(7, 'hero', endTurn),
	step(7, 'tao', act('finisher')),
	step(7, 'tao', endTurn),
	step(7, 'lu', act('finisher')),
	step(7, 'lu', endTurn),
	step(7, 'shi', move(cursor(0, -1), cursor(0, -1))),
	step(7, 'shi', act('basic')),
	step(7, 'shi', endTurn),
	step(8, 'hero', guard),
	step(8, 'hero', endTurn),
	step(8, 'lu', move(cursor(-1, 0), cursor(0, -1), cursor(0, -1))),
	step(8, 'lu', act('basic')),
	step(8, 'lu', endTurn),
	step(8, 'shi', act('basic')),
	step(8, 'shi', endTurn),
	step(9, 'hero', guard),
	step(9, 'hero', endTurn),
	step(9, 'lu', move(cursor(1, 0), cursor(0, 1), cursor(0, 1))),
	step(9, 'lu', act('basic'))
];
