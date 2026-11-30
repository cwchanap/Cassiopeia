import { screenDirectionToWorld } from '$lib/game/render/camera';
import type { Vec2 } from '$lib/game/simulation/types';
import { holdKeys, type KeyControl } from './heldKeys';

export type DashDriverOptions = {
	control: KeyControl;
	marker: Vec2;
	/** Absolute performance.now-style deadline for the whole staged dash. */
	deadline: number;
	waitTick: () => Promise<void>;
	readPosition: () => Promise<Vec2>;
	waitForReady: () => Promise<void>;
	now?: () => number;
	description?: string;
};

export class KeyboardMutationUncertainError extends Error {
	constructor(description: string) {
		super(`Keyboard state uncertain during dash: ${description}`);
		this.name = 'KeyboardMutationUncertainError';
	}
}

const HEADING_KEY = 'd';
const HEADING = screenDirectionToWorld(1, 0);
// 4440 measured ~0.42 m of walking from the last position sample to Space delivery plus ~0.21 m
// on the consuming dash frame. At 0.9 m the marker is still 0.27 m ahead when the dash starts;
// at the old 0.2 m it could be 0.64 m past, outside the 1 m radius with a 0.9 m side offset.
const LAUNCH_MIN_ALONG = 0.9;
const LAUNCH_MAX_ALONG = 2.0;
const LATERAL_LIMIT = 0.9;
const BACK_ALONG = 1.6;

type Relative = { rx: number; rz: number; along: number; side: number };

function relative(marker: Vec2, position: Vec2): Relative {
	const rx = marker.x - position.x;
	const rz = marker.z - position.z;
	return {
		rx,
		rz,
		along: rx * HEADING.x + rz * HEADING.z,
		side: HEADING.x * rz - HEADING.z * rx
	};
}

const inWindow = (g: Relative) =>
	g.along >= LAUNCH_MIN_ALONG && g.along <= LAUNCH_MAX_ALONG && Math.abs(g.side) <= LATERAL_LIMIT;

/**
 * Bound every keyboard mutation by the same deadline. If an operation cannot settle, mark the
 * keyboard uncertain and throw a terminal error: the caller must tear the page down instead of
 * retrying or claiming the keys were released. A late delivery is then sent to a page no caller
 * reuses.
 */
function boundedControl(
	control: KeyControl,
	deadline: number,
	now: () => number,
	description: string
): KeyControl {
	let uncertain = false;
	const run = async (operation: (key: string) => Promise<void>, key: string) => {
		if (uncertain) throw new KeyboardMutationUncertainError(description);
		const remaining = deadline - now();
		if (remaining <= 0) {
			uncertain = true;
			throw new KeyboardMutationUncertainError(description);
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		const expired = new Promise<never>((_, reject) => {
			timer = setTimeout(() => {
				uncertain = true;
				reject(new KeyboardMutationUncertainError(description));
			}, remaining);
		});
		try {
			await Promise.race([operation(key), expired]);
		} catch (error) {
			uncertain = true;
			throw error;
		} finally {
			clearTimeout(timer);
		}
	};
	return {
		down: (key) => run(control.down, key),
		up: (key) => run(control.up, key)
	};
}

/**
 * Stage and launch one real dash under a single absolute deadline.
 *
 * The final approach uses one native movement key (d, northeast), so releasing it cannot leave a
 * transient single-key heading as the w+d chord can. The launch is then validated against the
 * actual dash segment: the marker must lie ahead within the dash reach and within the marker
 * radius of the single-key heading. The stationary Space has no direction held; the simulation
 * dashes along that established heading.
 *
 * Lateral steering stops on a signed centerline crossing or the launch tolerance, releases, and
 * replans. Every frame/read/press and every keydown/keyup is bounded. A keyboard operation that
 * cannot settle throws KeyboardMutationUncertainError so the caller can close the page instead of
 * retrying or scheduling a late Space.
 */
export async function driveDash(options: DashDriverOptions): Promise<void> {
	const {
		control,
		marker,
		deadline,
		waitTick,
		readPosition,
		waitForReady,
		now = () => performance.now(),
		description = 'dash'
	} = options;
	const timedOut = () => new Error(`Dash staging timed out: ${description}`);
	const keyboard = boundedControl(control, deadline, now, description);

	const checkDeadline = () => {
		if (now() >= deadline) throw timedOut();
	};

	const bounded = <T>(work: Promise<T>): Promise<T> => {
		const remaining = deadline - now();
		if (remaining <= 0) {
			work.catch(() => {});
			return Promise.reject(timedOut());
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		const expired = new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(timedOut()), remaining);
		});
		// Observe a result that arrives after the race settled, so it cannot become unhandled.
		work.catch(() => {});
		return Promise.race([work, expired]).finally(() => clearTimeout(timer));
	};

	const pulse = async (keys: string[], stop: (next: Relative) => boolean) => {
		await holdKeys(keyboard, keys, async () => {
			await bounded(waitTick());
			for (;;) {
				checkDeadline();
				const position = await bounded(readPosition());
				if (stop(relative(marker, position))) return;
				await bounded(waitTick());
			}
		});
	};

	const pressSpace = async () => {
		checkDeadline();
		await keyboard.down('Space');
		await keyboard.up('Space');
	};

	checkDeadline();
	await bounded(waitForReady());

	for (;;) {
		checkDeadline();
		const position = await bounded(readPosition());
		const g = relative(marker, position);

		if (Math.abs(g.side) > LATERAL_LIMIT) {
			// Steering is perpendicular to screen-right; the signed side chooses s/w.
			const initialSide = g.side;
			await pulse(
				[g.side > 0 ? 's' : 'w'],
				(next) =>
					Math.abs(next.side) <= LATERAL_LIMIT || Math.sign(next.side) !== Math.sign(initialSide)
			);
			continue;
		}

		if (g.along < LAUNCH_MIN_ALONG) {
			await pulse(['a'], (next) => next.along >= BACK_ALONG);
			continue;
		}

		// Single-key heading approach. Launch while that one key is still held, then release.
		let launched = false;
		await holdKeys(keyboard, [HEADING_KEY], async () => {
			await bounded(waitTick());
			for (;;) {
				checkDeadline();
				const next = relative(marker, await bounded(readPosition()));
				if (inWindow(next)) {
					await pressSpace();
					launched = true;
					return;
				}
				if (next.along < LAUNCH_MIN_ALONG) return;
				await bounded(waitTick());
			}
		});
		if (launched) return;
	}
}
