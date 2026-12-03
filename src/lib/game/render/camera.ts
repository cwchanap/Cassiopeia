import type { GameModeKind, Vec2 } from '$lib/game/simulation/types';

export type WuxiaCameraPoseInput = {
	mode: GameModeKind;
	playerPosition: Vec2;
	/** Viewport used to fit battle framing without changing the fixed orientation. */
	viewport?: WuxiaViewport;
	/** Board centre, dimensions and active fighter for the battle's bounded focus follow. */
	battle?: {
		centre: Vec2;
		active: Vec2;
		width: number;
		depth: number;
	} | null;
};

export type WuxiaCameraPoint = {
	x: number;
	y: number;
	z: number;
};

export type WuxiaCameraPose = {
	position: WuxiaCameraPoint;
	target: WuxiaCameraPoint;
	viewHeight: number;
};

export type WuxiaViewport = {
	width: number;
	height: number;
};

export type WuxiaCameraFrustum = {
	left: number;
	right: number;
	top: number;
	bottom: number;
	near: number;
	far: number;
};

export type WuxiaScreenPoint = {
	x: number;
	y: number;
	inView: boolean;
};

export const CAMERA_AZIMUTH = Math.PI / 4;

const CAMERA_PITCH = (35 * Math.PI) / 180;
// Orthographic framing comes from viewHeight; the eye must sit far enough back for authored
// foreground roof detail (Cloudrest Hall ridge) to clear the near plane at reachable map edges.
const CAMERA_DISTANCE = 22;
const CAMERA_TARGET_HEIGHT = 1.2;
const EXPLORATION_VIEW_HEIGHT = 14;
const BATTLE_VIEW_HEIGHT = 22;
export const BATTLE_FOCUS_LIMIT = 0.8;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 160;
const CAMERA_FOLLOW_PER_FRAME = 0.12;
const WORLD_UP = { x: 0, y: 1, z: 0 };
const SIN_AZIMUTH = Math.sin(CAMERA_AZIMUTH);
const COS_AZIMUTH = Math.cos(CAMERA_AZIMUTH);
const CAMERA_OFFSET = {
	x: Math.cos(CAMERA_PITCH) * SIN_AZIMUTH * CAMERA_DISTANCE,
	y: Math.sin(CAMERA_PITCH) * CAMERA_DISTANCE,
	z: Math.cos(CAMERA_PITCH) * COS_AZIMUTH * CAMERA_DISTANCE
};
// The view never rotates, so the camera basis is fixed for every pose.
const CAMERA_BACKWARD = normalise(CAMERA_OFFSET);
const CAMERA_RIGHT = normalise(cross(WORLD_UP, CAMERA_BACKWARD));
const CAMERA_UP = cross(CAMERA_BACKWARD, CAMERA_RIGHT);

export function computeWuxiaCameraPose(input: WuxiaCameraPoseInput): WuxiaCameraPose {
	const focus =
		input.mode === 'battle' && input.battle
			? battleCameraFocus(input.battle.centre, input.battle.active)
			: input.playerPosition;

	return {
		position: {
			x: focus.x + CAMERA_OFFSET.x,
			y: CAMERA_TARGET_HEIGHT + CAMERA_OFFSET.y,
			z: focus.z + CAMERA_OFFSET.z
		},
		target: {
			x: focus.x,
			y: CAMERA_TARGET_HEIGHT,
			z: focus.z
		},
		viewHeight:
			input.mode === 'battle' && input.battle
				? battleViewHeight(input.battle.width, input.battle.depth, input.viewport)
				: input.mode === 'battle'
					? BATTLE_VIEW_HEIGHT
					: EXPLORATION_VIEW_HEIGHT
	};
}

/**
 * Minimum battle height that keeps the whole board plus the bounded follow offset inside the
 * fixed camera axes. Portrait viewports need more height because orthographic width scales with aspect.
 */
function battleViewHeight(
	boardWidth: number,
	boardDepth: number,
	viewport?: WuxiaViewport
): number {
	if (!viewport) return BATTLE_VIEW_HEIGHT;
	const aspect = viewport.width > 0 && viewport.height > 0 ? viewport.width / viewport.height : 1;
	const groundDiagonal = (boardWidth + boardDepth) / Math.SQRT2;
	const followDiameter = BATTLE_FOCUS_LIMIT * 2;
	const horizontalHeight = (groundDiagonal + followDiameter) / aspect;
	const verticalHeight = Math.sin(CAMERA_PITCH) * (groundDiagonal + followDiameter);
	return Math.max(BATTLE_VIEW_HEIGHT, horizontalHeight, verticalHeight);
}

/** Keeps the battle camera near the board centre instead of chasing a fighter across the grid. */
export function battleCameraFocus(centre: Vec2, active: Vec2, limit = BATTLE_FOCUS_LIMIT): Vec2 {
	const dx = active.x - centre.x;
	const dz = active.z - centre.z;
	const distance = Math.hypot(dx, dz);
	if (distance <= limit || distance === 0) return { ...active };
	return {
		x: centre.x + (dx / distance) * limit,
		z: centre.z + (dz / distance) * limit
	};
}

