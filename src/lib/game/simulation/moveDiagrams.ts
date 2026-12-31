import { affectedCells, legalAimCells } from './battle';
import type { BattleMap, Cell, MoveTargeting, Terrain } from './battle/types';

/**
 * One compact-diagram cell: the actor, a hit cell, another legal aim, a cell that only the next
 * mastery milestone reaches, or empty.
 */
export type MoveDiagramMark = 'actor' | 'affected' | 'aim' | 'added' | null;

export type MoveDiagram = {
	readonly columns: number;
	readonly rows: number;
	/** The actor's display cell; the diagram is drawn north-up from here. */
	readonly actor: Cell;
	/** Row-major display marks: marks[z][x], north at z 0 and the actor's row last. */
	readonly marks: readonly (readonly MoveDiagramMark[])[];
};

const COLUMNS = 5;
const ACTOR_COLUMN = 2;
/** Every diagram has room for reach 4; a longer move adds rows. */
const MIN_REACH = 4;

function reachOf(targeting: MoveTargeting): number {
	switch (targeting.shape) {
		case 'single':
			return targeting.range;
		case 'line':
			return targeting.length;
		case 'arc':
			return 1;
	}
}

/** The cells one north-facing use marks, from the engine's own targeting on open ground. */
function markCells(targeting: MoveTargeting, reach: number): Map<string, 'affected' | 'aim'> {
	const side = 2 * reach + 1;
	const board: BattleMap = {
		width: side,
		height: side,
		terrain: Array.from({ length: side }, () => Array<Terrain>(side).fill('ground'))
	};
	const origin: Cell = { x: reach, z: reach };
	const northAims = legalAimCells(board, origin, targeting).filter(
		(cell) => cell.x === origin.x && cell.z < origin.z
	);
	const aim =
		targeting.shape === 'single'
			? northAims.reduce((farthest, cell) => (cell.z < farthest.z ? cell : farthest))
			: northAims.reduce((nearest, cell) => (cell.z > nearest.z ? cell : nearest));

	const marks = new Map<string, 'affected' | 'aim'>();
	const key = (cell: Cell) => `${cell.x - origin.x + ACTOR_COLUMN},${cell.z}`;
	for (const cell of northAims) marks.set(key(cell), 'aim');
	for (const cell of affectedCells(board, origin, aim, targeting)) marks.set(key(cell), 'affected');
	return marks;
}

/** North-facing illustration of a move, with the cells its next mastery milestone would add. */
export function createMoveDiagram(targeting: MoveTargeting, next = targeting): MoveDiagram {
	const reach = Math.max(MIN_REACH, reachOf(targeting), reachOf(next));
	const actor: Cell = { x: ACTOR_COLUMN, z: reach };
	const current = markCells(targeting, reach);
	const upcoming = markCells(next, reach);
	const marks = Array.from({ length: reach + 1 }, (_, z) =>
		Array.from({ length: COLUMNS }, (_, x): MoveDiagramMark => {
			if (x === actor.x && z === actor.z) return 'actor';
			const key = `${x},${z}`;
			return current.get(key) ?? (upcoming.has(key) ? 'added' : null);
		})
	);
	return { columns: COLUMNS, rows: reach + 1, actor, marks };
}
