import type { GameModeKind, Vec2 } from '$lib/game/simulation/types';

/** The deployment and combat phases reserve different HUD bands around the same board. */
export type BattlePhase = 'deployment' | 'combat';

/**
 * A battle phase switch replaces the whole HUD reservation, so the next battle pose must be
 * seeded instead of eased through an unsafe clear rectangle.
 */
export function battlePhaseNeedsSeed(
	previous: BattlePhase | null,
	next: BattlePhase | null
): boolean {
	return previous !== null && next !== null && previous !== next;
}

/** CSS-pixel HUD bands the battle board must clear, plus plate/marker headroom. */
export type BattleCameraInsets = {
	left: number;
	top: number;
	right: number;
	bottom: number;
	/** Reserved above head anchors for HP plates and the active marker. */
	headroom: number;
	/** Reserved below the board for the active marker. */
	markerMargin: number;
};

export type WuxiaCameraPoseInput = {
	mode: GameModeKind;
	playerPosition: Vec2;
	/** Viewport used to fit battle framing without changing the fixed orientation. */
	viewport?: WuxiaViewport;
	/** Board centre, dimensions, active fighter and clear-field insets for battle framing. */
	battle?: {
		centre: Vec2;
		active: Vec2;
		width: number;
		depth: number;
		insets?: BattleCameraInsets;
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
/** Fighter head anchor used for plate clearance; plate/marker headroom is CSS-pixel insets. */
export const BATTLE_HEAD_ANCHOR_HEIGHT = 1.95;
const EMPTY_BATTLE_INSETS: BattleCameraInsets = {
	left: 0,
	top: 0,
	right: 0,
	bottom: 0,
	headroom: 0,
	markerMargin: 0
};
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
	if (input.mode === 'battle' && input.battle) {
		return battleWuxiaCameraPose(input.battle, input.viewport);
	}

	return cameraPoseAt(
		input.playerPosition,
		input.mode === 'battle' ? BATTLE_VIEW_HEIGHT : EXPLORATION_VIEW_HEIGHT
	);
}

function battleWuxiaCameraPose(
	battle: NonNullable<WuxiaCameraPoseInput['battle']>,
	viewport?: WuxiaViewport
): WuxiaCameraPose {
	const follow = battleCameraFocus(battle.centre, battle.active);
	if (!viewport || viewport.width <= 0 || viewport.height <= 0) {
		return cameraPoseAt(follow, BATTLE_VIEW_HEIGHT);
	}

	const insets = battle.insets ?? EMPTY_BATTLE_INSETS;
	const clearWidth = Math.max(1, viewport.width - insets.left - insets.right);
	const clearHeight = Math.max(1, viewport.height - insets.top - insets.bottom);
	const usableHeight = Math.max(1, clearHeight - insets.headroom - insets.markerMargin);
	// Board half extents plus the full bounded follow offset on each fixed camera axis.
	const halfRight =
		projectedHalfExtent(CAMERA_RIGHT, battle.width, battle.depth) +
		BATTLE_FOCUS_LIMIT * Math.hypot(CAMERA_RIGHT.x, CAMERA_RIGHT.z);
	const halfUp =
		projectedHalfExtent(CAMERA_UP, battle.width, battle.depth) +
		BATTLE_FOCUS_LIMIT * Math.hypot(CAMERA_UP.x, CAMERA_UP.z);
	const headUp = CAMERA_UP.y * (BATTLE_HEAD_ANCHOR_HEIGHT - CAMERA_TARGET_HEIGHT);
	const groundDrop = CAMERA_UP.y * CAMERA_TARGET_HEIGHT;
	const viewHeight = Math.max(
		BATTLE_VIEW_HEIGHT,
		(2 * halfRight * viewport.height) / clearWidth,
		((2 * halfUp + headUp + groundDrop) * viewport.height) / usableHeight
	);
	const scale = viewport.height / viewHeight;

	// Keep the preferred viewport centre unless the projected board overflows a clear edge.
	const halfRightPixels = halfRight * scale;
	const minCentre = insets.left + halfRightPixels;
	const maxCentre = viewport.width - insets.right - halfRightPixels;
	const preferredCentre = viewport.width / 2;
	const contentCentre =
		minCentre > maxCentre
			? (minCentre + maxCentre) / 2
			: Math.min(Math.max(preferredCentre, minCentre), maxCentre);
	const horizontalShift = preferredCentre - contentCentre;

	// Centre the board plus headroom in the clear band; the fixed camera forward axis shifts only
	// vertically on screen, so horizontal clamping stays independent of the vertical fit. Ground
	// sits below the 1.2 m camera target by its projected target height.
	const topExtent = (halfUp + headUp) * scale + insets.headroom;
	const bottomExtent = (halfUp + groundDrop) * scale + insets.markerMargin;
	const contentCentreY = viewport.height / 2 + (bottomExtent - topExtent) / 2;
	const clearCentreY = insets.top + clearHeight / 2;
	const verticalShift = clearCentreY - contentCentreY;
	const forward = {
		x: -CAMERA_UP.x / Math.hypot(CAMERA_UP.x, CAMERA_UP.z),
		z: -CAMERA_UP.z / Math.hypot(CAMERA_UP.x, CAMERA_UP.z)
	};
	const forwardUp = CAMERA_UP.x * forward.x + CAMERA_UP.z * forward.z;
	const horizontalOffset = horizontalShift / scale;

	return cameraPoseAt(
		{
			x:
				follow.x +
				CAMERA_RIGHT.x * horizontalOffset +
				forward.x * (verticalShift / (forwardUp * scale)),
			z:
				follow.z +
				CAMERA_RIGHT.z * horizontalOffset +
				forward.z * (verticalShift / (forwardUp * scale))
		},
		viewHeight
	);
}

function cameraPoseAt(focus: Vec2, viewHeight: number): WuxiaCameraPose {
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
		viewHeight
	};
}

function projectedHalfExtent(axis: WuxiaCameraPoint, width: number, depth: number): number {
	return (Math.abs(axis.x) * width + Math.abs(axis.z) * depth) / 2;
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
