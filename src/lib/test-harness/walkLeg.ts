import { holdKeys, type KeyControl } from './heldKeys';

export type WalkLegOptions = {
	control: KeyControl;
	keys: string[];
	description: string;
	timeoutMs: number;
	waitFrames: () => Promise<void>;
	done: () => Promise<boolean>;
	now?: () => number;
};

/**
 * Walk one leg while holding `keys`. Both the frame wait and the readiness probe are bounded by the
 * remaining monotonic deadline, and a probe that finishes after the deadline is a timeout, not a
 * success. The deadline rejection travels through `holdKeys`, so the keys are released before the
 * caller sees the failure. A raced operation still running after the timeout is observed but
 * abandoned, so its late result cannot affect the next leg or become an unhandled rejection.
 */
export async function walkLeg({
	control,
	keys,
	description,
	timeoutMs,
	waitFrames,
	done,
	now = () => performance.now()
}: WalkLegOptions): Promise<void> {
	const deadline = now() + timeoutMs;
	const timedOut = () => new Error(`Timed out while walking: ${description}`);

	await holdKeys(control, keys, async () => {
		for (;;) {
			const frameBudget = deadline - now();
			if (frameBudget <= 0) throw timedOut();
			await settleWithin(waitFrames(), frameBudget, timedOut);
			if (now() >= deadline) throw timedOut();

			const probeBudget = deadline - now();
			if (probeBudget <= 0) throw timedOut();
			const finished = await settleWithin(done(), probeBudget, timedOut);
			if (now() >= deadline) throw timedOut();
			if (finished) return;
		}
	});
}

function settleWithin<T>(work: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const expired = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(onTimeout()), ms);
	});
	// Observe a result that arrives after the race settled, so it cannot become unhandled.
	work.catch(() => {});
	return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}
