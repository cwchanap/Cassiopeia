import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screenDirectionToWorld } from '$lib/game/render/camera';
import type { Vec2 } from '$lib/game/simulation/types';
import { driveDash, KeyboardMutationUncertainError } from './dashDriver';
import type { KeyControl } from './heldKeys';

const MARKER = { x: 0, z: -6.5 };
const HEADING = screenDirectionToWorld(1, 0);
const DASH = 2.15;
const TIMEOUT = 1000;
const MOVEMENT = ['w', 'a', 's', 'd'];

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(0);
});

afterEach(() => {
	vi.useRealTimers();
});

function distanceToSegment(point: Vec2, from: Vec2, to: Vec2): number {
	const dx = to.x - from.x;
	const dz = to.z - from.z;
	const lengthSquared = dx * dx + dz * dz;
	const t =
		lengthSquared === 0
			? 0
			: Math.max(
					0,
					Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / lengthSquared)
				);
	return Math.hypot(point.x - (from.x + t * dx), point.z - (from.z + t * dz));
}

function makeGame(
	initial: Vec2,
	{
		steps = [0.5],
		frameBetweenReleases = false,
		advanceOnSpace = true,
		spaceDelaySteps = 0
	}: {
		steps?: number[];
		frameBetweenReleases?: boolean;
		advanceOnSpace?: boolean;
		spaceDelaySteps?: number;
	} = {}
) {
	const position = { ...initial };
	const held = new Set<string>();
	let heading = 0;
	let tick = 0;
	const dashes: { from: Vec2; to: Vec2; heading: number }[] = [];
	const spaceMovement: string[][] = [];
	let progress = 0;

	const waitTick = async () => {
		let right = 0;
		let down = 0;
		if (held.has('d')) right += 1;
		if (held.has('a')) right -= 1;
		if (held.has('s')) down += 1;
		if (held.has('w')) down -= 1;
		const move = screenDirectionToWorld(right, down);
		const length = Math.hypot(move.x, move.z);
		if (length > 0) {
			const step = steps[Math.min(tick++, steps.length - 1)];
			const dx = move.x / length;
			const dz = move.z / length;
			position.x += dx * step;
			position.z += dz * step;
			heading = Math.atan2(dx, dz);
		}
	};

	const down = vi.fn(async (key: string) => {
		if (key === 'Space') {
			const movement = [...held].filter((entry) => MOVEMENT.includes(entry));
			spaceMovement.push(movement);
			if (movement.every((entry) => entry === 'd')) {
				for (let frame = 0; frame < spaceDelaySteps; frame++) {
					const step = steps[Math.min(tick++, steps.length - 1)];
					position.x += HEADING.x * step;
					position.z += HEADING.z * step;
					heading = Math.atan2(HEADING.x, HEADING.z);
				}
				const from = { ...position };
				position.x += Math.sin(heading) * DASH;
				position.z += Math.cos(heading) * DASH;
				dashes.push({ from, to: { ...position }, heading });
				if (advanceOnSpace && distanceToSegment(MARKER, from, { ...position }) <= 1) {
					progress += 1;
				}
			}
		}
		held.add(key);
	});
	const up = vi.fn(async (key: string) => {
		held.delete(key);
		if (frameBetweenReleases && MOVEMENT.includes(key)) await waitTick();
	});

	return {
		position,
		held,
		dashes,
		spaceMovement,
		get heading() {
			return heading;
		},
		get progress() {
			return progress;
		},
		control: { down, up },
		readPosition: vi.fn(async () => ({ ...position })),
		waitTick
	};
}

type Game = ReturnType<typeof makeGame>;

function start(
	game: Game,
	{
		deadline = TIMEOUT,
		control = game.control,
		waitTick = game.waitTick,
		readPosition = game.readPosition,
		waitForReady = vi.fn(async () => {})
	}: {
		deadline?: number;
		control?: KeyControl;
		waitTick?: () => Promise<void>;
		readPosition?: () => Promise<Vec2>;
		waitForReady?: () => Promise<void>;
	} = {}
) {
	return driveDash({
		control,
		marker: MARKER,
		deadline,
		now: () => Date.now(),
		waitTick,
		readPosition,
		waitForReady,
		description: 'marker'
	});
}

const stage = { x: MARKER.x - HEADING.x * 1.6, z: MARKER.z - HEADING.z * 1.6 };

