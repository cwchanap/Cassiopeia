import { describe, expect, it } from 'vitest';
import { affectedCells, legalAimCells, MOVES } from './battle';
import type { BattleMap, Cell, MoveId, MoveTargeting, Terrain } from './battle/types';
import { createMoveDiagram } from './moveDiagrams';
import type { MoveDiagramMark } from './moveDiagrams';

const MAX_RANGE = Math.max(
	...Object.values(MOVES).map(({ targeting }) =>
		targeting.shape === 'single'
			? targeting.range
			: targeting.shape === 'line'
				? targeting.length
				: 1
	)
);
const ORIGIN: Cell = { x: MAX_RANGE, z: MAX_RANGE };
const ACTOR: Cell = { x: 2, z: MAX_RANGE };
const BOARD_SIDE = 2 * MAX_RANGE + 1;
const MOVE_IDS = Object.keys(MOVES) as MoveId[];

function groundBoard(): BattleMap {
	return {
		width: BOARD_SIDE,
		height: BOARD_SIDE,
		terrain: Array.from({ length: BOARD_SIDE }, () => Array<Terrain>(BOARD_SIDE).fill('ground'))
	};
}

const BOARD = groundBoard();

function displayOf(cell: Cell): Cell {
	return { x: ACTOR.x + (cell.x - ORIGIN.x), z: ACTOR.z + (cell.z - ORIGIN.z) };
}

function northAims(targeting: MoveTargeting): Cell[] {
	return legalAimCells(BOARD, ORIGIN, targeting).filter(
		(cell) => cell.x === ORIGIN.x && cell.z < ORIGIN.z
	);
}

function representativeAim(targeting: MoveTargeting): Cell {
	const aims = northAims(targeting);
	return targeting.shape === 'single'
		? aims.reduce((farthest, cell) => (cell.z < farthest.z ? cell : farthest))
		: aims.reduce((nearest, cell) => (cell.z > nearest.z ? cell : nearest));
}

function markAt(marks: readonly (readonly MoveDiagramMark[])[], cell: Cell): MoveDiagramMark {
	return marks[cell.z]?.[cell.x] ?? null;
}

function marksAround(moveId: MoveId): MoveDiagramMark[][] {
	const targeting = MOVES[moveId].targeting;
	const aim = representativeAim(targeting);
	const marks: MoveDiagramMark[][] = Array.from({ length: MAX_RANGE + 1 }, () =>
		Array<MoveDiagramMark>(5).fill(null)
	);
	const mark = (cell: Cell, kind: Exclude<MoveDiagramMark, null>) => {
		marks[cell.z][cell.x] = kind;
	};
	mark(ACTOR, 'actor');
	for (const other of northAims(targeting)) {
		if (other.x !== aim.x || other.z !== aim.z) {
			mark(displayOf(other), 'aim');
		}
	}
	for (const affected of affectedCells(BOARD, ORIGIN, aim, targeting)) {
		mark(displayOf(affected), 'affected');
	}
	return marks;
}

const diagramOf = (moveId: MoveId) => createMoveDiagram(MOVES[moveId].targeting);

