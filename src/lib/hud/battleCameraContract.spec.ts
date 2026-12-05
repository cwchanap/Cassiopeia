import { describe, expect, test } from 'vitest';
import { battleLayout } from './layout';
import {
	BATTLE_FOCUS_LIMIT,
	BATTLE_HEAD_ANCHOR_HEIGHT,
	battleCameraFocus,
	computeWuxiaCameraPose,
	projectWorldToScreen,
	screenDirectionToWorld,
	unprojectToGround,
	type WuxiaViewport
} from '$lib/game/render/camera';
import {
	SECT_TRAINING_YARD_CELL_SIZE,
	SECT_TRAINING_YARD_ORIGIN,
	sectTrainingYardCellCentre,
	type Cell
} from '$lib/game/simulation/battle';

describe('battle clear-field framing', () => {
	const viewports: WuxiaViewport[] = [
		{ width: 960, height: 640 },
		{ width: 1180, height: 720 },
		{ width: 1600, height: 900 }
	];
	const corners: Cell[] = [
		{ x: 0, z: 0 },
		{ x: 7, z: 0 },
		{ x: 0, z: 7 },
		{ x: 7, z: 7 }
	];
	const focusExtremes = [
		{ x: 0, z: 0 },
		{ x: BATTLE_FOCUS_LIMIT, z: 0 },
		{ x: -BATTLE_FOCUS_LIMIT, z: 0 },
		{ x: 0, z: BATTLE_FOCUS_LIMIT },
		{ x: 0, z: -BATTLE_FOCUS_LIMIT },
		{ x: BATTLE_FOCUS_LIMIT * Math.SQRT1_2, z: BATTLE_FOCUS_LIMIT * Math.SQRT1_2 },
		{ x: -BATTLE_FOCUS_LIMIT * Math.SQRT1_2, z: -BATTLE_FOCUS_LIMIT * Math.SQRT1_2 },
		{ x: BATTLE_FOCUS_LIMIT * Math.SQRT1_2, z: -BATTLE_FOCUS_LIMIT * Math.SQRT1_2 },
		{ x: -BATTLE_FOCUS_LIMIT * Math.SQRT1_2, z: BATTLE_FOCUS_LIMIT * Math.SQRT1_2 }
	];
	const boardPoint = (cell: Cell) => sectTrainingYardCellCentre(cell);
	const boardCorner = (cell: Cell) => ({
		x: SECT_TRAINING_YARD_ORIGIN.x + (cell.x === 0 ? 0 : 8 * SECT_TRAINING_YARD_CELL_SIZE),
		z: SECT_TRAINING_YARD_ORIGIN.z + (cell.z === 0 ? 0 : 8 * SECT_TRAINING_YARD_CELL_SIZE)
	});

	function framedPose(viewport: WuxiaViewport, active: { x: number; z: number }) {
		return computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: { x: 0, z: 0 },
			viewport,
			battle: {
				centre: { x: 0, z: 0 },
				active: { x: active.x, z: active.z },
				width: 8 * SECT_TRAINING_YARD_CELL_SIZE,
				depth: 8 * SECT_TRAINING_YARD_CELL_SIZE,
				insets: battleLayout(viewport).insets
			}
		});
	}

	test.each(viewports)(
		'keeps all 64 cell centres, corners and head anchors inside the clear rect at $width x $height',
		(viewport) => {
			const { clear, insets } = battleLayout(viewport);
			const cells: Cell[] = [];
			for (let x = 0; x < 8; x += 1) {
				for (let z = 0; z < 8; z += 1) cells.push({ x, z });
			}

			for (const active of focusExtremes) {
				const pose = framedPose(viewport, active);
				expect(pose.viewHeight).toBeGreaterThanOrEqual(22);

				for (const cell of cells) {
					const centre = boardPoint(cell);
					const ground = projectWorldToScreen({ ...centre, y: 0 }, pose, viewport);
					expect(ground.inView).toBe(true);
					expect(ground.x).toBeGreaterThanOrEqual(clear.left - 1e-6);
					expect(ground.x).toBeLessThanOrEqual(clear.right + 1e-6);
					expect(ground.y).toBeGreaterThanOrEqual(clear.top - 1e-6);
					expect(ground.y).toBeLessThanOrEqual(clear.bottom - insets.markerMargin + 1e-6);

					const head = projectWorldToScreen(
						{ ...centre, y: BATTLE_HEAD_ANCHOR_HEIGHT },
						pose,
						viewport
					);
					expect(head.x).toBeGreaterThanOrEqual(clear.left - 1e-6);
					expect(head.x).toBeLessThanOrEqual(clear.right + 1e-6);
					expect(head.y).toBeGreaterThanOrEqual(clear.top + insets.headroom - 1e-6);
					expect(head.y).toBeLessThanOrEqual(clear.bottom + 1e-6);

					const roundTrip = unprojectToGround(ground, pose, viewport);
					expect(roundTrip?.x).toBeCloseTo(centre.x, 8);
					expect(roundTrip?.z).toBeCloseTo(centre.z, 8);
				}

				for (const cell of corners) {
					const corner = boardCorner(cell);
					const ground = projectWorldToScreen({ ...corner, y: 0 }, pose, viewport);
					expect(ground.x).toBeGreaterThanOrEqual(clear.left - 1e-6);
					expect(ground.x).toBeLessThanOrEqual(clear.right + 1e-6);
					expect(ground.y).toBeGreaterThanOrEqual(clear.top - 1e-6);
					expect(ground.y).toBeLessThanOrEqual(clear.bottom - insets.markerMargin + 1e-6);

					const head = projectWorldToScreen(
						{ ...corner, y: BATTLE_HEAD_ANCHOR_HEIGHT },
						pose,
						viewport
					);
					expect(head.x).toBeGreaterThanOrEqual(clear.left - 1e-6);
					expect(head.x).toBeLessThanOrEqual(clear.right + 1e-6);
					expect(head.y).toBeGreaterThanOrEqual(clear.top + insets.headroom - 1e-6);
					expect(head.y).toBeLessThanOrEqual(clear.bottom + 1e-6);
				}

				// The topmost ground cell is (0, 0); its head anchor plus plate headroom stays clear.
				const topHead = projectWorldToScreen(
					{ ...boardPoint({ x: 0, z: 0 }), y: BATTLE_HEAD_ANCHOR_HEIGHT },
					pose,
					viewport
				);
				expect(topHead.y).toBeGreaterThanOrEqual(clear.top + insets.headroom - 1e-6);
			}
		}
	);

	test('does not shift the board horizontally at 1600 x 900', () => {
		const viewport = { width: 1600, height: 900 };
		const right = screenDirectionToWorld(1, 0);

		for (const active of focusExtremes) {
			const pose = framedPose(viewport, active);
			const follow = battleCameraFocus({ x: 0, z: 0 }, active);
			const offsetX = pose.target.x - follow.x;
			const offsetZ = pose.target.z - follow.z;

			expect(offsetX * right.x + offsetZ * right.z).toBeCloseTo(0, 8);
		}
	});
});
