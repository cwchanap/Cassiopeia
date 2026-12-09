import { affectedCells, legalAimCells } from './battle';
import { deepFreeze, MOVES } from './battle/content';
import type { BattleMap, Cell, MoveId, MoveTargeting, Terrain } from './battle/types';

/** One compact-diagram cell: the actor, a hit cell, another legal aim, or empty. */
export type MoveDiagramMark = 'actor' | 'affected' | 'aim' | null;

export type MoveDiagram = {
	readonly columns: number;
	readonly rows: number;
	/** The actor's display cell; the diagram is drawn north-up from here. */
	readonly actor: Cell;
	/** Row-major display marks: marks[z][x], north at z 0 and the actor's row last. */
	readonly marks: readonly (readonly MoveDiagramMark[])[];
};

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

/** Every move's range on one unobstructed board, so all four rays fit before projection. */
const MAX_RANGE = Math.max(...Object.values(MOVES).map((move) => reachOf(move.targeting)));
const BOARD_SIDE = 2 * MAX_RANGE + 1;
const ORIGIN: Cell = { x: MAX_RANGE, z: MAX_RANGE };
const ACTOR: Cell = { x: 2, z: MAX_RANGE };
const COLUMNS = 5;

const BOARD: BattleMap = {
	width: BOARD_SIDE,
	height: BOARD_SIDE,
	terrain: Array.from({ length: BOARD_SIDE }, () => Array<Terrain>(BOARD_SIDE).fill('ground'))
};

function displayOf(cell: Cell): Cell {
	return { x: ACTOR.x + (cell.x - ORIGIN.x), z: ACTOR.z + (cell.z - ORIGIN.z) };
}

function buildDiagram(targeting: MoveTargeting): MoveDiagram {
	const northAims = legalAimCells(BOARD, ORIGIN, targeting).filter(
		(cell) => cell.x === ORIGIN.x && cell.z < ORIGIN.z
	);
	const aim =
		targeting.shape === 'single'
			? northAims.reduce((farthest, cell) => (cell.z < farthest.z ? cell : farthest))
			: northAims.reduce((nearest, cell) => (cell.z > nearest.z ? cell : nearest));

	const marks: MoveDiagramMark[][] = Array.from({ length: MAX_RANGE + 1 }, () =>
		Array<MoveDiagramMark>(COLUMNS).fill(null)
	);
	const mark = (cell: Cell, kind: Exclude<MoveDiagramMark, null>) => {
		const display = displayOf(cell);
		/* v8 ignore next -- unreachable: the spec proves every catalog move stays in bounds */
		if (display.x < 0 || display.x >= COLUMNS || display.z < 0 || display.z > MAX_RANGE) {
			throw new Error(
				`Move diagram cell (${display.x}, ${display.z}) exceeds ${COLUMNS}x${MAX_RANGE + 1} grid`
			);
		}
		marks[display.z][display.x] = kind;
	};

	mark(ORIGIN, 'actor');
	for (const other of northAims) {
		if (other.x !== aim.x || other.z !== aim.z) {
			mark(other, 'aim');
		}
	}
	for (const affected of affectedCells(BOARD, ORIGIN, aim, targeting)) {
		mark(affected, 'affected');
	}

	return deepFreeze({ columns: COLUMNS, rows: MAX_RANGE + 1, actor: { ...ACTOR }, marks });
}

/** Frozen north-facing illustrations, computed once from the engine's own targeting helpers. */
export const MOVE_DIAGRAMS: Readonly<Record<MoveId, MoveDiagram>> = deepFreeze(
	Object.fromEntries(
		(Object.keys(MOVES) as MoveId[]).map((moveId) => [
			moveId,
			buildDiagram(MOVES[moveId].targeting)
		])
	) as Record<MoveId, MoveDiagram>
);
