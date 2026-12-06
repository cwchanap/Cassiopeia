import { describe, expect, it } from 'vitest';
import { createStarterItemProgress } from '../items';
import {
	applyBattleCommand,
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	getMoveTargets,
	getReachableCells,
	getTurnOrder,
	LU_PROFILE,
	planBattleTurn,
	type BattleCommand,
	type BattleCommandResult,
	type BattleState,
	type Cell
} from './index';

type Accepted = Extract<BattleCommandResult, { accepted: true }>;

/**
 * Explicit hero inputs for the deterministic win: close in, trade two Cloud Sweeps, then spend the
 * remaining qi on Piercing Thrust and a basic Sword Cut. Recorded from the real encounter and
 * replayed against the real planner; the caller never edits the AI commands.
 */
const WIN_HERO_COMMANDS: BattleCommand[] = [
	{ type: 'move', actorId: 'hero', cell: { x: 4, z: 3 } },
	{ type: 'useMove', actorId: 'hero', moveId: 'cloud_sweep', aim: { x: 5, z: 3 } },
	{ type: 'endTurn', actorId: 'hero', facing: 'E' },
	{ type: 'useMove', actorId: 'hero', moveId: 'cloud_sweep', aim: { x: 4, z: 2 } },
	{ type: 'endTurn', actorId: 'hero', facing: 'N' },
	{ type: 'useMove', actorId: 'hero', moveId: 'piercing_thrust', aim: { x: 5, z: 3 } },
	{ type: 'endTurn', actorId: 'hero', facing: 'E' },
	{ type: 'useMove', actorId: 'hero', moveId: 'sword_cut', aim: { x: 4, z: 2 } },
	{ type: 'endTurn', actorId: 'hero', facing: 'N' },
	{ type: 'useMove', actorId: 'hero', moveId: 'piercing_thrust', aim: { x: 5, z: 3 } }
];

/** Explicit hero inputs for the deterministic defeat: gather every turn while Lu closes in. */
const LOSS_HERO_COMMANDS: BattleCommand[] = Array.from({ length: 6 }, () => [
	{ type: 'gatherQi' as const, actorId: 'hero' },
	{ type: 'endTurn' as const, actorId: 'hero', facing: 'E' as const }
]).flat();

type SparJourney = {
	state: BattleState;
	commands: BattleCommand[];
	heroCommandsUsed: number;
};

function accept(result: BattleCommandResult): Accepted {
	if (!result.accepted) {
		throw new Error(`expected an accepted spar command, got ${result.reason}`);
	}
	return result;
}

/**
 * Mirrors the session loop under test: hero replays its recorded inputs one at a time, while Lu
 * replans a complete turn at every idle command boundary and reduces only the first command.
 */
function playSpar(heroCommands: readonly BattleCommand[]): SparJourney {
	let state = createBattle(
		createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, createStarterItemProgress())
	).state;
	const commands: BattleCommand[] = [];
	let heroCommandsUsed = 0;

	while (state.outcome === 'ongoing') {
		const activeId = getTurnOrder(state).activeId;
		if (!activeId) {
			throw new Error('ongoing spar without an active fighter');
		}
		const command =
			activeId === 'hero'
				? heroCommands[heroCommandsUsed++]
				: planBattleTurn(state, activeId, LU_PROFILE)[0];
		if (!command) {
			throw new Error(`no ${activeId} command left at round ${state.round}`);
		}

		state = accept(applyBattleCommand(state, command)).state;
		commands.push(command);
	}

	return { state, commands, heroCommandsUsed };
}

function fighter(state: BattleState, id: string) {
	const found = state.fighters.find((entry) => entry.id === id);
	expect(found).toBeDefined();
	return found as BattleState['fighters'][number];
}

function cellKey(cell: Cell): string {
	return `${cell.x},${cell.z}`;
}

function walkableCells(state: BattleState): Set<string> {
	const cells = new Set<string>();
	for (const [z, row] of state.map.terrain.entries()) {
		for (const [x, terrain] of row.entries()) {
			if (terrain === 'ground' || terrain === 'bamboo') {
				cells.add(cellKey({ x, z }));
			}
		}
	}
	return cells;
}