/** Frame-rate independent equivalent of the original per-frame follow factor. */
export function cameraFollowFactor(deltaTime: number): number {
	return 1 - Math.pow(1 - CAMERA_FOLLOW_PER_FRAME, deltaTime * 60);
}

export function followCameraPose(
	current: WuxiaCameraPose | null,
	desired: WuxiaCameraPose,
	factor: number
): WuxiaCameraPose {
	if (!current) return desired;

	const target = {
		x: current.target.x + (desired.target.x - current.target.x) * factor,
		y: current.target.y + (desired.target.y - current.target.y) * factor,
		z: current.target.z + (desired.target.z - current.target.z) * factor
	};

	return {
		position: {
			x: target.x + desired.position.x - desired.target.x,
			y: target.y + desired.position.y - desired.target.y,
			z: target.z + desired.position.z - desired.target.z
		},
		target,
		viewHeight: current.viewHeight + (desired.viewHeight - current.viewHeight) * factor
	};
}

export function screenDirectionToWorld(right: number, down: number): Vec2 {
	return {
		x: right * COS_AZIMUTH + down * SIN_AZIMUTH,
		z: -right * SIN_AZIMUTH + down * COS_AZIMUTH
	};
}

export function worldDirectionToScreen(x: number, z: number): { right: number; down: number } {
	return {
		right: x * COS_AZIMUTH - z * SIN_AZIMUTH,
		down: x * SIN_AZIMUTH + z * COS_AZIMUTH
	};
}

export function orthoFrustum(pose: WuxiaCameraPose, viewport: WuxiaViewport): WuxiaCameraFrustum {
	const aspect = viewport.width > 0 && viewport.height > 0 ? viewport.width / viewport.height : 1;
	const halfHeight = pose.viewHeight / 2;
	const halfWidth = halfHeight * aspect;

	return {
		left: -halfWidth,
		right: halfWidth,
		top: halfHeight,
		bottom: -halfHeight,
		near: CAMERA_NEAR,
		far: CAMERA_FAR
	};
}

export function projectWorldToScreen(
	point: WuxiaCameraPoint,
	pose: WuxiaCameraPose,
	viewport: WuxiaViewport
): WuxiaScreenPoint {
	if (viewport.width <= 0 || viewport.height <= 0) {
		return { x: 0, y: 0, inView: false };
	}

	const frustum = orthoFrustum(pose, viewport);
	const relative = subtract(point, pose.position);
	const viewX = dot(relative, CAMERA_RIGHT);
	const viewY = dot(relative, CAMERA_UP);
	const depth = -dot(relative, CAMERA_BACKWARD);
	const inView =
		viewX >= frustum.left &&
		viewX <= frustum.right &&
		viewY >= frustum.bottom &&
		viewY <= frustum.top &&
		depth >= frustum.near &&
		depth <= frustum.far;
	const ndcX = (2 * viewX - (frustum.right + frustum.left)) / (frustum.right - frustum.left);
	const ndcY = (2 * viewY - (frustum.top + frustum.bottom)) / (frustum.top - frustum.bottom);

	return {
		x: ((ndcX + 1) / 2) * viewport.width,
		y: ((1 - ndcY) / 2) * viewport.height,
		inView
	};
}

export function unprojectToGround(
	point: { x: number; y: number },
	pose: WuxiaCameraPose,
	viewport: WuxiaViewport
): Vec2 | null {
	if (
		viewport.width <= 0 ||
		viewport.height <= 0 ||
		!Number.isFinite(point.x) ||
		!Number.isFinite(point.y) ||
		point.x < 0 ||
		point.x > viewport.width ||
		point.y < 0 ||
		point.y > viewport.height
	) {
		return null;
	}

	const frustum = orthoFrustum(pose, viewport);
	const x = frustum.left + (point.x / viewport.width) * (frustum.right - frustum.left);
	const y = frustum.top - (point.y / viewport.height) * (frustum.top - frustum.bottom);
	const origin = {
		x: pose.position.x + CAMERA_RIGHT.x * x + CAMERA_UP.x * y,
		y: pose.position.y + CAMERA_RIGHT.y * x + CAMERA_UP.y * y,
		z: pose.position.z + CAMERA_RIGHT.z * x + CAMERA_UP.z * y
	};
	const depth = origin.y / CAMERA_BACKWARD.y;
	if (depth < frustum.near || depth > frustum.far) return null;
	return {
		x: origin.x - CAMERA_BACKWARD.x * depth,
		z: origin.z - CAMERA_BACKWARD.z * depth
	};
}

function subtract(a: WuxiaCameraPoint, b: WuxiaCameraPoint): WuxiaCameraPoint {
	return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: WuxiaCameraPoint, b: WuxiaCameraPoint): number {
	return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: WuxiaCameraPoint, b: WuxiaCameraPoint): WuxiaCameraPoint {
	return {
		x: a.y * b.z - a.z * b.y,
		y: a.z * b.x - a.x * b.z,
		z: a.x * b.y - a.y * b.x
	};
}

function normalise(value: WuxiaCameraPoint): WuxiaCameraPoint {
	const length = Math.hypot(value.x, value.y, value.z);
	return { x: value.x / length, y: value.y / length, z: value.z / length };
}