describe('driveDash', () => {
	it('preserves the keyboard receiver when bounding key operations', async () => {
		const game = makeGame(stage);
		class Receiver {
			constructor(private readonly inner: KeyControl) {}
			async down(key: string): Promise<void> {
				await this.inner.down(key);
			}
			async up(key: string): Promise<void> {
				await this.inner.up(key);
			}
		}

		await expect(start(game, { control: new Receiver(game.control) })).resolves.toBeUndefined();
		expect(game.progress).toBe(1);
	});

	it('consumes Space on a controlled frame while the heading key is held', async () => {
		const game = makeGame(stage, { steps: [0.21] });
		let spacePending = false;
		const down = vi.fn(async (key: string) => {
			if (key === 'Space') spacePending = true;
			else await game.control.down(key);
		});
		const waitTick = async () => {
			await game.waitTick();
			if (!spacePending) return;
			spacePending = false;
			await game.control.down('Space');
		};

		await start(game, { control: { down, up: game.control.up }, waitTick });

		expect(game.progress).toBe(1);
		expect(game.spaceMovement).toEqual([['d']]);
		expect(game.held.size).toBe(0);
	});

	it('launches on the actual single-key heading with the heading key held', async () => {
		const game = makeGame(stage);
		await expect(start(game)).resolves.toBeUndefined();

		expect(game.dashes).toHaveLength(1);
		const dash = game.dashes[0];
		expect(dash.heading).toBeCloseTo(Math.atan2(HEADING.x, HEADING.z));
		expect(distanceToSegment(MARKER, dash.from, dash.to)).toBeLessThanOrEqual(1);
		expect(game.spaceMovement[0]).toEqual(['d']);
		expect(game.progress).toBe(1);
		expect(game.held.size).toBe(0);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('returns after a near-deadline Space so the caller can observe real progress', async () => {
		const game = makeGame(stage);
		const up = vi.fn(async (key: string) => {
			if (key === 'Space') {
				await new Promise<void>((resolve) => setTimeout(resolve, TIMEOUT - 1));
			}
			await game.control.up(key);
		});
		const waitTick = vi.fn(game.waitTick);
		const promise = start(game, { control: { down: game.control.down, up }, waitTick });
		const assertion = expect(promise).resolves.toBeUndefined();
		await vi.advanceTimersByTimeAsync(TIMEOUT);
		await assertion;

		// The caller, not the driver, proves ordered progress.
		expect(game.spaceMovement[0]).toEqual(['d']);
		expect(game.progress).toBe(1);
		expect(game.held.size).toBe(0);
		expect(waitTick).toHaveBeenCalledTimes(2);
	});

	it('leaves genuine no-progress to the caller and does not synthesize success', async () => {
		const game = makeGame(stage, { advanceOnSpace: false });
		const caller = async () => {
			await start(game);
			expect(game.progress).toBe(1);
		};
		await expect(caller()).rejects.toThrow();
		expect(game.spaceMovement).toHaveLength(1);
		expect(game.progress).toBe(0);
	});

	it('keeps the single-key heading across a frame interleaved with release', async () => {
		const game = makeGame(stage, { frameBetweenReleases: true });
		await expect(start(game)).resolves.toBeUndefined();

		expect(game.dashes).toHaveLength(1);
		expect(game.dashes[0].heading).toBeCloseTo(Math.atan2(HEADING.x, HEADING.z));
		expect(distanceToSegment(MARKER, game.dashes[0].from, game.dashes[0].to)).toBeLessThanOrEqual(
			1
		);
		expect(game.spaceMovement[0]).toEqual(['d']);
	});

	it('stops a lateral pulse on a signed crossing that skips the ±0.9 m window', async () => {
		const normal = { x: -HEADING.z, z: HEADING.x };
		const offset = {
			x: MARKER.x - HEADING.x * 3 + normal.x * 0.95,
			z: MARKER.z - HEADING.z * 3 + normal.z * 0.95
		};
		// First lateral pulse skips the new ±0.9 m window (0.95 -> -1.05); the return step is small.
		const game = makeGame(offset, { steps: [2.0, 0.5] });
		await expect(start(game)).resolves.toBeUndefined();

		expect(game.dashes).toHaveLength(1);
		expect(distanceToSegment(MARKER, game.dashes[0].from, game.dashes[0].to)).toBeLessThanOrEqual(
			1
		);
		expect(game.held.size).toBe(0);
	});

	it('times out with d held and refuses the keyup after the deadline', async () => {
		const game = makeGame(stage);
		const promise = start(game, { waitTick: () => new Promise<void>(() => {}) });

		const assertion = expect(promise).rejects.toThrow('Dash staging timed out');
		await vi.advanceTimersByTimeAsync(TIMEOUT);
		await assertion;

		expect(game.spaceMovement).toEqual([]);
		expect(game.control.up).not.toHaveBeenCalledWith('d');
		expect(game.held.has('d')).toBe(true);
	});

	it('times out a live read after d is down and does not send the keyup', async () => {
		const game = makeGame(stage);
		const actualRead = game.readPosition;
		let reads = 0;
		const readPosition = vi.fn(() => {
			reads += 1;
			return reads === 2 ? new Promise<Vec2>(() => {}) : actualRead();
		});
		const promise = start(game, { readPosition });

		const assertion = expect(promise).rejects.toThrow('Dash staging timed out');
		await vi.advanceTimersByTimeAsync(TIMEOUT);
		await assertion;

		expect(game.control.down).toHaveBeenCalledWith('d');
		expect(game.spaceMovement).toEqual([]);
		expect(game.control.up).not.toHaveBeenCalledWith('d');
		expect(game.held.has('d')).toBe(true);
	});

	it('launches before a rejected d keyup and reports the keyup failure', async () => {
		const game = makeGame(stage);
		const up = vi.fn(async (key: string) => {
			if (key === 'd') throw new Error('keyup rejected');
			await game.control.up(key);
		});
		const promise = start(game, { control: { down: game.control.down, up } });

		await expect(promise).rejects.toThrow('keyup rejected');
		expect(game.spaceMovement).toHaveLength(1);
		expect(game.dashes).toHaveLength(1);
		expect(game.progress).toBe(1);
	});

	it('launches before a stalled d keyup, then reports the uncertain release', async () => {
		const game = makeGame(stage);
		const up = vi.fn((key: string) =>
			key === 'd' ? new Promise<void>(() => {}) : game.control.up(key)
		);
		const promise = start(game, { control: { down: game.control.down, up } });

		const assertion = expect(promise).rejects.toBeInstanceOf(KeyboardMutationUncertainError);
		await vi.advanceTimersByTimeAsync(TIMEOUT);
		await assertion;

		expect(game.spaceMovement).toHaveLength(1);
		expect(game.dashes).toHaveLength(1);
		expect(game.progress).toBe(1);
	});

	it('marks a stalled movement keydown uncertain and never presses Space', async () => {
		const game = makeGame(stage);
		const down = vi.fn((key: string) =>
			key === 'd' ? new Promise<void>(() => {}) : game.control.down(key)
		);
		const promise = start(game, { control: { down, up: game.control.up } });

		const assertion = expect(promise).rejects.toBeInstanceOf(KeyboardMutationUncertainError);
		await vi.advanceTimersByTimeAsync(TIMEOUT);
		await assertion;

		expect(game.spaceMovement).toEqual([]);
		expect(game.dashes).toHaveLength(0);
	});

	it('ignores a live position that arrives after the deadline and does not press late', async () => {
		const game = makeGame(stage);
		const actualRead = game.readPosition;
		let reads = 0;
		let resolveLate!: (position: Vec2) => void;
		const readPosition = vi.fn(() => {
			reads += 1;
			return reads === 1
				? new Promise<Vec2>((resolve) => {
						resolveLate = resolve;
					})
				: actualRead();
		});
		const promise = start(game, { readPosition });

		const assertion = expect(promise).rejects.toThrow('Dash staging timed out');
		await vi.advanceTimersByTimeAsync(TIMEOUT);
		await assertion;

		resolveLate(stage);
		await Promise.resolve();

		expect(game.spaceMovement).toEqual([]);
		expect(game.dashes).toHaveLength(0);
	});

	it('requires forward margin for walking while Space delivery is pending', async () => {
		const normal = { x: -HEADING.z, z: HEADING.x };
		const edge = {
			x: MARKER.x - HEADING.x * 0.41 + normal.x * 0.8,
			z: MARKER.z - HEADING.z * 0.41 + normal.z * 0.8
		};
		const game = makeGame(edge, { steps: [0.21], spaceDelaySteps: 5 });
		const caller = async () => {
			await start(game);
			expect(game.progress).toBe(1);
		};
		await expect(caller()).resolves.toBeUndefined();

		expect(game.spaceMovement).toHaveLength(1);
		expect(game.dashes).toHaveLength(1);
		expect(distanceToSegment(MARKER, game.dashes[0].from, game.dashes[0].to)).toBeLessThanOrEqual(
			1
		);
	});

	it('launches from the live window before a slow d keyup moves past it', async () => {
		const game = makeGame(stage);
		const actualUp = game.control.up;
		let moved = false;
		const up = vi.fn(async (key: string) => {
			await actualUp(key);
			if (key === 'd' && !moved) {
				moved = true;
				game.position.x += HEADING.x * 2;
				game.position.z += HEADING.z * 2;
			}
		});
		await expect(
			start(game, { control: { down: game.control.down, up } })
		).resolves.toBeUndefined();

		expect(game.dashes).toHaveLength(1);
		expect(game.spaceMovement).toHaveLength(1);
		expect(distanceToSegment(MARKER, game.dashes[0].from, game.dashes[0].to)).toBeLessThanOrEqual(
			1
		);
		expect(game.progress).toBe(1);
		expect(game.held.size).toBe(0);
	});
});