describe('first-day spar encounter', () => {
	it('spawns both fighters on standable ground with a legal first-turn reachable attack', () => {
		const state = createBattle(
			createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, createStarterItemProgress())
		).state;
		const hero = fighter(state, 'hero');
		const lu = fighter(state, 'lu');

		expect(state.map).toMatchObject({ width: 8, height: 8 });
		expect(hero).toMatchObject({ cell: { x: 1, z: 3 }, facing: 'E', health: 110, qi: 100 });
		expect(lu).toMatchObject({ cell: { x: 5, z: 3 }, facing: 'W', health: 100, qi: 100 });
		expect(getTurnOrder(state)).toMatchObject({ round: 1, activeId: 'hero' });

		// The 4-cell hero budget reaches melee range in one move, then Cloud Sweep covers Lu.
		const reachable = getReachableCells(state).map((entry) => cellKey(entry.cell));
		expect(reachable).toContain('4,3');
		const moved = accept(applyBattleCommand(state, WIN_HERO_COMMANDS[0])).state;
		const sweep = getMoveTargets(moved, 'cloud_sweep').find((target) =>
			target.targetIds.includes('lu')
		);
		expect(sweep).toBeDefined();
		expect(sweep?.aim).toEqual({ x: 5, z: 3 });
	});

	it('keeps every walkable cell connected to the hero spawn', () => {
		const state = createBattle(
			createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, createStarterItemProgress())
		).state;
		const walkable = walkableCells(state);
		const reached = new Set<string>();
		const queue: Cell[] = [fighter(state, 'hero').cell];
		reached.add(cellKey(queue[0]));

		while (queue.length > 0) {
			const cell = queue.shift() as Cell;
			for (const next of [
				{ x: cell.x, z: cell.z - 1 },
				{ x: cell.x + 1, z: cell.z },
				{ x: cell.x, z: cell.z + 1 },
				{ x: cell.x - 1, z: cell.z }
			]) {
				const key = cellKey(next);
				if (walkable.has(key) && !reached.has(key)) {
					reached.add(key);
					queue.push(next);
				}
			}
		}

		expect([...walkable].sort()).toEqual([...reached].sort());
	});

	it('wins deterministically with explicit hero commands and real Lu replanning', () => {
		const first = playSpar(WIN_HERO_COMMANDS);
		const replay = playSpar(WIN_HERO_COMMANDS);

		expect(first.state.outcome).toBe('victory');
		expect(first.heroCommandsUsed).toBe(WIN_HERO_COMMANDS.length);
		expect(fighter(first.state, 'hero')).toMatchObject({
			health: 24,
			qi: 0,
			cell: { x: 4, z: 3 },
			facing: 'N'
		});
		expect(fighter(first.state, 'lu')).toMatchObject({ health: 0 });
		expect(first.state.round).toBe(5);
		expect(first.state.squadBag).toEqual({ lesser_healing_pill: 3, lesser_qi_pill: 2 });
		expect(first.commands.at(-1)).toMatchObject({ type: 'useMove', moveId: 'piercing_thrust' });
		expect(first.state).toEqual(replay.state);
		expect(first.commands).toEqual(replay.commands);
	});

	it('loses deterministically when the hero only gathers', () => {
		const first = playSpar(LOSS_HERO_COMMANDS);
		const replay = playSpar(LOSS_HERO_COMMANDS);

		expect(first.state.outcome).toBe('defeat');
		expect(first.heroCommandsUsed).toBe(LOSS_HERO_COMMANDS.length);
		expect(fighter(first.state, 'hero')).toMatchObject({ health: 0 });
		expect(fighter(first.state, 'lu')).toMatchObject({ health: 100 });
		expect(first.state.round).toBe(6);
		expect(first.state.squadBag).toEqual({ lesser_healing_pill: 3, lesser_qi_pill: 2 });
		expect(first.state).toEqual(replay.state);
		expect(first.commands).toEqual(replay.commands);
	});
});
