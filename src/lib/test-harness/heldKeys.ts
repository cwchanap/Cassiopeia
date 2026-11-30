export type KeyControl = {
	down: (key: string) => Promise<void>;
	up: (key: string) => Promise<void>;
};

/**
 * Hold every key for the duration of `body`. Each key is recorded as soon as it is attempted, so a
 * failed keydown still releases the keys already pressed; every release is attempted, and a release
 * error is only surfaced when it would not mask the body's own failure.
 */
export async function holdKeys(
	control: KeyControl,
	keys: string[],
	body: () => Promise<void>
): Promise<void> {
	const pressed: string[] = [];
	let failure: { error: unknown } | null = null;
	try {
		for (const key of keys) {
			pressed.push(key);
			await control.down(key);
		}
		await body();
	} catch (error) {
		failure = { error };
	}

	let releaseFailure: { error: unknown } | null = null;
	for (const key of [...pressed].reverse()) {
		try {
			await control.up(key);
		} catch (error) {
			releaseFailure ??= { error };
		}
	}

	if (failure !== null) throw failure.error;
	if (releaseFailure !== null) throw releaseFailure.error;
}
