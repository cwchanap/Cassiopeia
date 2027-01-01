// Node needs the attribute: the browser journeys play battles in the test process too.
import layout from '../world-layout.json' with { type: 'json' };
import type { Vec2 } from './types';

export const WORLD_BOUNDS = layout.bounds;
export const INTERACT_RANGE = 1.5;
export const DASH_COOLDOWN = 1.2;
export const PLAYER_SPEED = 4.2;
export const DASH_DISTANCE = 2.15;
export const DASH_MARKER_RADIUS = 1;
const BODY_RADIUS = 0.28;

export function distance(a: Vec2, b: Vec2): number {
	const dx = a.x - b.x;
	const dz = a.z - b.z;
	return Math.hypot(dx, dz);
}

export function distanceToSegment(point: Vec2, from: Vec2, to: Vec2): number {
	const dx = to.x - from.x;
	const dz = to.z - from.z;
	const lengthSquared = dx * dx + dz * dz;
	if (lengthSquared === 0) {
		return distance(point, from);
	}
	const t = Math.max(
		0,
		Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / lengthSquared)
	);
	return distance(point, { x: from.x + t * dx, z: from.z + t * dz });
}

export function normaliseMove(x: number, z: number): Vec2 {
	const length = Math.hypot(x, z);
	if (length <= 1) {
		return { x, z };
	}

	return { x: x / length, z: z / length };
}

export function cooldown(value: number, deltaTime: number): number {
	return Math.max(0, value - deltaTime);
}

export function buildingFootprint(building: { width: number; depth: number; turn: number }): {
	width: number;
	depth: number;
} {
	return building.turn % 2
		? { width: building.depth, depth: building.width }
		: { width: building.width, depth: building.depth };
}

const obstacles = [
	...layout.buildings.map((building) => {
		const footprint = buildingFootprint(building);
		return {
			x: building.x,
			z: building.z,
			width: footprint.width + (building.turn % 2 ? 0.3 : 0.25),
			depth: footprint.depth + (building.turn % 2 ? 0.25 : 0.3)
		};
	}),
	...layout.walls,
	...layout.props,
	...layout.trees.map((tree) => ({ ...tree, width: 0.4, depth: 0.4 }))
];

export function regionAt(position: Vec2): string | null {
	const region = layout.regions.find(
		(entry) =>
			Math.abs(position.x - entry.x) <= entry.width / 2 &&
			Math.abs(position.z - entry.z) <= entry.depth / 2
	);
	return region?.name ?? null;
}

export function canStandAt(position: Vec2): boolean {
	const { x, z } = position;
	if (
		x < WORLD_BOUNDS.minX ||
		x > WORLD_BOUNDS.maxX ||
		z < WORLD_BOUNDS.minZ ||
		z > WORLD_BOUNDS.maxZ
	)
		return false;
	if (
		obstacles.some(
			(box) =>
				Math.abs(x - box.x) < box.width / 2 + BODY_RADIUS &&
				Math.abs(z - box.z) < box.depth / 2 + BODY_RADIUS
		)
	)
		return false;
	const river = layout.river;
	return (
		x <= river.minX - BODY_RADIUS ||
		x >= river.maxX + BODY_RADIUS ||
		layout.bridges.some((bridge) => Math.abs(z - bridge.z) <= bridge.width / 2 - BODY_RADIUS)
	);
}

/** Short steps also stop a dash crossing a thin wall or a river bank. */
export function moveThroughWorld(from: Vec2, to: Vec2): Vec2 {
	const target = {
		x: Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, to.x)),
		z: Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, to.z))
	};
	const steps = Math.max(1, Math.ceil(Math.hypot(target.x - from.x, target.z - from.z) / 0.15));
	const dx = (target.x - from.x) / steps;
	const dz = (target.z - from.z) / steps;
	const position = { ...from };
	for (let i = 0; i < steps; i++) {
		const x = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, position.x + dx));
		if (canStandAt({ x, z: position.z })) position.x = x;
		const z = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, position.z + dz));
		if (canStandAt({ x: position.x, z })) position.z = z;
	}
	return position;
}
