import { holdKeys, type KeyControl } from './heldKeys';

export type WalkLegOptions = {
	control: KeyControl;
	keys: string[];
	description: string;
	timeoutMs: number;
	waitFrames: () => Promise<void>;
	done: () => Promise<boolean>;
	now?: () => number;
	/** Close the owning page when a keyboard mutation cannot be proven complete. */
	close: () => Promise<void>;
};

const KEY_RELEASE_ALLOWANCE_MS = 20_000;
const CLOSE_ALLOWANCE_MS = 20_000;

/**
 * Walk one leg while holding `keys`. Key presses, the frame wait and the readiness probe share the
 * remaining monotonic deadline; releases and the page close get separate bounded cleanup
 * allowances. A keyboard operation abandoned by its race makes the page unsafe to reuse, so it is
 * closed while the original walking failure is preserved.
 */
export async function walkLeg({
	control,
	keys,
	description,
	timeoutMs,
	waitFrames,
	done,
	now = () => performance.now(),
	close
}: WalkLegOptions): Promise<void> {
	const deadline = now() + timeoutMs;
	const timedOut = () => new Error(`Timed out while walking: ${description}`);
	let keyboardUncertain = false;
	let releaseDeadline: number | undefined;
	const keyboard: KeyControl = {
		down: (key) => {
			const budget = deadline - now();
			if (budget <= 0) return Promise.reject(timedOut());
			return settleWithin(control.down(key), budget, () => {
				keyboardUncertain = true;
				return timedOut();
			});
		},
		up: (key) => {
			releaseDeadline ??= now() + KEY_RELEASE_ALLOWANCE_MS;
			return settleWithin(control.up(key), Math.max(0, releaseDeadline - now()), () => {
				keyboardUncertain = true;
				return new Error(`Keyboard state uncertain while walking: ${description}`);
			});
		}
	};

	let failure: unknown;
	let failed = false;
	try {
		await holdKeys(keyboard, keys, async () => {
			for (;;) {
				const frameBudget = deadline - now();
				if (frameBudget <= 0) throw timedOut();
				await settleWithin(waitFrames(), frameBudget, timedOut);
				if (now() >= deadline) throw timedOut();

				const probeBudget = deadline - now();
				if (probeBudget <= 0) throw timedOut();
				const finished = await settleWithin(done(), probeBudget, timedOut);
				if (finished) return;
				if (now() >= deadline) throw timedOut();
			}
		});
	} catch (error) {
		failed = true;
		failure = error;
	}

	if (keyboardUncertain) {
		try {
			await settleWithin(close(), CLOSE_ALLOWANCE_MS, () => new Error('Page close timed out'));
		} catch {
			// The keyboard failure already carries the actionable report.
		}
	}
	if (failed) throw failure;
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
