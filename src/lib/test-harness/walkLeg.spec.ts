import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyControl } from './heldKeys';
import { walkLeg, type WalkLegOptions } from './walkLeg';

// Captured before fake timers replace it, so an abandoned-rejection check still gets a real turn.
const realSetImmediate = setImmediate;

function control(overrides: Partial<KeyControl> = {}): KeyControl {
	return {
		down: vi.fn(async () => {}),
		up: vi.fn(async () => {}),
		...overrides
	};
}

function deferred<T>() {
	let resolve!: (value: T | PromiseLike<T>) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

function base(overrides: Partial<WalkLegOptions> = {}): WalkLegOptions {
	return {
		control: control(),
		keys: ['s'],
		description: 'test leg',
		timeoutMs: 1000,
		now: () => 0,
		waitFrames: async () => {},
		done: async () => true,
		...overrides
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('walkLeg', () => {
	it('walks until done and releases the held keys in reverse', async () => {
		const keys = control();
		const done = vi
			.fn<() => Promise<boolean>>()
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(true);

		await walkLeg(base({ control: keys, keys: ['s', 'd'], done }));

		expect(done).toHaveBeenCalledTimes(2);
		expect(keys.down).toHaveBeenNthCalledWith(1, 's');
		expect(keys.down).toHaveBeenNthCalledWith(2, 'd');
		expect(keys.up).toHaveBeenNthCalledWith(1, 'd');
		expect(keys.up).toHaveBeenNthCalledWith(2, 's');
	});

	it('fails at the deadline when a frame wait hangs, releasing the keys', async () => {
		const keys = control();
		const pending = walkLeg(
			base({
				control: keys,
				keys: ['s', 'd'],
				waitFrames: () => new Promise<void>(() => {}),
				done: async () => true
			})
		);

		const assertion = expect(pending).rejects.toThrow('Timed out while walking: test leg');
		await vi.advanceTimersByTimeAsync(1000);
		await assertion;

		expect(keys.up).toHaveBeenCalledTimes(2);
		expect(keys.up).toHaveBeenNthCalledWith(1, 'd');
		expect(keys.up).toHaveBeenNthCalledWith(2, 's');
	});

	it('fails at the deadline when a probe hangs, releasing the keys', async () => {
		const keys = control();
		const pending = walkLeg(
			base({
				control: keys,
				keys: ['s', 'd'],
				waitFrames: async () => {},
				done: () => new Promise<boolean>(() => {})
			})
		);

		const assertion = expect(pending).rejects.toThrow('Timed out while walking: test leg');
		await vi.advanceTimersByTimeAsync(1000);
		await assertion;

		expect(keys.up).toHaveBeenCalledTimes(2);
	});

	it('rejects a frame wait that finishes after the deadline without probing', async () => {
		let clock = 0;
		const keys = control();
		const done = vi.fn(async () => true);

		await expect(
			walkLeg(
				base({
					control: keys,
					keys: ['s', 'd'],
					now: () => clock,
					waitFrames: async () => {
						clock = 1001;
					},
					done
				})
			)
		).rejects.toThrow('Timed out while walking: test leg');

		expect(done).not.toHaveBeenCalled();
		expect(keys.up).toHaveBeenCalledTimes(2);
	});

	it('rejects a probe that reports success after the deadline', async () => {
		let clock = 0;
		const keys = control();

		await expect(
			walkLeg(
				base({
					control: keys,
					keys: ['s', 'd'],
					now: () => clock,
					done: async () => {
						clock = 1001;
						return true;
					}
				})
			)
		).rejects.toThrow('Timed out while walking: test leg');

		expect(keys.up).toHaveBeenCalledTimes(2);
	});

	it('preserves a probe failure and releases the keys', async () => {
		const failure = new Error('probe failed');
		const keys = control();

		await expect(
			walkLeg(
				base({
					control: keys,
					keys: ['s', 'd'],
					done: async () => {
						throw failure;
					}
				})
			)
		).rejects.toBe(failure);

		expect(keys.up).toHaveBeenCalledTimes(2);
	});

	it('does not surface a probe rejection after the leg has timed out', async () => {
		const keys = control();
		const probe = deferred<boolean>();
		const pending = walkLeg(
			base({
				control: keys,
				keys: ['s', 'd'],
				waitFrames: async () => {},
				done: () => probe.promise
			})
		);

		const assertion = expect(pending).rejects.toThrow('Timed out while walking: test leg');
		await vi.advanceTimersByTimeAsync(1000);
		await assertion;

		const unhandled: unknown[] = [];
		const onUnhandled = (reason: unknown) => unhandled.push(reason);
		process.on('unhandledRejection', onUnhandled);
		try {
			probe.reject(new Error('late probe failure'));
			await new Promise<void>((resolve) => realSetImmediate(resolve));
		} finally {
			process.off('unhandledRejection', onUnhandled);
		}

		expect(unhandled).toEqual([]);
		expect(keys.up).toHaveBeenCalledTimes(2);
	});
});