describe('move diagrams', () => {
	it('draws every move north-facing on the same 5 x 5 board', () => {
		expect(MAX_RANGE).toBe(4);

		for (const moveId of MOVE_IDS) {
			const diagram = diagramOf(moveId);
			expect(diagram).toMatchObject({ columns: 5, rows: MAX_RANGE + 1, actor: ACTOR });
			expect(diagram.marks).toHaveLength(MAX_RANGE + 1);
			for (const row of diagram.marks) {
				expect(row).toHaveLength(5);
			}
			expect(markAt(diagram.marks, ACTOR)).toBe('actor');
		}
	});

	it('matches engine aims and affected cells for every move after projection', () => {
		for (const moveId of MOVE_IDS) {
			expect(diagramOf(moveId).marks).toEqual(marksAround(moveId));
		}
	});

	it('uses all four engine rays but draws only the north ray', () => {
		for (const moveId of MOVE_IDS) {
			const targeting = MOVES[moveId].targeting;
			const aims = legalAimCells(BOARD, ORIGIN, targeting);
			const reach = targeting.shape === 'single' ? targeting.range : 1;
			const rays = { N: 0, E: 0, S: 0, W: 0 };
			for (const aim of aims) {
				const dx = aim.x - ORIGIN.x;
				const dz = aim.z - ORIGIN.z;
				rays[dz < 0 ? 'N' : dz > 0 ? 'S' : dx > 0 ? 'E' : 'W']++;
			}
			expect(rays).toEqual({ N: reach, E: reach, S: reach, W: reach });

			const aim = representativeAim(targeting);
			const muted = diagramOf(moveId)
				.marks.flat()
				.filter((mark) => mark === 'aim');
			expect(muted).toHaveLength(northAims(targeting).length - 1);
			expect(aim).toEqual({
				x: ORIGIN.x,
				z: ORIGIN.z - (targeting.shape === 'single' ? reach : 1)
			});
		}
	});

	it('hits only the chosen cell for range-4 darts', () => {
		for (const moveId of ['twin_darts', 'falling_willow'] as const) {
			const marks = diagramOf(moveId).marks;
			expect(markAt(marks, { x: 2, z: 0 })).toBe('affected');
			expect(markAt(marks, { x: 2, z: 1 })).toBe('aim');
			expect(markAt(marks, { x: 2, z: 2 })).toBe('aim');
			expect(markAt(marks, { x: 2, z: 3 })).toBe('aim');
			expect(marks.flat().filter((mark) => mark === 'affected')).toHaveLength(1);
		}
	});

	it('draws the three-cell arc with both flanks', () => {
		for (const moveId of [
			'cloud_sweep',
			'staff_sweep',
			'crossing_staff',
			'whirling_staff'
		] as const) {
			const marks = diagramOf(moveId).marks;
			expect(markAt(marks, { x: 2, z: 3 })).toBe('affected');
			expect(markAt(marks, { x: 1, z: 3 })).toBe('affected');
			expect(markAt(marks, { x: 3, z: 3 })).toBe('affected');
			expect(marks.flat().filter((mark) => mark === 'affected')).toHaveLength(3);
		}
	});

	it('draws both line cells and no clipping in the compact window', () => {
		const line = diagramOf('piercing_thrust').marks;
		expect(markAt(line, { x: 2, z: 3 })).toBe('affected');
		expect(markAt(line, { x: 2, z: 2 })).toBe('affected');

		for (const moveId of MOVE_IDS) {
			const targeting = MOVES[moveId].targeting;
			const aim = representativeAim(targeting);
			for (const cell of [
				...northAims(targeting),
				...affectedCells(BOARD, ORIGIN, aim, targeting)
			]) {
				const display = displayOf(cell);
				expect(display.x).toBeGreaterThanOrEqual(0);
				expect(display.x).toBeLessThan(5);
				expect(display.z).toBeGreaterThanOrEqual(0);
				expect(display.z).toBeLessThan(MAX_RANGE + 1);
			}
			for (const row of diagramOf(moveId).marks) {
				expect(row).toHaveLength(5);
			}
		}
	});

	it('marks only the cells the next milestone adds', () => {
		const line = createMoveDiagram(
			{ shape: 'line', length: 2 },
			{ shape: 'line', length: 3 }
		).marks.map((row) => row[2]);
		expect(line).toEqual([null, 'added', 'affected', 'affected', 'actor']);

		const same = createMoveDiagram({ shape: 'arc' }, { shape: 'arc' });
		expect(same).toEqual(createMoveDiagram({ shape: 'arc' }));
	});

	it('grows a row when a move reaches beyond the usual board', () => {
		const { rows, actor, marks } = createMoveDiagram(
			{ shape: 'single', range: 4 },
			{ shape: 'single', range: 5 }
		);
		expect({ rows, actor }).toEqual({ rows: 6, actor: { x: 2, z: 5 } });
		expect(marks.map((row) => row[2])).toEqual(['added', 'affected', 'aim', 'aim', 'aim', 'actor']);
	});
});
